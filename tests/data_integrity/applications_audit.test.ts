import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { AuditService } from '../../backend/services/audit.service';

describe('Data Integrity Tests: Applications Atomic Audit Logging & Provenance', () => {
  const app = createApp();

  let accessToken: string;
  let userId: string;

  beforeAll(async () => {
    await Database.initSchema();

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: 'audituser@example.com',
        password: 'Password123!',
        fullName: 'Audit User',
      });
    accessToken = regRes.body.data.accessToken;
    userId = regRes.body.data.userId;
  });

  afterAll(async () => {
    await Database.close();
  });

  it('Creating an application MUST generate a CREATE audit log record atomically', async () => {
    const res = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        companyName: 'AuditCorp',
        roleTitle: 'QA Lead',
        sourceType: 'USER_PROVIDED',
      });

    expect(res.status).toBe(201);
    const appId = res.body.data.id;

    const auditRows = await Database.query(
      'SELECT * FROM audit_logs WHERE user_id = ? AND entity_name = ? AND entity_id = ?',
      [userId, 'Application', appId]
    );

    expect(auditRows.length).toBe(1);
    expect(auditRows[0].action).toBe('CREATE');
    expect(auditRows[0].source_type).toBe('USER_PROVIDED');

    const newValue = JSON.parse(auditRows[0].new_value);
    expect(newValue.companyName).toBe('AuditCorp');
    expect(newValue.roleTitle).toBe('QA Lead');
  });

  it('Updating an application MUST generate an UPDATE audit log record with oldValue and newValue', async () => {
    // Create app
    const createRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ companyName: 'OriginalCorp', roleTitle: 'Dev' });
    const appId = createRes.body.data.id;

    // Update app
    const updateRes = await request(app)
      .put(`/api/v1/applications/${appId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ companyName: 'UpdatedCorp', roleTitle: 'Lead Dev' });

    expect(updateRes.status).toBe(200);

    const auditRows = await Database.query(
      "SELECT * FROM audit_logs WHERE user_id = ? AND entity_name = ? AND entity_id = ? AND action = 'UPDATE'",
      [userId, 'Application', appId]
    );

    expect(auditRows.length).toBe(1);
    const oldValue = JSON.parse(auditRows[0].old_value);
    const newValue = JSON.parse(auditRows[0].new_value);

    expect(oldValue.companyName).toBe('OriginalCorp');
    expect(newValue.companyName).toBe('UpdatedCorp');
  });

  it('Changing status MUST generate a STATUS_CHANGE audit log record', async () => {
    const createRes = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ companyName: 'StatusCorp', roleTitle: 'Analyst', status: 'SAVED' });
    const appId = createRes.body.data.id;

    const statusRes = await request(app)
      .patch(`/api/v1/applications/${appId}/status`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ status: 'APPLYING' });

    expect(statusRes.status).toBe(200);

    const auditRows = await Database.query(
      "SELECT * FROM audit_logs WHERE user_id = ? AND entity_name = ? AND entity_id = ? AND action = 'STATUS_CHANGE'",
      [userId, 'Application', appId]
    );

    expect(auditRows.length).toBe(1);
    const oldValue = JSON.parse(auditRows[0].old_value);
    const newValue = JSON.parse(auditRows[0].new_value);

    expect(oldValue.status).toBe('SAVED');
    expect(newValue.status).toBe('APPLYING');
  });

  it('Transaction Rollback: If audit log insertion fails, application creation MUST be rolled back', async () => {
    const spy = jest.spyOn(AuditService, 'logInTransaction').mockImplementationOnce(() => {
      throw new Error('Database transaction audit failure simulated');
    });

    const res = await request(app)
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ companyName: 'FailCorp', roleTitle: 'Failed App' });

    expect(res.status).toBe(500);

    // Verify application was rolled back and NOT persisted in database
    const appRows = await Database.query(
      "SELECT * FROM applications WHERE company_name = 'FailCorp'"
    );
    expect(appRows.length).toBe(0);

    spy.mockRestore();
  });
});
