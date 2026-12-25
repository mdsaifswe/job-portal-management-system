# PostgreSQL Performance Benchmarks (10,000 Jobs)

All benchmark runs use the **same deterministic 10,000-job dataset** on **PostgreSQL 18.4** (`5` warm-up + `30` measured `EXPLAIN (ANALYZE, FORMAT JSON)` executions per scenario across 6 search/filter scenarios). Older artifacts are preserved intentionally to document the full engineering progression.

## Benchmark Progression Summary

| Phase | Comparison | Arithmetic Mean | Aggregate Time | Weighted Workload | Artifacts |
|---|---|---:|---:|---:|---|
| **1. Initial Optimization** | Unindexed (`jobs_pkey` only) → Indexed | **80.73%** | **98.33%** | — | `baseline-results.json`, `optimized-results.json`, `performance-report.md` |
| **2. Fair-Baseline Audit** | 8 single-column B-tree + non-partial GIN → Pre-fix production | -642.24%* | -264.15%* | -121.27%* | `fair-benchmark-results.json`, `fair-benchmark-report.md` |
| **3. Fix & Tuned Verification** | 8 single-column B-tree + non-partial GIN → Added `(status, created_at DESC)`, dropped redundant GIN | **65.16%** | **63.91%** | **60.99%** | `experiment-status-created-results.json`, `experiment-status-created-report.md` |
| **4. Strong Production Baseline** | 8 multi-column/GIN v1 production indexes → Final 10-index schema | **57.71%** | **66.98%** | **63.60%** | `benchmark-35-target-results.json`, `benchmark-35-target-report.md` |

*\*Phase 2 surfaced a real optimization gap: without a `(status, created_at DESC)` index, low-selectivity overlapping salary-range queries fell back to `Seq Scan + Sort` (`5.79 ms` vs. `0.14 ms`). Migration `20261225000200_tune_job_search_indexes` fixed this regression and removed the redundant non-partial GIN index.*

## Latest Verified Result (Phase 4 — Strong Production Baseline)

| Scenario | Weight | Strong Baseline Mean (ms) | Optimized Mean (ms) | Improvement (%) |
|---|---:|---:|---:|---:|
| Keyword Search (FTS) | 30% | 0.5874 | 0.2861 | **51.29%** |
| Location Filter | 20% | 0.1786 | 0.0386 | **78.39%** |
| Job-Type Filter | 15% | 0.0738 | 0.0337 | **54.34%** |
| Experience Filter | 10% | 0.0899 | 0.0428 | **52.39%** |
| Salary Range Filter | 10% | 0.0522 | 0.0403 | **22.80%** |
| Combined Filters + Sort + Pagination | 15% | 0.5849 | 0.0758 | **87.04%** |

## Measurement Notes
- Metrics measure **warm-cache PostgreSQL `EXPLAIN ANALYZE` execution time**, not full HTTP round-trip latency under concurrent production load.
- **How to reproduce:** See the benchmarking section in the root [README.md](../README.md).
- To reproduce Phase 4 directly: `node scripts/benchmark-35-target.js`.
