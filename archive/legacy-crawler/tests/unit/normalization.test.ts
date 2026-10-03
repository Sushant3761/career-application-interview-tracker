import { LeverJobSource } from '../../src/sources/lever';
import { SourceVerificationStatus } from '../../src/models/source';
import { WorkplaceType, CompensationStatus } from '../../src/models/job';

describe('Job Normalization Unit Tests', () => {
  const leverSource = new LeverJobSource({
    id: 'lever_official',
    name: 'Lever API',
    source_type: 'ATS_API',
    official_domain: 'lever.co',
    enabled: true,
    verification_status: SourceVerificationStatus.VERIFIED,
    companies: ['cloudflare']
  });

  test('should normalize raw Lever API item into Job schema', () => {
    const rawLeverPayload = {
      id: 'abc-123',
      text: 'Software Engineer Intern',
      _company_slug: 'cloudflare',
      hostedUrl: 'https://jobs.lever.co/cloudflare/abc-123',
      applyUrl: 'https://jobs.lever.co/cloudflare/abc-123/apply',
      categories: {
        commitment: 'Internship',
        location: 'Bengaluru, India'
      },
      workplaceType: 'hybrid',
      descriptionPlain: 'Looking for 2028 batch interns',
      salaryRange: {
        min: 50000,
        max: 70000,
        currency: 'INR',
        interval: 'per month'
      },
      createdAt: 1700000000000
    };

    const normalized = leverSource.normalizeJob(rawLeverPayload);

    expect(normalized.source).toBe('lever_official');
    expect(normalized.source_job_id).toBe('abc-123');
    expect(normalized.company).toBe('Cloudflare');
    expect(normalized.title).toBe('Software Engineer Intern');
    expect(normalized.location).toBe('Bengaluru, India');
    expect(normalized.workplace_type).toBe(WorkplaceType.HYBRID);
    expect(normalized.employment_type).toBe('Internship');
    expect(normalized.compensation_status).toBe(CompensationStatus.PAID);
    expect(normalized.fingerprint).toBe('lever_official:abc-123');
    expect(normalized.job_url).toBe('https://jobs.lever.co/cloudflare/abc-123');
    expect(normalized.application_url).toBe('https://jobs.lever.co/cloudflare/abc-123/apply');
  });
});
