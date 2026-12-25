import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { JOB_STATUSES } from '../../config/constants.js';

export const publicJobSelect = {
  id: true,
  title: true,
  description: true,
  location: true,
  jobType: true,
  experienceLevel: true,
  minSalary: true,
  maxSalary: true,
  status: true,
  applicationDeadline: true,
  createdAt: true,
  updatedAt: true,
  employer: {
    select: {
      id: true,
      fullName: true,
      companyName: true
    }
  }
};

const SORT_COLUMN_SQL = {
  createdAt: Prisma.sql`j.created_at`,
  minSalary: Prisma.sql`j.min_salary`,
  maxSalary: Prisma.sql`j.max_salary`,
  title: Prisma.sql`j.title`
};

export async function searchPublicJobs(filters) {
  const {
    search,
    location,
    jobType,
    experienceLevel,
    minSalary,
    maxSalary,
    sortBy = 'createdAt',
    sortOrder = 'desc',
    page = 1,
    limit = 10
  } = filters;

  const skip = (page - 1) * limit;
  const now = new Date();

  if (!search) {
    const where = {
      status: JOB_STATUSES.OPEN,
      AND: [
        {
          OR: [{ applicationDeadline: null }, { applicationDeadline: { gt: now } }]
        }
      ]
    };

    if (location) {
      where.location = location;
    }
    if (jobType) {
      where.jobType = jobType;
    }
    if (experienceLevel) {
      where.experienceLevel = experienceLevel;
    }
    if (minSalary !== undefined) {
      where.maxSalary = { gte: minSalary };
    }
    if (maxSalary !== undefined) {
      where.minSalary = { lte: maxSalary };
    }

    const orderBy = { [sortBy]: sortOrder };

    const [items, total] = await Promise.all([
      prisma.job.findMany({
        where,
        select: publicJobSelect,
        orderBy,
        skip,
        take: limit
      }),
      prisma.job.count({ where })
    ]);

    return { items, total };
  }

  // Keyword search uses parameterized PostgreSQL full-text search to leverage the partial GIN index
  const conditions = [
    Prisma.sql`j.status = 'OPEN'::"JobStatus"`,
    Prisma.sql`(j.application_deadline IS NULL OR j.application_deadline > ${now})`,
    Prisma.sql`to_tsvector('english', coalesce(j.title, '') || ' ' || coalesce(j.description, '')) @@ plainto_tsquery('english', ${search})`
  ];

  if (location) {
    conditions.push(Prisma.sql`j.location = ${location}`);
  }
  if (jobType) {
    conditions.push(Prisma.sql`j.job_type = ${jobType}::"JobType"`);
  }
  if (experienceLevel) {
    conditions.push(Prisma.sql`j.experience_level = ${experienceLevel}::"ExperienceLevel"`);
  }
  if (minSalary !== undefined) {
    conditions.push(Prisma.sql`j.max_salary >= ${minSalary}`);
  }
  if (maxSalary !== undefined) {
    conditions.push(Prisma.sql`j.min_salary <= ${maxSalary}`);
  }

  const whereSql = Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`;
  const orderCol = SORT_COLUMN_SQL[sortBy] ?? SORT_COLUMN_SQL.createdAt;
  const orderDir = sortOrder === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;

  const [rows, countRows] = await Promise.all([
    prisma.$queryRaw`
      SELECT
        j.id,
        j.title,
        j.description,
        j.location,
        j.job_type AS "jobType",
        j.experience_level AS "experienceLevel",
        j.min_salary AS "minSalary",
        j.max_salary AS "maxSalary",
        j.status,
        j.application_deadline AS "applicationDeadline",
        j.created_at AS "createdAt",
        j.updated_at AS "updatedAt",
        json_build_object(
          'id', u.id,
          'fullName', u.full_name,
          'companyName', u.company_name
        ) AS employer
      FROM jobs j
      INNER JOIN users u ON u.id = j.employer_id
      ${whereSql}
      ORDER BY ${orderCol} ${orderDir}
      LIMIT ${limit} OFFSET ${skip}
    `,
    prisma.$queryRaw`
      SELECT COUNT(*)::int AS total
      FROM jobs j
      ${whereSql}
    `
  ]);

  return {
    items: rows,
    total: countRows[0]?.total ?? 0
  };
}

export function findJobById(jobId) {
  return prisma.job.findUnique({
    where: { id: jobId },
    select: {
      ...publicJobSelect,
      employerId: true,
      _count: {
        select: { applications: true }
      }
    }
  });
}

export function createJobRecord(data) {
  return prisma.job.create({
    data,
    select: publicJobSelect
  });
}

export async function findEmployerJobs({ employerId, status, page, limit }) {
  const skip = (page - 1) * limit;
  const where = {
    employerId,
    ...(status ? { status } : {})
  };

  const [items, total] = await Promise.all([
    prisma.job.findMany({
      where,
      select: {
        ...publicJobSelect,
        _count: {
          select: { applications: true }
        }
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit
    }),
    prisma.job.count({ where })
  ]);

  return { items, total };
}

export function updateJobRecord(jobId, data) {
  return prisma.job.update({
    where: { id: jobId },
    data,
    select: publicJobSelect
  });
}

export function deleteJobRecord(jobId) {
  return prisma.job.delete({
    where: { id: jobId }
  });
}
