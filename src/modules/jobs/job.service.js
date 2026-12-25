import { JOB_STATUSES } from '../../config/constants.js';
import { AppError } from '../../utils/errors.js';
import { buildPaginationMeta } from '../../utils/response.js';
import {
  createJobRecord,
  deleteJobRecord,
  findEmployerJobs,
  findJobById,
  searchPublicJobs,
  updateJobRecord
} from './job.repository.js';

function isJobAvailable(job) {
  if (job.status !== JOB_STATUSES.OPEN) {
    return false;
  }
  if (job.applicationDeadline && new Date(job.applicationDeadline) <= new Date()) {
    return false;
  }
  return true;
}

export async function listPublicJobs(query) {
  const { items, total } = await searchPublicJobs(query);
  const meta = buildPaginationMeta({ page: query.page, limit: query.limit, total });
  return { items, meta };
}

export async function getJobDetails(jobId) {
  const job = await findJobById(jobId);
  if (!job || job.status === JOB_STATUSES.DRAFT) {
    throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
  }

  const { employerId: _employerId, _count, ...publicJob } = job;
  return {
    ...publicJob,
    isAvailable: isJobAvailable(job)
  };
}

export async function createJob(employerId, input) {
  return createJobRecord({
    employerId,
    title: input.title,
    description: input.description,
    location: input.location,
    jobType: input.jobType,
    experienceLevel: input.experienceLevel,
    minSalary: input.minSalary,
    maxSalary: input.maxSalary,
    status: input.status ?? JOB_STATUSES.OPEN,
    applicationDeadline: input.applicationDeadline ? new Date(input.applicationDeadline) : null
  });
}

export async function listEmployerJobs(employerId, query) {
  const { items, total } = await findEmployerJobs({
    employerId,
    status: query.status,
    page: query.page,
    limit: query.limit
  });
  const meta = buildPaginationMeta({ page: query.page, limit: query.limit, total });
  return { items, meta };
}

export async function updateEmployerJob(employerId, jobId, input) {
  const existing = await findJobById(jobId);
  if (!existing) {
    throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
  }
  if (existing.employerId !== employerId) {
    throw new AppError('You can only update your own job postings.', 403, 'FORBIDDEN');
  }

  const effectiveMinSalary = input.minSalary ?? existing.minSalary;
  const effectiveMaxSalary = input.maxSalary ?? existing.maxSalary;
  if (effectiveMaxSalary < effectiveMinSalary) {
    throw new AppError(
      'Maximum salary must be greater than or equal to minimum salary.',
      422,
      'INVALID_SALARY_RANGE'
    );
  }

  const updateData = {};
  if (input.title !== undefined) updateData.title = input.title;
  if (input.description !== undefined) updateData.description = input.description;
  if (input.location !== undefined) updateData.location = input.location;
  if (input.jobType !== undefined) updateData.jobType = input.jobType;
  if (input.experienceLevel !== undefined) updateData.experienceLevel = input.experienceLevel;
  if (input.minSalary !== undefined) updateData.minSalary = input.minSalary;
  if (input.maxSalary !== undefined) updateData.maxSalary = input.maxSalary;
  if (input.status !== undefined) updateData.status = input.status;
  if (input.applicationDeadline !== undefined) {
    updateData.applicationDeadline = input.applicationDeadline
      ? new Date(input.applicationDeadline)
      : null;
  }

  return updateJobRecord(jobId, updateData);
}

export async function deleteEmployerJob(employerId, jobId) {
  const existing = await findJobById(jobId);
  if (!existing) {
    throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
  }
  if (existing.employerId !== employerId) {
    throw new AppError('You can only delete your own job postings.', 403, 'FORBIDDEN');
  }
  if (existing._count.applications > 0) {
    throw new AppError(
      'Cannot delete a job that already has applications. Close the job instead to preserve application history.',
      409,
      'JOB_HAS_APPLICATIONS'
    );
  }

  await deleteJobRecord(jobId);
}

export async function closeEmployerJob(employerId, jobId) {
  const existing = await findJobById(jobId);
  if (!existing) {
    throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
  }
  if (existing.employerId !== employerId) {
    throw new AppError('You can only close your own job postings.', 403, 'FORBIDDEN');
  }
  if (existing.status === JOB_STATUSES.CLOSED) {
    throw new AppError('Job is already closed.', 409, 'JOB_ALREADY_CLOSED');
  }

  return updateJobRecord(jobId, { status: JOB_STATUSES.CLOSED });
}
