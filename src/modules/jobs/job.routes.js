import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate, authorize } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  createJobSchema,
  jobIdParamSchema,
  listEmployerJobsQuerySchema,
  listJobsQuerySchema,
  updateJobSchema
} from '../../validators/job.validator.js';
import {
  closeJob,
  getEmployerJobs,
  getJobById,
  getJobs,
  patchJob,
  postJob,
  removeJob
} from './job.controller.js';

export const jobRouter = Router();

jobRouter.get('/', validate({ query: listJobsQuerySchema }), getJobs);
jobRouter.get('/:jobId', validate({ params: jobIdParamSchema }), getJobById);
jobRouter.post(
  '/',
  authenticate,
  authorize(ROLES.EMPLOYER),
  validate({ body: createJobSchema }),
  postJob
);
jobRouter.patch(
  '/:jobId',
  authenticate,
  authorize(ROLES.EMPLOYER),
  validate({ params: jobIdParamSchema, body: updateJobSchema }),
  patchJob
);
jobRouter.delete(
  '/:jobId',
  authenticate,
  authorize(ROLES.EMPLOYER),
  validate({ params: jobIdParamSchema }),
  removeJob
);
jobRouter.patch(
  '/:jobId/close',
  authenticate,
  authorize(ROLES.EMPLOYER),
  validate({ params: jobIdParamSchema }),
  closeJob
);

export const employerJobRouter = Router();

employerJobRouter.get(
  '/',
  authenticate,
  authorize(ROLES.EMPLOYER),
  validate({ query: listEmployerJobsQuerySchema }),
  getEmployerJobs
);
