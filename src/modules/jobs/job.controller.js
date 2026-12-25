import { asyncHandler } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import {
  closeEmployerJob,
  createJob,
  deleteEmployerJob,
  getJobDetails,
  listEmployerJobs,
  listPublicJobs,
  updateEmployerJob
} from './job.service.js';

export const getJobs = asyncHandler(async (req, res) => {
  const { items, meta } = await listPublicJobs(req.validatedQuery);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Jobs retrieved successfully.',
    data: items,
    meta
  });
});

export const getJobById = asyncHandler(async (req, res) => {
  const job = await getJobDetails(req.validatedParams.jobId);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Job retrieved successfully.',
    data: job
  });
});

export const postJob = asyncHandler(async (req, res) => {
  const job = await createJob(req.user.id, req.validatedBody);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Job created successfully.',
    data: job
  });
});

export const getEmployerJobs = asyncHandler(async (req, res) => {
  const { items, meta } = await listEmployerJobs(req.user.id, req.validatedQuery);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Employer jobs retrieved successfully.',
    data: items,
    meta
  });
});

export const patchJob = asyncHandler(async (req, res) => {
  const job = await updateEmployerJob(req.user.id, req.validatedParams.jobId, req.validatedBody);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Job updated successfully.',
    data: job
  });
});

export const removeJob = asyncHandler(async (req, res) => {
  await deleteEmployerJob(req.user.id, req.validatedParams.jobId);
  return res.status(204).send();
});

export const closeJob = asyncHandler(async (req, res) => {
  const job = await closeEmployerJob(req.user.id, req.validatedParams.jobId);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Job closed successfully.',
    data: job
  });
});
