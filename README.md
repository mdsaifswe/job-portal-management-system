# Job Portal Management System

A production-oriented, modular monolithic REST API built with **Node.js**, **Express.js (ES Modules)**, **PostgreSQL**, **Prisma ORM**, **JWT**, and **RBAC** for **2 user roles** (`JOB_SEEKER` and `EMPLOYER`).

## 1. Core Features

### Job Seeker (`JOB_SEEKER`)
- Register and authenticate securely with JWT and bcrypt.
- Browse, search (PostgreSQL full-text search), filter, sort, and paginate available (`OPEN`, non-expired) jobs.
- View complete job details.
- Apply for open jobs (with database-level duplicate prevention).
- View submitted applications and full status history.
- Withdraw an application (preserved in DB with `WITHDRAWN` status; blocks re-application).

### Employer (`EMPLOYER`)
- Register and authenticate securely with JWT and bcrypt.
- Create, list (own only), update (own only), close (own only), and delete eligible (own, no applications) job postings.
- View applications submitted for owned jobs.
- Update application statuses through validated lifecycle transitions.

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js (v20+, ES Modules) |
| Framework | Express.js |
| Database | PostgreSQL 16 |
| ORM | Prisma ORM |
| Authentication | JWT (`jsonwebtoken`) + `bcrypt` |
| Validation | Zod |
| Security | Helmet, CORS, Express Rate Limit |
| Documentation | Swagger / OpenAPI 3.0 (`swagger-ui-express`) |
| Testing | Jest (native ESM) + Supertest |
| Local DB | Docker Compose |

## 3. Architecture & Folder Structure

Modular monolithic architecture separating HTTP transport, validation, business logic, and data access:

```text
├── docker/
│   └── init-databases.sql          # Creates test and benchmark databases
├── prisma/
│   ├── schema.prisma               # Relational schema, enums, constraints, indexes
│   ├── seed.js                     # Development seed data
│   └── migrations/
│       ├── 20261225000000_init/                    # Base tables + CHECK & UNIQUE constraints
│       └── 20261225000100_add_job_search_indexes/  # B-tree, composite, and GIN FTS indexes
├── scripts/
│   ├── verify-routes.js            # Express route-to-OpenAPI coverage verifier
│   ├── seed-benchmark.js           # Deterministic 10,000-job benchmark seed
│   ├── benchmark-common.js         # Shared EXPLAIN ANALYZE runner (5 warmup + 30 measured)
│   ├── benchmark-before.js         # Baseline measurement script
│   ├── benchmark-after.js          # Post-optimization measurement script
│   └── compare-benchmarks.js       # Computes improvement % and generates report
├── src/
│   ├── config/                     # env validation, Prisma singleton, constants
│   ├── docs/openapi.js             # OpenAPI 3.0 specification (100% endpoint coverage)
│   ├── middleware/                 # auth, RBAC, validate, errorHandler, rateLimiter, logger
│   ├── modules/
│   │   ├── auth/                   # repository, service, controller, routes
│   │   ├── jobs/                   # repository, service, controller, routes
│   │   ├── applications/           # repository, service, controller, routes
│   │   └── health/                 # /api/health route
│   ├── utils/                      # errors, jwt, logger, response helpers
│   ├── validators/                 # Strict Zod schemas (prevents mass assignment)
│   ├── app.js                      # Express app factory
│   └── server.js                   # Server bootstrap and graceful shutdown
├── tests/
│   ├── setupEnv.js                 # Jest test DB configuration
│   ├── helpers/testUtils.js        # DB reset and auth/job helpers
│   ├── auth.test.js                # Health, auth, JWT, and 2-role tests
│   ├── jobs.test.js                # Job CRUD, search, filter, sort, pagination, RBAC tests
│   └── applications.test.js        # Applications, duplicates, withdrawal, status transitions
├── docker-compose.yml
├── jest.config.js
└── .env.example
```

## 4. Database Design

```mermaid
erDiagram
    USERS ||--o{ JOBS : posts
    USERS ||--o{ APPLICATIONS : submits
    JOBS ||--o{ APPLICATIONS : receives
    APPLICATIONS ||--o{ APPLICATION_STATUS_HISTORY : tracks
    USERS ||--o{ APPLICATION_STATUS_HISTORY : changes

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string full_name
        enum role "JOB_SEEKER | EMPLOYER"
        string company_name
        timestamp created_at
        timestamp updated_at
    }

    JOBS {
        uuid id PK
        uuid employer_id FK
        string title
        text description
        string location
        enum job_type
        enum experience_level
        int min_salary "CHECK >= 0"
        int max_salary "CHECK >= min_salary"
        enum status "DRAFT | OPEN | CLOSED"
        timestamp application_deadline
        timestamp created_at
        timestamp updated_at
    }

    APPLICATIONS {
        uuid id PK
        uuid job_id FK "UNIQUE(job_id, applicant_id)"
        uuid applicant_id FK "UNIQUE(job_id, applicant_id)"
        text cover_letter
        enum status
        timestamp created_at
        timestamp updated_at
    }

    APPLICATION_STATUS_HISTORY {
        uuid id PK
        uuid application_id FK
        uuid changed_by_id FK
        enum from_status
        enum to_status
        string note
        timestamp created_at
    }
```

