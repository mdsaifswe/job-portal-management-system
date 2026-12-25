export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Job Portal Management System API',
    version: '1.0.0',
    description:
      'REST API for job posting, PostgreSQL-indexed search/filtering/pagination, JWT authentication, RBAC for 2 roles (JOB_SEEKER, EMPLOYER), and application lifecycle management.'
  },
  servers: [
    {
      url: '/',
      description: 'Current server'
    }
  ],
  tags: [
    { name: 'System', description: 'Service health monitoring' },
    { name: 'Authentication', description: 'User registration and JWT login' },
    { name: 'Public Jobs', description: 'Browse, search, filter, sort, and view jobs' },
    { name: 'Employer Jobs', description: 'Manage owned job postings (EMPLOYER)' },
    { name: 'Job Seeker Applications', description: 'Apply, view, and withdraw applications (JOB_SEEKER)' },
    { name: 'Employer Applications', description: 'Review applicants and update statuses (EMPLOYER)' }
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT'
      }
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string', example: 'Validation failed.' },
              details: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    location: { type: 'string' },
                    field: { type: 'string' },
                    message: { type: 'string' }
                  }
                }
              }
            }
          }
        }
      },
      PaginationMeta: {
        type: 'object',
        properties: {
          page: { type: 'integer', example: 1 },
          limit: { type: 'integer', example: 10 },
          total: { type: 'integer', example: 42 },
          totalPages: { type: 'integer', example: 5 },
          hasNextPage: { type: 'boolean', example: true },
          hasPreviousPage: { type: 'boolean', example: false }
        }
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', format: 'email' },
          fullName: { type: 'string' },
          role: { type: 'string', enum: ['JOB_SEEKER', 'EMPLOYER'] },
          companyName: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' }
        }
      },
      Job: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          title: { type: 'string' },
          description: { type: 'string' },
          location: { type: 'string' },
          jobType: { type: 'string', enum: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'REMOTE'] },
          experienceLevel: { type: 'string', enum: ['ENTRY', 'MID', 'SENIOR', 'LEAD'] },
          minSalary: { type: 'integer', example: 600000 },
          maxSalary: { type: 'integer', example: 1200000 },
          status: { type: 'string', enum: ['DRAFT', 'OPEN', 'CLOSED'] },
          applicationDeadline: { type: 'string', format: 'date-time', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
          employer: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              fullName: { type: 'string' },
              companyName: { type: 'string', nullable: true }
            }
          }
        }
      },
      CreateJobRequest: {
        type: 'object',
        required: ['title', 'description', 'location', 'jobType', 'experienceLevel', 'minSalary', 'maxSalary'],
        properties: {
          title: { type: 'string', minLength: 3, maxLength: 150, example: 'Backend Node.js Developer' },
          description: { type: 'string', minLength: 10, maxLength: 5000 },
          location: { type: 'string', example: 'Bengaluru' },
          jobType: { type: 'string', enum: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'REMOTE'] },
          experienceLevel: { type: 'string', enum: ['ENTRY', 'MID', 'SENIOR', 'LEAD'] },
          minSalary: { type: 'integer', minimum: 0, example: 600000 },
          maxSalary: { type: 'integer', minimum: 0, example: 1200000 },
          status: { type: 'string', enum: ['DRAFT', 'OPEN'], default: 'OPEN' },
          applicationDeadline: { type: 'string', format: 'date-time', nullable: true }
        }
      },
      UpdateJobRequest: {
        type: 'object',
        properties: {
          title: { type: 'string', minLength: 3, maxLength: 150 },
          description: { type: 'string', minLength: 10, maxLength: 5000 },
          location: { type: 'string' },
          jobType: { type: 'string', enum: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'REMOTE'] },
          experienceLevel: { type: 'string', enum: ['ENTRY', 'MID', 'SENIOR', 'LEAD'] },
          minSalary: { type: 'integer', minimum: 0 },
          maxSalary: { type: 'integer', minimum: 0 },
          status: { type: 'string', enum: ['DRAFT', 'OPEN', 'CLOSED'] },
          applicationDeadline: { type: 'string', format: 'date-time', nullable: true }
        }
      },
      Application: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          jobId: { type: 'string', format: 'uuid' },
          applicantId: { type: 'string', format: 'uuid' },
          coverLetter: { type: 'string', nullable: true },
          status: {
            type: 'string',
            enum: ['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'REJECTED', 'ACCEPTED', 'WITHDRAWN']
          },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' }
        }
      }
    }
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        description: 'Verifies server health and PostgreSQL database connectivity.',
        responses: {
          200: { description: 'Service is healthy' },
          503: { description: 'Database unavailable' }
        }
      }
    },
    '/api/auth/register': {
      post: {
        tags: ['Authentication'],
        summary: 'Register a user',
        description: 'Creates a JOB_SEEKER or EMPLOYER account and returns a signed JWT.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password', 'fullName', 'role'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string', minLength: 8 },
                  fullName: { type: 'string', minLength: 2 },
                  role: { type: 'string', enum: ['JOB_SEEKER', 'EMPLOYER'] },
                  companyName: { type: 'string', description: 'Required when role is EMPLOYER' }
                }
              }
            }
          }
        },
        responses: {
          201: { description: 'User registered successfully' },
          409: { description: 'Email already exists' },
          422: { description: 'Validation error' },
          429: { description: 'Rate limit exceeded' }
        }
      }
    },
    '/api/auth/login': {
      post: {
        tags: ['Authentication'],
        summary: 'Authenticate a user',
        description: 'Validates credentials and returns a JWT access token.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string' }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Login successful' },
          401: { description: 'Invalid credentials' },
          422: { description: 'Validation error' },
          429: { description: 'Rate limit exceeded' }
        }
      }
    },
    '/api/jobs': {
      get: {
        tags: ['Public Jobs'],
        summary: 'List, search, filter, sort, and paginate available jobs',
        description: 'Returns only OPEN, non-expired jobs. Keyword search uses PostgreSQL full-text search.',
        parameters: [
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Keyword search across title and description' },
          { name: 'location', in: 'query', schema: { type: 'string' } },
          { name: 'jobType', in: 'query', schema: { type: 'string', enum: ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'REMOTE'] } },
          { name: 'experienceLevel', in: 'query', schema: { type: 'string', enum: ['ENTRY', 'MID', 'SENIOR', 'LEAD'] } },
          { name: 'minSalary', in: 'query', schema: { type: 'integer', minimum: 0 } },
          { name: 'maxSalary', in: 'query', schema: { type: 'integer', minimum: 0 } },
          { name: 'sortBy', in: 'query', schema: { type: 'string', enum: ['createdAt', 'minSalary', 'maxSalary', 'title'], default: 'createdAt' } },
          { name: 'sortOrder', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 10 } }
        ],
        responses: {
          200: { description: 'Paginated list of available jobs' },
          422: { description: 'Invalid query parameters' }
        }
      },
      post: {
        tags: ['Employer Jobs'],
        summary: 'Create a job posting',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateJobRequest' }
            }
          }
        },
        responses: {
          201: { description: 'Job created successfully' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden (EMPLOYER role required)' },
          422: { description: 'Validation error' }
        }
      }
    },
    '/api/jobs/{jobId}': {
      get: {
        tags: ['Public Jobs'],
        summary: 'Retrieve job details',
        parameters: [
          { name: 'jobId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
        ],
        responses: {
          200: { description: 'Job details returned' },
          404: { description: 'Job not found' },
          422: { description: 'Invalid UUID' }
        }
      },
      patch: {
        tags: ['Employer Jobs'],
        summary: 'Update an owned job posting',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'jobId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateJobRequest' }
            }
          }
        },
        responses: {
          200: { description: 'Job updated successfully' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden (not owner or not EMPLOYER)' },
          404: { description: 'Job not found' },
          422: { description: 'Validation error' }
        }
      },
      delete: {
        tags: ['Employer Jobs'],
        summary: 'Delete an eligible owned job posting',
        description: 'Deletes a job only if it has no existing applications; otherwise returns 409 Conflict.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'jobId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
        ],
        responses: {
          204: { description: 'Job deleted successfully' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden (not owner or not EMPLOYER)' },
          404: { description: 'Job not found' },
          409: { description: 'Job has existing applications and cannot be deleted' }
        }
      }
    },
    '/api/jobs/{jobId}/close': {
      patch: {
        tags: ['Employer Jobs'],
        summary: 'Close an owned job posting',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'jobId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
        ],
        responses: {
          200: { description: 'Job closed successfully' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden (not owner or not EMPLOYER)' },
          404: { description: 'Job not found' },
          409: { description: 'Job is already closed' }
        }
      }
    },
    '/api/employer/jobs': {
      get: {
        tags: ['Employer Jobs'],
        summary: 'List authenticated employer jobs',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['DRAFT', 'OPEN', 'CLOSED'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 10 } }
        ],
        responses: {
          200: { description: 'Paginated list of employer jobs' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden (EMPLOYER role required)' }
        }
      }
    },
    '/api/jobs/{jobId}/applications': {
      post: {
        tags: ['Job Seeker Applications'],
        summary: 'Apply for a job',
        description: 'Creates an application and initial status history inside a transaction. Enforces database-level duplicate prevention.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'jobId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  coverLetter: { type: 'string', maxLength: 3000 }
                }
              }
            }
          }
        },
        responses: {
          201: { description: 'Application submitted successfully' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden (JOB_SEEKER role required)' },
          404: { description: 'Job not found' },
          409: { description: 'Duplicate application, closed job, or expired job' },
          422: { description: 'Validation error' }
        }
      }
    },
    '/api/applications/me': {
      get: {
        tags: ['Job Seeker Applications'],
        summary: 'List own applications',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'REJECTED', 'ACCEPTED', 'WITHDRAWN'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 10 } }
        ],
        responses: {
          200: { description: 'Paginated list of own applications' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden (JOB_SEEKER role required)' }
        }
      }
    },
    '/api/applications/{applicationId}': {
      get: {
        tags: ['Job Seeker Applications'],
        summary: 'Retrieve own application details',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'applicationId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
        ],
        responses: {
          200: { description: 'Application details with status history' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden (not owner or not JOB_SEEKER)' },
          404: { description: 'Application not found' }
        }
      }
    },
    '/api/applications/{applicationId}/withdraw': {
      patch: {
        tags: ['Job Seeker Applications'],
        summary: 'Withdraw own application',
        description: 'Sets status to WITHDRAWN inside a transaction while preserving the record to prevent re-application.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'applicationId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
        ],
        responses: {
          200: { description: 'Application withdrawn successfully' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden (not owner or not JOB_SEEKER)' },
          404: { description: 'Application not found' },
          409: { description: 'Already withdrawn or finalized' }
        }
      }
    },
    '/api/employer/applications': {
      get: {
        tags: ['Employer Applications'],
        summary: 'View applications for owned jobs',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'jobId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'REJECTED', 'ACCEPTED', 'WITHDRAWN'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 10 } }
        ],
        responses: {
          200: { description: 'Paginated list of applications for employer jobs' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden (EMPLOYER role required)' }
        }
      }
    },
    '/api/employer/applications/{applicationId}/status': {
      patch: {
        tags: ['Employer Applications'],
        summary: 'Update an application status',
        description: 'Validates status transition rules and writes status history inside a transaction.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'applicationId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: {
                  status: {
                    type: 'string',
                    enum: ['UNDER_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'REJECTED', 'ACCEPTED']
                  },
                  note: { type: 'string', maxLength: 500 }
                }
              }
            }
          }
        },
        responses: {
          200: { description: 'Application status updated successfully' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden (not owner or not EMPLOYER)' },
          404: { description: 'Application not found' },
          409: { description: 'Invalid status transition' },
          422: { description: 'Validation error' }
        }
      }
    }
  }
};
