import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { generateAccessToken } from '../../backend/utils/jwt';

const app = createApp();

describe('Dashboard read-only integrity', () => {
  const userId = 'dashboard-readonly-user';
  const token = generateAccessToken({ userId, email: 'readonly@example.com' });

  beforeAll(async () => Database.initSchema());

  beforeEach(async () => {
    await Database.execute('DELETE FROM audit_logs');
    await Database.execute('DELETE FROM deadlines');
    await Database.execute('DELETE FROM applications');
    await Database.execute('DELETE FROM users');
    await Database.execute(
      'INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)',
      [userId, 'readonly@example.com', 'hash', 'Readonly']
    );
    await Database.execute(
      'INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)',
      ['dashboard-readonly-app', userId, 'Example', 'Analyst']
    );
  });

  afterAll(async () => Database.close());

  it('does not mutate users, applications, deadlines, or audit logs', async () => {
    const before = {
      users: await Database.query('SELECT * FROM users ORDER BY id'),
      applications: await Database.query('SELECT * FROM applications ORDER BY id'),
      deadlines: await Database.query('SELECT * FROM deadlines ORDER BY id'),
      auditLogs: await Database.query('SELECT * FROM audit_logs ORDER BY id'),
    };

    const response = await request(app)
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(await Database.query('SELECT * FROM users ORDER BY id')).toEqual(before.users);
    expect(await Database.query('SELECT * FROM applications ORDER BY id')).toEqual(before.applications);
    expect(await Database.query('SELECT * FROM deadlines ORDER BY id')).toEqual(before.deadlines);
    expect(await Database.query('SELECT * FROM audit_logs ORDER BY id')).toEqual(before.auditLogs);
  });
});
