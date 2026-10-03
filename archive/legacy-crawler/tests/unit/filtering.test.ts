import { FilteringService } from '../../src/services/filtering';
import { UserPreferences } from '../../src/config';
import { Job, EligibilityStatus, ApplicationStatus, CompensationStatus, WorkplaceType } from '../../src/models/job';

describe('FilteringService Unit Tests', () => {
  const preferences: UserPreferences = {
    targetRoles: [
      'Software Engineer Intern',
      'SDE Intern',
      'Backend Developer Intern',
      'AI/ML Intern'
    ],
    targetGraduationYear: 2028,
    allowedLocations: ['India', 'Remote', 'Bengaluru'],
    allowRemoteIndia: true,
    employmentTypes: ['Internship', 'Intern'],
    requirePaid: false,
    preferPaid: true,
    allowUnknownCompensationForReview: true,
    allowUnknownGraduationForReview: true
  };

  const filterService = new FilteringService(preferences);

  test('should classify valid 2028 SDE Intern in India as ELIGIBLE', () => {
    const job: Job = {
      source: 'lever_official',
      source_job_id: '1',
      company: 'Palantir',
      title: 'Software Engineer Intern',
      description: 'Open for students graduating in 2028. Monthly stipend provided.',
      location: 'Bengaluru, India',
      workplace_type: WorkplaceType.HYBRID,
      employment_type: 'Internship',
      compensation: 'INR 50,000 / month',
      compensation_status: CompensationStatus.PAID,
      posted_date: null,
      deadline: null,
      job_url: 'https://jobs.lever.co/palantir/1',
      application_url: 'https://jobs.lever.co/palantir/1/apply',
      source_domain: 'lever.co',
      source_verified: true,
      job_verified: true,
      eligibility_status: EligibilityStatus.NEEDS_REVIEW,
      application_status: ApplicationStatus.JOB_VERIFIED,
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      fingerprint: 'lever_official:1'
    };

    const status = filterService.evaluateJob(job);
    expect(status).toBe(EligibilityStatus.ELIGIBLE);
    expect(job.rejection_reasons).toHaveLength(0);
    expect(job.review_reasons).toHaveLength(0);
  });

  test('should classify job with missing explicit batch info as NEEDS_REVIEW instead of rejecting', () => {
    const job: Job = {
      source: 'lever_official',
      source_job_id: '2',
      company: 'Datadog',
      title: 'Backend Developer Intern',
      description: 'Looking for computer science students with strong coding skills.',
      location: 'Remote',
      workplace_type: WorkplaceType.REMOTE,
      employment_type: 'Internship',
      compensation: 'Unstated',
      compensation_status: CompensationStatus.UNKNOWN,
      posted_date: null,
      deadline: null,
      job_url: 'https://jobs.lever.co/datadog/2',
      application_url: 'https://jobs.lever.co/datadog/2/apply',
      source_domain: 'lever.co',
      source_verified: true,
      job_verified: true,
      eligibility_status: EligibilityStatus.NEEDS_REVIEW,
      application_status: ApplicationStatus.JOB_VERIFIED,
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      fingerprint: 'lever_official:2'
    };

    const status = filterService.evaluateJob(job);
    expect(status).toBe(EligibilityStatus.NEEDS_REVIEW);
    expect(job.review_reasons?.some((r) => r.includes('Graduation/batch'))).toBe(true);
    expect(job.review_reasons?.some((r) => r.includes('Compensation'))).toBe(true);
    expect(job.rejection_reasons).toHaveLength(0);
  });

  test('should classify full-time role or incompatible batch as INELIGIBLE', () => {
    const job: Job = {
      source: 'lever_official',
      source_job_id: '3',
      company: 'Spotify',
      title: 'Senior Software Engineer',
      description: 'Requires 5+ years experience.',
      location: 'India',
      workplace_type: WorkplaceType.ON_SITE,
      employment_type: 'Full-time',
      compensation: 'Paid',
      compensation_status: CompensationStatus.PAID,
      posted_date: null,
      deadline: null,
      job_url: 'https://jobs.lever.co/spotify/3',
      application_url: 'https://jobs.lever.co/spotify/3/apply',
      source_domain: 'lever.co',
      source_verified: true,
      job_verified: true,
      eligibility_status: EligibilityStatus.NEEDS_REVIEW,
      application_status: ApplicationStatus.JOB_VERIFIED,
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      fingerprint: 'lever_official:3'
    };

    const status = filterService.evaluateJob(job);
    expect(status).toBe(EligibilityStatus.INELIGIBLE);
    expect(job.rejection_reasons?.length).toBeGreaterThan(0);
  });
});
