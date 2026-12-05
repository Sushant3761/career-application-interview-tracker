import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { generateAccessToken } from '../../backend/utils/jwt';

const app = createApp();

describe('Dashboard user isolation', () => {
  const userA = 'dashboard-owner-A';
  const userB = 'dashboard-owner-B';
  const tokenA = generateAccessToken({ userId: userA, email: 'a@example.com' });
  const tokenB = generateAccessToken({ userId: userB, email: 'b@example.com' });

  beforeAll(async () => Database.initSchema());

  beforeEach(async () => {
    await Database.execute('DELETE FROM audit_logs');
    await Database.execute('DELETE FROM deadlines');
    await Database.execute('DELETE FROM applications');
    await Database.execute('DELETE FROM users');
    await Database.execute(
      'INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)',
      [userA, 'a@example.com', 'hash', 'A']
    );
    await Database.execute(
      'INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)',
      [userB, 'b@example.com', 'hash', 'B']
    );
    await Database.execute(
      'INSERT INTO applications (id, user_id, company_name, role_title, status) VALUES (?, ?, ?, ?, ?)',
      ['dashboard-app-A', userA, 'Company A', 'Engineer', 'APPLIED']
    );
    await Database.execute(
      'INSERT INTO applications (id, user_id, company_name, role_title, status) VALUES (?, ?, ?, ?, ?)',
      ['dashboard-app-B', userB, 'Company B private', 'Engineer', 'OFFER']
    );
    await Database.execute(
      `INSERT INTO deadlines (id, application_id, user_id, deadline_type, due_at, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      ['dashboard-deadline-B', 'dashboard-app-B', userB, 'INTERVIEW', '2099-06-01T10:00:00.000Z', 'PENDING']
    );
    await Database.execute(
      `INSERT INTO audit_logs (id, user_id, entity_name, entity_id, action, source_type)
       VALUES (?, ?, ?, ?, ?, ?)`,
      ['dashboard-audit-B', userB, 'Application', 'dashboard-app-B', 'CREATE', 'USER_PROVIDED']
    );
  });

  afterAll(async () => Database.close());

  it("never includes another user's counts, deadlines, or activity", async () => {
    const response = await request(app)
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(response.status).toBe(200);
    expect(response.body.data.summary.totalApplications).toBe(1);
    expect(response.body.data.summary.statusCounts.APPLIED).toBe(1);
    expect(response.body.data.summary.statusCounts.OFFER).toBe(0);
    expect(response.body.data.summary.openDeadlines).toBe(0);
    expect(response.body.data.upcomingDeadlines).toEqual([]);
    expect(response.body.data.recentActivity).toEqual([]);
    expect(JSON.stringify(response.body)).not.toContain('Company B private');
    expect(JSON.stringify(response.body)).not.toContain('dashboard-app-B');
  });
});
