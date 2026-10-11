import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { generateAccessToken } from '../../backend/utils/jwt';
import { ELIGIBILITY_RESULTS } from '../../backend/config/constants';

describe('Integration Tests: JD Intelligence Endpoints', () => {
  const app = createApp();

  const userId = 'user-jd-integ-1';
  const appId = 'app-jd-integ-1';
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
      `INSERT INTO users (id, email, password_hash, full_name, education_degree, education_branch, cgpa, skills_list)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        'jdinteg@example.com',
        'hash123',
        'JD Integ User',
        'B.Tech',
        'Computer Science',
        8.5,
        JSON.stringify(['TypeScript', 'Node.js', 'PostgreSQL']),
      ]
    );

    token = generateAccessToken({ userId, email: 'jdinteg@example.com' });

    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title) VALUES (?, ?, ?, ?)`,
      [appId, userId, 'Integ Corp', 'Fullstack Engineer']
    );
  });

  afterAll(async () => {
    await Database.close();
  });

  describe('POST /api/v1/jd-intelligence/extract', () => {
    it('should extract structured candidate requirements preview without mutating canonical database state', async () => {
      const jdText = `
        Job Title: Senior Backend Engineer
        Requirements:
        - Bachelor's degree in Computer Science or related field
        - Minimum CGPA of 8.0
        - Proficiency in TypeScript and PostgreSQL
        - Location: Remote
      `;

      const res = await request(app)
        .post('/api/v1/jd-intelligence/extract')
        .send({ jobDescriptionText: jdText });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.candidateRequirements.length).toBeGreaterThan(0);

      // Verify humanVerified is false on all extracted items
      for (const req of res.body.data.candidateRequirements) {
        expect(req.humanVerified).toBe(false);
        expect(req.sourceType).toBe('AI_EXTRACTED');
      }

      // Verify canonical DB was NOT touched
      const dbReqs = await Database.query('SELECT * FROM requirements');
      expect(dbReqs).toHaveLength(0);

      const dbAudits = await Database.query('SELECT * FROM audit_logs');
      expect(dbAudits).toHaveLength(0);
    });

    it('should reject invalid or too short jobDescriptionText with 400', async () => {
      const res = await request(app)
        .post('/api/v1/jd-intelligence/extract')
        .send({ jobDescriptionText: 'too short' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should reject missing payload with 400', async () => {
      const res = await request(app)
        .post('/api/v1/jd-intelligence/extract')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/applications/:id/jd-intelligence/confirm', () => {
    it('should persist confirmed requirements and integrate with canonical eligibility evaluation', async () => {
      // 1. Submit confirmed requirements
      const confirmRes = await request(app)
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
              reqValue: '8.0',
              operator: 'MINIMUM',
              isMandatory: true,
            },
            {
              reqCategory: 'SKILL',
              reqValue: 'TypeScript',
              operator: 'CONTAINS',
              isMandatory: true,
            },
          ],
        });

      expect(confirmRes.status).toBe(201);
      expect(confirmRes.body.success).toBe(true);
      expect(confirmRes.body.data).toHaveLength(3);

      for (const item of confirmRes.body.data) {
        expect(item.humanVerified).toBe(true);
        expect(item.verifiedAt).not.toBeNull();
        expect(item.applicationId).toBe(appId);
      }

      // 2. Verify requirements endpoint returns the confirmed requirements
      const getReqsRes = await request(app)
        .get(`/api/v1/applications/${appId}/requirements`)
        .set('Authorization', `Bearer ${token}`);

      expect(getReqsRes.status).toBe(200);
      expect(getReqsRes.body.data).toHaveLength(3);

      // 3. Verify eligibility engine evaluates application using these confirmed requirements
      const eligRes = await request(app)
        .get(`/api/v1/applications/${appId}/eligibility`)
        .set('Authorization', `Bearer ${token}`);

      expect(eligRes.status).toBe(200);
      // User has B.Tech, 8.5 CGPA, and TypeScript skill -> ELIGIBLE
      expect(eligRes.body.data.result).toBe(ELIGIBILITY_RESULTS.ELIGIBLE);
      expect(eligRes.body.data.metRequirements).toHaveLength(3);
    });

    it('Extraction Purity: Database snapshot before and after extraction proves 0 writes, 0 audit logs, and unchanged canonical eligibility', async () => {
      // Snapshot DB counts before extraction
      const reqCountBefore = await Database.queryOne<{ count: number }>('SELECT COUNT(*) as count FROM requirements');
      const auditCountBefore = await Database.queryOne<{ count: number }>('SELECT COUNT(*) as count FROM audit_logs');
      const appCountBefore = await Database.queryOne<{ count: number }>('SELECT COUNT(*) as count FROM applications');

      // Canonical eligibility evaluation before extraction
      const eligBefore = await request(app)
        .get(`/api/v1/applications/${appId}/eligibility`)
        .set('Authorization', `Bearer ${token}`);

      // Call extraction with complex JD containing requirements that user would fail
      const extractRes = await request(app)
        .post('/api/v1/jd-intelligence/extract')
        .send({
          jobDescriptionText: `
            Requirements:
            - Minimum CGPA of 9.9
            - Master of Technology required
            - 10+ years of experience
          `,
        });

      expect(extractRes.status).toBe(200);
      expect(extractRes.body.success).toBe(true);

      // Snapshot DB counts after extraction
      const reqCountAfter = await Database.queryOne<{ count: number }>('SELECT COUNT(*) as count FROM requirements');
      const auditCountAfter = await Database.queryOne<{ count: number }>('SELECT COUNT(*) as count FROM audit_logs');
      const appCountAfter = await Database.queryOne<{ count: number }>('SELECT COUNT(*) as count FROM applications');

      expect(reqCountAfter?.count).toBe(reqCountBefore?.count);
      expect(auditCountAfter?.count).toBe(auditCountBefore?.count);
      expect(appCountAfter?.count).toBe(appCountBefore?.count);

      // Canonical eligibility evaluation after extraction must remain 100% identical in result and breakdowns
      const eligAfter = await request(app)
        .get(`/api/v1/applications/${appId}/eligibility`)
        .set('Authorization', `Bearer ${token}`);

      expect(eligAfter.body.data.result).toBe(eligBefore.body.data.result);
      expect(eligAfter.body.data.metRequirements).toEqual(eligBefore.body.data.metRequirements);
      expect(eligAfter.body.data.failedRequirements).toEqual(eligBefore.body.data.failedRequirements);
      expect(eligAfter.body.data.missingRequirements).toEqual(eligBefore.body.data.missingRequirements);
    });

    it('Eligibility Integration: Failing mandatory confirmed requirement makes application NOT_ELIGIBLE, while optional requirement does not', async () => {
      // 1. Confirm an optional requirement that user lacks (Rust skill)
      await request(app)
        .post(`/api/v1/applications/${appId}/jd-intelligence/confirm`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          confirmedRequirements: [
            {
              reqCategory: 'SKILL',
              reqValue: 'Rust',
              operator: 'CONTAINS',
              isMandatory: false, // Optional / preferred
            },
          ],
        });

      // User lacks Rust, but because it is optional, canonical eligibility remains ELIGIBLE
      const eligOptionalRes = await request(app)
        .get(`/api/v1/applications/${appId}/eligibility`)
        .set('Authorization', `Bearer ${token}`);

      expect(eligOptionalRes.status).toBe(200);
      expect(eligOptionalRes.body.data.result).toBe(ELIGIBILITY_RESULTS.ELIGIBLE);

      // 2. Now confirm a mandatory requirement that user violates (9.0 CGPA when user has 8.5)
      await request(app)
        .post(`/api/v1/applications/${appId}/jd-intelligence/confirm`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          confirmedRequirements: [
            {
              reqCategory: 'MIN_CGPA',
              reqValue: '9.0',
              operator: 'MINIMUM',
              isMandatory: true, // Mandatory
            },
          ],
        });

      // Now canonical eligibility must become NOT_ELIGIBLE due to the mandatory violation
      const eligMandatoryRes = await request(app)
        .get(`/api/v1/applications/${appId}/eligibility`)
        .set('Authorization', `Bearer ${token}`);

      expect(eligMandatoryRes.status).toBe(200);
      expect(eligMandatoryRes.body.data.result).toBe(ELIGIBILITY_RESULTS.NOT_ELIGIBLE);
      const failedCgpa = eligMandatoryRes.body.data.failedRequirements.find(
        (f: any) => f.category === 'MIN_CGPA' && f.isMandatory === true
      );
      expect(failedCgpa).toBeDefined();
    });

    it('should reject unauthenticated request with 401', async () => {
      const res = await request(app)
        .post(`/api/v1/applications/${appId}/jd-intelligence/confirm`)
        .send({
          confirmedRequirements: [
            { reqCategory: 'DEGREE', reqValue: 'B.Tech', operator: 'CONTAINS' },
          ],
        });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should reject incompatible category and operator with 400', async () => {
      const res = await request(app)
        .post(`/api/v1/applications/${appId}/jd-intelligence/confirm`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          confirmedRequirements: [
            { reqCategory: 'MIN_CGPA', reqValue: '8.0', operator: 'CONTAINS' },
          ],
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});
