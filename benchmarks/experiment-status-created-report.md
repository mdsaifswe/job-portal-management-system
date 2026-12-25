# Isolated Experiment: Fair Baseline vs. Tuned Composite + Partial GIN

- **Dataset:** Identical 10,000 rows cloned inside `jobportal_bench`
- **PostgreSQL:** `PostgreSQL 18.4 on x86_64-windows, compiled by msvc-19.44.35227, 64-bit`
- **Runs:** 5 warm-up + 30 measured `EXPLAIN (ANALYZE, FORMAT JSON)` runs per scenario
- **Fair Baseline (10 indexes):** PK + 8 single-column B-tree indexes + non-partial GIN FTS
- **Tuned Optimized (10 indexes):** Existing composite B-tree indexes + added `(status, created_at DESC)` + partial GIN FTS (dropped redundant non-partial GIN)

| Scenario | Weight | Fair Baseline Mean (ms) | Tuned Mean (ms) | Abs. Change (ms) | Improvement (%) | Base Med / P95 | Tuned Med / P95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Keyword Search (FTS) | 30% | 0.3759 | 0.1902 | 0.1857 | 49.40% | 0.2565 / 0.6020 | 0.1640 / 0.3240 |
| Location Filter | 20% | 0.1647 | 0.0371 | 0.1276 | 77.47% | 0.1515 / 0.2990 | 0.0335 / 0.0760 |
| Job-Type Filter | 15% | 0.1154 | 0.0300 | 0.0854 | 74.00% | 0.1010 / 0.1640 | 0.0255 / 0.0550 |
| Experience Filter | 10% | 0.1022 | 0.0435 | 0.0587 | 57.44% | 0.0985 / 0.1450 | 0.0230 / 0.0860 |
| Salary Range Filter | 10% | 0.0692 | 0.0292 | 0.0400 | 57.80% | 0.0570 / 0.0990 | 0.0260 / 0.0410 |
| Combined Filters + Sort + Pagination | 15% | 0.2875 | 0.0724 | 0.2151 | 74.82% | 0.2605 / 0.3470 | 0.0380 / 0.1050 |

## Aggregate Summary

- **Arithmetic mean of scenario-level improvements:** **65.16%**
- **Aggregate total execution time improvement:** 1.1149 ms → 0.4024 ms (**63.91%**)
- **Weighted workload improvement:** 0.2233 ms → 0.0871 ms (**60.99%**)

## Plan Comparison

| Scenario | Fair Baseline Plan | Tuned Plan |
|---|---|---|
| Keyword Search (FTS) | `Limit -> Sort -> Bitmap Heap Scan -> Bitmap Index Scan (exp_base_search_vector_gin_idx)` | `Limit -> Sort -> Bitmap Heap Scan -> Bitmap Index Scan (exp_opt_open_search_vector_gin_idx)` |
| Location Filter | `Limit -> Index Scan (exp_base_created_at_idx)` | `Limit -> Index Scan (exp_opt_status_location_created_idx)` |
| Job-Type Filter | `Limit -> Index Scan (exp_base_created_at_idx)` | `Limit -> Index Scan (exp_opt_status_jobtype_created_idx)` |
| Experience Filter | `Limit -> Index Scan (exp_base_created_at_idx)` | `Limit -> Index Scan (exp_opt_status_experience_created_idx)` |
| Salary Range Filter | `Limit -> Index Scan (exp_base_created_at_idx)` | `Limit -> Index Scan (exp_opt_status_created_idx)` |
| Combined Filters + Sort + Pagination | `Limit -> Sort -> Bitmap Heap Scan -> BitmapAnd -> Bitmap Index Scan (exp_base_location_idx) -> Bitmap Index Scan (exp_base_job_type_idx) -> Bitmap Index Scan (exp_base_experience_level_idx)` | `Limit -> Sort -> Index Scan (exp_opt_combined_filters_idx)` |
