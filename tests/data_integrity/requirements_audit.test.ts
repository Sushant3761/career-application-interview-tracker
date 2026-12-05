import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { AuditService } from '../../backend/services/audit.service';
import { generateAccessToken } from '../../backend/utils/jwt';

describe('Data Integrity Tests: Requirements Atomic Audit Logging', () => {
  const app = createApp();

  let accessToken: string;
  const userId = 'user-di-req-1';
  const appId = 'app-di-req-1';

  beforeAll(async () => {
    await Database.initSchema();
  });

  beforeEach(async () => {
    await Database.execute('DELETE FROM audit_logs');
    await Database.execute('DELETE FROM requirements');
    await Database.execute('DELETE FROM applications');
    await Database.execute('DELETE FROM users');

    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)`,
      [userId, 'auditreq@example.com', 'hash123', 'Audit Req User']
    );

    accessToken = generateAccessToken({ userId, email: 'auditreq@example.com' });

    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [appId, userId, 'Audit App Corp', 'Software Engineer']
    );
  });

  afterAll(async () => {
    await Database.close();
  });

  it('Creating a requirement MUST generate a CREATE audit log record atomically', async () => {
    const res = await request(app)
      .post(`/api/v1/applications/${appId}/requirements`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        reqCategory: 'MIN_CGPA',
        reqValue: '8.0',
        operator: 'MINIMUM',
        sourceType: 'USER_PROVIDED',
      });

    expect(res.status).toBe(201);
    const reqId = res.body.data.id;

    const auditRows = await Database.query(
      'SELECT * FROM audit_logs WHERE user_id = ? AND entity_name = ? AND entity_id = ?',
      [userId, 'Requirement', reqId]
    );

    expect(auditRows.length).toBe(1);
    expect(auditRows[0].action).toBe('CREATE');
    expect(auditRows[0].source_type).toBe('USER_PROVIDED');

    const newValue = JSON.parse(auditRows[0].new_value);
    expect(newValue.reqCategory).toBe('MIN_CGPA');
    expect(newValue.reqValue).toBe('8.0');
  });

  it('Updating a requirement MUST generate an UPDATE audit log record atomically', async () => {
    const createRes = await request(app)
      .post(`/api/v1/applications/${appId}/requirements`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        reqCategory: 'MIN_CGPA',
        reqValue: '8.0',
        operator: 'MINIMUM',
      });

    const reqId = createRes.body.data.id;

    const updateRes = await request(app)
      .put(`/api/v1/applications/${appId}/requirements/${reqId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        reqValue: '8.5',
      });

    expect(updateRes.status).toBe(200);

    const auditRows = await Database.query(
      "SELECT * FROM audit_logs WHERE user_id = ? AND entity_name = ? AND entity_id = ? AND action = 'UPDATE'",
      [userId, 'Requirement', reqId]
    );

    expect(auditRows.length).toBe(1);
    const oldValue = JSON.parse(auditRows[0].old_value);
    const newValue = JSON.parse(auditRows[0].new_value);

    expect(oldValue.reqValue).toBe('8.0');
    expect(newValue.reqValue).toBe('8.5');
  });

  it('Deleting a requirement MUST generate a DELETE audit log record atomically', async () => {
    const createRes = await request(app)
      .post(`/api/v1/applications/${appId}/requirements`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        reqCategory: 'DEGREE',
        reqValue: 'B.Tech',
      });

    const reqId = createRes.body.data.id;

    const deleteRes = await request(app)
      .delete(`/api/v1/applications/${appId}/requirements/${reqId}`)
      .set('Authorization', `Bearer ${accessToken}`);

    expect(deleteRes.status).toBe(200);

    const auditRows = await Database.query(
      "SELECT * FROM audit_logs WHERE user_id = ? AND entity_name = ? AND entity_id = ? AND action = 'DELETE'",
      [userId, 'Requirement', reqId]
    );

    expect(auditRows.length).toBe(1);
    expect(auditRows[0].action).toBe('DELETE');
  });

  it('Transaction Rollback: If audit log insertion fails, requirement creation MUST roll back', async () => {
    const spy = jest.spyOn(AuditService, 'logInTransaction').mockImplementationOnce(() => {
      throw new Error('Database transaction audit failure simulated');
    });

    const res = await request(app)
      .post(`/api/v1/applications/${appId}/requirements`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        reqCategory: 'MIN_CGPA',
        reqValue: '9.9',
      });

    expect(res.status).toBe(500);

    const reqRows = await Database.query(
      "SELECT * FROM requirements WHERE req_value = '9.9'"
    );
    expect(reqRows.length).toBe(0);

    spy.mockRestore();
  });
});
