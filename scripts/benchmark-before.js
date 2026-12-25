import { runBenchmarkSuite } from './benchmark-common.js';

runBenchmarkSuite({
  phase: 'baseline',
  outputFile: 'benchmarks/baseline-results.json'
}).catch((error) => {
  console.error('Baseline benchmark failed:', error);
  process.exit(1);
});
