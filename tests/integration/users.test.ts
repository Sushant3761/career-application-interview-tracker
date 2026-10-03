import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';

describe('User Profile Integration API Tests', () => {
  const app = createApp();
  let accessToken: string;
  let userId: string;

  beforeAll(async () => {
    await Database.initSchema();
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'jane.smith@example.com',
        password: 'Password123!',
        fullName: 'Jane Smith',
      });
    accessToken = regRes.body.data.accessToken;
    userId = regRes.body.data.userId;
  });

  afterAll(async () => {
    await Database.close();
  });

  it('should fetch user profile and report NOT PROVIDED for unset fields', async () => {
    const res = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.fullName).toBe('Jane Smith');
    expect(res.body.data.educationDegree).toBe('NOT PROVIDED');
    expect(res.body.data.graduationYear).toBe('NOT PROVIDED');
    expect(res.body.data.skillsList).toEqual([]);
  });

  it('should update user profile and create audit record in transaction', async () => {
    const updatePayload = {
      educationDegree: 'Bachelor of Science',
      educationBranch: 'Computer Science',
      graduationYear: 2026,
      cgpa: 3.9,
      skillsList: ['TypeScript', 'Node.js', 'React', 'SQLite'],
    };

    const res = await request(app)
      .put('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send(updatePayload);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.educationDegree).toBe('Bachelor of Science');
    expect(res.body.data.graduationYear).toBe(2026);
    expect(res.body.data.skillsList).toEqual(['TypeScript', 'Node.js', 'React', 'SQLite']);

    // Verify Audit Log entry was created
    const auditLogs = await Database.query(
      'SELECT * FROM audit_logs WHERE user_id = ? AND entity_name = ?',
      [userId, 'UserProfile']
    );
    expect(auditLogs.length).toBeGreaterThan(0);
    expect(auditLogs[0].action).toBe('UPDATE');
  });

  it('should reject unauthorized access without token', async () => {
    const res = await request(app).get('/api/v1/users/me');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});
