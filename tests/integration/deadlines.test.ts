import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { generateAccessToken } from '../../backend/utils/jwt';

const app = createApp();

describe('Deadlines API Integration Tests (/api/v1/deadlines)', () => {
  let user1Token: string;
  let user2Token: string;
  const user1Id = 'user-integration-1';
  const user2Id = 'user-integration-2';
  const user1AppId = 'app-user1-1';
  const user2AppId = 'app-user2-1';

  beforeAll(async () => {
    await Database.initSchema();

    // Clean up tables
    await Database.execute('DELETE FROM audit_logs');
    await Database.execute('DELETE FROM deadlines');
    await Database.execute('DELETE FROM applications');
    await Database.execute('DELETE FROM users');

    // Create test users
    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)`,
      [user1Id, 'user1@example.com', 'hash1', 'Integration User 1']
    );
    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)`,
      [user2Id, 'user2@example.com', 'hash2', 'Integration User 2']
    );

    // Generate JWT tokens
    user1Token = generateAccessToken({ userId: user1Id, email: 'user1@example.com' });
    user2Token = generateAccessToken({ userId: user2Id, email: 'user2@example.com' });

    // Create test applications
    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [user1AppId, user1Id, 'Acme Corp', 'Software Engineer']
    );
    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [user2AppId, user2Id, 'Global Tech', 'Backend Developer']
    );
  });

  afterAll(async () => {
    await Database.close();
  });

  describe('Authentication Enforcement', () => {
    it('should reject GET /api/v1/deadlines without JWT', async () => {
      const res = await request(app).get('/api/v1/deadlines');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should reject POST /api/v1/deadlines without JWT', async () => {
      const res = await request(app).post('/api/v1/deadlines').send({
        applicationId: user1AppId,
        deadlineType: 'OA',
        dueAt: '2026-10-20T23:59:00Z',
      });
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/deadlines', () => {
    it('should create a new deadline with valid payload and owner token', async () => {
      const dueAt = new Date(Date.now() + 86400000 * 2).toISOString(); // 2 days in future
      const res = await request(app)
        .post('/api/v1/deadlines')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          applicationId: user1AppId,
          deadlineType: 'OA',
          dueAt,
          description: 'HackerRank Assessment',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.applicationId).toBe(user1AppId);
      expect(res.body.data.userId).toBe(user1Id);
      expect(res.body.data.deadlineType).toBe('OA');
      expect(res.body.data.timeframe).toBe('NEXT_3_DAYS');
    });

    it('should reject creating a deadline for non-existent application', async () => {
      const res = await request(app)
        .post('/api/v1/deadlines')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          applicationId: 'non-existent-app-id',
          deadlineType: 'INTERVIEW',
          dueAt: '2026-10-25T10:00:00Z',
        });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('should reject creating a deadline for another user application', async () => {
      const res = await request(app)
        .post('/api/v1/deadlines')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          applicationId: user2AppId, // belongs to user2
          deadlineType: 'INTERVIEW',
          dueAt: '2026-10-25T10:00:00Z',
        });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('should reject invalid deadlineType', async () => {
      const res = await request(app)
        .post('/api/v1/deadlines')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          applicationId: user1AppId,
          deadlineType: 'FAKED_TYPE',
          dueAt: '2026-10-25T10:00:00Z',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should reject vague dueAt timestamp such as "tomorrow"', async () => {
      const res = await request(app)
        .post('/api/v1/deadlines')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          applicationId: user1AppId,
          deadlineType: 'APPLICATION',
          dueAt: 'tomorrow',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/v1/deadlines', () => {
    it('should return deadlines belonging to the authenticated user only', async () => {
      const res = await request(app)
        .get('/api/v1/deadlines')
        .set('Authorization', `Bearer ${user1Token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.pagination).toBeDefined();
      expect(res.body.data.every((d: any) => d.userId === user1Id)).toBe(true);
    });

    it('should filter deadlines by query parameter timeframe', async () => {
      const res = await request(app)
        .get('/api/v1/deadlines?timeframe=next_3_days')
        .set('Authorization', `Bearer ${user1Token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.every((d: any) => d.timeframe === 'NEXT_3_DAYS')).toBe(true);
    });

    it('should return empty collection for user with no deadlines', async () => {
      const res = await request(app)
        .get('/api/v1/deadlines')
        .set('Authorization', `Bearer ${user2Token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toEqual([]);
    });
  });

  describe('GET /api/v1/deadlines/:id', () => {
    it('should fetch deadline details for owner', async () => {
      const createRes = await request(app)
        .post('/api/v1/deadlines')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          applicationId: user1AppId,
          deadlineType: 'DOCUMENT',
          dueAt: '2026-10-30T17:00:00Z',
          description: 'Submit transcripts',
        });

      const deadlineId = createRes.body.data.id;

      const getRes = await request(app)
        .get(`/api/v1/deadlines/${deadlineId}`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(getRes.status).toBe(200);
      expect(getRes.body.success).toBe(true);
      expect(getRes.body.data.id).toBe(deadlineId);
      expect(getRes.body.data.description).toBe('Submit transcripts');
    });

    it('should reject access to deadline owned by another user', async () => {
      const createRes = await request(app)
        .post('/api/v1/deadlines')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          applicationId: user1AppId,
          deadlineType: 'INTERVIEW',
          dueAt: '2026-10-28T14:00:00Z',
        });

      const deadlineId = createRes.body.data.id;

      const getRes = await request(app)
        .get(`/api/v1/deadlines/${deadlineId}`)
        .set('Authorization', `Bearer ${user2Token}`);

      expect(getRes.status).toBe(404);
      expect(getRes.body.success).toBe(false);
    });
  });
});
