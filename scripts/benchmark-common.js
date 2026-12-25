import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

export const WARMUP_RUNS = 5;
export const MEASURED_RUNS = 30;
export const BENCHMARK_REFERENCE_NOW = '2026-12-01T00:00:00.000Z';

export const BENCHMARK_SCENARIOS = [
  {
    id: 'keyword_search',
    name: 'Keyword Search (FTS)',
    sql: `
      SELECT id, title, location, job_type, experience_level, min_salary, max_salary, created_at
      FROM jobs
      WHERE status = 'OPEN'
        AND (application_deadline IS NULL OR application_deadline > '${BENCHMARK_REFERENCE_NOW}'::timestamp)
        AND to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, ''))
            @@ plainto_tsquery('english', 'telemetry replication')
      ORDER BY created_at DESC
      LIMIT 10 OFFSET 0
    `
  },
  {
    id: 'location_filter',
    name: 'Location Filter',
    sql: `
      SELECT id, title, location, job_type, experience_level, min_salary, max_salary, created_at
      FROM jobs
      WHERE status = 'OPEN'
        AND (application_deadline IS NULL OR application_deadline > '${BENCHMARK_REFERENCE_NOW}'::timestamp)
        AND location = 'Bengaluru'
      ORDER BY created_at DESC
      LIMIT 10 OFFSET 0
    `
  },
  {
    id: 'job_type_filter',
    name: 'Job-Type Filter',
    sql: `
      SELECT id, title, location, job_type, experience_level, min_salary, max_salary, created_at
      FROM jobs
      WHERE status = 'OPEN'
        AND (application_deadline IS NULL OR application_deadline > '${BENCHMARK_REFERENCE_NOW}'::timestamp)
        AND job_type = 'FULL_TIME'
      ORDER BY created_at DESC
      LIMIT 10 OFFSET 0
    `
  },
  {
    id: 'experience_filter',
    name: 'Experience Filter',
    sql: `
      SELECT id, title, location, job_type, experience_level, min_salary, max_salary, created_at
      FROM jobs
      WHERE status = 'OPEN'
        AND (application_deadline IS NULL OR application_deadline > '${BENCHMARK_REFERENCE_NOW}'::timestamp)
        AND experience_level = 'SENIOR'
      ORDER BY created_at DESC
      LIMIT 10 OFFSET 0
    `
  },
  {
    id: 'salary_filter',
    name: 'Salary Range Filter',
    sql: `
      SELECT id, title, location, job_type, experience_level, min_salary, max_salary, created_at
      FROM jobs
      WHERE status = 'OPEN'
        AND (application_deadline IS NULL OR application_deadline > '${BENCHMARK_REFERENCE_NOW}'::timestamp)
        AND min_salary <= 1500000
        AND max_salary >= 800000
      ORDER BY created_at DESC
      LIMIT 10 OFFSET 0
    `
  },
  {
    id: 'combined_filters',
    name: 'Combined Filters + Sort + Pagination',
    sql: `
      SELECT id, title, location, job_type, experience_level, min_salary, max_salary, created_at
      FROM jobs
      WHERE status = 'OPEN'
        AND (application_deadline IS NULL OR application_deadline > '${BENCHMARK_REFERENCE_NOW}'::timestamp)
        AND location = 'Bengaluru'
        AND job_type = 'FULL_TIME'
        AND experience_level = 'SENIOR'
        AND max_salary >= 1000000
        AND min_salary <= 2500000
      ORDER BY created_at DESC
      LIMIT 10 OFFSET 20
    `
  }
];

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

export async function runBenchmarkSuite({ phase, outputFile }) {
  const benchUrl = process.env.BENCHMARK_DATABASE_URL || process.env.DATABASE_URL;
  if (!benchUrl) {
    throw new Error('BENCHMARK_DATABASE_URL or DATABASE_URL must be set.');
  }

  const prisma = new PrismaClient({
    datasources: { db: { url: benchUrl } }
  });

  try {
    await prisma.$executeRawUnsafe('ANALYZE "jobs";');

    const [{ version }] = await prisma.$queryRawUnsafe('SELECT version();');
    const [{ count: totalJobs }] = await prisma.$queryRawUnsafe('SELECT COUNT(*)::int AS count FROM "jobs";');
    const indexes = await prisma.$queryRawUnsafe(`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE tablename = 'jobs'
      ORDER BY indexname;
    `);

    const scenarios = [];

    for (const scenario of BENCHMARK_SCENARIOS) {
      // Warmup executions (excluded from metrics)
      for (let i = 0; i < WARMUP_RUNS; i++) {
        await prisma.$queryRawUnsafe(`EXPLAIN (ANALYZE, FORMAT JSON) ${scenario.sql}`);
      }

      const executionTimes = [];
      let samplePlanSummary = null;

      for (let i = 0; i < MEASURED_RUNS; i++) {
        const result = await prisma.$queryRawUnsafe(`EXPLAIN (ANALYZE, FORMAT JSON) ${scenario.sql}`);
        const planRoot = result[0]['QUERY PLAN'][0];
        executionTimes.push(planRoot['Execution Time']);
        if (i === MEASURED_RUNS - 1) {
          samplePlanSummary = {
            planningTimeMs: Number(planRoot['Planning Time'].toFixed(4)),
            executionTimeMs: Number(planRoot['Execution Time'].toFixed(4)),
            actualRows: planRoot.Plan?.['Actual Rows'] ?? 0,
            nodePath: summarizePlanNodes(planRoot.Plan)
          };
        }
      }

      const stats = computeStats(executionTimes);
      scenarios.push({
        id: scenario.id,
        name: scenario.name,
        executions: MEASURED_RUNS,
        warmupRuns: WARMUP_RUNS,
        ...stats,
        plan: samplePlanSummary
      });

      console.log(
        `[${phase}] ${scenario.name.padEnd(40)} mean=${stats.meanMs.toFixed(3)}ms median=${stats.medianMs.toFixed(3)}ms p95=${stats.p95Ms.toFixed(3)}ms plan=${samplePlanSummary.nodePath.join(' -> ')}`
      );
    }

    const report = {
      phase,
      measuredAt: new Date().toISOString(),
      environment: {
        nodeVersion: process.version,
        postgresVersion: version,
        totalJobs,
        indexCount: indexes.length
      },
      indexes,
      methodology: {
        warmupRuns: WARMUP_RUNS,
        measuredRunsPerScenario: MEASURED_RUNS,
        metricSource: 'PostgreSQL EXPLAIN (ANALYZE, FORMAT JSON) Execution Time (ms)',
        referenceNow: BENCHMARK_REFERENCE_NOW
      },
      scenarios
    };

    const outputPath = path.resolve(process.cwd(), outputFile);
    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.writeFile(outputPath, JSON.stringify(report, null, 2), 'utf8');
    console.log(`\nSaved ${phase} results to ${outputFile}`);
  } finally {
    await prisma.$disconnect();
  }
}