### Important Database Constraints & Transactions
- **Duplicate Application Prevention:** `UNIQUE (job_id, applicant_id)` on `applications`. Service catches Prisma `P2002` and returns `409 Conflict`. Withdrawn records stay in the table, so re-applying is blocked at the database level even under concurrent requests.
- **Salary Integrity:** PostgreSQL `CHECK (min_salary >= 0 AND max_salary >= min_salary)` plus Zod validation.
- **Deletion Protection:** `onDelete: Restrict` on `applications.job_id`. Jobs with existing applications cannot be deleted (`409 Conflict`)—employers should close them instead.
- **Transactions:** Used in `createApplicationWithHistory` and `transitionApplicationStatus` (including withdrawal) so the application state and `application_status_history` audit record always succeed or roll back atomically.

## 5. Authentication & Role-Permission Matrix

Exactly **2 roles** are supported: `JOB_SEEKER` and `EMPLOYER`. Resource ownership is verified separately inside the service layer after role authorization.

| Operation | JOB_SEEKER | EMPLOYER | Ownership Rule |
|---|---|---|---|
| Browse / search jobs | Allowed | Allowed | Public (`OPEN`, non-expired only) |
| View job details | Allowed | Allowed | Non-draft jobs |
| Apply for jobs | Allowed | Forbidden | Own application |
| View own applications | Allowed | Forbidden | `application.applicantId === req.user.id` |
| Withdraw own application | Allowed | Forbidden | `application.applicantId === req.user.id` |
| Create jobs | Forbidden | Allowed | Assigned `req.user.id` as `employerId` |
| View own jobs | Forbidden | Allowed | `job.employerId === req.user.id` |
| Update own jobs | Forbidden | Allowed | `job.employerId === req.user.id` |
| Delete eligible own jobs | Forbidden | Allowed | Owner + zero applications |
| Close own jobs | Forbidden | Allowed | `job.employerId === req.user.id` |
| View applicants | Forbidden | Allowed | `application.job.employerId === req.user.id` |
| Update application status | Forbidden | Allowed | Owner + valid transition |

## 6. Implemented REST API Endpoints (16 Total)

| # | Method | Path | Purpose | Auth / Role | Swagger |
|---:|---|---|---|---|---|
| 1 | `POST` | `/api/auth/register` | Register user (`JOB_SEEKER` or `EMPLOYER`) | Public | Yes |
| 2 | `POST` | `/api/auth/login` | Login and receive JWT | Public | Yes |
| 3 | `GET` | `/api/jobs` | List, search, filter, sort & paginate available jobs | Public | Yes |
| 4 | `GET` | `/api/jobs/:jobId` | Retrieve job details | Public | Yes |
| 5 | `POST` | `/api/jobs` | Create job posting | `EMPLOYER` | Yes |
| 6 | `GET` | `/api/employer/jobs` | List authenticated employer's jobs | `EMPLOYER` | Yes |
| 7 | `PATCH` | `/api/jobs/:jobId` | Update owned job | `EMPLOYER` (owner) | Yes |
| 8 | `DELETE` | `/api/jobs/:jobId` | Delete eligible owned job (no apps) | `EMPLOYER` (owner) | Yes |
| 9 | `PATCH` | `/api/jobs/:jobId/close` | Close owned job | `EMPLOYER` (owner) | Yes |
| 10 | `POST` | `/api/jobs/:jobId/applications` | Apply for a job | `JOB_SEEKER` | Yes |
| 11 | `GET` | `/api/applications/me` | List own applications | `JOB_SEEKER` | Yes |
| 12 | `GET` | `/api/applications/:applicationId` | View own application & history | `JOB_SEEKER` (owner) | Yes |
| 13 | `PATCH` | `/api/applications/:applicationId/withdraw` | Withdraw own application | `JOB_SEEKER` (owner) | Yes |
| 14 | `GET` | `/api/employer/applications` | View applications for owned jobs | `EMPLOYER` (owner) | Yes |
| 15 | `PATCH` | `/api/employer/applications/:applicationId/status` | Update application status | `EMPLOYER` (owner) | Yes |
| 16 | `GET` | `/api/health` | Health check (incl. DB status) | Public | Yes |

Interactive Swagger UI is served at `http://localhost:3000/api-docs` (raw JSON at `/api-docs.json`).

## 7. Setup, Migrations, Seeding & Running

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env with a strong JWT_SECRET

# 3. Start PostgreSQL (creates dev, test, and benchmark DBs)
docker compose up -d

# 4. Generate Prisma client & apply migrations
npm run prisma:generate
npm run prisma:migrate:deploy

# 5. Seed development data (optional)
npm run prisma:seed

# 6. Verify 100% route-to-OpenAPI coverage
npm run verify:routes

