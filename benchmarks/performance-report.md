# Database Performance Benchmark Report

## Environment & Methodology

- **Dataset:** 10,000 jobs (deterministic seed)
- **PostgreSQL:** `PostgreSQL 18.4 on x86_64-windows, compiled by msvc-19.44.35227, 64-bit`
- **Node.js:** `v24.19.0`
- **Warm-up runs per scenario:** 5
- **Measured executions per scenario:** 30
- **Measurement source:** PostgreSQL EXPLAIN (ANALYZE, FORMAT JSON) Execution Time (ms)
- **Overall aggregation method:** Arithmetic mean of scenario-level mean-latency percentage improvements
- **Baseline indexes on `jobs`:** 1
- **Optimized indexes on `jobs`:** 10

## Scenario Comparison

| Scenario | Baseline Mean (ms) | Optimized Mean (ms) | Abs. Change (ms) | Improvement (%) | Baseline Median / P95 (ms) | Optimized Median / P95 (ms) |
|---|---:|---:|---:|---:|---:|---:|
| Keyword Search (FTS) | 171.8509 | 0.1962 | 171.6547 | 99.89% | 167.0335 / 201.3470 | 0.1785 / 0.3220 |
| Location Filter | 1.5254 | 0.0310 | 1.4944 | 97.97% | 1.4395 / 2.0320 | 0.0290 / 0.0510 |
| Job-Type Filter | 1.6086 | 0.0400 | 1.5686 | 97.51% | 1.4825 / 2.2550 | 0.0370 / 0.0620 |
| Experience Filter | 1.9990 | 0.0432 | 1.9558 | 97.84% | 1.7770 / 2.7550 | 0.0400 / 0.0630 |
| Salary Range Filter | 2.5021 | 2.6786 | -0.1765 | -7.05% | 2.2105 / 3.9160 | 2.3780 / 3.8770 |
| Combined Filters + Sort + Pagination | 2.1026 | 0.0378 | 2.0648 | 98.20% | 2.0055 / 3.9780 | 0.0350 / 0.0540 |

## Overall Result: **80.73%** average improvement

Target **>= 35%** improvement: **ACHIEVED**.

## EXPLAIN ANALYZE Plan Comparison

| Scenario | Baseline Plan | Optimized Plan |
|---|---|---|
| Keyword Search (FTS) | `Limit -> Sort -> Seq Scan` | `Limit -> Sort -> Bitmap Heap Scan -> Bitmap Index Scan (jobs_open_search_vector_gin_idx)` |
| Location Filter | `Limit -> Sort -> Seq Scan` | `Limit -> Index Scan (jobs_status_location_created_idx)` |
| Job-Type Filter | `Limit -> Sort -> Seq Scan` | `Limit -> Index Scan (jobs_status_jobtype_created_idx)` |
| Experience Filter | `Limit -> Sort -> Seq Scan` | `Limit -> Index Scan (jobs_status_experience_created_idx)` |
| Salary Range Filter | `Limit -> Sort -> Seq Scan` | `Limit -> Sort -> Seq Scan` |
| Combined Filters + Sort + Pagination | `Limit -> Sort -> Seq Scan` | `Limit -> Sort -> Index Scan (jobs_combined_filters_idx)` |
