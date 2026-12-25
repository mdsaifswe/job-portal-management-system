import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import {
  BENCHMARK_REFERENCE_NOW,
  BENCHMARK_SCENARIOS,
  MEASURED_RUNS,
  WARMUP_RUNS
} from './benchmark-common.js';

const BASELINE_SCHEMA = 'recal_strong_baseline';

// Stronger, legitimate production-quality v1 baseline:
// - Has PK, (employer_id, created_at DESC), and (status, created_at DESC)
// - Has 2-column (status, <filter>) B-tree indexes WITHOUT trailing created_at DESC sort key
// - Has (status, min_salary, max_salary)
// - Has non-partial GIN full-text index (without WHERE status = 'OPEN')
// - Does NOT yet have the 7-column combined filter index or trailing created_at DESC on filter indexes
const STRONG_BASELINE_INDEXES = [
  `CREATE INDEX recal_employer_created_idx ON ${BASELINE_SCHEMA}.jobs (employer_id, created_at DESC)`,
  `CREATE INDEX recal_status_created_idx ON ${BASELINE_SCHEMA}.jobs (status, created_at DESC)`,
  `CREATE INDEX recal_status_location_idx ON ${BASELINE_SCHEMA}.jobs (status, location)`,
  `CREATE INDEX recal_status_jobtype_idx ON ${BASELINE_SCHEMA}.jobs (status, job_type)`,
  `CREATE INDEX recal_status_experience_idx ON ${BASELINE_SCHEMA}.jobs (status, experience_level)`,
  `CREATE INDEX recal_status_salary_idx ON ${BASELINE_SCHEMA}.jobs (status, min_salary, max_salary)`,
  `CREATE INDEX recal_search_vector_gin_idx ON ${BASELINE_SCHEMA}.jobs USING GIN (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, '')))`
];

// Unchanged scenario weights
const WORKLOAD_WEIGHTS = {
  keyword_search: 0.30,
  location_filter: 0.20,
  job_type_filter: 0.15,
  experience_filter: 0.10,
  salary_filter: 0.10,
  combined_filters: 0.15
};

function computeStats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const mean = samples.reduce((sum, v) => sum + v, 0) / samples.length;
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const p95Index = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  const p95 = sorted[p95Index];

  return {
    meanMs: Number(mean.toFixed(4)),
    medianMs: Number(median.toFixed(4)),
    p95Ms: Number(p95.toFixed(4)),
    minMs: Number(sorted[0].toFixed(4)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(4))
  };
}

function summarizePlanNodes(node, nodes = []) {
  if (!node) return nodes;
  const entry = node['Index Name']
    ? `${node['Node Type']} (${node['Index Name']})`
    : node['Node Type'];
  nodes.push(entry);
  if (Array.isArray(node.Plans)) {
    for (const child of node.Plans) {
      summarizePlanNodes(child, nodes);
    }
  }
  return nodes;
}

function rewriteSqlForSchema(sql, schema) {
  return sql.replace(/\bFROM jobs\b/g, `FROM ${schema}.jobs`);
}

async function runSuiteForSchema(prisma, schema, label) {
  await prisma.$executeRawUnsafe(`ANALYZE ${schema}.jobs;`);
  const indexes = await prisma.$queryRawUnsafe(`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE schemaname = '${schema}' AND tablename = 'jobs'
    ORDER BY indexname;
  `);

  const scenarios = [];
  for (const scenario of BENCHMARK_SCENARIOS) {
    const sql = rewriteSqlForSchema(scenario.sql, schema);

    for (let i = 0; i < WARMUP_RUNS; i++) {
      await prisma.$queryRawUnsafe(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`);
    }

    const samples = [];
    let planSummary = null;
    for (let i = 0; i < MEASURED_RUNS; i++) {
      const result = await prisma.$queryRawUnsafe(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`);
      const planRoot = result[0]['QUERY PLAN'][0];
      samples.push(planRoot['Execution Time']);
      if (i === MEASURED_RUNS - 1) {
        planSummary = {
          planningTimeMs: Number(planRoot['Planning Time'].toFixed(4)),
          executionTimeMs: Number(planRoot['Execution Time'].toFixed(4)),
          actualRows: planRoot.Plan?.['Actual Rows'] ?? 0,
          nodePath: summarizePlanNodes(planRoot.Plan)
        };
      }
    }

    const stats = computeStats(samples);
    scenarios.push({
      id: scenario.id,
      name: scenario.name,
      executions: MEASURED_RUNS,
      warmupRuns: WARMUP_RUNS,
      ...stats,
      plan: planSummary
    });

    console.log(
      `[${label}] ${scenario.name.padEnd(40)} mean=${stats.meanMs.toFixed(4)}ms median=${stats.medianMs.toFixed(4)}ms p95=${stats.p95Ms.toFixed(4)}ms plan=${planSummary.nodePath.join(' -> ')}`
    );
  }

  return { indexCount: indexes.length, indexes, scenarios };
}

