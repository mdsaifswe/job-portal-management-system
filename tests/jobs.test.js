import request from 'supertest';
import {
  app,
  createJobHelper,
  prisma,
  registerUserHelper,
  resetDatabase
} from './helpers/testUtils.js';

let employer1;
let employer2;
let seeker;

beforeEach(async () => {
  await resetDatabase();
  employer1 = await registerUserHelper({ email: 'emp1@example.com', role: 'EMPLOYER', companyName: 'Acme' });
  employer2 = await registerUserHelper({ email: 'emp2@example.com', role: 'EMPLOYER', companyName: 'Beta' });
  seeker = await registerUserHelper({ email: 'seek1@example.com', role: 'JOB_SEEKER' });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Job Management API', () => {
  test('POST /api/jobs allows employer to create job and blocks job seeker', async () => {
    const { res } = await createJobHelper(employer1.token, { title: 'API Engineer' });
    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe('API Engineer');
    expect(res.body.data.employer.companyName).toBe('Acme');

    const forbiddenRes = await request(app)
      .post('/api/jobs')
      .set('Authorization', `Bearer ${seeker.token}`)
      .send({
        title: 'Unauthorized Job',
        description: 'Job seekers must not be allowed to create jobs.',
        location: 'Pune',
        jobType: 'FULL_TIME',
        experienceLevel: 'ENTRY',
        minSalary: 500000,
        maxSalary: 800000
      });

    expect(forbiddenRes.status).toBe(403);
  });

  test('POST /api/jobs rejects invalid salary range', async () => {
    const { res } = await createJobHelper(employer1.token, {
      minSalary: 1500000,
      maxSalary: 900000
    });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('GET /api/jobs supports search, filtering, sorting, pagination, and excludes closed/expired jobs', async () => {
    await createJobHelper(employer1.token, {
      title: 'PostgreSQL Performance Engineer',
      description: 'Focus on telemetry replication and query plans.',
      location: 'Bengaluru',
      jobType: 'FULL_TIME',
      experienceLevel: 'SENIOR',
      minSalary: 1500000,
      maxSalary: 2500000
    });
    await createJobHelper(employer1.token, {
      title: 'Junior Node Developer',
      description: 'Build Express APIs with Zod validation.',
      location: 'Pune',
      jobType: 'REMOTE',
      experienceLevel: 'ENTRY',
      minSalary: 400000,
      maxSalary: 700000
    });
    const closedJob = await createJobHelper(employer1.token, {
      title: 'Closed Backend Role',
      location: 'Bengaluru'
    });
    await request(app)
      .patch(`/api/jobs/${closedJob.job.id}/close`)
      .set('Authorization', `Bearer ${employer1.token}`);

    await createJobHelper(employer1.token, {
      title: 'Expired Backend Role',
      location: 'Bengaluru',
      applicationDeadline: new Date(Date.now() - 86400000).toISOString()
    });

    const listRes = await request(app).get('/api/jobs?page=1&limit=10');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(2);
    expect(listRes.body.meta.total).toBe(2);

    const searchRes = await request(app).get('/api/jobs?search=telemetry');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].title).toBe('PostgreSQL Performance Engineer');

    const filterRes = await request(app).get(
      '/api/jobs?location=Pune&jobType=REMOTE&experienceLevel=ENTRY&maxSalary=800000&sortBy=minSalary&sortOrder=asc'
    );
    expect(filterRes.status).toBe(200);
    expect(filterRes.body.data).toHaveLength(1);
    expect(filterRes.body.data[0].location).toBe('Pune');
  });

  test('GET /api/jobs/:jobId returns job details and 404 for unknown job', async () => {
    const { job } = await createJobHelper(employer1.token);

    const res = await request(app).get(`/api/jobs/${job.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(job.id);
    expect(res.body.data.isAvailable).toBe(true);

    const notFound = await request(app).get('/api/jobs/00000000-0000-0000-0000-000000000099');
    expect(notFound.status).toBe(404);
  });

  test('GET /api/employer/jobs returns only the authenticated employer jobs', async () => {
    await createJobHelper(employer1.token, { title: 'Employer 1 Job' });
    await createJobHelper(employer2.token, { title: 'Employer 2 Job' });

    const res = await request(app)
      .get('/api/employer/jobs')
      .set('Authorization', `Bearer ${employer1.token}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].title).toBe('Employer 1 Job');
  });

  test('PATCH /api/jobs/:jobId updates owned job and forbids cross-employer modification', async () => {
    const { job } = await createJobHelper(employer1.token);

    const updateRes = await request(app)
      .patch(`/api/jobs/${job.id}`)
      .set('Authorization', `Bearer ${employer1.token}`)
      .send({ title: 'Updated Backend Engineer' });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.title).toBe('Updated Backend Engineer');

    const crossRes = await request(app)
      .patch(`/api/jobs/${job.id}`)
      .set('Authorization', `Bearer ${employer2.token}`)
      .send({ title: 'Hijacked Title' });

    expect(crossRes.status).toBe(403);
  });

  test('PATCH /api/jobs/:jobId/close closes job and rejects double close', async () => {
    const { job } = await createJobHelper(employer1.token);

    const closeRes = await request(app)
      .patch(`/api/jobs/${job.id}/close`)
      .set('Authorization', `Bearer ${employer1.token}`);

    expect(closeRes.status).toBe(200);
    expect(closeRes.body.data.status).toBe('CLOSED');

    const repeatRes = await request(app)
      .patch(`/api/jobs/${job.id}/close`)
      .set('Authorization', `Bearer ${employer1.token}`);

    expect(repeatRes.status).toBe(409);
  });

  test('DELETE /api/jobs/:jobId deletes eligible job and prevents deletion when applications exist', async () => {
    const eligibleJob = await createJobHelper(employer1.token, { title: 'Deletable Job' });
    const delRes = await request(app)
      .delete(`/api/jobs/${eligibleJob.job.id}`)
      .set('Authorization', `Bearer ${employer1.token}`);
    expect(delRes.status).toBe(204);

    const appliedJob = await createJobHelper(employer1.token, { title: 'Job With Application' });
    await request(app)
      .post(`/api/jobs/${appliedJob.job.id}/applications`)
      .set('Authorization', `Bearer ${seeker.token}`)
      .send({ coverLetter: 'Interested!' });

    const conflictRes = await request(app)
      .delete(`/api/jobs/${appliedJob.job.id}`)
      .set('Authorization', `Bearer ${employer1.token}`);
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe('JOB_HAS_APPLICATIONS');
  });
});
