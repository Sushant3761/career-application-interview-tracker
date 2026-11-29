/**
 * Phase 6: Skill Gap Analysis — Unit Tests
 *
 * Tests the SkillsService.evaluateSingleSkillRequirement() pure logic and
 * the containsSkillToken() helper without hitting the database.
 *
 * All test data is constructed inline; no production data is used.
 */

import { SkillsService, containsSkillToken } from '../../backend/modules/skills/skills.service';
import { RequirementResponse } from '../../backend/modules/requirements/requirements.service';
import { PROVENANCE_TYPES } from '../../backend/config/constants';

// ─── Helpers ───────────────────────────────────────────────────────────────

function makeRequirement(overrides: Partial<RequirementResponse> = {}): RequirementResponse {
  return {
    id: 'req-unit-001',
    applicationId: 'app-unit-001',
    userId: 'user-unit-001',
    reqCategory: 'SKILL',
    reqValue: 'Java',
    operator: 'EXACT_MATCH',
    isMandatory: true,
    sourceType: PROVENANCE_TYPES.USER_PROVIDED,
    sourceUrl: null,
    humanVerified: true,
    verifiedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

// ─── containsSkillToken() ───────────────────────────────────────────────────

describe('containsSkillToken() helper', () => {
  // Test 1: Exact matching
  it('returns true for exact string equality (case-insensitive)', () => {
    expect(containsSkillToken('java', 'Java')).toBe(true);
    expect(containsSkillToken('Java', 'java')).toBe(true);
    expect(containsSkillToken('JAVA', 'java')).toBe(true);
  });

  // Test 2: Whitespace normalisation
  it('normalises surrounding whitespace before comparison', () => {
    expect(containsSkillToken('  java  ', 'java')).toBe(true);
    expect(containsSkillToken('java', '  java  ')).toBe(true);
  });

  // Test 3: Java should NOT match JavaScript
  it('does NOT match Java inside JavaScript (word-boundary enforcement)', () => {
    expect(containsSkillToken('JavaScript', 'Java')).toBe(false);
  });

  // Test 4: C should NOT match CSS or C++
  it('does NOT match C inside CSS or C++', () => {
    expect(containsSkillToken('CSS', 'C')).toBe(false);
    expect(containsSkillToken('C++', 'C')).toBe(false);
  });

  // Test 5: Python 3 contains Python (target is a full token in a space-delimited string)
  it('matches Python inside "Python 3" because Python is a whole token', () => {
    // "Python 3" — Python stands as an independent token at the start
    expect(containsSkillToken('Python 3', 'Python')).toBe(true);
  });

  // Test 6: comma-separated list
  it('matches a skill within a comma-separated list', () => {
    expect(containsSkillToken('React, Node.js, SQL', 'React')).toBe(true);
    expect(containsSkillToken('React, Node.js, SQL', 'SQL')).toBe(true);
  });

  // Test 7: empty strings
  it('returns false when either argument is empty', () => {
    expect(containsSkillToken('', 'Java')).toBe(false);
    expect(containsSkillToken('Java', '')).toBe(false);
  });
});

// ─── EXACT_MATCH ────────────────────────────────────────────────────────────

describe('evaluateSingleSkillRequirement() — EXACT_MATCH', () => {
  // Test 1: Basic exact match
  it('classifies as MATCHED when user has exact skill (same case)', () => {
    const req = makeRequirement({ reqValue: 'Java', operator: 'EXACT_MATCH' });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Java', 'Python']);

    expect(result.status).toBe('MATCHED');
    expect(result.userEvidence).toEqual(['Java']);
  });

  // Test 2: Case-insensitive matching
  it('classifies as MATCHED with case-insensitive comparison', () => {
    const req = makeRequirement({ reqValue: 'Java', operator: 'EXACT_MATCH' });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['java']);

    expect(result.status).toBe('MATCHED');
    expect(result.userEvidence).toEqual(['java']);
  });

  // Test 3: Missing
  it('classifies as MISSING when no skill matches exactly', () => {
    const req = makeRequirement({ reqValue: 'Rust', operator: 'EXACT_MATCH' });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Java', 'Python']);

    expect(result.status).toBe('MISSING');
    expect(result.userEvidence).toBeNull();
  });

  // Test 4: Provenance preserved
  it('preserves requirementId, sourceType, humanVerified from original requirement', () => {
    const req = makeRequirement({
      id: 'req-prov-001',
      reqValue: 'Go',
      operator: 'EXACT_MATCH',
      sourceType: PROVENANCE_TYPES.AI_EXTRACTED,
      humanVerified: true,
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Go']);

    expect(result.requirementId).toBe('req-prov-001');
    expect(result.sourceType).toBe(PROVENANCE_TYPES.AI_EXTRACTED);
    expect(result.humanVerified).toBe(true);
  });
});

// ─── CONTAINS ───────────────────────────────────────────────────────────────

describe('evaluateSingleSkillRequirement() — CONTAINS', () => {
  // Test 1: Basic containment
  it('classifies as MATCHED when user skill contains the required token', () => {
    const req = makeRequirement({ reqValue: 'Python', operator: 'CONTAINS' });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Python 3', 'SQL']);

    expect(result.status).toBe('MATCHED');
  });

  // Test 2: Java vs JavaScript — MUST NOT match
  it('does NOT match Java requirement against JavaScript user skill', () => {
    const req = makeRequirement({ reqValue: 'Java', operator: 'CONTAINS' });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['JavaScript']);

    expect(result.status).toBe('MISSING');
    expect(result.userEvidence).toBeNull();
  });

  // Test 3: C vs CSS — MUST NOT match
  it('does NOT match C requirement against CSS user skill', () => {
    const req = makeRequirement({ reqValue: 'C', operator: 'CONTAINS' });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['CSS', 'C++']);

    expect(result.status).toBe('MISSING');
  });

  // Test 4: Returns correct evidence array
  it('returns the matching user skill as a one-item userEvidence array', () => {
    const req = makeRequirement({ reqValue: 'React', operator: 'CONTAINS' });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['React Native', 'React']);

    expect(result.status).toBe('MATCHED');
    // The first matching skill is returned as evidence
    expect(result.userEvidence).toEqual(['React Native']);
  });
});

