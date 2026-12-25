-- Performance optimization indexes matching actual query patterns

-- Employer job management listing
CREATE INDEX "jobs_employer_created_idx" ON "jobs"("employer_id", "created_at" DESC);

-- Public available job listing (status + deadline + newest first)
CREATE INDEX "jobs_status_deadline_created_idx" ON "jobs"("status", "application_deadline", "created_at" DESC);

-- Single-filter public search patterns
CREATE INDEX "jobs_status_location_created_idx" ON "jobs"("status", "location", "created_at" DESC);
CREATE INDEX "jobs_status_jobtype_created_idx" ON "jobs"("status", "job_type", "created_at" DESC);
CREATE INDEX "jobs_status_experience_created_idx" ON "jobs"("status", "experience_level", "created_at" DESC);
CREATE INDEX "jobs_status_salary_idx" ON "jobs"("status", "min_salary", "max_salary");

-- Combined filter query pattern (location + job_type + experience_level + salary + sort)
CREATE INDEX "jobs_combined_filters_idx" ON "jobs"("status", "location", "job_type", "experience_level", "min_salary", "max_salary", "created_at" DESC);

-- Partial index for active OPEN jobs to minimize index size during public search
CREATE INDEX "jobs_open_search_vector_gin_idx"
  ON "jobs" USING GIN (to_tsvector('english', coalesce("title", '') || ' ' || coalesce("description", '')))
  WHERE "status" = 'OPEN';

-- Full-text GIN index for general keyword searches
CREATE INDEX "jobs_search_vector_gin_idx"
  ON "jobs" USING GIN (to_tsvector('english', coalesce("title", '') || ' ' || coalesce("description", '')));

-- Application lookup and history indexes
CREATE INDEX "applications_applicant_created_idx" ON "applications"("applicant_id", "created_at" DESC);
CREATE INDEX "applications_job_status_created_idx" ON "applications"("job_id", "status", "created_at" DESC);
CREATE INDEX "app_status_history_app_created_idx" ON "application_status_history"("application_id", "created_at" DESC);
