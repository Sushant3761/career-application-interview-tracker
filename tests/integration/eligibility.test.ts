import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { generateAccessToken } from '../../backend/utils/jwt';

const app = createApp();

describe('Eligibility & Requirements API Integration Tests', () => {
  let user1Token: string;
  let user2Token: string;
  const user1Id = 'user-integ-elig-1';
  const user2Id = 'user-integ-elig-2';
  const user1AppId = 'app-integ-elig-1';
  const user2AppId = 'app-integ-elig-2';

  beforeAll(async () => {
    await Database.initSchema();
  });

  beforeEach(async () => {
    await Database.execute('DELETE FROM audit_logs');
    await Database.execute('DELETE FROM requirements');
    await Database.execute('DELETE FROM applications');
    await Database.execute('DELETE FROM users');

    // Create user 1 with full eligible profile
    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name, education_degree, education_branch, graduation_year, cgpa, skills_list)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user1Id,
        'user1@example.com',
        'hash1',
        'User One',
        'Bachelor of Technology',
        'Computer Science',
        2025,
        8.8,
        JSON.stringify(['TypeScript', 'React', 'Node.js']),
      ]
    );

    // Create user 2
    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name, education_degree, education_branch, graduation_year, cgpa, skills_list)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user2Id,
        'user2@example.com',
        'hash2',
        'User Two',
        'Bachelor of Science',
        'Physics',
        2024,
        6.5,
        JSON.stringify(['Python']),
      ]
    );

    user1Token = generateAccessToken({ userId: user1Id, email: 'user1@example.com' });
    user2Token = generateAccessToken({ userId: user2Id, email: 'user2@example.com' });

    // Applications
    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [user1AppId, user1Id, 'Alpha Inc', 'Frontend Dev']
    );
    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [user2AppId, user2Id, 'Beta LLC', 'Data Analyst']
    );
  });

  afterAll(async () => {
    await Database.close();
  });

  describe('Requirements CRUD Endpoints', () => {
    it('should create requirement for application owner', async () => {
      const res = await request(app)
        .post(`/api/v1/applications/${user1AppId}/requirements`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          reqCategory: 'MIN_CGPA',
          reqValue: '8.0',
          operator: 'MINIMUM',
          isMandatory: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.reqCategory).toBe('MIN_CGPA');
      expect(res.body.data.operator).toBe('MINIMUM');
      expect(res.body.data.humanVerified).toBe(true);
    });

    it('should list requirements for application', async () => {
      await request(app)
        .post(`/api/v1/applications/${user1AppId}/requirements`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          reqCategory: 'DEGREE',
          reqValue: 'Bachelor of Technology',
          operator: 'EXACT_MATCH',
        });

      const res = await request(app)
        .get(`/api/v1/applications/${user1AppId}/requirements`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].reqCategory).toBe('DEGREE');
    });

    it('should update existing requirement', async () => {
      const createRes = await request(app)
        .post(`/api/v1/applications/${user1AppId}/requirements`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          reqCategory: 'MIN_CGPA',
          reqValue: '7.5',
          operator: 'MINIMUM',
        });

      const reqId = createRes.body.data.id;

      const updateRes = await request(app)
        .put(`/api/v1/applications/${user1AppId}/requirements/${reqId}`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          reqValue: '8.5',
        });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.success).toBe(true);
      expect(updateRes.body.data.reqValue).toBe('8.5');
    });

    it('should delete existing requirement', async () => {
      const createRes = await request(app)
        .post(`/api/v1/applications/${user1AppId}/requirements`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          reqCategory: 'MIN_CGPA',
          reqValue: '7.5',
          operator: 'MINIMUM',
        });

      const reqId = createRes.body.data.id;

      const deleteRes = await request(app)
        .delete(`/api/v1/applications/${user1AppId}/requirements/${reqId}`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(deleteRes.status).toBe(200);
      expect(deleteRes.body.success).toBe(true);

      const listRes = await request(app)
        .get(`/api/v1/applications/${user1AppId}/requirements`)
        .set('Authorization', `Bearer ${user1Token}`);
      expect(listRes.body.data).toHaveLength(0);
    });

    it('should reject creating requirement with incompatible category and operator', async () => {
      const res = await request(app)
        .post(`/api/v1/applications/${user1AppId}/requirements`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          reqCategory: 'MIN_CGPA',
          reqValue: '8.0',
          operator: 'CONTAINS', // Invalid combination
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('Eligibility Evaluation Endpoint (GET /api/v1/applications/:id/eligibility)', () => {
    it('should return ELIGIBLE when user profile satisfies all mandatory requirements', async () => {
      await request(app)
        .post(`/api/v1/applications/${user1AppId}/requirements`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          reqCategory: 'DEGREE',
          reqValue: 'Bachelor of Technology',
          operator: 'EXACT_MATCH',
          isMandatory: true,
        });

      await request(app)
        .post(`/api/v1/applications/${user1AppId}/requirements`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          reqCategory: 'MIN_CGPA',
          reqValue: '8.0',
          operator: 'MINIMUM',
          isMandatory: true,
        });

      const res = await request(app)
        .get(`/api/v1/applications/${user1AppId}/eligibility`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.result).toBe('ELIGIBLE');
      expect(res.body.data.metRequirements).toHaveLength(2);
      expect(res.body.data.sourceType).toBe('SYSTEM_CALCULATED');
    });

    it('should return NOT_ELIGIBLE when user profile fails a mandatory requirement', async () => {
      await request(app)
        .post(`/api/v1/applications/${user1AppId}/requirements`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          reqCategory: 'MIN_CGPA',
          reqValue: '9.5',
          operator: 'MINIMUM',
          isMandatory: true,
        });

      const res = await request(app)
        .get(`/api/v1/applications/${user1AppId}/eligibility`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.result).toBe('NOT_ELIGIBLE');
      expect(res.body.data.failedRequirements).toHaveLength(1);
    });
  });
});
