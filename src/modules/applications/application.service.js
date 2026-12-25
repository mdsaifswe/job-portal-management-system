import {
  ALLOWED_APPLICATION_TRANSITIONS,
  APPLICATION_STATUSES,
  JOB_STATUSES
} from '../../config/constants.js';
import { AppError } from '../../utils/errors.js';
import { buildPaginationMeta } from '../../utils/response.js';
import {
  applicationDetailSelect,
  createApplicationWithHistory,
  employerApplicationSelect,
  findApplicantApplications,
  findApplicationById,
  findEmployerApplications,
  findJobForApplication,
  transitionApplicationStatus
} from './application.repository.js';

export async function applyForJob(applicantId, jobId, input) {
  const job = await findJobForApplication(jobId);
  if (!job) {
    throw new AppError('Job not found.', 404, 'JOB_NOT_FOUND');
  }

  if (job.status !== JOB_STATUSES.OPEN) {
    throw new AppError('Cannot apply to a job that is not open.', 409, 'JOB_UNAVAILABLE');
  }

  if (job.applicationDeadline && new Date(job.applicationDeadline) <= new Date()) {
    throw new AppError('The application deadline for this job has passed.', 409, 'JOB_EXPIRED');
  }

  try {
    return await createApplicationWithHistory({
      jobId,
      applicantId,
      coverLetter: input.coverLetter
    });
  } catch (error) {
    // Database-level unique constraint violation (job_id, applicant_id)
    if (error?.code === 'P2002') {
      throw new AppError(
        'You have already applied for this job. Re-applying is not permitted even after withdrawal.',
        409,
        'DUPLICATE_APPLICATION'
      );
    }
    throw error;
  }
}

export async function listMyApplications(applicantId, query) {
  const { items, total } = await findApplicantApplications({
    applicantId,
    status: query.status,
    page: query.page,
    limit: query.limit
  });
  const meta = buildPaginationMeta({ page: query.page, limit: query.limit, total });
  return { items, meta };
}

export async function getMyApplicationById(applicantId, applicationId) {
  const application = await findApplicationById(applicationId);
  if (!application) {
    throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
  }
  if (application.applicantId !== applicantId) {
    throw new AppError('You can only view your own applications.', 403, 'FORBIDDEN');
  }

  const { employerId: _employerId, ...jobWithoutEmployerId } = application.job;
  return {
    ...application,
    job: jobWithoutEmployerId
  };
}

export async function withdrawMyApplication(applicantId, applicationId) {
  const application = await findApplicationById(applicationId);
  if (!application) {
    throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
  }
  if (application.applicantId !== applicantId) {
    throw new AppError('You can only withdraw your own applications.', 403, 'FORBIDDEN');
  }

  if (application.status === APPLICATION_STATUSES.WITHDRAWN) {
    throw new AppError('Application has already been withdrawn.', 409, 'ALREADY_WITHDRAWN');
  }

  if (
    application.status === APPLICATION_STATUSES.ACCEPTED ||
    application.status === APPLICATION_STATUSES.REJECTED
  ) {
    throw new AppError(
      `Cannot withdraw an application that is already ${application.status}.`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  return transitionApplicationStatus({
    applicationId,
    changedById: applicantId,
    fromStatus: application.status,
    toStatus: APPLICATION_STATUSES.WITHDRAWN,
    note: 'Withdrawn by applicant',
    select: applicationDetailSelect
  });
}

export async function listEmployerApplications(employerId, query) {
  const { items, total } = await findEmployerApplications({
    employerId,
    jobId: query.jobId,
    status: query.status,
    page: query.page,
    limit: query.limit
  });
  const meta = buildPaginationMeta({ page: query.page, limit: query.limit, total });
  return { items, meta };
}

export async function updateApplicationStatus(employerId, applicationId, input) {
  const application = await findApplicationById(applicationId);
  if (!application) {
    throw new AppError('Application not found.', 404, 'APPLICATION_NOT_FOUND');
  }
  if (application.job.employerId !== employerId) {
    throw new AppError(
      'You can only update applications for your own job postings.',
      403,
      'FORBIDDEN'
    );
  }

  const allowedNext = ALLOWED_APPLICATION_TRANSITIONS[application.status] ?? [];
  if (!allowedNext.includes(input.status)) {
    throw new AppError(
      `Invalid status transition from ${application.status} to ${input.status}.`,
      409,
      'INVALID_STATUS_TRANSITION'
    );
  }

  return transitionApplicationStatus({
    applicationId,
    changedById: employerId,
    fromStatus: application.status,
    toStatus: input.status,
    note: input.note,
    select: employerApplicationSelect
  });
}
