import 'dotenv/config';
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';

const benchUrl = process.env.BENCHMARK_DATABASE_URL || process.env.DATABASE_URL;
if (!benchUrl) {
  console.error('BENCHMARK_DATABASE_URL or DATABASE_URL must be set.');
  process.exit(1);
}

const prisma = new PrismaClient({
  datasources: { db: { url: benchUrl } }
});

// Deterministic PRNG (Mulberry32) so the exact same 10,000-job dataset is reproducible
function createRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

const LOCATIONS = [
  'Bengaluru', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi',
  'Chennai', 'Noida', 'Gurugram', 'Kolkata', 'Ahmedabad',
  'Jaipur', 'Kochi', 'Indore', 'Remote', 'Chandigarh'
];

const JOB_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP', 'REMOTE'];
const EXPERIENCE_LEVELS = ['ENTRY', 'MID', 'SENIOR', 'LEAD'];

const TITLE_PREFIXES = [
  'Backend', 'Senior', 'Junior', 'Staff', 'Principal',
  'Platform', 'API', 'Cloud', 'Database', 'Fullstack',
  'Software', 'Distributed Systems', 'Node.js', 'PostgreSQL', 'Express.js'
];

const TITLE_ROLES = [
  'Engineer', 'Developer', 'Architect', 'Specialist', 'Consultant',
  'Lead', 'Analyst', 'Associate', 'Intern', 'Systems Engineer'
];

const DESCRIPTION_FRAGMENTS = [
  'Design and build scalable REST APIs with Node.js and Express.js.',
  'Optimize PostgreSQL queries using B-tree, composite, and GIN indexes.',
  'Implement secure JWT authentication and role-based access control.',
  'Write reliable integration tests using Jest and Supertest.',
  'Model relational schemas and manage database migrations with Prisma ORM.',
  'Analyze EXPLAIN ANALYZE execution plans to eliminate slow sequential scans.',
  'Collaborate across product and engineering teams to deliver maintainable code.',
  'Ensure strict input validation using Zod schemas and centralized error handling.'
];

const BASE_TIMESTAMP = new Date('2026-12-01T00:00:00.000Z').getTime();

async function seedBenchmark() {
  const rng = createRng(20261225);
  const employerCount = 100;
  const seekerCount = 1000;
  const jobCount = 10000;

  console.log(`Seeding benchmark database (${employerCount} employers, ${seekerCount} seekers, ${jobCount} jobs)...`);

  // Clear existing benchmark data in FK-safe order
  await prisma.applicationStatusHistory.deleteMany();
  await prisma.application.deleteMany();
  await prisma.job.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash('BenchPass@123', 4);

  const employersData = Array.from({ length: employerCount }, (_, i) => ({
    email: `bench.employer.${i + 1}@example.com`,
    passwordHash,
    fullName: `Benchmark Employer ${i + 1}`,
    role: 'EMPLOYER',
    companyName: `BenchCorp ${i + 1} Technologies`
  }));

  await prisma.user.createMany({ data: employersData });
  const employers = await prisma.user.findMany({
    where: { role: 'EMPLOYER' },
    select: { id: true },
    orderBy: { email: 'asc' }
  });

  const seekersData = Array.from({ length: seekerCount }, (_, i) => ({
    email: `bench.seeker.${i + 1}@example.com`,
    passwordHash,
    fullName: `Benchmark Seeker ${i + 1}`,
    role: 'JOB_SEEKER'
  }));

  await prisma.user.createMany({ data: seekersData });

  const batchSize = 500;
  let inserted = 0;

  for (let start = 0; start < jobCount; start += batchSize) {
    const end = Math.min(start + batchSize, jobCount);
    const jobsBatch = [];

    for (let i = start; i < end; i++) {
      const employer = employers[i % employers.length];
      const prefix = pick(rng, TITLE_PREFIXES);
      const role = pick(rng, TITLE_ROLES);
      const location = pick(rng, LOCATIONS);
      const jobType = pick(rng, JOB_TYPES);
      const experienceLevel = pick(rng, EXPERIENCE_LEVELS);
      const minSalary = 200000 + Math.floor(rng() * 18) * 100000;
      const maxSalary = minSalary + (1 + Math.floor(rng() * 10)) * 100000;

      // 80% OPEN, 10% CLOSED, 10% DRAFT
      const statusRoll = rng();
      const status = statusRoll < 0.8 ? 'OPEN' : statusRoll < 0.9 ? 'CLOSED' : 'DRAFT';

      // Spread creation dates over 180 days before BASE_TIMESTAMP
      const createdOffsetMs = Math.floor(rng() * 180 * 24 * 60 * 60 * 1000);
      const createdAt = new Date(BASE_TIMESTAMP - createdOffsetMs);

      // 15% expired deadlines, 75% future deadlines, 10% no deadline
      const deadlineRoll = rng();
      let applicationDeadline = null;
      if (deadlineRoll < 0.15) {
        applicationDeadline = new Date(BASE_TIMESTAMP - Math.floor(1 + rng() * 30) * 86400000);
      } else if (deadlineRoll < 0.9) {
        applicationDeadline = new Date(BASE_TIMESTAMP + Math.floor(30 + rng() * 120) * 86400000);
      }

      const d1 = pick(rng, DESCRIPTION_FRAGMENTS);
      const d2 = pick(rng, DESCRIPTION_FRAGMENTS);
      const d3 = pick(rng, DESCRIPTION_FRAGMENTS);
      // Include a rare keyword ("kubernetes-free" / "graphdb" / "telemetry") in ~2% of jobs for selective FTS testing
      const extraTag = i % 50 === 0 ? ' Specialized focus on PostgreSQL replication and telemetry optimization.' : '';
      const description = `${d1} ${d2} ${d3}${extraTag}`;

      jobsBatch.push({
        employerId: employer.id,
        title: `${prefix} ${role} #${i + 1}`,
        description,
        location,
        jobType,
        experienceLevel,
        minSalary,
        maxSalary,
        status,
        applicationDeadline,
        createdAt,
        updatedAt: createdAt
      });
    }

    await prisma.job.createMany({ data: jobsBatch });
    inserted += jobsBatch.length;
    if (inserted % 2000 === 0 || inserted === jobCount) {
      console.log(`  Inserted ${inserted}/${jobCount} jobs`);
    }
  }

  // Update PostgreSQL planner statistics
  await prisma.$executeRawUnsafe('ANALYZE "jobs";');
  await prisma.$executeRawUnsafe('ANALYZE "users";');

  const finalCounts = {
    employers: await prisma.user.count({ where: { role: 'EMPLOYER' } }),
    jobSeekers: await prisma.user.count({ where: { role: 'JOB_SEEKER' } }),
    jobs: await prisma.job.count()
  };

  console.log('Benchmark seed complete:', finalCounts);
}

seedBenchmark()
  .catch((error) => {
    console.error('Benchmark seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
