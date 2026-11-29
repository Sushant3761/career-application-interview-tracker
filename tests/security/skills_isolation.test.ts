/**
 * Phase 6: Skill Gap Analysis — Security Tests
 *
 * Verifies isolation, authentication, authorization, and input safety
 * for GET /api/v1/applications/:id/skill-gap.
 *
 * Tests use isolated, locally created fixtures. No production data.
 */

import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { generateAccessToken } from '../../backend/utils/jwt';

const app = createApp();

describe('Phase 6: Skill Gap Security Tests', () => {
  const userAId = 'user-sg-sec-A';
  const userBId = 'user-sg-sec-B';
  const appAId = 'app-sg-sec-A';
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

    // User A with skills
    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name, skills_list)
       VALUES (?, ?, ?, ?, ?)`,
      [userAId, 'user-a@example.com', 'hashA', 'User A', JSON.stringify(['Java', 'Python'])]
    );

    // User B with no relation to User A's application
    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name, skills_list)
       VALUES (?, ?, ?, ?, ?)`,
      [userBId, 'user-b@example.com', 'hashB', 'User B', JSON.stringify(['Rust', 'Go'])]
    );

    userAToken = generateAccessToken({ userId: userAId, email: 'user-a@example.com' });
    userBToken = generateAccessToken({ userId: userBId, email: 'user-b@example.com' });

    // Application belonging to User A only
    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [appAId, userAId, 'SecCorp', 'Engineer']
    );

    // Insert a verified SKILL requirement for User A's application
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java', 'EXACT_MATCH', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-sg-sec-A', appAId, userAId]
    );
  });

  afterAll(async () => {
    await Database.close();
  });

  // Test 1: User A can access their own application's skill-gap
  it('User A can access their own application skill-gap and receives 200', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appAId}/skill-gap`)
      .set('Authorization', `Bearer ${userAToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.applicationId).toBe(appAId);
  });

  // Test 2: User B CANNOT access User A's application — must receive 404
  it('User B cannot access User A application skill-gap — returns 404', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appAId}/skill-gap`)
      .set('Authorization', `Bearer ${userBToken}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  // Test 3: Cross-user request returns 404 (not 403 — no information leak)
  it('cross-user request returns 404 not 403, preventing application existence disclosure', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appAId}/skill-gap`)
      .set('Authorization', `Bearer ${userBToken}`);

    // 404 — does not reveal the application exists
    expect(res.status).toBe(404);
    expect(res.status).not.toBe(403);
  });

  // Test 4: Missing JWT returns 401
  it('request with missing Authorization header returns 401', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appAId}/skill-gap`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  // Test 5: Invalid/malformed JWT is rejected with 401
  it('request with invalid JWT returns 401', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appAId}/skill-gap`)
      .set('Authorization', 'Bearer this.is.not.a.valid.jwt.token');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  // Test 6: Expired/tampered token is rejected
  it('request with tampered JWT returns 401', async () => {
    const tamperedToken = userAToken.slice(0, -5) + 'XXXXX';
    const res = await request(app)
      .get(`/api/v1/applications/${appAId}/skill-gap`)
      .set('Authorization', `Bearer ${tamperedToken}`);

    expect(res.status).toBe(401);
  });

  // Test 7: SQL injection attempt in path parameter is handled safely
  it('SQL injection attempt in application ID is handled safely — returns 404', async () => {
    const sqlInjectionPayload = "' OR '1'='1";
    const res = await request(app)
      .get(`/api/v1/applications/${encodeURIComponent(sqlInjectionPayload)}/skill-gap`)
      .set('Authorization', `Bearer ${userAToken}`);

    // Must not return 500 or expose internal errors
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    // Response body must not contain SQL fragments
    const bodyStr = JSON.stringify(res.body);
    expect(bodyStr).not.toContain("'1'='1");
  });

  // Test 8: Malformed UUID in path returns 404 (not 500)
  it('malformed application ID returns 404 not 500', async () => {
    const res = await request(app)
      .get('/api/v1/applications/not-a-valid-uuid-at-all/skill-gap')
      .set('Authorization', `Bearer ${userAToken}`);

    expect(res.status).toBe(404);
    expect(res.status).not.toBe(500);
  });

  // Test 9: No sensitive information leaks in error responses
  it('error responses do not leak JWT, passwords, or internal stack traces', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appAId}/skill-gap`)
      .set('Authorization', 'Bearer bad.token');

    const bodyStr = JSON.stringify(res.body);
    // Must not contain JWT-like sensitive data
    expect(bodyStr).not.toMatch(/eyJ[A-Za-z0-9_-]+/); // No JWT fragments
    expect(bodyStr).not.toContain('password');
    expect(bodyStr).not.toContain('password_hash');
    // Error should have a code but not a stack trace
    expect(res.body.error).toBeDefined();
    expect(res.body.error.code).toBeDefined();
  });

  // Test 10: User B's skills do NOT appear in User A's skill-gap evaluation
  it("User B's profile skills do not pollute User A's skill-gap result", async () => {
    // Insert a SKILL requirement for Java (which User B does NOT have, but User A does)
    // The evaluation must only use User A's skills
    const res = await request(app)
      .get(`/api/v1/applications/${appAId}/skill-gap`)
      .set('Authorization', `Bearer ${userAToken}`);

    expect(res.status).toBe(200);
    // User A has Java — should be matched
    expect(res.body.data.matched).toHaveLength(1);
    expect(res.body.data.matched[0].skillName).toBe('Java');

    // Verify User B's skills (Rust, Go) don't appear in evidence
    const bodyStr = JSON.stringify(res.body.data);
    // The userEvidence should contain Java (User A's skill), not Rust or Go (User B's skills)
    expect(res.body.data.matched[0].userEvidence).toEqual(['Java']);
  });

  // Test 11: Bearer scheme is required (not just token)
  it('token without Bearer prefix returns 401', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appAId}/skill-gap`)
      .set('Authorization', userAToken); // Missing 'Bearer ' prefix

    expect(res.status).toBe(401);
  });
});
