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
let seeker1;
let seeker2;
let job1;

beforeEach(async () => {
  await resetDatabase();
  employer1 = await registerUserHelper({ email: 'emp1@example.com', role: 'EMPLOYER', companyName: 'Acme' });
  employer2 = await registerUserHelper({ email: 'emp2@example.com', role: 'EMPLOYER', companyName: 'Beta' });
  seeker1 = await registerUserHelper({ email: 'seek1@example.com', role: 'JOB_SEEKER' });
  seeker2 = await registerUserHelper({ email: 'seek2@example.com', role: 'JOB_SEEKER' });
  const created = await createJobHelper(employer1.token);
  job1 = created.job;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Application Management API', () => {
  test('POST /api/jobs/:jobId/applications succeeds for job seeker and prevents duplicates at DB level', async () => {
    const applyRes = await request(app)
      .post(`/api/jobs/${job1.id}/applications`)
      .set('Authorization', `Bearer ${seeker1.token}`)
      .send({ coverLetter: 'Strong Node.js and PostgreSQL background.' });

    expect(applyRes.status).toBe(201);
    expect(applyRes.body.data.status).toBe('APPLIED');

    const dupRes = await request(app)
      .post(`/api/jobs/${job1.id}/applications`)
      .set('Authorization', `Bearer ${seeker1.token}`)
      .send({ coverLetter: 'Trying again.' });

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_APPLICATION');

    const historyCount = await prisma.applicationStatusHistory.count({
      where: { applicationId: applyRes.body.data.id }
    });
    expect(historyCount).toBe(1);
  });

  test('POST /api/jobs/:jobId/applications forbids employer role and rejects closed/expired jobs', async () => {
    const empApplyRes = await request(app)
      .post(`/api/jobs/${job1.id}/applications`)
      .set('Authorization', `Bearer ${employer1.token}`)
      .send({});
    expect(empApplyRes.status).toBe(403);

    await request(app)
      .patch(`/api/jobs/${job1.id}/close`)
      .set('Authorization', `Bearer ${employer1.token}`);

    const closedRes = await request(app)
      .post(`/api/jobs/${job1.id}/applications`)
      .set('Authorization', `Bearer ${seeker1.token}`)
      .send({});
    expect(closedRes.status).toBe(409);
    expect(closedRes.body.error.code).toBe('JOB_UNAVAILABLE');

    const expiredJob = await createJobHelper(employer1.token, {
      applicationDeadline: new Date(Date.now() - 86400000).toISOString()
    });
    const expiredRes = await request(app)
      .post(`/api/jobs/${expiredJob.job.id}/applications`)
      .set('Authorization', `Bearer ${seeker1.token}`)
      .send({});
    expect(expiredRes.status).toBe(409);
    expect(expiredRes.body.error.code).toBe('JOB_EXPIRED');
  });

  test('GET /api/applications/me and GET /api/applications/:applicationId enforce ownership', async () => {
    const applyRes = await request(app)
      .post(`/api/jobs/${job1.id}/applications`)
      .set('Authorization', `Bearer ${seeker1.token}`)
      .send({});
    const applicationId = applyRes.body.data.id;

    const meRes = await request(app)
      .get('/api/applications/me')
      .set('Authorization', `Bearer ${seeker1.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data).toHaveLength(1);

    const detailRes = await request(app)
      .get(`/api/applications/${applicationId}`)
      .set('Authorization', `Bearer ${seeker1.token}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.id).toBe(applicationId);

    const otherUserRes = await request(app)
      .get(`/api/applications/${applicationId}`)
      .set('Authorization', `Bearer ${seeker2.token}`);
    expect(otherUserRes.status).toBe(403);
  });

  test('PATCH /api/applications/:applicationId/withdraw preserves record, blocks re-application, and enforces ownership', async () => {
    const applyRes = await request(app)
      .post(`/api/jobs/${job1.id}/applications`)
      .set('Authorization', `Bearer ${seeker1.token}`)
      .send({});
    const applicationId = applyRes.body.data.id;

    const otherWithdraw = await request(app)
      .patch(`/api/applications/${applicationId}/withdraw`)
      .set('Authorization', `Bearer ${seeker2.token}`);
    expect(otherWithdraw.status).toBe(403);

    const withdrawRes = await request(app)
      .patch(`/api/applications/${applicationId}/withdraw`)
      .set('Authorization', `Bearer ${seeker1.token}`);
    expect(withdrawRes.status).toBe(200);
    expect(withdrawRes.body.data.status).toBe('WITHDRAWN');

    // Record is still preserved in database
    const dbApp = await prisma.application.findUnique({ where: { id: applicationId } });
    expect(dbApp).not.toBeNull();
    expect(dbApp.status).toBe('WITHDRAWN');

    // Re-applying must still return 409 Conflict
    const reapplyRes = await request(app)
      .post(`/api/jobs/${job1.id}/applications`)
      .set('Authorization', `Bearer ${seeker1.token}`)
      .send({});
    expect(reapplyRes.status).toBe(409);
    expect(reapplyRes.body.error.code).toBe('DUPLICATE_APPLICATION');
  });

  test('Employer application review and status transition workflow enforce ownership and valid transitions', async () => {
    const applyRes = await request(app)
      .post(`/api/jobs/${job1.id}/applications`)
      .set('Authorization', `Bearer ${seeker1.token}`)
      .send({});
    const applicationId = applyRes.body.data.id;

    const emp1List = await request(app)
      .get('/api/employer/applications')
      .set('Authorization', `Bearer ${employer1.token}`);
    expect(emp1List.status).toBe(200);
    expect(emp1List.body.data).toHaveLength(1);

    const emp2List = await request(app)
      .get('/api/employer/applications')
      .set('Authorization', `Bearer ${employer2.token}`);
    expect(emp2List.status).toBe(200);
    expect(emp2List.body.data).toHaveLength(0);

    // Cross-employer status update forbidden
    const crossUpdate = await request(app)
      .patch(`/api/employer/applications/${applicationId}/status`)
      .set('Authorization', `Bearer ${employer2.token}`)
      .send({ status: 'UNDER_REVIEW' });
    expect(crossUpdate.status).toBe(403);

    // Invalid jump APPLIED -> ACCEPTED rejected
    const invalidJump = await request(app)
      .patch(`/api/employer/applications/${applicationId}/status`)
      .set('Authorization', `Bearer ${employer1.token}`)
      .send({ status: 'ACCEPTED' });
    expect(invalidJump.status).toBe(409);
    expect(invalidJump.body.error.code).toBe('INVALID_STATUS_TRANSITION');

    // Valid transition APPLIED -> UNDER_REVIEW -> SHORTLISTED
    const reviewRes = await request(app)
      .patch(`/api/employer/applications/${applicationId}/status`)
      .set('Authorization', `Bearer ${employer1.token}`)
      .send({ status: 'UNDER_REVIEW', note: 'Resume screened' });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.status).toBe('UNDER_REVIEW');

    const shortlistRes = await request(app)
      .patch(`/api/employer/applications/${applicationId}/status`)
      .set('Authorization', `Bearer ${employer1.token}`)
      .send({ status: 'SHORTLISTED', note: 'Moving to interview round' });
    expect(shortlistRes.status).toBe(200);
    expect(shortlistRes.body.data.status).toBe('SHORTLISTED');

    const history = await prisma.applicationStatusHistory.findMany({
      where: { applicationId },
      orderBy: { createdAt: 'asc' }
    });
    expect(history).toHaveLength(3);
  });
});
