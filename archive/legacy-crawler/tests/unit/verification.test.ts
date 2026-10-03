import { VerificationService } from '../../src/services/verification';
import { SourceRegistry } from '../../src/sources/registry';
import { SourceVerificationStatus } from '../../src/models/source';
import { Job, ApplicationStatus, EligibilityStatus, CompensationStatus, WorkplaceType } from '../../src/models/job';

describe('VerificationService Unit Tests', () => {
  let registry: SourceRegistry;
  let verificationService: VerificationService;

  beforeEach(() => {
    registry = new SourceRegistry([
      {
        id: 'lever_official',
        name: 'Lever API',
        source_type: 'ATS_API',
        official_domain: 'lever.co',
        enabled: true,
        verification_status: SourceVerificationStatus.VERIFIED
      },
      {
        id: 'unverified_source',
        name: 'Unknown Aggregator',
        source_type: 'SCRAPER',
        official_domain: 'untrusted-jobs.com',
        enabled: true,
        verification_status: SourceVerificationStatus.NEEDS_MANUAL_VERIFICATION
      }
    ]);
    verificationService = new VerificationService(registry);
  });

  test('should pass source verification for approved official source domain', () => {
    const job: Job = {
      source: 'lever_official',
      source_job_id: '123',
      company: 'Cloudflare',
      title: 'SDE Intern',
      description: 'Role',
      location: 'India',
      workplace_type: WorkplaceType.REMOTE,
      employment_type: 'Internship',
      compensation: 'Paid',
      compensation_status: CompensationStatus.PAID,
      posted_date: new Date().toISOString(),
      deadline: null,
      job_url: 'https://jobs.lever.co/cloudflare/123',
      application_url: 'https://jobs.lever.co/cloudflare/123/apply',
      source_domain: 'lever.co',
      source_verified: false,
      job_verified: false,
      eligibility_status: EligibilityStatus.NEEDS_REVIEW,
      application_status: ApplicationStatus.DISCOVERED,
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      fingerprint: 'lever_official:123'
    };

    const isVerified = verificationService.verifySource(job);
    expect(isVerified).toBe(true);
    expect(job.source_verified).toBe(true);
    expect(job.application_status).toBe(ApplicationStatus.SOURCE_VERIFIED);
  });

  test('should fail source verification if source status is NEEDS_MANUAL_VERIFICATION', () => {
    const job: Job = {
      source: 'unverified_source',
      source_job_id: '999',
      company: 'Unknown Co',
      title: 'SDE Intern',
      description: 'Role',
      location: 'India',
      workplace_type: WorkplaceType.REMOTE,
      employment_type: 'Internship',
      compensation: 'Paid',
      compensation_status: CompensationStatus.PAID,
      posted_date: new Date().toISOString(),
      deadline: null,
      job_url: 'https://untrusted-jobs.com/999',
      application_url: 'https://untrusted-jobs.com/999/apply',
      source_domain: 'untrusted-jobs.com',
      source_verified: false,
      job_verified: false,
      eligibility_status: EligibilityStatus.NEEDS_REVIEW,
      application_status: ApplicationStatus.DISCOVERED,
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      fingerprint: 'unverified_source:999'
    };

    const isVerified = verificationService.verifySource(job);
    expect(isVerified).toBe(false);
    expect(job.source_verified).toBe(false);
    expect(job.application_status).toBe(ApplicationStatus.NEEDS_REVIEW);
    expect(job.review_reasons).toContain('NEEDS_MANUAL_VERIFICATION: Source is not verified');
  });

  test('should fail job listing verification if mandatory fields are missing', () => {
    const invalidJob: Job = {
      source: 'lever_official',
      source_job_id: '',
      company: '',
      title: '',
      description: '',
      location: 'India',
      workplace_type: WorkplaceType.UNKNOWN,
      employment_type: 'Internship',
      compensation: 'Unstated',
      compensation_status: CompensationStatus.UNKNOWN,
      posted_date: null,
      deadline: null,
      job_url: '',
      application_url: '',
      source_domain: 'lever.co',
      source_verified: true,
      job_verified: false,
      eligibility_status: EligibilityStatus.NEEDS_REVIEW,
      application_status: ApplicationStatus.DISCOVERED,
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      fingerprint: 'test'
    };

    const isValid = verificationService.verifyJobListing(invalidJob);
    expect(isValid).toBe(false);
    expect(invalidJob.job_verified).toBe(false);
    expect(invalidJob.application_status).toBe(ApplicationStatus.FAILED);
  });
});
