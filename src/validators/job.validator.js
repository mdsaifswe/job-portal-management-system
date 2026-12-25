import { z } from 'zod';
import { EXPERIENCE_LEVELS, JOB_STATUSES, JOB_TYPES } from '../config/constants.js';

const uuidSchema = z.string().uuid('Invalid UUID identifier.');

export const jobIdParamSchema = z
  .object({
    jobId: uuidSchema
  })
  .strict();

export const createJobSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(150),
    description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(5000),
    location: z.string().trim().min(2, 'Location is required.').max(120),
    jobType: z.enum(JOB_TYPES),
    experienceLevel: z.enum(EXPERIENCE_LEVELS),
    minSalary: z.number().int().min(0, 'Minimum salary must be non-negative.'),
    maxSalary: z.number().int().min(0, 'Maximum salary must be non-negative.'),
    status: z.enum([JOB_STATUSES.DRAFT, JOB_STATUSES.OPEN]).optional().default(JOB_STATUSES.OPEN),
    applicationDeadline: z
      .string()
      .datetime({ message: 'Application deadline must be a valid ISO-8601 datetime.' })
      .optional()
      .nullable()
  })
  .strict()
  .refine((data) => data.maxSalary >= data.minSalary, {
    message: 'Maximum salary must be greater than or equal to minimum salary.',
    path: ['maxSalary']
  });

export const updateJobSchema = z
  .object({
    title: z.string().trim().min(3).max(150).optional(),
    description: z.string().trim().min(10).max(5000).optional(),
    location: z.string().trim().min(2).max(120).optional(),
    jobType: z.enum(JOB_TYPES).optional(),
    experienceLevel: z.enum(EXPERIENCE_LEVELS).optional(),
    minSalary: z.number().int().min(0).optional(),
    maxSalary: z.number().int().min(0).optional(),
    status: z.enum([JOB_STATUSES.DRAFT, JOB_STATUSES.OPEN, JOB_STATUSES.CLOSED]).optional(),
    applicationDeadline: z
      .string()
      .datetime({ message: 'Application deadline must be a valid ISO-8601 datetime.' })
      .optional()
      .nullable()
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update the job.'
  })
  .refine(
    (data) => {
      if (data.minSalary !== undefined && data.maxSalary !== undefined) {
        return data.maxSalary >= data.minSalary;
      }
      return true;
    },
    {
      message: 'Maximum salary must be greater than or equal to minimum salary.',
      path: ['maxSalary']
    }
  );

export const listJobsQuerySchema = z
  .object({
    search: z.string().trim().min(1).max(120).optional(),
    location: z.string().trim().min(1).max(120).optional(),
    jobType: z.enum(JOB_TYPES).optional(),
    experienceLevel: z.enum(EXPERIENCE_LEVELS).optional(),
    minSalary: z.coerce.number().int().min(0).optional(),
    maxSalary: z.coerce.number().int().min(0).optional(),
    sortBy: z.enum(['createdAt', 'minSalary', 'maxSalary', 'title']).optional().default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(50).optional().default(10)
  })
  .refine(
    (data) => {
      if (data.minSalary !== undefined && data.maxSalary !== undefined) {
        return data.maxSalary >= data.minSalary;
      }
      return true;
    },
    {
      message: 'maxSalary must be greater than or equal to minSalary.',
      path: ['maxSalary']
    }
  );

export const listEmployerJobsQuerySchema = z.object({
  status: z.enum([JOB_STATUSES.DRAFT, JOB_STATUSES.OPEN, JOB_STATUSES.CLOSED]).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10)
});