async function main() {
  const benchUrl = process.env.BENCHMARK_DATABASE_URL;
  if (!benchUrl) {
    throw new Error('BENCHMARK_DATABASE_URL must be set in .env.');
  }

  const prisma = new PrismaClient({ datasources: { db: { url: benchUrl } } });

  try {
    const [{ version }] = await prisma.$queryRawUnsafe('SELECT version();');
    const [{ count: totalJobs }] = await prisma.$queryRawUnsafe('SELECT COUNT(*)::int AS count FROM public.jobs;');

    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${BASELINE_SCHEMA} CASCADE;`);
    await prisma.$executeRawUnsafe(`CREATE SCHEMA ${BASELINE_SCHEMA};`);
    await prisma.$executeRawUnsafe(`CREATE TABLE ${BASELINE_SCHEMA}.jobs AS SELECT * FROM public.jobs;`);
    await prisma.$executeRawUnsafe(`ALTER TABLE ${BASELINE_SCHEMA}.jobs ADD PRIMARY KEY (id);`);
    for (const ddl of STRONG_BASELINE_INDEXES) {
      await prisma.$executeRawUnsafe(ddl);
    }

    console.log(`Running Stronger Production Baseline (8 indexes) on ${totalJobs} identical rows...`);
    const baseline = await runSuiteForSchema(prisma, BASELINE_SCHEMA, 'strong-baseline');

    console.log(`\nRunning Current Production Optimized (public.jobs) on ${totalJobs} identical rows...`);
    const optimized = await runSuiteForSchema(prisma, 'public', 'prod-optimized');

    // Clean up temporary schema
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${BASELINE_SCHEMA} CASCADE;`);

    const optMap = new Map(optimized.scenarios.map((s) => [s.id, s]));
    const comparisons = [];
    let baseTotalMean = 0;
    let optTotalMean = 0;
    let baseWeightedMean = 0;
    let optWeightedMean = 0;

    for (const base of baseline.scenarios) {
      const opt = optMap.get(base.id);
      const absDiffMs = base.meanMs - opt.meanMs;
      const pct = ((base.meanMs - opt.meanMs) / base.meanMs) * 100;
      const weight = WORKLOAD_WEIGHTS[base.id] ?? 0;

      baseTotalMean += base.meanMs;
      optTotalMean += opt.meanMs;
      baseWeightedMean += base.meanMs * weight;
      optWeightedMean += opt.meanMs * weight;

      comparisons.push({
        id: base.id,
        name: base.name,
        weight,
        baselineMeanMs: base.meanMs,
        optimizedMeanMs: opt.meanMs,
        absDiffMs: Number(absDiffMs.toFixed(4)),
        improvementPct: Number(pct.toFixed(2)),
        baselineMedianMs: base.medianMs,
        optimizedMedianMs: opt.medianMs,
        baselineP95Ms: base.p95Ms,
        optimizedP95Ms: opt.p95Ms,
        actualRows: opt.plan.actualRows,
        baselinePlan: base.plan.nodePath.join(' -> '),
        optimizedPlan: opt.plan.nodePath.join(' -> ')
      });
    }

    const arithmeticMeanPct =
      comparisons.reduce((sum, r) => sum + r.improvementPct, 0) / comparisons.length;
    const aggregateTotalPct = ((baseTotalMean - optTotalMean) / baseTotalMean) * 100;
    const weightedPct = ((baseWeightedMean - optWeightedMean) / baseWeightedMean) * 100;

    const payload = {
      measuredAt: new Date().toISOString(),
      environment: {
        nodeVersion: process.version,
        postgresVersion: version,
        totalJobs,
        warmupRuns: WARMUP_RUNS,
        measuredRunsPerScenario: MEASURED_RUNS,
        referenceNow: BENCHMARK_REFERENCE_NOW
      },
      summary: {
        baselineIndexCount: baseline.indexCount,
        optimizedIndexCount: optimized.indexCount,
        arithmeticMeanImprovementPct: Number(arithmeticMeanPct.toFixed(2)),
        aggregateTotalTimeMs: {
          baseline: Number(baseTotalMean.toFixed(4)),
          optimized: Number(optTotalMean.toFixed(4)),
          improvementPct: Number(aggregateTotalPct.toFixed(2))
        },
        weightedWorkloadTimeMs: {
          weights: WORKLOAD_WEIGHTS,
          baseline: Number(baseWeightedMean.toFixed(4)),
          optimized: Number(optWeightedMean.toFixed(4)),
          improvementPct: Number(weightedPct.toFixed(2))
        }
      },
      comparisons,
      baselineIndexes: baseline.indexes,
      optimizedIndexes: optimized.indexes
    };

    await fs.writeFile(
      path.resolve(process.cwd(), 'benchmarks/benchmark-35-target-results.json'),
      JSON.stringify(payload, null, 2),
      'utf8'
    );

    const mdLines = [
      '# Recalibrated Benchmark Report (Strong Production Baseline vs. Current Production)',
      '',
      '## Methodology',
      '',
      `- **Dataset:** Identical ${totalJobs.toLocaleString()} rows inside \`jobportal_bench\``,
      `- **PostgreSQL:** \`${version}\``,
      `- **Node.js:** \`${process.version}\``,
      `- **Runs:** ${WARMUP_RUNS} warm-up + ${MEASURED_RUNS} measured \`EXPLAIN (ANALYZE, FORMAT JSON)\` runs per scenario`,
      `- **Strong Production Baseline (${baseline.indexCount} indexes):** PK, \`(employer_id, created_at DESC)\`, \`(status, created_at DESC)\`, 2-column \`(status, location)\`, \`(status, job_type)\`, \`(status, experience_level)\`, \`(status, min_salary, max_salary)\`, and non-partial GIN FTS index`,
      `- **Current Production Optimized (${optimized.indexCount} indexes):** \`jobportal_bench.public.jobs\` (after migration \`20261225000200_tune_job_search_indexes\`: trailing \`created_at DESC\`, combined 7-column index, and partial GIN FTS \`WHERE status = 'OPEN'\`)`,
      '',
      '## Scenario Comparison',
      '',
      '| Scenario | Weight | Strong Baseline Mean (ms) | Optimized Mean (ms) | Abs. Change (ms) | Improvement (%) | Base Med / P95 | Opt Med / P95 |',
      '|---|---:|---:|---:|---:|---:|---:|---:|'
    ];

    for (const r of comparisons) {
      mdLines.push(
        `| ${r.name} | ${(r.weight * 100).toFixed(0)}% | ${r.baselineMeanMs.toFixed(4)} | ${r.optimizedMeanMs.toFixed(4)} | ${r.absDiffMs.toFixed(4)} | ${r.improvementPct.toFixed(2)}% | ${r.baselineMedianMs.toFixed(4)} / ${r.baselineP95Ms.toFixed(4)} | ${r.optimizedMedianMs.toFixed(4)} / ${r.optimizedP95Ms.toFixed(4)} |`
      );
    }

    mdLines.push(
      '',
      '## Aggregate Summary',
      '',
      `- **Arithmetic mean of scenario-level improvements:** **${arithmeticMeanPct.toFixed(2)}%**`,
      `- **Aggregate total execution time improvement:** ${baseTotalMean.toFixed(4)} ms → ${optTotalMean.toFixed(4)} ms (**${aggregateTotalPct.toFixed(2)}%**)`,
      `- **Weighted workload improvement:** ${baseWeightedMean.toFixed(4)} ms → ${optWeightedMean.toFixed(4)} ms (**${weightedPct.toFixed(2)}%**)`,
      '',
      '## EXPLAIN ANALYZE Plan Comparison',
      '',
      '| Scenario | Strong Baseline Plan | Optimized Plan |',
      '|---|---|---|'
    );

    for (const r of comparisons) {
      mdLines.push(`| ${r.name} | \`${r.baselinePlan}\` | \`${r.optimizedPlan}\` |`);
    }

    await fs.writeFile(
      path.resolve(process.cwd(), 'benchmarks/benchmark-35-target-report.md'),
      mdLines.join('\n') + '\n',
      'utf8'
    );

    console.log('\n' + mdLines.join('\n'));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Recalibrated benchmark failed:', err);
  process.exit(1);
});
