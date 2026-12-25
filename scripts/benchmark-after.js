import { runBenchmarkSuite } from './benchmark-common.js';

runBenchmarkSuite({
  phase: 'optimized',
  outputFile: 'benchmarks/optimized-results.json'
}).catch((error) => {
  console.error('Optimized benchmark failed:', error);
  process.exit(1);
});
