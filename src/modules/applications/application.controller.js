import { asyncHandler } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import {
  applyForJob,
  getMyApplicationById,
  listEmployerApplications,
  listMyApplications,
  updateApplicationStatus,
  withdrawMyApplication
} from './application.service.js';

export const createApplication = asyncHandler(async (req, res) => {
  const application = await applyForJob(
    req.user.id,
    req.validatedParams.jobId,
    req.validatedBody
  );
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Application submitted successfully.',
    data: application
  });
});

export const getMyApplications = asyncHandler(async (req, res) => {
  const { items, meta } = await listMyApplications(req.user.id, req.validatedQuery);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Applications retrieved successfully.',
    data: items,
    meta
  });
});

export const getApplicationById = asyncHandler(async (req, res) => {
  const application = await getMyApplicationById(
    req.user.id,
    req.validatedParams.applicationId
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Application retrieved successfully.',
    data: application
  });
});

export const withdrawApplication = asyncHandler(async (req, res) => {
  const application = await withdrawMyApplication(
    req.user.id,
    req.validatedParams.applicationId
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Application withdrawn successfully.',
    data: application
  });
});

export const getEmployerApplications = asyncHandler(async (req, res) => {
  const { items, meta } = await listEmployerApplications(req.user.id, req.validatedQuery);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Employer applications retrieved successfully.',
    data: items,
    meta
  });
});

export const patchApplicationStatus = asyncHandler(async (req, res) => {
  const application = await updateApplicationStatus(
    req.user.id,
    req.validatedParams.applicationId,
    req.validatedBody
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Application status updated successfully.',
    data: application
  });
});
