import jwt from 'jsonwebtoken';
import request from 'supertest';
import { app, prisma, registerUserHelper, resetDatabase } from './helpers/testUtils.js';

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Health Check & Authentication API', () => {
  test('GET /api/health returns healthy status with database connected', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('connected');
  });

  test('POST /api/auth/register registers a JOB_SEEKER and hashes password', async () => {
    const { res, payload } = await registerUserHelper({
      email: 'seeker@example.com',
      role: 'JOB_SEEKER',
      fullName: 'Rahul Verma'
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeTruthy();
    expect(res.body.data.user.email).toBe('seeker@example.com');
    expect(res.body.data.user.role).toBe('JOB_SEEKER');
    expect(res.body.data.user.passwordHash).toBeUndefined();

    const dbUser = await prisma.user.findUnique({ where: { email: 'seeker@example.com' } });
    expect(dbUser.passwordHash).not.toBe(payload.password);
    expect(dbUser.passwordHash.startsWith('$2')).toBe(true);
  });

  test('POST /api/auth/register registers an EMPLOYER with companyName', async () => {
    const { res } = await registerUserHelper({
      email: 'employer@example.com',
      role: 'EMPLOYER',
      companyName: 'CloudNova Labs'
    });

    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('EMPLOYER');
    expect(res.body.data.user.companyName).toBe('CloudNova Labs');
  });

  test('POST /api/auth/register rejects unsupported roles (only 2 roles allowed)', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: 'admin@example.com',
      password: 'StrongPass1',
      fullName: 'Fake Admin',
      role: 'ADMIN'
    });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('POST /api/auth/register returns 409 for duplicate email', async () => {
    await registerUserHelper({ email: 'dup@example.com' });
    const { res } = await registerUserHelper({ email: 'dup@example.com' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_EXISTS');
  });

  test('POST /api/auth/login authenticates valid credentials and returns JWT', async () => {
    const { payload } = await registerUserHelper({ email: 'login@example.com' });

    const res = await request(app).post('/api/auth/login').send({
      email: payload.email,
      password: payload.password
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeTruthy();
    expect(res.body.data.user.passwordHash).toBeUndefined();
  });

  test('POST /api/auth/login rejects incorrect credentials with 401', async () => {
    await registerUserHelper({ email: 'wrong@example.com' });

    const res = await request(app).post('/api/auth/login').send({
      email: 'wrong@example.com',
      password: 'WrongPassword123'
    });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  test('Protected routes reject missing, malformed, and expired JWT tokens', async () => {
    const noTokenRes = await request(app).get('/api/applications/me');
    expect(noTokenRes.status).toBe(401);

    const badTokenRes = await request(app)
      .get('/api/applications/me')
      .set('Authorization', 'Bearer not-a-valid-jwt');
    expect(badTokenRes.status).toBe(401);
    expect(badTokenRes.body.error.code).toBe('INVALID_TOKEN');

    const expiredToken = jwt.sign(
      { sub: '00000000-0000-0000-0000-000000000001', role: 'JOB_SEEKER', email: 'e@example.com' },
      process.env.JWT_SECRET,
      { expiresIn: -10 }
    );

    const expiredRes = await request(app)
      .get('/api/applications/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('TOKEN_EXPIRED');
  });
});
