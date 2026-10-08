import { EligibilityEngineService } from '../../backend/modules/eligibility/eligibility.service';
import { RequirementsService } from '../../backend/modules/requirements/requirements.service';
import { UserService } from '../../backend/modules/users/users.service';
import { Database } from '../../backend/database/db';
import { ELIGIBILITY_RESULTS, PROVENANCE_TYPES } from '../../backend/config/constants';
import { cryptoNative } from '../../backend/utils/uuid';

describe('EligibilityEngineService Unit Tests', () => {
  const mockUserId = 'user-eligibility-test-1';
  const mockAppId = 'app-eligibility-test-1';

  beforeAll(async () => {
    await Database.initSchema();
  });

  beforeEach(async () => {
    await Database.execute('DELETE FROM audit_logs');
    await Database.execute('DELETE FROM requirements');
    await Database.execute('DELETE FROM applications');
    await Database.execute('DELETE FROM users');

    // Create test user profile
    await Database.execute(
      `INSERT INTO users (id, email, password_hash, full_name, education_degree, education_branch, graduation_year, cgpa, skills_list)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        mockUserId,
        'user@example.com',
        'hash123',
        'Test Student',
        'Bachelor of Technology',
        'Computer Science',
        2025,
        8.5,
        JSON.stringify(['TypeScript', 'React', 'Node.js', 'Python']),
      ]
    );

    // Create test application
    await Database.execute(
      `INSERT INTO applications (id, user_id, company_name, role_title, status)
       VALUES (?, ?, ?, ?, ?)`,
      [mockAppId, mockUserId, 'TechCorp', 'Software Engineer', 'SAVED']
    );
  });

  afterAll(async () => {
    await Database.close();
  });

  test('CASE 1: ELIGIBLE - All mandatory verified requirements are satisfied', async () => {
    await RequirementsService.createRequirement(mockUserId, mockAppId, {
      reqCategory: 'DEGREE',
      reqValue: 'Bachelor of Technology',
      operator: 'EXACT_MATCH',
      isMandatory: true,
      humanVerified: true,
    });

    await RequirementsService.createRequirement(mockUserId, mockAppId, {
      reqCategory: 'MIN_CGPA',
      reqValue: '8.0',
      operator: 'MINIMUM',
      isMandatory: true,
      humanVerified: true,
    });

    const res = await EligibilityEngineService.evaluateApplicationEligibility(mockUserId, mockAppId);

    expect(res.result).toBe(ELIGIBILITY_RESULTS.ELIGIBLE);
    expect(res.metRequirements).toHaveLength(2);
    expect(res.failedRequirements).toHaveLength(0);
    expect(res.missingRequirements).toHaveLength(0);
    expect(res.sourceType).toBe(PROVENANCE_TYPES.SYSTEM_CALCULATED);
  });

  test('CASE 2: NOT_ELIGIBLE - Mandatory CGPA is definitively violated', async () => {
    await RequirementsService.createRequirement(mockUserId, mockAppId, {
      reqCategory: 'MIN_CGPA',
      reqValue: '9.0',
      operator: 'MINIMUM',
      isMandatory: true,
      humanVerified: true,
    });

    const res = await EligibilityEngineService.evaluateApplicationEligibility(mockUserId, mockAppId);

    expect(res.result).toBe(ELIGIBILITY_RESULTS.NOT_ELIGIBLE);
    expect(res.failedRequirements).toHaveLength(1);
    expect(res.failedRequirements[0].category).toBe('MIN_CGPA');
    expect(res.failedRequirements[0].userEvidence).toBe('8.5');
  });

  test('CASE 3: NOT_ENOUGH_INFORMATION - Required evidence is missing from user profile', async () => {
    // Update user profile to clear graduation year
    await UserService.updateProfile(mockUserId, { graduationYear: undefined });
    await Database.execute('UPDATE users SET graduation_year = NULL WHERE id = ?', [mockUserId]);

    await RequirementsService.createRequirement(mockUserId, mockAppId, {
      reqCategory: 'GRADUATION_YEAR',
      reqValue: '2025',
      operator: 'EXACT_MATCH',
      isMandatory: true,
      humanVerified: true,
    });

    const res = await EligibilityEngineService.evaluateApplicationEligibility(mockUserId, mockAppId);

    expect(res.result).toBe(ELIGIBILITY_RESULTS.NOT_ENOUGH_INFORMATION);
    expect(res.missingRequirements).toHaveLength(1);
    expect(res.missingRequirements[0].category).toBe('GRADUATION_YEAR');
  });

  test('CASE 4: UNCLEAR - Non-numeric ambiguous CGPA requirement', async () => {
    await RequirementsService.createRequirement(mockUserId, mockAppId, {
      reqCategory: 'MIN_CGPA',
      reqValue: 'ambiguous_eight',
      operator: 'MINIMUM',
      isMandatory: true,
      humanVerified: true,
    });

    const res = await EligibilityEngineService.evaluateApplicationEligibility(mockUserId, mockAppId);

    expect(res.result).toBe(ELIGIBILITY_RESULTS.UNCLEAR);
    expect(res.unclearRequirements).toHaveLength(1);
  });

  test('CASE 5: Unverified AI requirements are excluded from canonical decision', async () => {

    // Mandatory requirement that WOULD fail if evaluated, but humanVerified = false
    await RequirementsService.createRequirement(mockUserId, mockAppId, {
      reqCategory: 'MIN_CGPA',
      reqValue: '9.5',
      operator: 'MINIMUM',
      isMandatory: true,
      sourceType: 'AI_EXTRACTED',
      humanVerified: false,
    });

    // Valid human-verified requirement
    await RequirementsService.createRequirement(mockUserId, mockAppId, {
      reqCategory: 'DEGREE',
      reqValue: 'Bachelor of Technology',
      operator: 'EXACT_MATCH',
      isMandatory: true,
      humanVerified: true,
    });

    const res = await EligibilityEngineService.evaluateApplicationEligibility(mockUserId, mockAppId);

    // Canonical result should still be ELIGIBLE because the 9.5 CGPA requirement is unverified
    expect(res.result).toBe(ELIGIBILITY_RESULTS.ELIGIBLE);
    expect(res.unverifiedRequirements).toHaveLength(1);
    expect(res.unverifiedRequirements[0].category).toBe('MIN_CGPA');
    expect(res.unverifiedRequirements[0].humanVerified).toBe(false);
  });

  test('Skill evaluation: CONTAINS_ALL satisfied and unsatisfied', async () => {
    await RequirementsService.createRequirement(mockUserId, mockAppId, {
      reqCategory: 'SKILL',
      reqValue: 'TypeScript, React',
      operator: 'CONTAINS_ALL',
      isMandatory: true,
      humanVerified: true,
    });

    let res = await EligibilityEngineService.evaluateApplicationEligibility(mockUserId, mockAppId);
    expect(res.result).toBe(ELIGIBILITY_RESULTS.ELIGIBLE);

    await Database.execute('DELETE FROM requirements');
    await RequirementsService.createRequirement(mockUserId, mockAppId, {
      reqCategory: 'SKILL',
      reqValue: 'TypeScript, Rust',
      operator: 'CONTAINS_ALL',
      isMandatory: true,
      humanVerified: true,
    });

    res = await EligibilityEngineService.evaluateApplicationEligibility(mockUserId, mockAppId);
    expect(res.result).toBe(ELIGIBILITY_RESULTS.NOT_ELIGIBLE);
  });

  test('Optional requirements: failed optional requirement does not trigger NOT_ELIGIBLE', async () => {
    await RequirementsService.createRequirement(mockUserId, mockAppId, {
      reqCategory: 'MIN_CGPA',
      reqValue: '9.8',
      operator: 'MINIMUM',
      isMandatory: false, // Optional requirement
      humanVerified: true,
    });

    const res = await EligibilityEngineService.evaluateApplicationEligibility(mockUserId, mockAppId);

    expect(res.result).toBe(ELIGIBILITY_RESULTS.ELIGIBLE);
    expect(res.failedRequirements).toHaveLength(1);
    expect(res.failedRequirements[0].isMandatory).toBe(false);
  });
});
