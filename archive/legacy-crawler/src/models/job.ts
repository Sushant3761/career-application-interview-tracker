export enum EligibilityStatus {
  ELIGIBLE = 'ELIGIBLE',
  INELIGIBLE = 'INELIGIBLE',
  NEEDS_REVIEW = 'NEEDS_REVIEW'
}

export enum ApplicationStatus {
  DISCOVERED = 'DISCOVERED',
  SOURCE_VERIFIED = 'SOURCE_VERIFIED',
  JOB_VERIFIED = 'JOB_VERIFIED',
  DUPLICATE = 'DUPLICATE',
  INELIGIBLE = 'INELIGIBLE',
  NEEDS_REVIEW = 'NEEDS_REVIEW',
  READY_TO_APPLY = 'READY_TO_APPLY', // Passed Phase 1 checks; queued for future application / human confirmation
  FAILED = 'FAILED'
}

export enum CompensationStatus {
  PAID = 'PAID',
  UNPAID = 'UNPAID',
  UNKNOWN = 'UNKNOWN'
}

export enum WorkplaceType {
  REMOTE = 'REMOTE',
  ON_SITE = 'ON_SITE',
  HYBRID = 'HYBRID',
  UNKNOWN = 'UNKNOWN'
}

export interface Job {
  id?: number;
  source: string;
  source_job_id: string;
  company: string;
  title: string;
  description: string;
  location: string;
  workplace_type: WorkplaceType | string;
  employment_type: string;
  compensation: string;
  compensation_status: CompensationStatus;
  posted_date: string | null;
  deadline: string | null;
  job_url: string;
  application_url: string;
  source_domain: string;
  source_verified: boolean;
  job_verified: boolean;
  eligibility_status: EligibilityStatus;
  application_status: ApplicationStatus;
  first_seen_at: string;
  last_seen_at: string;
  fingerprint: string;
  rejection_reasons?: string[];
  review_reasons?: string[];
}
