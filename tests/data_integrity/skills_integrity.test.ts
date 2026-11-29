/**
 * Phase 6: Skill Gap Analysis — Data Integrity Tests
 *
 * Verifies that skill-gap analysis is strictly read-only, preserves provenance,
 * never fabricates skill evidence, and does not create audit log entries.
 *
 * Tests use isolated, locally created fixtures. No production data.
 */

import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { generateAccessToken } from '../../backend/utils/jwt';

const app = createApp();

describe('Phase 6: Skill Gap Data Integrity Tests', () => {
  const userId = 'user-sg-di-1';
  const appId = 'app-sg-di-1';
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
      `INSERT INTO users (id, email, password_hash, full_name, skills_list)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, 'ditest@example.com', 'hash123', 'DI Tester', JSON.stringify(['Java', 'React'])]
    );

    token = generateAccessToken({ userId, email: 'ditest@example.com' });

    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [appId, userId, 'DICorp', 'Engineer']
    );
  });

  afterAll(async () => {
    await Database.close();
  });

  // ─── Helper to snapshot all relevant tables ─────────────────────────────────

  async function snapshotDatabase() {
    const users = await Database.query('SELECT * FROM users ORDER BY id');
    const applications = await Database.query('SELECT * FROM applications ORDER BY id');
    const requirements = await Database.query('SELECT * FROM requirements ORDER BY id');
    const auditLogs = await Database.query('SELECT * FROM audit_logs ORDER BY id');
    return { users, applications, requirements, auditLogs };
  }

  // Test 1: Unrecorded skills are NEVER classified as matched
  it('skills not in user profile are NEVER classified as matched — zero fabrication', async () => {
    // Insert requirement for 'Kubernetes' — which user does NOT have
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Kubernetes', 'EXACT_MATCH', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-di-unrecorded', appId, userId]
    );

    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);

    // Must be MISSING, not MATCHED
    expect(res.body.data.matched).toHaveLength(0);
    expect(res.body.data.missing).toHaveLength(1);
    expect(res.body.data.missing[0].skillName).toBe('Kubernetes');
    expect(res.body.data.missing[0].userEvidence).toBeNull();
  });

  // Test 2: AI-extracted unverified requirements ALWAYS remain unknown
  it('AI-extracted unverified requirements always remain UNKNOWN — never matched/missing', async () => {
    // Insert unverified requirement for a skill the user DOES have
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java', 'EXACT_MATCH', 1, 'AI_EXTRACTED', 0, NULL, CURRENT_TIMESTAMP)`,
      ['req-di-unverified', appId, userId]
    );

    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);

    // Despite Java being in user profile, unverified requirement MUST be UNKNOWN
    expect(res.body.data.unknown).toHaveLength(1);
    expect(res.body.data.matched).toHaveLength(0);
    expect(res.body.data.unknown[0].userEvidence).toBeNull();
    expect(res.body.data.unknown[0].humanVerified).toBe(false);
  });

  // Test 3: Provenance is preserved — sourceType from requirement is returned unchanged
  it('sourceType from requirement is preserved exactly in the response — not overwritten', async () => {
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java', 'EXACT_MATCH', 1, 'SOURCE_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-di-prov', appId, userId]
    );

    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.matched).toHaveLength(1);

    const item = res.body.data.matched[0];
    // sourceType must be SOURCE_PROVIDED (the original requirement provenance)
    expect(item.sourceType).toBe('SOURCE_PROVIDED');
    // NOT SYSTEM_CALCULATED (which only applies to the analysis itself)
    expect(item.sourceType).not.toBe('SYSTEM_CALCULATED');
  });

  // Test 4: No database mutation occurs — full snapshot before/after must be identical
  it('skill-gap evaluation does NOT mutate any database table', async () => {
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java', 'EXACT_MATCH', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-di-nomutation', appId, userId]
    );

    const snapshotBefore = await snapshotDatabase();

    await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    const snapshotAfter = await snapshotDatabase();

    // Every table must be identical
    expect(snapshotAfter.users).toEqual(snapshotBefore.users);
    expect(snapshotAfter.applications).toEqual(snapshotBefore.applications);
    expect(snapshotAfter.requirements).toEqual(snapshotBefore.requirements);
    // Audit logs must NOT grow as a result of skill-gap evaluation
    expect(snapshotAfter.auditLogs).toEqual(snapshotBefore.auditLogs);
  });

  // Test 5: No audit log entries are created for skill-gap evaluation
  it('skill-gap evaluation NEVER creates audit log entries', async () => {
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'React', 'EXACT_MATCH', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-di-nolog', appId, userId]
    );

    const auditCountBefore = await Database.queryOne<{ count: number }>(
      'SELECT COUNT(*) as count FROM audit_logs'
    );

    await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    const auditCountAfter = await Database.queryOne<{ count: number }>(
      'SELECT COUNT(*) as count FROM audit_logs'
    );

    expect(auditCountAfter!.count).toBe(auditCountBefore!.count);
  });

  // Test 6: Database snapshot before and after multiple evaluations remain identical
  it('repeated skill-gap evaluations leave the database in identical state each time', async () => {
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java', 'EXACT_MATCH', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-di-idempotent', appId, userId]
    );

    const snap1 = await snapshotDatabase();

    // Run evaluation 3 times
    for (let i = 0; i < 3; i++) {
      await request(app)
        .get(`/api/v1/applications/${appId}/skill-gap`)
        .set('Authorization', `Bearer ${token}`);
    }

    const snap2 = await snapshotDatabase();

    expect(snap2.users).toEqual(snap1.users);
    expect(snap2.applications).toEqual(snap1.applications);
    expect(snap2.requirements).toEqual(snap1.requirements);
    expect(snap2.auditLogs).toEqual(snap1.auditLogs);
  });

  // Test 7: Failed evaluation (bad app ID) does not alter application data
  it('failed evaluation (404 not found) does not alter any application data', async () => {
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java', 'EXACT_MATCH', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-di-failsafe', appId, userId]
    );

    const snapshotBefore = await snapshotDatabase();

    // Request a non-existent application
    const res = await request(app)
      .get('/api/v1/applications/nonexistent-id-xyz/skill-gap')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);

    const snapshotAfter = await snapshotDatabase();

    expect(snapshotAfter.users).toEqual(snapshotBefore.users);
    expect(snapshotAfter.applications).toEqual(snapshotBefore.applications);
    expect(snapshotAfter.requirements).toEqual(snapshotBefore.requirements);
    expect(snapshotAfter.auditLogs).toEqual(snapshotBefore.auditLogs);
  });

  // Test 8: userEvidence contains only actual profile skills that satisfy the matching rule
  it('CONTAINS_ALL userEvidence contains ONLY skills from profile that matched — no fabrication', async () => {
    // User profile has: Java, React
    // Requirement: Java, Go, Python (CONTAINS_ALL)
    // Expected: partiallyMatched with evidence = ['Java'] only
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java, Go, Python', 'CONTAINS_ALL', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-di-evidence', appId, userId]
    );

    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.partiallyMatched).toHaveLength(1);

    const item = res.body.data.partiallyMatched[0];
    expect(Array.isArray(item.userEvidence)).toBe(true);
    // Evidence must only contain what user actually has
    expect(item.userEvidence).toContain('Java');
    // Go and Python are NOT in user profile — must NOT appear in evidence
    expect(item.userEvidence).not.toContain('Go');
    expect(item.userEvidence).not.toContain('Python');
  });

  // Test 9: humanVerified flag is preserved exactly from requirement
  it('humanVerified flag is preserved from original requirement — not overwritten', async () => {
    // Insert one verified and one unverified requirement
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Java', 'EXACT_MATCH', 1, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-di-hv-verified', appId, userId]
    );

    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'React', 'EXACT_MATCH', 1, 'AI_EXTRACTED', 0, NULL, CURRENT_TIMESTAMP)`,
      ['req-di-hv-unverified', appId, userId]
    );

    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);

    expect(res.body.data.matched).toHaveLength(1);
    expect(res.body.data.matched[0].humanVerified).toBe(true);

    expect(res.body.data.unknown).toHaveLength(1);
    expect(res.body.data.unknown[0].humanVerified).toBe(false);
  });

  // Test 10: isMandatory is preserved from original requirement
  it('isMandatory flag is preserved from original requirement — not defaulted', async () => {
    await Database.execute(
      `INSERT INTO requirements (id, application_id, user_id, req_category, req_value, operator, is_mandatory, source_type, human_verified, verified_at, created_at)
       VALUES (?, ?, ?, 'SKILL', 'Go', 'EXACT_MATCH', 0, 'USER_PROVIDED', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      ['req-di-optional', appId, userId]
    );

    const res = await request(app)
      .get(`/api/v1/applications/${appId}/skill-gap`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.missing).toHaveLength(1);
    // isMandatory was 0 (false) in DB — must be false in response
    expect(res.body.data.missing[0].isMandatory).toBe(false);
  });
});
