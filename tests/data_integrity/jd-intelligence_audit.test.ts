import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { AuditService } from '../../backend/services/audit.service';
import { generateAccessToken } from '../../backend/utils/jwt';

describe('Data Integrity Tests: JD Intelligence Atomic Transaction & Audit Logging', () => {
  const app = createApp();

  const userId = 'user-di-jd-1';
  const appId = 'app-di-jd-1';
  let token: string;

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
      [userId, 'dijd@example.com', 'hash123', 'DI JD User']
    );

    token = generateAccessToken({ userId, email: 'dijd@example.com' });

    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [appId, userId, 'Audit Integrity Corp', 'Systems Engineer']
    );
  });

  afterAll(async () => {
    await Database.close();
  });

  it('Confirming requirements must create requirement records and audit log entries atomically', async () => {
    const res = await request(app)
      .post(`/api/v1/applications/${appId}/jd-intelligence/confirm`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        confirmedRequirements: [
          {
            reqCategory: 'DEGREE',
            reqValue: 'B.Tech',
            operator: 'CONTAINS',
            isMandatory: true,
          },
          {
            reqCategory: 'MIN_CGPA',
            reqValue: '7.5',
            operator: 'MINIMUM',
            isMandatory: true,
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.data).toHaveLength(2);

    const reqIds = res.body.data.map((r: any) => r.id);

    // Verify audit logs were written
    const auditRows = await Database.query(
      'SELECT * FROM audit_logs WHERE user_id = ? AND entity_name = ? ORDER BY created_at ASC',
      [userId, 'Requirement']
    );

    expect(auditRows).toHaveLength(2);
    expect(auditRows[0].action).toBe('CREATE');
    expect(auditRows[1].action).toBe('CREATE');
    expect(reqIds).toContain(auditRows[0].entity_id);
    expect(reqIds).toContain(auditRows[1].entity_id);

    const parsedNewValue = JSON.parse(auditRows[0].new_value);
    expect(parsedNewValue.applicationId).toBe(appId);
    expect(parsedNewValue.humanVerified).toBe(true);
  });

  it('Transaction Rollback: If audit log creation fails during confirmation, all requirement writes must roll back', async () => {
    let callCount = 0;
    const auditSpy = jest.spyOn(AuditService, 'log').mockImplementation(async (input) => {
      callCount++;
      if (callCount === 2) {
        throw new Error('Simulated atomic transaction failure on second audit log insertion');
      }
      // First call executes standard insert
      const sql = `
        INSERT INTO audit_logs (id, user_id, entity_name, entity_id, action, new_value, source_type, created_at)
        VALUES ('audit-temp-1', ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      `;
      await Database.execute(sql, [
        input.userId,
        input.entityName,
        input.entityId,
        input.action,
        JSON.stringify(input.newValue),
        input.sourceType || 'USER_PROVIDED',
      ]);
    });

    const res = await request(app)
      .post(`/api/v1/applications/${appId}/jd-intelligence/confirm`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        confirmedRequirements: [
          {
            reqCategory: 'DEGREE',
            reqValue: 'B.Tech',
            operator: 'CONTAINS',
          },
          {
            reqCategory: 'SKILL',
            reqValue: 'Python',
            operator: 'CONTAINS',
          },
        ],
      });

    expect(res.status).toBe(500);

    // Verify atomic rollback: Neither requirement nor audit log must persist
    const reqs = await Database.query('SELECT * FROM requirements WHERE application_id = ?', [appId]);
    expect(reqs).toHaveLength(0);

    const auditLogs = await Database.query('SELECT * FROM audit_logs WHERE user_id = ?', [userId]);
    expect(auditLogs).toHaveLength(0);

    auditSpy.mockRestore();
  });

  it('Transaction Rollback: If requirement insertion fails midway, all prior inserts in the batch roll back', async () => {
    let reqInsertCount = 0;
    const origExecute = Database.execute.bind(Database);
    const execSpy = jest.spyOn(Database, 'execute').mockImplementation(async (sql: string, params: any[] = []) => {
      if (sql.includes('INSERT INTO requirements')) {
        reqInsertCount++;
        if (reqInsertCount === 2) {
          throw new Error('Simulated database execution failure on 2nd requirement insertion');
        }
      }
      return origExecute(sql, params);
    });

    const res = await request(app)
      .post(`/api/v1/applications/${appId}/jd-intelligence/confirm`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        confirmedRequirements: [
          {
            reqCategory: 'DEGREE',
            reqValue: 'B.Tech',
            operator: 'CONTAINS',
          },
          {
            reqCategory: 'BRANCH',
            reqValue: 'Computer Science',
            operator: 'CONTAINS',
          },
        ],
      });

    expect(res.status).toBe(500);

    // Verify 0 requirements or audit logs persisted
    const reqs = await Database.query('SELECT * FROM requirements WHERE application_id = ?', [appId]);
    expect(reqs).toHaveLength(0);

    const auditLogs = await Database.query('SELECT * FROM audit_logs WHERE user_id = ?', [userId]);
    expect(auditLogs).toHaveLength(0);

    execSpy.mockRestore();
  });

  it('Extraction Purity: Calling extract endpoint must never produce any audit log entries', async () => {
    const res = await request(app)
      .post('/api/v1/jd-intelligence/extract')
      .set('Authorization', `Bearer ${token}`)
      .send({
        jobDescriptionText: 'Requirements: Bachelor degree in Computer Science, 8.0 CGPA, Python',
      });

    expect(res.status).toBe(200);

    const auditLogs = await Database.query('SELECT * FROM audit_logs');
    expect(auditLogs).toHaveLength(0);
  });
});
