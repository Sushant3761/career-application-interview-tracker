import { UserService } from '../users/users.service';
import { RequirementsService, RequirementResponse } from '../requirements/requirements.service';
import {
  ELIGIBILITY_RESULTS,
  EligibilityResult,
  PROVENANCE_TYPES,
  RequirementCategory,
  RequirementOperator,
} from '../../config/constants';

export interface BreakdownItem {
  requirementId: string;
  category: RequirementCategory;
  operator: RequirementOperator;
  expectedValue: string;
  isMandatory: boolean;
  userEvidence: string | null;
  status: 'MET' | 'FAILED' | 'MISSING' | 'UNCLEAR' | 'UNVERIFIED';
  reason: string;
  sourceType: string;
  humanVerified: boolean;
}

export interface EligibilityEvaluationResponse {
  applicationId: string;
  userId: string;
  result: EligibilityResult;
  evaluatedAt: string;
  sourceType: typeof PROVENANCE_TYPES.SYSTEM_CALCULATED;
  summary: {
    totalRequirements: number;
    verifiedEvaluated: number;
    metCount: number;
    failedCount: number;
    missingCount: number;
    unclearCount: number;
    unverifiedCount: number;
  };
  metRequirements: BreakdownItem[];
  failedRequirements: BreakdownItem[];
  missingRequirements: BreakdownItem[];
  unclearRequirements: BreakdownItem[];
  unverifiedRequirements: BreakdownItem[];
}

export class EligibilityEngineService {
  public static async evaluateApplicationEligibility(
    userId: string,
    applicationId: string
  ): Promise<EligibilityEvaluationResponse> {
    const userProfile = await UserService.getProfile(userId);
    const allRequirements = await RequirementsService.getRequirementsByApplication(userId, applicationId);

    const verifiedRequirements: RequirementResponse[] = [];
    const unverifiedRequirementsList: RequirementResponse[] = [];

    for (const req of allRequirements) {
      if (req.humanVerified) {
        verifiedRequirements.push(req);
      } else {
        unverifiedRequirementsList.push(req);
      }
    }

    const metRequirements: BreakdownItem[] = [];
    const failedRequirements: BreakdownItem[] = [];
    const missingRequirements: BreakdownItem[] = [];
    const unclearRequirements: BreakdownItem[] = [];
    const unverifiedRequirements: BreakdownItem[] = [];

    // Format unverified requirements directly into unverified breakdown
    for (const req of unverifiedRequirementsList) {
      unverifiedRequirements.push({
        requirementId: req.id,
        category: req.reqCategory,
        operator: req.operator,
        expectedValue: req.reqValue,
        isMandatory: req.isMandatory,
        userEvidence: null,
        status: 'UNVERIFIED',
        reason: 'Requirement is unverified (AI-extracted without explicit user confirmation) and excluded from canonical decision.',
        sourceType: req.sourceType,
        humanVerified: false,
      });
    }

    // Evaluate verified requirements
    for (const req of verifiedRequirements) {
      const evaluation = this.evaluateSingleRequirement(req, userProfile);

      switch (evaluation.status) {
        case 'MET':
          metRequirements.push(evaluation);
          break;
        case 'FAILED':
          failedRequirements.push(evaluation);
          break;
        case 'MISSING':
          missingRequirements.push(evaluation);
          break;
        case 'UNCLEAR':
          unclearRequirements.push(evaluation);
          break;
      }
    }

    // Determine canonical result using strict decision precedence:
    // 1. Any FAILED mandatory requirement -> NOT_ELIGIBLE
    // 2. Any MISSING mandatory requirement -> NOT_ENOUGH_INFORMATION
    // 3. Any UNCLEAR mandatory requirement -> UNCLEAR
    // 4. All mandatory verified satisfied -> ELIGIBLE

    let result: EligibilityResult = ELIGIBILITY_RESULTS.ELIGIBLE;

    const hasFailedMandatory = failedRequirements.some((item) => item.isMandatory);
    const hasMissingMandatory = missingRequirements.some((item) => item.isMandatory);
    const hasUnclearMandatory = unclearRequirements.some((item) => item.isMandatory);

    if (hasFailedMandatory) {
      result = ELIGIBILITY_RESULTS.NOT_ELIGIBLE;
    } else if (hasMissingMandatory) {
      result = ELIGIBILITY_RESULTS.NOT_ENOUGH_INFORMATION;
    } else if (hasUnclearMandatory) {
      result = ELIGIBILITY_RESULTS.UNCLEAR;
    } else {
      result = ELIGIBILITY_RESULTS.ELIGIBLE;
    }

    return {
      applicationId,
      userId,
      result,
      evaluatedAt: new Date().toISOString(),
      sourceType: PROVENANCE_TYPES.SYSTEM_CALCULATED,
      summary: {
        totalRequirements: allRequirements.length,
        verifiedEvaluated: verifiedRequirements.length,
        metCount: metRequirements.length,
        failedCount: failedRequirements.length,
        missingCount: missingRequirements.length,
        unclearCount: unclearRequirements.length,
        unverifiedCount: unverifiedRequirements.length,
      },
      metRequirements,
      failedRequirements,
      missingRequirements,
      unclearRequirements,
      unverifiedRequirements,
    };
  }