// ─── IN_SET ─────────────────────────────────────────────────────────────────

describe('evaluateSingleSkillRequirement() — IN_SET', () => {
  // Test 1: Membership match
  it('classifies as MATCHED when user has any set member', () => {
    const req = makeRequirement({
      reqValue: 'MySQL|PostgreSQL|SQLite',
      operator: 'IN_SET',
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['PostgreSQL', 'React']);

    expect(result.status).toBe('MATCHED');
    expect(result.userEvidence).toEqual(['PostgreSQL']);
  });

  // Test 2: Case-insensitive set membership
  it('IN_SET matching is case-insensitive', () => {
    const req = makeRequirement({
      reqValue: 'MySQL|PostgreSQL',
      operator: 'IN_SET',
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['mysql']);

    expect(result.status).toBe('MATCHED');
  });

  // Test 3: No member present — MISSING
  it('classifies as MISSING when user has none of the set members', () => {
    const req = makeRequirement({
      reqValue: 'MySQL|PostgreSQL',
      operator: 'IN_SET',
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['MongoDB']);

    expect(result.status).toBe('MISSING');
    expect(result.userEvidence).toBeNull();
  });
});

// ─── CONTAINS_ALL ───────────────────────────────────────────────────────────

describe('evaluateSingleSkillRequirement() — CONTAINS_ALL', () => {
  // Test 1: All skills present — MATCHED
  it('classifies as MATCHED when user has all required skills', () => {
    const req = makeRequirement({
      reqValue: 'React, Node.js, SQL',
      operator: 'CONTAINS_ALL',
    });
    const result = SkillsService.evaluateSingleSkillRequirement(
      req,
      ['React', 'Node.js', 'SQL', 'Python']
    );

    expect(result.status).toBe('MATCHED');
    expect(Array.isArray(result.userEvidence)).toBe(true);
    expect((result.userEvidence as string[]).length).toBe(3);
  });

  // Test 2: Some skills present — PARTIALLY_MATCHED
  it('classifies as PARTIALLY_MATCHED when user has some but not all required skills', () => {
    const req = makeRequirement({
      reqValue: 'React, Node.js, SQL',
      operator: 'CONTAINS_ALL',
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['React', 'SQL']);

    expect(result.status).toBe('PARTIALLY_MATCHED');
    expect(Array.isArray(result.userEvidence)).toBe(true);
    expect((result.userEvidence as string[]).length).toBe(2);
  });

  // Test 3: No skills present — MISSING
  it('classifies as MISSING when user has none of the required skills', () => {
    const req = makeRequirement({
      reqValue: 'React, Node.js, SQL',
      operator: 'CONTAINS_ALL',
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Python', 'Rust']);

    expect(result.status).toBe('MISSING');
    expect(result.userEvidence).toBeNull();
  });

  // Test 4: Semicolon-delimited
  it('splits CONTAINS_ALL using semicolon delimiter correctly', () => {
    const req = makeRequirement({
      reqValue: 'React;Node.js',
      operator: 'CONTAINS_ALL',
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['React', 'Node.js']);

    expect(result.status).toBe('MATCHED');
  });

  // Test 5: Pipe-delimited
  it('splits CONTAINS_ALL using pipe delimiter correctly', () => {
    const req = makeRequirement({
      reqValue: 'React|Node.js',
      operator: 'CONTAINS_ALL',
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['React', 'Node.js']);

    expect(result.status).toBe('MATCHED');
  });
});

// ─── CONTAINS_ANY ───────────────────────────────────────────────────────────

describe('evaluateSingleSkillRequirement() — CONTAINS_ANY', () => {
  // Test 1: At least one alternative present — MATCHED
  it('classifies as MATCHED when user has at least one alternative', () => {
    const req = makeRequirement({
      reqValue: 'Java|Python|Go',
      operator: 'CONTAINS_ANY',
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Python', 'TypeScript']);

    expect(result.status).toBe('MATCHED');
    expect(Array.isArray(result.userEvidence)).toBe(true);
  });

  // Test 2: No alternative present — MISSING (NOT partially matched)
  it('classifies as MISSING when user has none of the alternatives', () => {
    const req = makeRequirement({
      reqValue: 'Java|Python|Go',
      operator: 'CONTAINS_ANY',
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Rust', 'C#']);

    expect(result.status).toBe('MISSING');
    expect(result.userEvidence).toBeNull();
    // Must NOT be PARTIALLY_MATCHED
    expect(result.status).not.toBe('PARTIALLY_MATCHED');
  });

  // Test 3: Multiple alternatives present — still MATCHED (not PARTIALLY_MATCHED)
  it('classifies as MATCHED (not PARTIALLY_MATCHED) when multiple alternatives present', () => {
    const req = makeRequirement({
      reqValue: 'Java|Python|Go',
      operator: 'CONTAINS_ANY',
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Java', 'Python']);

    expect(result.status).toBe('MATCHED');
  });
});

// ─── Unverified Requirements ─────────────────────────────────────────────────

describe('evaluateSingleSkillRequirement() — Unverified requirements (UNKNOWN policy)', () => {
  // Test 1: Unverified requirement must be UNKNOWN — even if user has the skill
  it('classifies unverified requirement as UNKNOWN even when user has matching skill', () => {
    const req = makeRequirement({
      reqValue: 'Java',
      operator: 'EXACT_MATCH',
      humanVerified: false,
      sourceType: PROVENANCE_TYPES.AI_EXTRACTED,
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Java', 'Python']);

    expect(result.status).toBe('UNKNOWN');
    expect(result.userEvidence).toBeNull();
    expect(result.humanVerified).toBe(false);
  });

  // Test 2: Unverified requirement: UNKNOWN with empty user profile too
  it('classifies unverified requirement as UNKNOWN even with empty user profile', () => {
    const req = makeRequirement({
      reqValue: 'Java',
      operator: 'EXACT_MATCH',
      humanVerified: false,
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, []);

    expect(result.status).toBe('UNKNOWN');
  });
});

// ─── Empty Profile ───────────────────────────────────────────────────────────

describe('evaluateSingleSkillRequirement() — Empty user profile', () => {
  // Test 1: Verified requirement with empty profile — MISSING
  it('classifies verified requirement as MISSING when user has no skills', () => {
    const req = makeRequirement({ reqValue: 'Java', operator: 'EXACT_MATCH', humanVerified: true });
    const result = SkillsService.evaluateSingleSkillRequirement(req, []);

    expect(result.status).toBe('MISSING');
    expect(result.userEvidence).toBeNull();
  });

  // Test 2: Empty profile does not fabricate evidence
  it('never fabricates evidence when profile is empty', () => {
    const req = makeRequirement({ reqValue: 'React, SQL', operator: 'CONTAINS_ALL', humanVerified: true });
    const result = SkillsService.evaluateSingleSkillRequirement(req, []);

    expect(result.userEvidence).toBeNull();
    expect(result.status).toBe('MISSING');
  });
});

// ─── Unsupported Operator ────────────────────────────────────────────────────

describe('evaluateSingleSkillRequirement() — Unsupported operator', () => {
  // Test 1: Unsupported operator — UNKNOWN
  it('classifies as UNKNOWN for unsupported/unhandled operators', () => {
    const req = makeRequirement({
      reqValue: 'Java',
      operator: 'MINIMUM' as any, // Not valid for SKILL category
      humanVerified: true,
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Java']);

    expect(result.status).toBe('UNKNOWN');
    expect(result.userEvidence).toBeNull();
  });
});

// ─── Provenance & Evidence Integrity ─────────────────────────────────────────

describe('evaluateSingleSkillRequirement() — Provenance & evidence integrity', () => {
  // Test 1: sourceType from requirement is preserved exactly
  it('preserves sourceType from the original requirement without modification', () => {
    const req = makeRequirement({
      reqValue: 'Go',
      operator: 'EXACT_MATCH',
      sourceType: PROVENANCE_TYPES.SOURCE_PROVIDED,
      humanVerified: true,
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Go']);

    expect(result.sourceType).toBe(PROVENANCE_TYPES.SOURCE_PROVIDED);
  });

  // Test 2: isMandatory is preserved
  it('preserves isMandatory from original requirement', () => {
    const req = makeRequirement({ reqValue: 'Java', operator: 'EXACT_MATCH', isMandatory: false });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Java']);

    expect(result.isMandatory).toBe(false);
  });

  // Test 3: userEvidence contains actual recorded skills only
  it('userEvidence for CONTAINS_ALL contains only actual profile skills that satisfied the requirement', () => {
    const req = makeRequirement({
      reqValue: 'React, Node.js, Rust',
      operator: 'CONTAINS_ALL',
      humanVerified: true,
    });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['React', 'Node.js', 'TypeScript']);

    expect(result.status).toBe('PARTIALLY_MATCHED');
    expect(Array.isArray(result.userEvidence)).toBe(true);
    // Evidence must only contain actual profile skills that matched
    const evidence = result.userEvidence as string[];
    expect(evidence).toContain('React');
    expect(evidence).toContain('Node.js');
    expect(evidence).not.toContain('Rust'); // Not in profile — must not appear as evidence
    expect(evidence).not.toContain('TypeScript'); // In profile but not required — must not appear as evidence
  });

  // Test 4: skillName corresponds to reqValue
  it('skillName in result corresponds to req.reqValue', () => {
    const req = makeRequirement({ reqValue: 'Kubernetes', operator: 'EXACT_MATCH' });
    const result = SkillsService.evaluateSingleSkillRequirement(req, ['Kubernetes']);

    expect(result.skillName).toBe('Kubernetes');
  });
});

// ─── Summary Counts (via evaluateSkillGap shape check using plain objects) ──

describe('Summary count accuracy', () => {
  it('counts matched, partiallyMatched, missing, unknown accurately', () => {
    // Directly test status accumulation through multiple calls
    const verifiedExact = makeRequirement({ id: 'r1', reqValue: 'Java', operator: 'EXACT_MATCH', humanVerified: true });
    const verifiedAll = makeRequirement({ id: 'r2', reqValue: 'React, Rust', operator: 'CONTAINS_ALL', humanVerified: true });
    const verifiedMissing = makeRequirement({ id: 'r3', reqValue: 'Go', operator: 'EXACT_MATCH', humanVerified: true });
    const unverified = makeRequirement({ id: 'r4', reqValue: 'Haskell', operator: 'EXACT_MATCH', humanVerified: false });

    const userSkills = ['Java', 'React'];

    const r1 = SkillsService.evaluateSingleSkillRequirement(verifiedExact, userSkills);
    const r2 = SkillsService.evaluateSingleSkillRequirement(verifiedAll, userSkills);
    const r3 = SkillsService.evaluateSingleSkillRequirement(verifiedMissing, userSkills);
    const r4 = SkillsService.evaluateSingleSkillRequirement(unverified, userSkills);

    expect(r1.status).toBe('MATCHED');      // Java is present
    expect(r2.status).toBe('PARTIALLY_MATCHED'); // React yes, Rust no
    expect(r3.status).toBe('MISSING');      // Go not present
    expect(r4.status).toBe('UNKNOWN');      // Unverified

    // Simulate summary counting
    const statuses = [r1, r2, r3, r4].map((r) => r.status);
    expect(statuses.filter((s) => s === 'MATCHED').length).toBe(1);
    expect(statuses.filter((s) => s === 'PARTIALLY_MATCHED').length).toBe(1);
    expect(statuses.filter((s) => s === 'MISSING').length).toBe(1);
    expect(statuses.filter((s) => s === 'UNKNOWN').length).toBe(1);
  });
});
