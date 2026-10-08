export const PROVENANCE_TYPES = {
  USER_PROVIDED: 'USER_PROVIDED',
  SOURCE_PROVIDED: 'SOURCE_PROVIDED',
  AI_EXTRACTED: 'AI_EXTRACTED',
  SYSTEM_CALCULATED: 'SYSTEM_CALCULATED',
  UNKNOWN: 'UNKNOWN',
} as const;

export type ProvenanceType = keyof typeof PROVENANCE_TYPES;

export const APPLICATION_STATUSES = [
  'SAVED',
  'APPLYING',
  'APPLIED',
  'OA',
  'TECHNICAL_INTERVIEW',
  'HR_INTERVIEW',
  'OFFER',
  'REJECTED',
  'WITHDRAWN',
  'EXPIRED',
] as const;

export type ApplicationStatus = typeof APPLICATION_STATUSES[number];

export const VALID_STATUS_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  SAVED: ['APPLYING', 'APPLIED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
  APPLYING: ['APPLIED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
  APPLIED: ['OA', 'TECHNICAL_INTERVIEW', 'HR_INTERVIEW', 'OFFER', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
  OA: ['TECHNICAL_INTERVIEW', 'HR_INTERVIEW', 'OFFER', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
  TECHNICAL_INTERVIEW: ['HR_INTERVIEW', 'OFFER', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
  HR_INTERVIEW: ['OFFER', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
  OFFER: ['WITHDRAWN'],
  REJECTED: [],
  WITHDRAWN: [],
  EXPIRED: [],
};

export function isValidStatusTransition(fromStatus: ApplicationStatus, toStatus: ApplicationStatus): boolean {
  if (fromStatus === toStatus) return true;
  const allowed = VALID_STATUS_TRANSITIONS[fromStatus];
  return allowed ? allowed.includes(toStatus) : false;
}

export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;

export const ERROR_CODES = {
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  DUPLICATE_EMAIL: 'DUPLICATE_EMAIL',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export const DEADLINE_TYPES = ['APPLICATION', 'OA', 'INTERVIEW', 'DOCUMENT'] as const;
export type DeadlineType = typeof DEADLINE_TYPES[number];

export const DEADLINE_TIMEFRAMES = [
  'TODAY',
  'TOMORROW',
  'NEXT_3_DAYS',
  'NEXT_7_DAYS',
  'LATER',
  'OVERDUE',
] as const;
export type DeadlineTimeframe = typeof DEADLINE_TIMEFRAMES[number];

export const DEADLINE_STATUSES = ['PENDING', 'COMPLETED', 'MISSED', 'CANCELLED'] as const;
export type DeadlineStatus = typeof DEADLINE_STATUSES[number];

export const ELIGIBILITY_RESULTS = {
  ELIGIBLE: 'ELIGIBLE',
  NOT_ELIGIBLE: 'NOT_ELIGIBLE',
  UNCLEAR: 'UNCLEAR',
  NOT_ENOUGH_INFORMATION: 'NOT_ENOUGH_INFORMATION',
} as const;

export type EligibilityResult = typeof ELIGIBILITY_RESULTS[keyof typeof ELIGIBILITY_RESULTS];

export const REQUIREMENT_CATEGORIES = [
  'DEGREE',
  'BRANCH',
  'MIN_CGPA',
  'GRADUATION_YEAR',
  'SKILL',
  'LOCATION',
  'WORK_AUTHORIZATION',
  'EXPERIENCE_YEARS',
] as const;

export type RequirementCategory = typeof REQUIREMENT_CATEGORIES[number];

export const REQUIREMENT_OPERATORS = [
  'EXACT_MATCH',
  'MINIMUM',
  'MAXIMUM',
  'CONTAINS',
  'CONTAINS_ANY',
  'CONTAINS_ALL',
  'IN_SET',
] as const;

export type RequirementOperator = typeof REQUIREMENT_OPERATORS[number];

export const ALLOWED_CATEGORY_OPERATORS: Record<RequirementCategory, RequirementOperator[]> = {
  DEGREE: ['EXACT_MATCH', 'IN_SET', 'CONTAINS'],
  BRANCH: ['EXACT_MATCH', 'IN_SET', 'CONTAINS'],
  MIN_CGPA: ['MINIMUM', 'MAXIMUM', 'EXACT_MATCH'],
  GRADUATION_YEAR: ['EXACT_MATCH', 'MINIMUM', 'MAXIMUM', 'IN_SET'],
  SKILL: ['EXACT_MATCH', 'CONTAINS', 'CONTAINS_ANY', 'CONTAINS_ALL', 'IN_SET'],
  LOCATION: ['EXACT_MATCH', 'CONTAINS', 'IN_SET'],
  WORK_AUTHORIZATION: ['EXACT_MATCH', 'CONTAINS', 'IN_SET'],
  EXPERIENCE_YEARS: ['MINIMUM', 'MAXIMUM', 'EXACT_MATCH'],
};

export function isValidCategoryOperator(category: RequirementCategory, operator: RequirementOperator): boolean {
  const allowed = ALLOWED_CATEGORY_OPERATORS[category];
  return allowed ? allowed.includes(operator) : false;
}


