import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';

describe('Integration Tests: Application Management API', () => {
  const app = createApp();
  let accessToken: string;
  let userId: string;
  let createdAppId: string;

  beforeAll(async () => {
    await Database.initSchema();

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'appmanager@example.com',
        password: 'Password123!',
        fullName: 'App Manager',
      });
    accessToken = regRes.body.data.accessToken;
    userId = regRes.body.data.userId;
  });

  afterAll(async () => {
    await Database.close();
  });

  it('POST /api/v1/applications - should create a new application with default status SAVED', async () => {
    const payload = {
      companyName: 'TechCorp',
      roleTitle: 'Backend Engineer',
      location: 'San Francisco, CA',
      workMode: 'HYBRID',
      employmentType: 'FULL_TIME',
      jobUrl: 'https://techcorp.jobs/101',
      notes: 'Applied via referral',
    };

    const res = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${accessToken}`)
      .send(payload);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.companyName).toBe('TechCorp');
    expect(res.body.data.roleTitle).toBe('Backend Engineer');
    expect(res.body.data.status).toBe('SAVED');
    expect(res.body.data.sourceType).toBe('USER_PROVIDED');
    expect(res.body.data.userId).toBe(userId);

    createdAppId = res.body.data.id;
  });

  it('GET /api/v1/applications - should list applications belonging to the user', async () => {
    const res = await request(app)
      .get('/api/v1/applications')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBe(1);
    expect(res.body.data[0].id).toBe(createdAppId);
    expect(res.body.pagination).toBeDefined();
    expect(res.body.pagination.total).toBe(1);
  });

  it('GET /api/v1/applications/:id - should retrieve details of the created application', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${createdAppId}`)
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBe(createdAppId);
    expect(res.body.data.companyName).toBe('TechCorp');
  });

  it('PUT /api/v1/applications/:id - should update application details', async () => {
    const updatePayload = {
      companyName: 'TechCorp International',
      roleTitle: 'Senior Backend Engineer',
      location: 'Remote, US',
      workMode: 'REMOTE',
    };

    const res = await request(app)
      .put(`/api/v1/applications/${createdAppId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send(updatePayload);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.companyName).toBe('TechCorp International');
    expect(res.body.data.roleTitle).toBe('Senior Backend Engineer');
    expect(res.body.data.workMode).toBe('REMOTE');
  });

  it('PATCH /api/v1/applications/:id/status - should transition status SAVED -> APPLYING -> APPLIED', async () => {
    // SAVED -> APPLYING
    const res1 = await request(app)
      .patch(`/api/v1/applications/${createdAppId}/status`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ status: 'APPLYING' });

    expect(res1.status).toBe(200);
    expect(res1.body.success).toBe(true);
    expect(res1.body.data.status).toBe('APPLYING');

    // APPLYING -> APPLIED
    const res2 = await request(app)
      .patch(`/api/v1/applications/${createdAppId}/status`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ status: 'APPLIED' });

    expect(res2.status).toBe(200);
    expect(res2.body.success).toBe(true);
    expect(res2.body.data.status).toBe('APPLIED');
    expect(res2.body.data.dateApplied).toBeDefined();
  });

  it('PATCH /api/v1/applications/:id/status - should reject invalid status transition (APPLIED -> SAVED)', async () => {
    const res = await request(app)
      .patch(`/api/v1/applications/${createdAppId}/status`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ status: 'SAVED' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('PATCH /api/v1/applications/:id/status - should reject invalid status string', async () => {
    const res = await request(app)
      .patch(`/api/v1/applications/${createdAppId}/status`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ status: 'INTERVIEWING' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('GET /api/v1/applications - should filter applications by status and search keyword', async () => {
    const resFilter = await request(app)
      .get('/api/v1/applications?status=APPLIED&search=TechCorp')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(resFilter.status).toBe(200);
    expect(resFilter.body.data.length).toBe(1);

    const resEmptyFilter = await request(app)
      .get('/api/v1/applications?status=REJECTED')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(resEmptyFilter.status).toBe(200);
    expect(resEmptyFilter.body.data.length).toBe(0);
  });

  it('GET /api/v1/applications/:id - should reject non-existent application ID with 404', async () => {
    const res = await request(app)
      .get('/api/v1/applications/non-existent-uuid-123')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('All endpoints should reject requests without Authorization header with 401', async () => {
    const resGet = await request(app).get('/api/v1/applications');
    expect(resGet.status).toBe(401);

    const resPost = await request(app).post('/api/v1/applications').send({ companyName: 'A', roleTitle: 'B' });
    expect(resPost.status).toBe(401);

    const resPut = await request(app).put(`/api/v1/applications/${createdAppId}`).send({ companyName: 'A' });
    expect(resPut.status).toBe(401);

    const resPatch = await request(app).patch(`/api/v1/applications/${createdAppId}/status`).send({ status: 'OA' });
    expect(resPatch.status).toBe(401);
  });
});