  private static evaluateSingleRequirement(
    req: RequirementResponse,
    userProfile: any
  ): BreakdownItem {
    const baseItem = {
      requirementId: req.id,
      category: req.reqCategory,
      operator: req.operator,
      expectedValue: req.reqValue,
      isMandatory: req.isMandatory,
      sourceType: req.sourceType,
      humanVerified: req.humanVerified,
    };

    switch (req.reqCategory) {
      case 'MIN_CGPA': {
        const rawUserCgpa = userProfile.cgpa;
        if (rawUserCgpa === 'NOT PROVIDED' || rawUserCgpa === null || rawUserCgpa === undefined) {
          return {
            ...baseItem,
            userEvidence: null,
            status: 'MISSING',
            reason: 'User profile does not contain CGPA information.',
          };
        }
        const userCgpa = Number(rawUserCgpa);
        const targetCgpa = Number(req.reqValue);

        if (isNaN(userCgpa) || isNaN(targetCgpa)) {
          return {
            ...baseItem,
            userEvidence: String(rawUserCgpa),
            status: 'UNCLEAR',
            reason: `CGPA requirement value '${req.reqValue}' or user CGPA '${rawUserCgpa}' is not a valid number.`,
          };
        }

        let isMet = false;
        if (req.operator === 'MINIMUM') {
          isMet = userCgpa >= targetCgpa;
        } else if (req.operator === 'MAXIMUM') {
          isMet = userCgpa <= targetCgpa;
        } else if (req.operator === 'EXACT_MATCH') {
          isMet = Math.abs(userCgpa - targetCgpa) < 0.001;
        }

        return {
          ...baseItem,
          userEvidence: String(userCgpa),
          status: isMet ? 'MET' : 'FAILED',
          reason: isMet
            ? `User CGPA (${userCgpa}) satisfies ${req.operator} requirement (${targetCgpa}).`
            : `User CGPA (${userCgpa}) violates ${req.operator} requirement (${targetCgpa}).`,
        };
      }

      case 'DEGREE': {
        const userDegree = userProfile.educationDegree;
        if (!userDegree || userDegree === 'NOT PROVIDED') {
          return {
            ...baseItem,
            userEvidence: null,
            status: 'MISSING',
            reason: 'User profile does not contain education degree information.',
          };
        }

        const normalizedUserDegree = userDegree.trim().toLowerCase();
        const normalizedTarget = req.reqValue.trim().toLowerCase();

        let isMet = false;
        if (req.operator === 'EXACT_MATCH') {
          isMet = normalizedUserDegree === normalizedTarget;
        } else if (req.operator === 'CONTAINS') {
          isMet = normalizedUserDegree.includes(normalizedTarget) || normalizedTarget.includes(normalizedUserDegree);
        } else if (req.operator === 'IN_SET') {
          const allowedDegrees = req.reqValue.split(/[,;|]/).map((d) => d.trim().toLowerCase());
          isMet = allowedDegrees.includes(normalizedUserDegree);
        }

        return {
          ...baseItem,
          userEvidence: userDegree,
          status: isMet ? 'MET' : 'FAILED',
          reason: isMet
            ? `User degree '${userDegree}' satisfies requirement '${req.reqValue}'.`
            : `User degree '${userDegree}' does not match required degree '${req.reqValue}'.`,
        };
      }

      case 'BRANCH': {
        const userBranch = userProfile.educationBranch;
        if (!userBranch || userBranch === 'NOT PROVIDED') {
          return {
            ...baseItem,
            userEvidence: null,
            status: 'MISSING',
            reason: 'User profile does not contain education branch information.',
          };
        }

        const normalizedUserBranch = userBranch.trim().toLowerCase();
        const normalizedTarget = req.reqValue.trim().toLowerCase();

        let isMet = false;
        if (req.operator === 'EXACT_MATCH') {
          isMet = normalizedUserBranch === normalizedTarget;
        } else if (req.operator === 'CONTAINS') {
          isMet = normalizedUserBranch.includes(normalizedTarget) || normalizedTarget.includes(normalizedUserBranch);
        } else if (req.operator === 'IN_SET') {
          const allowedBranches = req.reqValue.split(/[,;|]/).map((b) => b.trim().toLowerCase());
          isMet = allowedBranches.includes(normalizedUserBranch);
        }

        return {
          ...baseItem,
          userEvidence: userBranch,
          status: isMet ? 'MET' : 'FAILED',
          reason: isMet
            ? `User branch '${userBranch}' satisfies requirement '${req.reqValue}'.`
            : `User branch '${userBranch}' does not match required branch '${req.reqValue}'.`,
        };
      }

      case 'GRADUATION_YEAR': {
        const rawUserYear = userProfile.graduationYear;
        if (rawUserYear === 'NOT PROVIDED' || rawUserYear === null || rawUserYear === undefined) {
          return {
            ...baseItem,
            userEvidence: null,
            status: 'MISSING',
            reason: 'User profile does not contain graduation year information.',
          };
        }
        const userYear = Number(rawUserYear);
        const targetYear = Number(req.reqValue);

        if (isNaN(userYear) || (req.operator !== 'IN_SET' && isNaN(targetYear))) {
          return {
            ...baseItem,
            userEvidence: String(rawUserYear),
            status: 'UNCLEAR',
            reason: `Graduation year requirement '${req.reqValue}' or user year '${rawUserYear}' is invalid or non-numeric.`,
          };
        }

        let isMet = false;
        if (req.operator === 'EXACT_MATCH') {
          isMet = userYear === targetYear;
        } else if (req.operator === 'MINIMUM') {
          isMet = userYear >= targetYear;
        } else if (req.operator === 'MAXIMUM') {
          isMet = userYear <= targetYear;
        } else if (req.operator === 'IN_SET') {
          const allowedYears = req.reqValue.split(/[,;|]/).map((y) => Number(y.trim()));
          isMet = allowedYears.includes(userYear);
        }

        return {
          ...baseItem,
          userEvidence: String(userYear),
          status: isMet ? 'MET' : 'FAILED',
          reason: isMet
            ? `User graduation year (${userYear}) satisfies requirement (${req.reqValue}).`
            : `User graduation year (${userYear}) does not satisfy requirement (${req.reqValue}).`,
        };
      }

      case 'SKILL': {
        const userSkillsList: string[] = Array.isArray(userProfile.skillsList) ? userProfile.skillsList : [];
        const normalizedUserSkills = userSkillsList.map((s) => s.trim().toLowerCase());

        if (normalizedUserSkills.length === 0) {
          return {
            ...baseItem,
            userEvidence: '[]',
            status: 'FAILED',
            reason: 'User profile contains no recorded skills.',
          };
        }

        const rawTargets = req.reqValue.split(/[,;|]/).map((s) => s.trim().toLowerCase()).filter(Boolean);

        let isMet = false;
        if (req.operator === 'EXACT_MATCH' || req.operator === 'CONTAINS' || req.operator === 'IN_SET') {
          const target = req.reqValue.trim().toLowerCase();
          isMet = normalizedUserSkills.some((s) => s === target || s.includes(target) || target.includes(s));
        } else if (req.operator === 'CONTAINS_ANY') {
          isMet = rawTargets.some((target) =>
            normalizedUserSkills.some((s) => s === target || s.includes(target) || target.includes(s))
          );
        } else if (req.operator === 'CONTAINS_ALL') {
          isMet = rawTargets.every((target) =>
            normalizedUserSkills.some((s) => s === target || s.includes(target) || target.includes(s))
          );
        }

        return {
          ...baseItem,
          userEvidence: JSON.stringify(userSkillsList),
          status: isMet ? 'MET' : 'FAILED',
          reason: isMet
            ? `User skills satisfy requirement '${req.reqValue}'.`
            : `User skills do not satisfy required skill(s) '${req.reqValue}'.`,
        };
      }

      case 'LOCATION':
      case 'WORK_AUTHORIZATION':
      case 'EXPERIENCE_YEARS': {
        // User profile currently does not store location, work authorization, or experience years evidence.
        return {
          ...baseItem,
          userEvidence: null,
          status: 'MISSING',
          reason: `User profile does not contain evidence for '${req.reqCategory}'.`,
        };
      }

      default: {
        return {
          ...baseItem,
          userEvidence: null,
          status: 'UNCLEAR',
          reason: `Unsupported requirement category '${req.reqCategory}'.`,
        };
      }
    }
  }
}
