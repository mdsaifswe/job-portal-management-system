import fs from 'node:fs/promises';
import path from 'node:path';

async function compare() {
  const baselinePath = path.resolve(process.cwd(), 'benchmarks/baseline-results.json');
  const optimizedPath = path.resolve(process.cwd(), 'benchmarks/optimized-results.json');
  const reportPath = path.resolve(process.cwd(), 'benchmarks/performance-report.md');

  const baseline = JSON.parse(await fs.readFile(baselinePath, 'utf8'));
  const optimized = JSON.parse(await fs.readFile(optimizedPath, 'utf8'));

  const optimizedMap = new Map(optimized.scenarios.map((s) => [s.id, s]));
  const rows = [];
  const improvements = [];

  for (const base of baseline.scenarios) {
    const opt = optimizedMap.get(base.id);
    if (!opt) continue;

    const absDiffMs = base.meanMs - opt.meanMs;
    const pct = ((base.meanMs - opt.meanMs) / base.meanMs) * 100;
    improvements.push(pct);

    rows.push({
      name: base.name,
      baseMean: base.meanMs,
      optMean: opt.meanMs,
      baseMedian: base.medianMs,
      optMedian: opt.medianMs,
      baseP95: base.p95Ms,
      optP95: opt.p95Ms,
      absDiffMs,
      pct,
      basePlan: base.plan?.nodePath?.join(' -> ') ?? 'N/A',
      optPlan: opt.plan?.nodePath?.join(' -> ') ?? 'N/A'
    });
  }

  const overallImprovementPct =
    improvements.reduce((sum, value) => sum + value, 0) / improvements.length;
  const targetMet = overallImprovementPct >= 35;

  const lines = [
    '# Database Performance Benchmark Report',
    '',
    '## Environment & Methodology',
    '',
    `- **Dataset:** ${baseline.environment.totalJobs.toLocaleString()} jobs (deterministic seed)`,
    `- **PostgreSQL:** \`${baseline.environment.postgresVersion}\``,
    `- **Node.js:** \`${baseline.environment.nodeVersion}\``,
    `- **Warm-up runs per scenario:** ${baseline.methodology.warmupRuns}`,
    `- **Measured executions per scenario:** ${baseline.methodology.measuredRunsPerScenario}`,
    `- **Measurement source:** ${baseline.methodology.metricSource}`,
    `- **Overall aggregation method:** Arithmetic mean of scenario-level mean-latency percentage improvements`,
    `- **Baseline indexes on \`jobs\`:** ${baseline.environment.indexCount}`,
    `- **Optimized indexes on \`jobs\`:** ${optimized.environment.indexCount}`,
    '',
    '## Scenario Comparison',
    '',
    '| Scenario | Baseline Mean (ms) | Optimized Mean (ms) | Abs. Change (ms) | Improvement (%) | Baseline Median / P95 (ms) | Optimized Median / P95 (ms) |',
    '|---|---:|---:|---:|---:|---:|---:|'
  ];

  for (const r of rows) {
    lines.push(
      `| ${r.name} | ${r.baseMean.toFixed(4)} | ${r.optMean.toFixed(4)} | ${r.absDiffMs.toFixed(4)} | ${r.pct.toFixed(2)}% | ${r.baseMedian.toFixed(4)} / ${r.baseP95.toFixed(4)} | ${r.optMedian.toFixed(4)} / ${r.optP95.toFixed(4)} |`
    );
  }

  lines.push(
    '',
    `## Overall Result: **${overallImprovementPct.toFixed(2)}%** average improvement`,
    '',
    targetMet
      ? 'Target **>= 35%** improvement: **ACHIEVED**.'
      : 'Target **>= 35%** improvement: **NOT YET ACHIEVED** (honestly reported).',
    '',
    '## EXPLAIN ANALYZE Plan Comparison',
    '',
    '| Scenario | Baseline Plan | Optimized Plan |',
    '|---|---|---|'
  );

  for (const r of rows) {
    lines.push(`| ${r.name} | \`${r.basePlan}\` | \`${r.optPlan}\` |`);
  }

  const markdown = lines.join('\n') + '\n';
  await fs.writeFile(reportPath, markdown, 'utf8');
  console.log(markdown);
  console.log(`Saved report to benchmarks/performance-report.md`);
}

compare().catch((error) => {
  console.error('Benchmark comparison failed:', error);
  process.exit(1);
});