# 7. Start the server
npm run dev
```

## 8. Running Integration Tests

```bash
# Ensure jobportal_test database is migrated
DATABASE_URL="postgresql://postgres:postgrespassword@localhost:5432/jobportal_test?schema=public" npm run prisma:migrate:deploy

# Run Jest + Supertest integration suite
npm test
```

## 9. Reproducible Performance Benchmarking (10,000 Jobs)

To reproduce the exact before-and-after benchmark on `jobportal_bench`:

```bash
# 1. Reset benchmark DB with ONLY the baseline migration (no search indexes)
DATABASE_URL="postgresql://postgres:postgrespassword@localhost:5432/jobportal_bench?schema=public" npx prisma migrate reset --force --skip-seed
# Apply only the init migration:
#   psql "$BENCHMARK_DATABASE_URL" -f prisma/migrations/20261225000000_init/migration.sql

# 2. Seed deterministic 10,000 jobs (100 employers, 1,000 seekers, 10,000 jobs)
npm run benchmark:seed

# 3. Capture baseline metrics (5 warmup + 30 measured runs per scenario via EXPLAIN ANALYZE)
npm run benchmark:before

# 4. Apply the optimization index migration
psql "$BENCHMARK_DATABASE_URL" -f prisma/migrations/20261225000100_add_job_search_indexes/migration.sql

# 5. Capture optimized metrics on the exact same dataset and queries
npm run benchmark:after

# 6. Generate comparison report
npm run benchmark:compare
```

Results are saved to:
- `benchmarks/baseline-results.json`
- `benchmarks/optimized-results.json`
- `benchmarks/performance-report.md`

### Verified Benchmark Results (PostgreSQL 18.4, 10,000 Jobs, 30 Runs/Scenario)

| Scenario | Baseline Mean (ms) | Optimized Mean (ms) | Improvement (%) |
|---|---:|---:|---:|
| Keyword Search (FTS) | 171.8509 | 0.1962 | **99.89%** |
| Location Filter | 1.5254 | 0.0310 | **97.97%** |
| Job-Type Filter | 1.6086 | 0.0400 | **97.51%** |
| Experience Filter | 1.9990 | 0.0432 | **97.84%** |
| Salary Range Filter | 2.5021 | 2.6786 | -7.05% (Seq Scan chosen by planner) |
| Combined Filters + Sort + Pagination | 2.1026 | 0.0378 | **98.20%** |

- **Overall improvement (arithmetic mean of scenario-level improvements):** **80.73%** (target `>= 35%` **ACHIEVED** vs. unindexed baseline)
- **Test suite:** `3/3` suites passed, `21/21` integration tests passed (`4.408s`).

### Fair-Baseline Benchmark Audit (10,000 Jobs, 10 vs. 10 Indexes)

After auditing the original unindexed baseline, a follow-up benchmark (`scripts/benchmark-experiment.js`) compared the tuned production indexes (including `(status, created_at DESC)` and removing the redundant non-partial GIN index) against a **fair baseline** of 8 single-column B-tree indexes + 1 non-partial GIN FTS index (same 10,000 rows, 5 warm-up + 30 measured `EXPLAIN (ANALYZE, FORMAT JSON)` runs/scenario):

| Scenario | Weight | Fair Baseline Mean (ms) | Tuned Mean (ms) | Improvement (%) |
|---|---:|---:|---:|---:|
| Keyword Search (FTS) | 30% | 0.3759 | 0.1902 | **49.40%** |
| Location Filter | 20% | 0.1647 | 0.0371 | **77.47%** |
| Job-Type Filter | 15% | 0.1154 | 0.0300 | **74.00%** |
| Experience Filter | 10% | 0.1022 | 0.0435 | **57.44%** |
| Salary Range Filter | 10% | 0.0692 | 0.0292 | **57.80%** |
| Combined Filters + Sort + Pagination | 15% | 0.2875 | 0.0724 | **74.82%** |

- **Arithmetic mean of scenario-level improvements:** **65.16%**
- **Aggregate total execution time improvement:** `1.1149 ms → 0.4024 ms` (**63.91%**)
- **Weighted workload improvement:** `0.2233 ms → 0.0871 ms` (**60.99%**)
- Artifacts: `benchmarks/experiment-status-created-results.json`, `benchmarks/experiment-status-created-report.md` (plus `benchmarks/fair-benchmark-results.json` documenting the pre-fix regression).

### Key Design Decisions
- **Why preserve withdrawn applications?** Deleting a withdrawn row would erase audit history and allow re-application spam. Retaining the row with `status = 'WITHDRAWN'` leverages the `UNIQUE (job_id, applicant_id)` constraint cleanly.
- **Why modular monolith?** Easy to reason about, deploy, and test without premature microservice overhead.
- **Why PostgreSQL full-text search + partial GIN index instead of Elasticsearch?** Avoids external search infrastructure while accelerating keyword queries over `OPEN` jobs natively inside PostgreSQL.
