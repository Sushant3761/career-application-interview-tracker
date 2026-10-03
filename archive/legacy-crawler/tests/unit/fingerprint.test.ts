import { DeduplicationService } from '../../src/services/deduplication';
import { Job, ApplicationStatus, EligibilityStatus, CompensationStatus, WorkplaceType } from '../../src/models/job';

describe('Deduplication & Fingerprint Unit Tests', () => {
  test('should generate deterministic fingerprint using source and source_job_id', () => {
    const job: Job = {
      source: 'lever_official',
      source_job_id: 'job-999',
      company: 'Figma',
      title: 'Backend Developer Intern',
      description: 'Desc',
      location: 'India',
      workplace_type: WorkplaceType.REMOTE,
      employment_type: 'Internship',
      compensation: 'Paid',
      compensation_status: CompensationStatus.PAID,
      posted_date: null,
      deadline: null,
      job_url: 'https://jobs.lever.co/figma/job-999',
      application_url: 'https://jobs.lever.co/figma/job-999/apply',
      source_domain: 'lever.co',
      source_verified: true,
      job_verified: true,
      eligibility_status: EligibilityStatus.ELIGIBLE,
      application_status: ApplicationStatus.DISCOVERED,
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      fingerprint: ''
    };

    const fingerprint = DeduplicationService.generateFingerprint(job);
    expect(fingerprint).toBe('lever_official:job-999');
  });

  test('should fallback to sha256 hash when source_job_id is missing', () => {
    const job: Job = {
      source: 'custom_source',
      source_job_id: '',
      company: 'TestCo',
      title: 'AI/ML Intern',
      description: 'Desc',
      location: 'Remote',
      workplace_type: WorkplaceType.REMOTE,
      employment_type: 'Internship',
      compensation: 'Unstated',
      compensation_status: CompensationStatus.UNKNOWN,
      posted_date: null,
      deadline: null,
      job_url: 'https://testco.com/jobs/1',
      application_url: 'https://testco.com/jobs/1/apply',
      source_domain: 'testco.com',
      source_verified: true,
      job_verified: true,
      eligibility_status: EligibilityStatus.ELIGIBLE,
      application_status: ApplicationStatus.DISCOVERED,
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      fingerprint: ''
    };

    const fingerprint = DeduplicationService.generateFingerprint(job);
    expect(fingerprint).toHaveLength(64); // SHA-256 hex string length
  });
});
