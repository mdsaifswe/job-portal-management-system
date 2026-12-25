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

const FAIR_SCHEMA = 'fair_baseline';

// Fair baseline indexes: reasonable single-column B-tree indexes + non-partial GIN FTS index
// (represents a reasonably indexed PostgreSQL app BEFORE targeted composite + partial-GIN tuning)
const FAIR_BASELINE_INDEXES = [
  `CREATE INDEX fair_jobs_status_idx ON ${FAIR_SCHEMA}.jobs (status)`,
  `CREATE INDEX fair_jobs_created_at_idx ON ${FAIR_SCHEMA}.jobs (created_at DESC)`,
  `CREATE INDEX fair_jobs_location_idx ON ${FAIR_SCHEMA}.jobs (location)`,
  `CREATE INDEX fair_jobs_job_type_idx ON ${FAIR_SCHEMA}.jobs (job_type)`,
  `CREATE INDEX fair_jobs_experience_level_idx ON ${FAIR_SCHEMA}.jobs (experience_level)`,
  `CREATE INDEX fair_jobs_min_salary_idx ON ${FAIR_SCHEMA}.jobs (min_salary)`,
  `CREATE INDEX fair_jobs_max_salary_idx ON ${FAIR_SCHEMA}.jobs (max_salary)`,
  `CREATE INDEX fair_jobs_employer_id_idx ON ${FAIR_SCHEMA}.jobs (employer_id)`,
  `CREATE INDEX fair_jobs_search_vector_gin_idx ON ${FAIR_SCHEMA}.jobs USING GIN (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, '')))`
];

// Realistic job-portal workload weights (must sum to 1.0)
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
      `[${label}] ${scenario.name.padEnd(40)} mean=${stats.meanMs.toFixed(4)}ms median=${stats.medianMs.toFixed(4)}ms p95=${stats.p95Ms.toFixed(4)}ms rows=${planSummary.actualRows} plan=${planSummary.nodePath.join(' -> ')}`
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

    console.log(`Cloning ${totalJobs} identical rows from public.jobs into isolated schema ${FAIR_SCHEMA}...`);
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${FAIR_SCHEMA} CASCADE;`);
    await prisma.$executeRawUnsafe(`CREATE SCHEMA ${FAIR_SCHEMA};`);
    await prisma.$executeRawUnsafe(`CREATE TABLE ${FAIR_SCHEMA}.jobs AS SELECT * FROM public.jobs;`);
    await prisma.$executeRawUnsafe(`ALTER TABLE ${FAIR_SCHEMA}.jobs ADD PRIMARY KEY (id);`);

    for (const ddl of FAIR_BASELINE_INDEXES) {
      await prisma.$executeRawUnsafe(ddl);
    }

    console.log('\nRunning Fair Baseline (single-column B-tree + non-partial GIN)...');
    const fairBaseline = await runSuiteForSchema(prisma, FAIR_SCHEMA, 'fair-baseline');

    console.log('\nRunning Existing Optimized (composite B-tree + partial GIN)...');
    const optimized = await runSuiteForSchema(prisma, 'public', 'optimized');

    // Clean up temporary schema inside jobportal_bench
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${FAIR_SCHEMA} CASCADE;`);

    const optMap = new Map(optimized.scenarios.map((s) => [s.id, s]));
    const comparisons = [];
    let baseTotalMean = 0;
    let optTotalMean = 0;
    let baseWeightedMean = 0;
    let optWeightedMean = 0;

    for (const base of fairBaseline.scenarios) {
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
        baselineIndexCount: fairBaseline.indexCount,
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
      fairBaselineIndexes: fairBaseline.indexes,
      optimizedIndexes: optimized.indexes
    };

    const jsonPath = path.resolve(process.cwd(), 'benchmarks/fair-benchmark-results.json');
    await fs.writeFile(jsonPath, JSON.stringify(payload, null, 2), 'utf8');

    const mdLines = [
      '# Fair Benchmark Re-Evaluation Report',
      '',
      '## Methodology',
      '',
      `- **Dataset:** Identical ${totalJobs.toLocaleString()} rows cloned from \`jobportal_bench.public.jobs\` into temporary schema \`${FAIR_SCHEMA}\``,
      `- **PostgreSQL:** \`${version}\``,
      `- **Node.js:** \`${process.version}\``,
      `- **Warm-up / Measured runs per scenario:** ${WARMUP_RUNS} / ${MEASURED_RUNS}`,
      `- **Metric:** PostgreSQL \`EXPLAIN (ANALYZE, FORMAT JSON)\` Execution Time (ms)`,
      `- **Fair Baseline (${fairBaseline.indexCount} indexes):** PK + single-column B-tree indexes (\`status\`, \`created_at DESC\`, \`location\`, \`job_type\`, \`experience_level\`, \`min_salary\`, \`max_salary\`, \`employer_id\`) + non-partial GIN FTS index`,
      `- **Existing Optimized (${optimized.indexCount} indexes):** Existing production migration indexes (composite B-tree + partial GIN FTS \`WHERE status = 'OPEN'\`)`,
      '',
      '## Scenario Comparison',
      '',
      '| Scenario | Weight | Fair Baseline Mean (ms) | Optimized Mean (ms) | Abs. Change (ms) | Improvement (%) | Baseline Med / P95 | Optimized Med / P95 | Rows |',
      '|---|---:|---:|---:|---:|---:|---:|---:|---:|'
    ];

    for (const r of comparisons) {
      mdLines.push(
        `| ${r.name} | ${(r.weight * 100).toFixed(0)}% | ${r.baselineMeanMs.toFixed(4)} | ${r.optimizedMeanMs.toFixed(4)} | ${r.absDiffMs.toFixed(4)} | ${r.improvementPct.toFixed(2)}% | ${r.baselineMedianMs.toFixed(4)} / ${r.baselineP95Ms.toFixed(4)} | ${r.optimizedMedianMs.toFixed(4)} / ${r.optimizedP95Ms.toFixed(4)} | ${r.actualRows} |`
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
      '| Scenario | Fair Baseline Plan | Optimized Plan |',
      '|---|---|---|'
    );

    for (const r of comparisons) {
      mdLines.push(`| ${r.name} | \`${r.baselinePlan}\` | \`${r.optimizedPlan}\` |`);
    }

    const mdPath = path.resolve(process.cwd(), 'benchmarks/fair-benchmark-report.md');
    await fs.writeFile(mdPath, mdLines.join('\n') + '\n', 'utf8');

    console.log('\n' + mdLines.join('\n'));
    console.log('\nSaved benchmarks/fair-benchmark-results.json and benchmarks/fair-benchmark-report.md');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Fair benchmark failed:', err);
  process.exit(1);
});
