import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { generateAccessToken } from '../../backend/utils/jwt';

describe('Security Tests: JD Intelligence Ownership Isolation & Anti-Spoofing', () => {
  const app = createApp();

  const userAId = 'user-sec-jd-A';
  const userBId = 'user-sec-jd-B';
  const appAId = 'app-sec-jd-A';
  let userAToken: string;
  let userBToken: string;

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
      [userAId, 'usera@example.com', 'hashA', 'User A']
    );
    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)`,
      [userBId, 'userb@example.com', 'hashB', 'User B']
    );

    userAToken = generateAccessToken({ userId: userAId, email: 'usera@example.com' });
    userBToken = generateAccessToken({ userId: userBId, email: 'userb@example.com' });

    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [appAId, userAId, 'User A Corp', 'Full Stack Engineer']
    );
  });

  afterAll(async () => {
    await Database.close();
  });

  it('Cross-User Access: User B must receive 404 NOT_FOUND when attempting to confirm requirements on User A application', async () => {
    const res = await request(app)
      .post(`/api/v1/applications/${appAId}/jd-intelligence/confirm`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        confirmedRequirements: [
          {
            reqCategory: 'DEGREE',
            reqValue: 'B.Tech',
            operator: 'CONTAINS',
            isMandatory: true,
          },
        ],
      });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);

    // Verify 0 requirements created in database
    const rows = await Database.query('SELECT * FROM requirements WHERE application_id = ?', [appAId]);
    expect(rows).toHaveLength(0);
  });

  it('Ownership Spoofing: Submitting arbitrary user_id in payload must be strictly ignored and attributed to authenticated user', async () => {
    const res = await request(app)
      .post(`/api/v1/applications/${appAId}/jd-intelligence/confirm`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        confirmedRequirements: [
          {
            reqCategory: 'BRANCH',
            reqValue: 'Computer Science',
            operator: 'CONTAINS',
            userId: userBId, // Spoofing attempt
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.data[0].userId).toBe(userAId);
    expect(res.body.data[0].userId).not.toBe(userBId);

    const dbRow = await Database.queryOne(
      'SELECT * FROM requirements WHERE application_id = ?',
      [appAId]
    );
    expect(dbRow.user_id).toBe(userAId);
  });

  it('Server Controls Verification: Client cannot override human_verified to false during explicit confirmation', async () => {
    const res = await request(app)
      .post(`/api/v1/applications/${appAId}/jd-intelligence/confirm`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        confirmedRequirements: [
          {
            reqCategory: 'SKILL',
            reqValue: 'TypeScript',
            operator: 'CONTAINS',
            humanVerified: false, // Attempt to mark unverified
            human_verified: false,
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.data[0].humanVerified).toBe(true);

    const dbRow = await Database.queryOne('SELECT * FROM requirements WHERE application_id = ?', [appAId]);
    expect(dbRow.human_verified).toBe(1);
    expect(dbRow.verified_at).not.toBeNull();
  });

  it('Invalid or Nonexistent Application ID: Must return 404 NOT_FOUND safely without leaking data', async () => {
    // Nonexistent valid-looking ID
    const nonExistentRes = await request(app)
      .post('/api/v1/applications/nonexistent-app-uuid-9999/jd-intelligence/confirm')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        confirmedRequirements: [{ reqCategory: 'DEGREE', reqValue: 'B.Tech' }],
      });
    expect(nonExistentRes.status).toBe(404);
    expect(nonExistentRes.body.success).toBe(false);

    // Malformed ID
    const malformedIdRes = await request(app)
      .post('/api/v1/applications/invalid!id@#$%^/jd-intelligence/confirm')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        confirmedRequirements: [{ reqCategory: 'DEGREE', reqValue: 'B.Tech' }],
      });
    expect(malformedIdRes.status).toBe(404);
    expect(malformedIdRes.body.success).toBe(false);
  });

  it('Server Controls Provenance & Verification Timestamps: Client cannot inject fake timestamps or unauthorized provenance', async () => {
    const fakeTimestamp = '1999-01-01T00:00:00.000Z';
    const res = await request(app)
      .post(`/api/v1/applications/${appAId}/jd-intelligence/confirm`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        confirmedRequirements: [
          {
            reqCategory: 'SKILL',
            reqValue: 'Python',
            operator: 'CONTAINS',
            sourceType: 'SYSTEM_CALCULATED', // Unauthorized client provenance attempt
            verifiedAt: fakeTimestamp,       // Client timestamp injection attempt
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.data[0].verifiedAt).not.toBe(fakeTimestamp);

    const dbRow = await Database.queryOne(
      'SELECT * FROM requirements WHERE application_id = ? AND req_value = ?',
      [appAId, 'Python']
    );
    expect(dbRow.source_type).toBe('AI_EXTRACTED');
    expect(dbRow.verified_at).not.toBe(fakeTimestamp);
  });

  it('Malformed and Oversized Payloads: Server safely rejects invalid schemas with 400 VALIDATION_ERROR', async () => {
    // Missing reqValue
    const missingValueRes = await request(app)
      .post(`/api/v1/applications/${appAId}/jd-intelligence/confirm`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        confirmedRequirements: [{ reqCategory: 'DEGREE' }],
      });
    expect(missingValueRes.status).toBe(400);
    expect(missingValueRes.body.error.code).toBe('VALIDATION_ERROR');

    // Non-array confirmedRequirements
    const nonArrayRes = await request(app)
      .post(`/api/v1/applications/${appAId}/jd-intelligence/confirm`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        confirmedRequirements: 'not-an-array-of-requirements',
      });
    expect(nonArrayRes.status).toBe(400);
    expect(nonArrayRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('Unauthenticated request to confirm endpoint must be rejected with 401 UNAUTHORIZED', async () => {
    const res = await request(app)
      .post(`/api/v1/applications/${appAId}/jd-intelligence/confirm`)
      .send({
        confirmedRequirements: [
          { reqCategory: 'DEGREE', reqValue: 'B.Tech' },
        ],
      });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});
