import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  applicationIdParamSchema,
  applyForJobSchema,
  listApplicationsQuerySchema,
  listEmployerApplicationsQuerySchema,
  updateApplicationStatusSchema
} from '../../validators/application.validator.js';
import { jobIdParamSchema } from '../../validators/job.validator.js';
import {
  createApplication,
  getApplicationById,
  getEmployerApplications,
  getMyApplications,
  patchApplicationStatus,
  withdrawApplication
} from './application.controller.js';

export const applicationRouter = Router();

applicationRouter.get(
  '/me',
  authenticate,
  authorize(ROLES.JOB_SEEKER),
  validate({ query: listApplicationsQuerySchema }),
  getMyApplications
);

applicationRouter.get(
  '/:applicationId',
  authenticate,
  authorize(ROLES.JOB_SEEKER),
  validate({ params: applicationIdParamSchema }),
  getApplicationById
);

applicationRouter.patch(
  '/:applicationId/withdraw',
  authenticate,
  authorize(ROLES.JOB_SEEKER),
  validate({ params: applicationIdParamSchema }),
  withdrawApplication
);

export const jobApplicationRouter = Router();

jobApplicationRouter.post(
  '/:jobId/applications',
  authenticate,
  authorize(ROLES.JOB_SEEKER),
  validate({ params: jobIdParamSchema, body: applyForJobSchema }),
  createApplication
);

export const employerApplicationRouter = Router();

employerApplicationRouter.get(
  '/',
  authenticate,
  authorize(ROLES.EMPLOYER),
  validate({ query: listEmployerApplicationsQuerySchema }),
  getEmployerApplications
);

employerApplicationRouter.patch(
  '/:applicationId/status',
  authenticate,
  authorize(ROLES.EMPLOYER),
  validate({ params: applicationIdParamSchema, body: updateApplicationStatusSchema }),
  patchApplicationStatus
);
