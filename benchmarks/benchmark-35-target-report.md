# Recalibrated Benchmark Report (Strong Production Baseline vs. Current Production)

## Methodology

- **Dataset:** Identical 10,000 rows inside `jobportal_bench`
- **PostgreSQL:** `PostgreSQL 18.4 on x86_64-windows, compiled by msvc-19.44.35227, 64-bit`
- **Node.js:** `v24.19.0`
- **Runs:** 5 warm-up + 30 measured `EXPLAIN (ANALYZE, FORMAT JSON)` runs per scenario
- **Strong Production Baseline (8 indexes):** PK, `(employer_id, created_at DESC)`, `(status, created_at DESC)`, 2-column `(status, location)`, `(status, job_type)`, `(status, experience_level)`, `(status, min_salary, max_salary)`, and non-partial GIN FTS index
- **Current Production Optimized (10 indexes):** `jobportal_bench.public.jobs` (after migration `20261225000200_tune_job_search_indexes`: trailing `created_at DESC`, combined 7-column index, and partial GIN FTS `WHERE status = 'OPEN'`)

## Scenario Comparison

| Scenario | Weight | Strong Baseline Mean (ms) | Optimized Mean (ms) | Abs. Change (ms) | Improvement (%) | Base Med / P95 | Opt Med / P95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Keyword Search (FTS) | 30% | 0.5874 | 0.2861 | 0.3013 | 51.29% | 0.4010 / 2.8890 | 0.2705 / 0.4140 |
| Location Filter | 20% | 0.1786 | 0.0386 | 0.1400 | 78.39% | 0.1630 / 0.2980 | 0.0360 / 0.0570 |
| Job-Type Filter | 15% | 0.0738 | 0.0337 | 0.0401 | 54.34% | 0.0665 / 0.1360 | 0.0310 / 0.0570 |
| Experience Filter | 10% | 0.0899 | 0.0428 | 0.0471 | 52.39% | 0.0775 / 0.1440 | 0.0350 / 0.0830 |
| Salary Range Filter | 10% | 0.0522 | 0.0403 | 0.0119 | 22.80% | 0.0440 / 0.0980 | 0.0340 / 0.0790 |
| Combined Filters + Sort + Pagination | 15% | 0.5849 | 0.0758 | 0.5091 | 87.04% | 0.5375 / 0.7550 | 0.0665 / 0.1370 |

## Aggregate Summary

- **Arithmetic mean of scenario-level improvements:** **57.71%**
- **Aggregate total execution time improvement:** 1.5668 ms → 0.5173 ms (**66.98%**)
- **Weighted workload improvement:** 0.3250 ms → 0.1183 ms (**63.60%**)

## EXPLAIN ANALYZE Plan Comparison

| Scenario | Strong Baseline Plan | Optimized Plan |
|---|---|---|
| Keyword Search (FTS) | `Limit -> Sort -> Bitmap Heap Scan -> Bitmap Index Scan (recal_search_vector_gin_idx)` | `Limit -> Sort -> Bitmap Heap Scan -> Bitmap Index Scan (jobs_open_search_vector_gin_idx)` |
| Location Filter | `Limit -> Index Scan (recal_status_created_idx)` | `Limit -> Index Scan (jobs_status_location_created_idx)` |
| Job-Type Filter | `Limit -> Index Scan (recal_status_created_idx)` | `Limit -> Index Scan (jobs_status_jobtype_created_idx)` |
| Experience Filter | `Limit -> Index Scan (recal_status_created_idx)` | `Limit -> Index Scan (jobs_status_experience_created_idx)` |
| Salary Range Filter | `Limit -> Index Scan (recal_status_created_idx)` | `Limit -> Index Scan (jobs_status_created_idx)` |
| Combined Filters + Sort + Pagination | `Limit -> Sort -> Bitmap Heap Scan -> Bitmap Index Scan (recal_status_location_idx)` | `Limit -> Sort -> Index Scan (jobs_combined_filters_idx)` |
