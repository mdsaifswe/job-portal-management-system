# Fair Benchmark Re-Evaluation Report

## Methodology

- **Dataset:** Identical 10,000 rows cloned from `jobportal_bench.public.jobs` into temporary schema `fair_baseline`
- **PostgreSQL:** `PostgreSQL 18.4 on x86_64-windows, compiled by msvc-19.44.35227, 64-bit`
- **Node.js:** `v24.19.0`
- **Warm-up / Measured runs per scenario:** 5 / 30
- **Metric:** PostgreSQL `EXPLAIN (ANALYZE, FORMAT JSON)` Execution Time (ms)
- **Fair Baseline (10 indexes):** PK + single-column B-tree indexes (`status`, `created_at DESC`, `location`, `job_type`, `experience_level`, `min_salary`, `max_salary`, `employer_id`) + non-partial GIN FTS index
- **Existing Optimized (10 indexes):** Existing production migration indexes (composite B-tree + partial GIN FTS `WHERE status = 'OPEN'`)

## Scenario Comparison

| Scenario | Weight | Fair Baseline Mean (ms) | Optimized Mean (ms) | Abs. Change (ms) | Improvement (%) | Baseline Med / P95 | Optimized Med / P95 | Rows |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Keyword Search (FTS) | 30% | 0.4823 | 0.4100 | 0.0723 | 14.99% | 0.4760 / 0.6550 | 0.3770 / 0.4940 | 10 |
| Location Filter | 20% | 0.3093 | 0.0620 | 0.2473 | 79.95% | 0.2895 / 0.4480 | 0.0530 / 0.1180 | 10 |
| Job-Type Filter | 15% | 0.1479 | 0.0473 | 0.1006 | 68.02% | 0.1260 / 0.1790 | 0.0445 / 0.0670 | 10 |
| Experience Filter | 10% | 0.2386 | 0.0575 | 0.1811 | 75.90% | 0.1340 / 0.1900 | 0.0510 / 0.0970 | 10 |
| Salary Range Filter | 10% | 0.1356 | 5.7908 | -5.6552 | -4170.50% | 0.0720 / 0.2140 | 5.3115 / 7.7830 | 10 |
| Combined Filters + Sort + Pagination | 15% | 0.4626 | 0.1008 | 0.3618 | 78.21% | 0.4155 / 0.7210 | 0.0920 / 0.1580 | 0 |

## Aggregate Summary

- **Arithmetic mean of scenario-level improvements:** **-642.24%**
- **Aggregate total execution time improvement:** 1.7763 ms → 6.4684 ms (**-264.15%**)
- **Weighted workload improvement:** 0.3355 ms → 0.7424 ms (**-121.27%**)

## EXPLAIN ANALYZE Plan Comparison

| Scenario | Fair Baseline Plan | Optimized Plan |
|---|---|---|
| Keyword Search (FTS) | `Limit -> Sort -> Bitmap Heap Scan -> Bitmap Index Scan (fair_jobs_search_vector_gin_idx)` | `Limit -> Sort -> Bitmap Heap Scan -> Bitmap Index Scan (jobs_open_search_vector_gin_idx)` |
| Location Filter | `Limit -> Index Scan (fair_jobs_created_at_idx)` | `Limit -> Index Scan (jobs_status_location_created_idx)` |
| Job-Type Filter | `Limit -> Index Scan (fair_jobs_created_at_idx)` | `Limit -> Index Scan (jobs_status_jobtype_created_idx)` |
| Experience Filter | `Limit -> Index Scan (fair_jobs_created_at_idx)` | `Limit -> Index Scan (jobs_status_experience_created_idx)` |
| Salary Range Filter | `Limit -> Index Scan (fair_jobs_created_at_idx)` | `Limit -> Sort -> Seq Scan` |
| Combined Filters + Sort + Pagination | `Limit -> Sort -> Bitmap Heap Scan -> BitmapAnd -> Bitmap Index Scan (fair_jobs_location_idx) -> Bitmap Index Scan (fair_jobs_job_type_idx) -> Bitmap Index Scan (fair_jobs_experience_level_idx)` | `Limit -> Sort -> Index Scan (jobs_combined_filters_idx)` |
