import { prisma } from '../../config/prisma.js';

export const applicationListSelect = {
  id: true,
  jobId: true,
  applicantId: true,
  coverLetter: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  job: {
    select: {
      id: true,
      title: true,
      location: true,
      jobType: true,
      experienceLevel: true,
      minSalary: true,
      maxSalary: true,
      status: true,
      applicationDeadline: true,
      employer: {
        select: {
          id: true,
          fullName: true,
          companyName: true
        }
      }
    }
  }
};

export const applicationDetailSelect = {
  ...applicationListSelect,
  statusHistory: {
    select: {
      id: true,
      fromStatus: true,
      toStatus: true,
      note: true,
      createdAt: true
    },
    orderBy: { createdAt: 'desc' }
  }
};

export const employerApplicationSelect = {
  id: true,
  jobId: true,
  coverLetter: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  job: {
    select: {
      id: true,
      title: true,
      location: true,
      status: true
    }
  },
  applicant: {
    select: {
      id: true,
      fullName: true,
      email: true
    }
  }
};

export function findJobForApplication(jobId) {
  return prisma.job.findUnique({
    where: { id: jobId },
    select: {
      id: true,
      status: true,
      applicationDeadline: true
    }
  });
}

export function createApplicationWithHistory({ jobId, applicantId, coverLetter }) {
  return prisma.$transaction(async (tx) => {
    const application = await tx.application.create({
      data: {
        jobId,
        applicantId,
        coverLetter: coverLetter ?? null,
        status: 'APPLIED'
      },
      select: applicationDetailSelect
    });

    await tx.applicationStatusHistory.create({
      data: {
        applicationId: application.id,
        changedById: applicantId,
        fromStatus: null,
        toStatus: 'APPLIED',
        note: 'Initial application submitted'
      }
    });

    return application;
  });
}

export async function findApplicantApplications({ applicantId, status, page, limit }) {
  const skip = (page - 1) * limit;
  const where = {
    applicantId,
    ...(status ? { status } : {})
  };

  const [items, total] = await Promise.all([
    prisma.application.findMany({
      where,
      select: applicationListSelect,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit
    }),
    prisma.application.count({ where })
  ]);

  return { items, total };
}

export function findApplicationById(applicationId) {
  return prisma.application.findUnique({
    where: { id: applicationId },
    select: {
      ...applicationDetailSelect,
      job: {
        select: {
          ...applicationDetailSelect.job.select,
          employerId: true
        }
      }
    }
  });
}

export function transitionApplicationStatus({
  applicationId,
  changedById,
  fromStatus,
  toStatus,
  note,
  select
}) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.application.update({
      where: { id: applicationId },
      data: { status: toStatus },
      select
    });

    await tx.applicationStatusHistory.create({
      data: {
        applicationId,
        changedById,
        fromStatus,
        toStatus,
        note: note ?? null
      }
    });

    return updated;
  });
}

export async function findEmployerApplications({ employerId, jobId, status, page, limit }) {
  const skip = (page - 1) * limit;
  const where = {
    job: { employerId },
    ...(jobId ? { jobId } : {}),
    ...(status ? { status } : {})
  };

  const [items, total] = await Promise.all([
    prisma.application.findMany({
      where,
      select: employerApplicationSelect,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit
    }),
    prisma.application.count({ where })
  ]);

  return { items, total };
}
