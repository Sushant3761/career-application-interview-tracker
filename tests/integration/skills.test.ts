/**
 * Phase 6: Skill Gap Analysis — Integration Tests
 *
 * Tests the GET /api/v1/applications/:id/skill-gap HTTP endpoint end-to-end
 * via Supertest against an in-memory SQLite database.
 *
 * Tests use isolated, locally created fixtures. No production data.
 */

import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { generateAccessToken } from '../../backend/utils/jwt';

const app = createApp();

describe('Phase 6: Skill Gap API Integration Tests', () => {
  const userId = 'user-sg-integ-1';
  const appId = 'app-sg-integ-1';
  let token: string;

  beforeAll(async () => {
    await Database.initSchema();
  });

  beforeEach(async () => {
    await Database.execute('DELETE FROM audit_logs');
    await Database.execute('DELETE FROM requirements');
    await Database.execute('DELETE FROM applications');
    await Database.execute('DELETE FROM users');

    // Create user with skills in profile
    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name, skills_list)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, 'sgtest@example.com', 'hash123', 'SG Tester', JSON.stringify(['Java', 'Python', 'React'])]
    );

    token = generateAccessToken({ userId, email: 'sgtest@example.com' });

    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [appId, userId, 'SGCorp', 'Software Engineer']
    );
  });

  afterAll(async () => {
    await Database.close();
  });

  // Test 1: Authenticated request returns 200 with valid response structure
  it('authenticated request returns 200 with correct top-level structure', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeDefined();

    const data = res.body.data;
    expect(data.applicationId).toBe(appId);
    expect(data.evaluatedAt).toBeDefined();
    expect(typeof data.evaluatedAt).toBe('string');
    expect(data.sourceType).toBe('SYSTEM_CALCULATED');
    expect(data.summary).toBeDefined();
  });

  // Test 2: Correct response structure — all required fields present
  it('response includes summary with all required count fields', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    const summary = res.body.data.summary;
    expect(typeof summary.totalSkills).toBe('number');
    expect(typeof summary.matchedCount).toBe('number');
    expect(typeof summary.partiallyMatchedCount).toBe('number');
    expect(typeof summary.missingCount).toBe('number');
    expect(typeof summary.unknownCount).toBe('number');
  });

  // Test 3: Response includes all 4 classification arrays
  it('response includes matched, partiallyMatched, missing, unknown arrays', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    const data = res.body.data;
    expect(Array.isArray(data.matched)).toBe(true);
    expect(Array.isArray(data.partiallyMatched)).toBe(true);
    expect(Array.isArray(data.missing)).toBe(true);
    expect(Array.isArray(data.unknown)).toBe(true);
  });

  // Test 4: Correct classification counts — with actual requirements
  it('correctly classifies requirements into matched, missing, and unknown buckets', async () => {
    // Insert verified MATCHED requirement
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java', 'EXACT_MATCH', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-sg-integ-matched', appId, userId]
    );

    // Insert verified MISSING requirement
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Go', 'EXACT_MATCH', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-sg-integ-missing', appId, userId]
    );

    // Insert UNVERIFIED requirement (must be UNKNOWN)
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Kubernetes', 'EXACT_MATCH', 0, 'AI_EXTRACTED', 0, NULL, CURRENT_TIMESTAMP)`,
      ['req-sg-integ-unknown', appId, userId]
    );

    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const data = res.body.data;

    expect(data.summary.totalSkills).toBe(3);
    expect(data.summary.matchedCount).toBe(1);
    expect(data.summary.missingCount).toBe(1);
    expect(data.summary.unknownCount).toBe(1);
    expect(data.summary.partiallyMatchedCount).toBe(0);

    expect(data.matched).toHaveLength(1);
    expect(data.missing).toHaveLength(1);
    expect(data.unknown).toHaveLength(1);
    expect(data.partiallyMatched).toHaveLength(0);
  });

  // Test 5: Empty profile behavior — verified requirements become MISSING, unverified UNKNOWN
  it('empty user profile: verified requirements become MISSING, unverified UNKNOWN', async () => {
    // Clear user skills
    await Database.execute(`UPDATE users SET skills_list = '[]' WHERE id = ?`, [userId]);

    // Insert verified skill requirement
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java', 'EXACT_MATCH', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-sg-empty-verified', appId, userId]
    );

    // Insert unverified skill requirement
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Python', 'EXACT_MATCH', 1, 'AI_EXTRACTED', 0, NULL, CURRENT_TIMESTAMP)`,
      ['req-sg-empty-unverified', appId, userId]
    );

    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const data = res.body.data;

    // Verified with no skills → MISSING
    expect(data.missing).toHaveLength(1);
    // Unverified → UNKNOWN
    expect(data.unknown).toHaveLength(1);
    // No matched or partiallyMatched
    expect(data.matched).toHaveLength(0);
    expect(data.partiallyMatched).toHaveLength(0);

    // userEvidence must be null for empty profile
    expect(data.missing[0].userEvidence).toBeNull();
  });

  // Test 6: Zero requirements — returns empty arrays and zero counts (no HTTP 500)
  it('zero skill requirements returns empty arrays with zero counts — not HTTP 500', async () => {
    // No requirements inserted
    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const data = res.body.data;

    expect(data.summary.totalSkills).toBe(0);
    expect(data.summary.matchedCount).toBe(0);
    expect(data.summary.partiallyMatchedCount).toBe(0);
    expect(data.summary.missingCount).toBe(0);
    expect(data.summary.unknownCount).toBe(0);
    expect(data.matched).toHaveLength(0);
    expect(data.partiallyMatched).toHaveLength(0);
    expect(data.missing).toHaveLength(0);
    expect(data.unknown).toHaveLength(0);
  });

  // Test 7: Non-SKILL requirements are excluded from skill-gap
  it('non-SKILL requirements (e.g. DEGREE, MIN_CGPA) are excluded from skill-gap analysis', async () => {
    // Insert a non-SKILL requirement
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'MIN_CGPA', '8.0', 'MINIMUM', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-sg-degree', appId, userId]
    );

    // Insert a SKILL requirement
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java', 'EXACT_MATCH', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-sg-skill', appId, userId]
    );

    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    // Only 1 skill requirement should be counted
    expect(res.body.data.summary.totalSkills).toBe(1);
  });

  // Test 8: Missing application returns 404
  it('missing application returns 404 NOT_FOUND', async () => {
    const nonExistentId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const res = await request(app)
      .get(`/api/v1/applications/${nonExistentId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  // Test 9: Unauthenticated request returns 401
  it('unauthenticated request returns 401 UNAUTHORIZED', async () => {
    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  // Test 10: Each classified item has the required fields
  it('each classified skill item contains all required provenance fields', async () => {
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java', 'EXACT_MATCH', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-sg-provenance', appId, userId]
    );

    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.matched).toHaveLength(1);

    const item = res.body.data.matched[0];
    expect(item.requirementId).toBe('req-sg-provenance');
    expect(item.skillName).toBe('Java');
    expect(item.operator).toBe('EXACT_MATCH');
    expect(typeof item.isMandatory).toBe('boolean');
    expect(typeof item.humanVerified).toBe('boolean');
    expect(item.sourceType).toBe('USER_PROVIDED');
    expect(typeof item.reason).toBe('string');
    expect(item.reason.length).toBeGreaterThan(0);
  });

  // Test 11: PARTIALLY_MATCHED items include array evidence
  it('PARTIALLY_MATCHED items include array of matched user skills as userEvidence', async () => {
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java, Go', 'CONTAINS_ALL', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-sg-partial', appId, userId]
    );

    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.partiallyMatched).toHaveLength(1);

    const item = res.body.data.partiallyMatched[0];
    expect(Array.isArray(item.userEvidence)).toBe(true);
    expect(item.userEvidence).toContain('Java');
    // Go is not in user profile — must NOT appear in evidence
    expect(item.userEvidence).not.toContain('Go');
  });
});
