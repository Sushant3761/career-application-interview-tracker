import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { generateAccessToken } from '../../backend/utils/jwt';

const app = createApp();

describe('Dashboard API', () => {
  const userId = 'dashboard-user-1';
  const applicationId = 'dashboard-app-1';
  let token: string;

  beforeAll(async () => Database.initSchema());

  beforeEach(async () => {
    await Database.execute('DELETE FROM audit_logs');
    await Database.execute('DELETE FROM deadlines');
    await Database.execute('DELETE FROM applications');
    await Database.execute('DELETE FROM users');
    await Database.execute(
      'INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)',
      [userId, 'dashboard@example.com', 'hash', 'Dashboard User']
    );
    token = generateAccessToken({ userId, email: 'dashboard@example.com' });
  });

  afterAll(async () => Database.close());

  it('requires a valid access token', async () => {
    const response = await request(app).get('/api/v1/dashboard');
    expect(response.status).toBe(401);
  });

  it('returns zero-safe statistics, upcoming deadlines, and activity without sensitive audit values', async () => {
    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title, status)
       VALUES (?, ?, ?, ?, ?)`,
      [applicationId, userId, 'Northstar', 'Engineer', 'APPLIED']
    );
    await Database.execute(
      `INSERT INTO deadlines (id, application_id, user_id, deadline_type, due_at, status, description)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['dashboard-deadline-1', applicationId, userId, 'INTERVIEW', '2099-06-01T10:00:00.000Z', 'PENDING', 'Technical round']
    );
    await Database.execute(
      `INSERT INTO audit_logs (id, user_id, entity_name, entity_id, action, old_value, new_value, source_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ['dashboard-audit-1', userId, 'Application', applicationId, 'CREATE', null, '{"private":"do not return"}', 'USER_PROVIDED']
    );

    const response = await request(app)
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.sourceType).toBe('SYSTEM_CALCULATED');
    expect(response.body.data.summary).toMatchObject({
      totalApplications: 1,
      openDeadlines: 1,
      statusCounts: { APPLIED: 1, SAVED: 0, OFFER: 0 },
    });
    expect(response.body.data.upcomingDeadlines).toEqual([
      expect.objectContaining({ companyName: 'Northstar', deadlineType: 'INTERVIEW' }),
    ]);
    expect(response.body.data.recentActivity[0]).toMatchObject({
      entityName: 'Application',
      action: 'CREATE',
    });
    expect(JSON.stringify(response.body)).not.toContain('do not return');
    expect(response.body.data.summary.statusCounts).toHaveProperty('EXPIRED', 0);
  });

  it('returns a valid empty dashboard for a user without records', async () => {
    const response = await request(app)
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.summary.totalApplications).toBe(0);
    expect(response.body.data.summary.openDeadlines).toBe(0);
    expect(response.body.data.upcomingDeadlines).toEqual([]);
    expect(response.body.data.recentActivity).toEqual([]);
  });
});
