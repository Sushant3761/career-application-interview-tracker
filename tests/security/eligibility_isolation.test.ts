import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { generateAccessToken } from '../../backend/utils/jwt';

describe('Security Audit: Eligibility & Requirements Ownership Isolation', () => {
  const app = createApp();

  let userAToken: string;
  let userBToken: string;
  const userAId = 'user-sec-elig-A';
  const userBId = 'user-sec-elig-B';
  const appAId = 'app-sec-elig-A';
  let reqAId: string;

  beforeAll(async () => {
    await Database.initSchema();
    await Database.execute('DELETE FROM audit_logs');
    await Database.execute('DELETE FROM requirements');
    await Database.execute('DELETE FROM applications');
    await Database.execute('DELETE FROM users');

    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)`,
      [userAId, 'usera@example.com', 'hashA', 'User A']
    );
    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)`,
      [userBId, 'userb@example.com', 'hashB', 'User B']
    );

    userAToken = generateAccessToken({ userId: userAId, email: 'usera@example.com' });
    userBToken = generateAccessToken({ userId: userBId, email: 'userb@example.com' });

    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [appAId, userAId, 'User A Corp', 'Developer']
    );

    // Create requirement for User A
    const reqRes = await request(app)
      .post(`/api/v1/applications/${appAId}/requirements`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        reqCategory: 'MIN_CGPA',
        reqValue: '8.0',
        operator: 'MINIMUM',
      });

    reqAId = reqRes.body.data.id;
  });

  afterAll(async () => {
    await Database.close();
  });

  it('User B GET /api/v1/applications/:id/requirements must receive 404 NOT_FOUND for User A application', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appAId}/requirements`)
      .set('Authorization', `Bearer ${userBToken}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('User B POST /api/v1/applications/:id/requirements must receive 404 NOT_FOUND when attempting to add requirement to User A application', async () => {
    const res = await request(app)
      .post(`/api/v1/applications/${appAId}/requirements`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        reqCategory: 'DEGREE',
        reqValue: 'B.Tech',
      });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('User B PUT /api/v1/applications/:id/requirements/:reqId must NOT be able to modify User A requirement', async () => {
    const res = await request(app)
      .put(`/api/v1/applications/${appAId}/requirements/${reqAId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ reqValue: '5.0' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);

    // Verify User A requirement was not modified
    const verifyRes = await request(app)
      .get(`/api/v1/applications/${appAId}/requirements`)
      .set('Authorization', `Bearer ${userAToken}`);

    expect(verifyRes.body.data[0].reqValue).toBe('8.0');
  });

  it('User B DELETE /api/v1/applications/:id/requirements/:reqId must NOT be able to delete User A requirement', async () => {
    const res = await request(app)
      .delete(`/api/v1/applications/${appAId}/requirements/${reqAId}`)
      .set('Authorization', `Bearer ${userBToken}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);

    // Verify requirement still exists
    const verifyRes = await request(app)
      .get(`/api/v1/applications/${appAId}/requirements`)
      .set('Authorization', `Bearer ${userAToken}`);

    expect(verifyRes.body.data).toHaveLength(1);
  });

  it('User B GET /api/v1/applications/:id/eligibility must receive 404 NOT_FOUND for User A application', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appAId}/eligibility`)
      .set('Authorization', `Bearer ${userBToken}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('Ownership Spoofing: Submitting arbitrary user_id in payload must be IGNORED', async () => {
    const res = await request(app)
      .post(`/api/v1/applications/${appAId}/requirements`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        reqCategory: 'BRANCH',
        reqValue: 'Computer Science',
        userId: userBId, // Spoof attempt
      });

    expect(res.status).toBe(201);
    expect(res.body.data.userId).toBe(userAId);
    expect(res.body.data.userId).not.toBe(userBId);
  });

  it('Unauthenticated request to eligibility endpoint must be rejected with 401 UNAUTHORIZED', async () => {
    const res = await request(app).get(`/api/v1/applications/${appAId}/eligibility`);
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});
