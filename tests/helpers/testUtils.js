import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/config/prisma.js';

export async function resetDatabase() {
  await prisma.applicationStatusHistory.deleteMany();
  await prisma.application.deleteMany();
  await prisma.job.deleteMany();
  await prisma.user.deleteMany();
}

export async function registerUserHelper(overrides = {}) {
  const role = overrides.role || 'JOB_SEEKER';
  const payload = {
    email: overrides.email || `user.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`,
    password: overrides.password || 'StrongPass1',
    fullName: overrides.fullName || 'Test User',
    role,
    ...(role === 'EMPLOYER' ? { companyName: overrides.companyName || 'Acme Corp' } : {})
  };

  const res = await request(app).post('/api/auth/register').send(payload);
  return { res, payload, token: res.body?.data?.token, user: res.body?.data?.user };
}

export async function createJobHelper(token, overrides = {}) {
  const futureDeadline = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const payload = {
    title: 'Backend Node.js Developer',
    description: 'Build REST APIs with Express, PostgreSQL, Prisma, and JWT authentication.',
    location: 'Bengaluru',
    jobType: 'FULL_TIME',
    experienceLevel: 'ENTRY',
    minSalary: 600000,
    maxSalary: 1000000,
    status: 'OPEN',
    applicationDeadline: futureDeadline,
    ...overrides
  };

  const res = await request(app)
    .post('/api/jobs')
    .set('Authorization', `Bearer ${token}`)
    .send(payload);

  return { res, payload, job: res.body?.data };
}

export { app, prisma };
