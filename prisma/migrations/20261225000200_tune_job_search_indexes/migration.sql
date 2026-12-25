-- Add composite (status, created_at DESC) index so low-selectivity queries
-- (such as overlapping salary ranges) can walk OPEN jobs newest-first and stop at LIMIT
CREATE INDEX "jobs_status_created_idx" ON "jobs"("status", "created_at" DESC);

-- Remove redundant non-partial GIN full-text index; public search uses the partial
-- GIN index jobs_open_search_vector_gin_idx (WHERE status = 'OPEN')
DROP INDEX IF EXISTS "jobs_search_vector_gin_idx";
