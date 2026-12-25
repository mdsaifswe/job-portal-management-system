import { z } from 'zod';
import { APPLICATION_STATUSES } from '../config/constants.js';

const uuidSchema = z.string().uuid('Invalid UUID identifier.');

export const applicationIdParamSchema = z
  .object({
    applicationId: uuidSchema
  })
  .strict();

export const applyForJobSchema = z
  .object({
    coverLetter: z.string().trim().max(3000, 'Cover letter must not exceed 3000 characters.').optional()
  })
  .strict();

export const updateApplicationStatusSchema = z
  .object({
    status: z.enum([
      APPLICATION_STATUSES.UNDER_REVIEW,
      APPLICATION_STATUSES.SHORTLISTED,
      APPLICATION_STATUSES.INTERVIEW,
      APPLICATION_STATUSES.REJECTED,
      APPLICATION_STATUSES.ACCEPTED
    ]),
    note: z.string().trim().max(500).optional()
  })
  .strict();

export const listApplicationsQuerySchema = z.object({
  status: z.enum(Object.values(APPLICATION_STATUSES)).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10)
});

export const listEmployerApplicationsQuerySchema = z.object({
  jobId: uuidSchema.optional(),
  status: z.enum(Object.values(APPLICATION_STATUSES)).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10)
});
