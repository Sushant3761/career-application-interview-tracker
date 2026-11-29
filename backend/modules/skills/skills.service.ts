import { UserService } from '../users/users.service';
import { RequirementsService, RequirementResponse } from '../requirements/requirements.service';
import { ApplicationService } from '../applications/applications.service';
import { RequirementOperator, PROVENANCE_TYPES } from '../../config/constants';

export type SkillGapStatus = 'MATCHED' | 'PARTIALLY_MATCHED' | 'MISSING' | 'UNKNOWN';

export interface SkillGapItem {
  requirementId: string;
  skillName: string;
  operator: RequirementOperator;
  isMandatory: boolean;
  /**
   * Always string[] when evidence exists, null when no evidence.
   * Never a bare string — consistent across all operators.
   */
  userEvidence: string[] | null;
  status: SkillGapStatus;
  reason: string;
  sourceType: string;
  humanVerified: boolean;
}

export interface SkillGapSummary {
  totalSkills: number;
  matchedCount: number;
  partiallyMatchedCount: number;
  missingCount: number;
  unknownCount: number;
}

export interface SkillGapResponse {
  applicationId: string;
  evaluatedAt: string;
  sourceType: typeof PROVENANCE_TYPES.SYSTEM_CALCULATED;
  summary: SkillGapSummary;
  matched: SkillGapItem[];
  partiallyMatched: SkillGapItem[];
  missing: SkillGapItem[];
  unknown: SkillGapItem[];
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Word-boundary token matching. Avoids substring collisions:
 *   Java does NOT match JavaScript
 *   C does NOT match CSS or C++
 *   Python DOES match "Python 3" (token boundary)
 */
export function containsSkillToken(container: string, target: string): boolean {
  const normContainer = container.trim().toLowerCase();
  const normTarget = target.trim().toLowerCase();
  if (!normContainer || !normTarget) return false;
  if (normContainer === normTarget) return true;
  const escaped = escapeRegExp(normTarget);
  const pattern = new RegExp('(^|[\\s,;()|/])' + escaped + '($|[\\s,;()|/])', 'i');
  return pattern.test(normContainer);
}

export class SkillsService {
  /**
   * Evaluates skill gap for an application against user's profile skills.
   * Strictly read-only: does not modify database state or generate audit logs.
   * Does NOT expose userId in the response (minimal PII surface).
   */
  public static async evaluateSkillGap(
    userId: string,
    applicationId: string
  ): Promise<SkillGapResponse> {
    // 1. Verify application ownership (throws HTTP 404 if not found or unauthorized)
    await ApplicationService.getApplicationById(userId, applicationId);

    // 2. Fetch user skills and all requirements for this application
    let userSkillsList: string[] = [];
    try {
      const userProfile = await UserService.getProfile(userId);
      userSkillsList = Array.isArray(userProfile.skillsList)
        ? userProfile.skillsList.filter(
            (skill): skill is string => typeof skill === 'string'
          )
        : [];
    } catch (error) {
      // Treat malformed stored skills JSON as an empty profile for this read-only analysis.
      if (!(error instanceof SyntaxError)) throw error;
    }

    const allRequirements = await RequirementsService.getRequirementsByApplication(
      userId,
      applicationId
    );

    // 3. Isolate SKILL-category requirements only
    const skillRequirements = allRequirements.filter(
      (req) => req.reqCategory === 'SKILL'
    );

    const matched: SkillGapItem[] = [];
    const partiallyMatched: SkillGapItem[] = [];
    const missing: SkillGapItem[] = [];
    const unknown: SkillGapItem[] = [];

    for (const req of skillRequirements) {
      const item = SkillsService.evaluateSingleSkillRequirement(req, userSkillsList);
      switch (item.status) {
        case 'MATCHED':           matched.push(item);           break;
        case 'PARTIALLY_MATCHED': partiallyMatched.push(item);  break;
        case 'MISSING':           missing.push(item);           break;
        case 'UNKNOWN':           unknown.push(item);           break;
      }
    }

    return {
      applicationId,
      evaluatedAt: new Date().toISOString(),
      sourceType: PROVENANCE_TYPES.SYSTEM_CALCULATED,
      summary: {
        totalSkills: skillRequirements.length,
        matchedCount: matched.length,
        partiallyMatchedCount: partiallyMatched.length,
        missingCount: missing.length,
        unknownCount: unknown.length,
      },
      matched,
      partiallyMatched,
      missing,
      unknown,
    };
  }

