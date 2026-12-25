import 'dotenv/config';
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function seed() {
  const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS) || 10;
  const employerPassword = await bcrypt.hash('Employer@123', saltRounds);
  const seekerPassword = await bcrypt.hash('Seeker@123', saltRounds);

  const employer1 = await prisma.user.upsert({
    where: { email: 'hr@acmetech.example.com' },
    update: {},
    create: {
      email: 'hr@acmetech.example.com',
      passwordHash: employerPassword,
      fullName: 'Aarav Mehta',
      role: 'EMPLOYER',
      companyName: 'Acme Tech Solutions'
    }
  });

  const employer2 = await prisma.user.upsert({
    where: { email: 'talent@cloudnova.example.com' },
    update: {},
    create: {
      email: 'talent@cloudnova.example.com',
      passwordHash: employerPassword,
      fullName: 'Priya Sharma',
      role: 'EMPLOYER',
      companyName: 'CloudNova Labs'
    }
  });

  const seeker1 = await prisma.user.upsert({
    where: { email: 'rahul.verma@example.com' },
    update: {},
    create: {
      email: 'rahul.verma@example.com',
      passwordHash: seekerPassword,
      fullName: 'Rahul Verma',
      role: 'JOB_SEEKER'
    }
  });

  await prisma.user.upsert({
    where: { email: 'ananya.iyer@example.com' },
    update: {},
    create: {
      email: 'ananya.iyer@example.com',
      passwordHash: seekerPassword,
      fullName: 'Ananya Iyer',
      role: 'JOB_SEEKER'
    }
  });

  const existingJobs = await prisma.job.count();
  if (existingJobs > 0) {
    console.log(`Seed skipped creating jobs: ${existingJobs} jobs already exist.`);
    return;
  }

  const futureDate = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const pastDate = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const createdJobs = await Promise.all([
    prisma.job.create({
      data: {
        employerId: employer1.id,
        title: 'Backend Node.js Developer',
        description: 'Build and maintain RESTful APIs using Node.js, Express.js, PostgreSQL, and Prisma ORM. Focus on query optimization and secure authentication.',
        location: 'Bengaluru',
        jobType: 'FULL_TIME',
        experienceLevel: 'ENTRY',
        minSalary: 600000,
        maxSalary: 1000000,
        status: 'OPEN',
        applicationDeadline: futureDate(30)
      }
    }),
    prisma.job.create({
      data: {
        employerId: employer1.id,
        title: 'Senior API Platform Engineer',
        description: 'Design scalable monolithic backend services, improve PostgreSQL indexing strategies, and mentor junior developers.',
        location: 'Hyderabad',
        jobType: 'FULL_TIME',
        experienceLevel: 'SENIOR',
        minSalary: 1800000,
        maxSalary: 2800000,
        status: 'OPEN',
        applicationDeadline: futureDate(45)
      }
    }),
    prisma.job.create({
      data: {
        employerId: employer1.id,
        title: 'Node.js Backend Intern',
        description: 'Assist the backend engineering team with Express routes, Zod validation schemas, and Jest integration tests.',
        location: 'Remote',
        jobType: 'INTERNSHIP',
        experienceLevel: 'ENTRY',
        minSalary: 180000,
        maxSalary: 300000,
        status: 'OPEN',
        applicationDeadline: futureDate(20)
      }
    }),
    prisma.job.create({
      data: {
        employerId: employer2.id,
        title: 'Database Performance Engineer',
        description: 'Analyze PostgreSQL EXPLAIN ANALYZE plans, design composite and GIN indexes, and benchmark high-volume search workloads.',
        location: 'Pune',
        jobType: 'FULL_TIME',
        experienceLevel: 'MID',
        minSalary: 1200000,
        maxSalary: 1900000,
        status: 'OPEN',
        applicationDeadline: futureDate(60)
      }
    }),
    prisma.job.create({
      data: {
        employerId: employer2.id,
        title: 'Contract Express.js Consultant',
        description: 'Audit REST API security, JWT authentication, RBAC middleware, and rate-limiting policies for enterprise clients.',
        location: 'Mumbai',
        jobType: 'CONTRACT',
        experienceLevel: 'LEAD',
        minSalary: 2000000,
        maxSalary: 3200000,
        status: 'OPEN',
        applicationDeadline: futureDate(15)
      }
    }),
    prisma.job.create({
      data: {
        employerId: employer2.id,
        title: 'Legacy Closed Job Posting',
        description: 'This job posting has already been closed and should not appear in public available listings.',
        location: 'Delhi',
        jobType: 'FULL_TIME',
        experienceLevel: 'MID',
        minSalary: 900000,
        maxSalary: 1400000,
        status: 'CLOSED',
        applicationDeadline: pastDate(5)
      }
    })
  ]);

  // Seed one initial application with status history using a transaction
  await prisma.$transaction(async (tx) => {
    const application = await tx.application.create({
      data: {
        jobId: createdJobs[0].id,
        applicantId: seeker1.id,
        coverLetter: 'I have hands-on experience building REST APIs with Node.js, Express, PostgreSQL, and Prisma.',
        status: 'APPLIED'
      }
    });

    await tx.applicationStatusHistory.create({
      data: {
        applicationId: application.id,
        changedById: seeker1.id,
        fromStatus: null,
        toStatus: 'APPLIED',
        note: 'Initial application submitted'
      }
    });
  });

  console.log('Development seed completed successfully.');
  console.log('Sample Employer: hr@acmetech.example.com / Employer@123');
  console.log('Sample Seeker:   rahul.verma@example.com / Seeker@123');
}

seed()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
