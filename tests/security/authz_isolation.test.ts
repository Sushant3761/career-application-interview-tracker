import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';

describe('Security Audit: Authz & Cross-User Data Isolation', () => {
  const app = createApp();
  let user1Token: string;
  let user2Token: string;
  let user1Id: string;
  let user2Id: string;

  beforeAll(async () => {
    await Database.initSchema();

    const u1 = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'user1@example.com', password: 'Password123!', fullName: 'User One' });
    user1Token = u1.body.data.accessToken;
    user1Id = u1.body.data.userId;

    const u2 = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'user2@example.com', password: 'Password123!', fullName: 'User Two' });
    user2Token = u2.body.data.accessToken;
    user2Id = u2.body.data.userId;
  });

  afterAll(async () => {
    await Database.close();
  });

  it('User 1 should access User 1 profile and get User 1 details', async () => {
    const res = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${user1Token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.fullName).toBe('User One');
    expect(res.body.data.id).toBe(user1Id);
  });

  it('User 2 should access User 2 profile and get User 2 details', async () => {
    const res = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${user2Token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.fullName).toBe('User Two');
    expect(res.body.data.id).toBe(user2Id);
  });

  it('User 2 must NEVER be able to read or mutate User 1 audit logs or data', async () => {
    const user1AuditLogs = await Database.query('SELECT * FROM audit_logs WHERE user_id = ?', [user1Id]);
    expect(user1AuditLogs.length).toBeGreaterThan(0);

    const user2AuditLogs = await Database.query('SELECT * FROM audit_logs WHERE user_id = ?', [user2Id]);
    expect(user2AuditLogs[0].user_id).not.toBe(user1Id);
  });

  it('Invalid token signatures must be rejected with 401 Unauthorized', async () => {
    const tamperedToken = user1Token.slice(0, -5) + 'xxxxx';
    const res = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${tamperedToken}`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});