  /**
   * Deterministically evaluates a single SKILL requirement against user skills.
   * Returns userEvidence as string[] | null — never a bare string.
   */
  public static evaluateSingleSkillRequirement(
    req: RequirementResponse,
    userSkillsList: string[]
  ): SkillGapItem {
    const baseItem: Omit<SkillGapItem, 'status' | 'reason' | 'userEvidence'> = {
      requirementId: req.id,
      skillName: req.reqValue,
      operator: req.operator,
      isMandatory: req.isMandatory,
      sourceType: req.sourceType,
      humanVerified: req.humanVerified,
    };

    // Rule 1: Unverified (AI-extracted, human_verified=false) → always UNKNOWN
    if (!req.humanVerified) {
      return {
        ...baseItem,
        userEvidence: null,
        status: 'UNKNOWN',
        reason:
          'Requirement is unverified (AI-extracted without explicit user confirmation) and excluded from confirmed skill gap evaluation.',
      };
    }

    // Rule 2: Empty user profile → verified requirement is MISSING
    if (userSkillsList.length === 0) {
      return {
        ...baseItem,
        userEvidence: null,
        status: 'MISSING',
        reason: 'User profile contains no recorded skills satisfying this requirement.',
      };
    }

    const trimmedReqValue = req.reqValue.trim();

    switch (req.operator) {
      case 'EXACT_MATCH': {
        const normTarget = trimmedReqValue.toLowerCase();
        const matchingSkill = userSkillsList.find(
          (s) => s.trim().toLowerCase() === normTarget
        );
        if (matchingSkill) {
          return {
            ...baseItem,
            userEvidence: [matchingSkill],
            status: 'MATCHED',
            reason: `User recorded skill '${matchingSkill}' exactly matches required skill '${req.reqValue}'.`,
          };
        }
        return {
          ...baseItem,
          userEvidence: null,
          status: 'MISSING',
          reason: `Required skill '${req.reqValue}' is not present in user profile skills.`,
        };
      }

      case 'CONTAINS': {
        // Word-boundary token match: Java != JavaScript, C != CSS/C++
        const matchingSkill = userSkillsList.find((s) =>
          containsSkillToken(s, trimmedReqValue)
        );
        if (matchingSkill) {
          return {
            ...baseItem,
            userEvidence: [matchingSkill],
            status: 'MATCHED',
            reason: `User recorded skill '${matchingSkill}' satisfies containment requirement for '${req.reqValue}'.`,
          };
        }
        return {
          ...baseItem,
          userEvidence: null,
          status: 'MISSING',
          reason: `No recorded user skill satisfies containment requirement for '${req.reqValue}'.`,
        };
      }

      case 'IN_SET': {
        const setMembers = trimmedReqValue
          .split(/[,;|]/)
          .map((m) => m.trim())
          .filter(Boolean);

        const matchingSkill = userSkillsList.find((s) => {
          const normS = s.trim().toLowerCase();
          return setMembers.some((m) => m.toLowerCase() === normS);
        });
        if (matchingSkill) {
          return {
            ...baseItem,
            userEvidence: [matchingSkill],
            status: 'MATCHED',
            reason: `User recorded skill '${matchingSkill}' satisfies set membership for '${req.reqValue}'.`,
          };
        }
        return {
          ...baseItem,
          userEvidence: null,
          status: 'MISSING',
          reason: `User profile does not contain any skill matching set members for '${req.reqValue}'.`,
        };
      }

      case 'CONTAINS_ALL': {
        const requiredSkills = trimmedReqValue
          .split(/[,;|]/)
          .map((s) => s.trim())
          .filter(Boolean);

        const matchedSkills: string[] = [];
        const missingSkills: string[] = [];

        for (const target of requiredSkills) {
          const normTarget = target.toLowerCase();
          const found = userSkillsList.find(
            (s) =>
              s.trim().toLowerCase() === normTarget ||
              containsSkillToken(s, target)
          );
          if (found) {
            matchedSkills.push(found);
          } else {
            missingSkills.push(target);
          }
        }

        if (matchedSkills.length === requiredSkills.length) {
          return {
            ...baseItem,
            userEvidence: matchedSkills,
            status: 'MATCHED',
            reason: `User recorded skills satisfy all required skills for '${req.reqValue}'.`,
          };
        } else if (matchedSkills.length > 0) {
          return {
            ...baseItem,
            userEvidence: matchedSkills,
            status: 'PARTIALLY_MATCHED',
            reason: `User profile satisfies ${matchedSkills.length} of ${requiredSkills.length} required skills (missing: ${missingSkills.join(', ')}).`,
          };
        } else {
          return {
            ...baseItem,
            userEvidence: null,
            status: 'MISSING',
            reason: `None of the required skills in '${req.reqValue}' are recorded in user profile.`,
          };
        }
      }

      case 'CONTAINS_ANY': {
        // At least one alternative present -> MATCHED; none -> MISSING (never PARTIALLY_MATCHED)
        const alternatives = trimmedReqValue
          .split(/[,;|]/)
          .map((s) => s.trim())
          .filter(Boolean);

        const matchingSkills: string[] = [];
        for (const alt of alternatives) {
          const normAlt = alt.toLowerCase();
          const found = userSkillsList.find(
            (s) =>
              s.trim().toLowerCase() === normAlt ||
              containsSkillToken(s, alt)
          );
          if (found && !matchingSkills.includes(found)) {
            matchingSkills.push(found);
          }
        }

        if (matchingSkills.length > 0) {
          return {
            ...baseItem,
            userEvidence: matchingSkills,
            status: 'MATCHED',
            reason: `User recorded skill(s) [${matchingSkills.join(', ')}] satisfy alternative requirement for '${req.reqValue}'.`,
          };
        }
        return {
          ...baseItem,
          userEvidence: null,
          status: 'MISSING',
          reason: `None of the alternative skills for '${req.reqValue}' are recorded in user profile.`,
        };
      }

      default: {
        return {
          ...baseItem,
          userEvidence: null,
          status: 'UNKNOWN',
          reason: `Unsupported or unhandled operator '${req.operator}' for SKILL requirement.`,
        };
      }
    }
  }
}
