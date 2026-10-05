import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';

describe('Security Audit: Application Ownership Isolation & Security Safeguards', () => {
  const app = createApp();

  let userAToken: string;
  let userBToken: string;
  let userAId: string;
  let userBId: string;
  let appAId: string;

  beforeAll(async () => {
    await Database.initSchema();

    // Register User A
    const uA = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'userA@example.com', password: 'Password123!', fullName: 'User A' });
    userAToken = uA.body.data.accessToken;
    userAId = uA.body.data.userId;

    // Register User B
    const uB = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'userB@example.com', password: 'Password123!', fullName: 'User B' });
    userBToken = uB.body.data.accessToken;
    userBId = uB.body.data.userId;

    // Create application for User A
    const appA = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        companyName: 'User A Company',
        roleTitle: 'Software Developer',
        status: 'SAVED',
      });
    appAId = appA.body.data.id;
  });

  afterAll(async () => {
    await Database.close();
  });

  it('User B GET /api/v1/applications must NEVER see User A applications', async () => {
    const res = await request(app)
      .get('/api/v1/applications')
      .set('Authorization', `Bearer ${userBToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBe(0);
  });

  it('User B GET /api/v1/applications/:id must receive 404 NOT_FOUND when requesting User A application', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appAId}`)
      .set('Authorization', `Bearer ${userBToken}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('User B PUT /api/v1/applications/:id must NOT be able to modify User A application', async () => {
    const res = await request(app)
      .put(`/api/v1/applications/${appAId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ companyName: 'Hacked Company Name' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);

    // Verify User A application was not modified
    const verifyRes = await request(app)
      .get(`/api/v1/applications/${appAId}`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(verifyRes.body.data.companyName).toBe('User A Company');
  });

  it('User B PATCH /api/v1/applications/:id/status must NOT be able to change status of User A application', async () => {
    const res = await request(app)
      .patch(`/api/v1/applications/${appAId}/status`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ status: 'APPLYING' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);

    // Verify status was unchanged
    const verifyRes = await request(app)
      .get(`/api/v1/applications/${appAId}`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(verifyRes.body.data.status).toBe('SAVED');
  });

  it('Ownership Spoofing: Submitting arbitrary user_id in POST payload must be IGNORED', async () => {
    const res = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        companyName: 'Spoof Test Corp',
        roleTitle: 'Engineer',
        userId: userBId, // Attempt to assign ownership to User B
      });

    expect(res.status).toBe(201);
    expect(res.body.data.userId).toBe(userAId); // Ownership MUST belong to User A (JWT holder)
    expect(res.body.data.userId).not.toBe(userBId);
  });

  it('Ownership Spoofing: Submitting arbitrary user_id in PUT payload must be IGNORED', async () => {
    const res = await request(app)
      .put(`/api/v1/applications/${appAId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        userId: userBId, // Attempt to transfer ownership
        companyName: 'Updated Company Name',
      });

    expect(res.status).toBe(200);
    expect(res.body.data.userId).toBe(userAId);
    expect(res.body.data.userId).not.toBe(userBId);
  });

  it('SQL Injection attempt in query parameters must be neutralized safely', async () => {
    const res = await request(app)
      .get("/api/v1/applications?search=' OR '1'='1")
      .set('Authorization', `Bearer ${userAToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    // Should not dump other users' data or crash
  });
});
