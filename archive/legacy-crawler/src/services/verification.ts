import { Job, ApplicationStatus } from '../models/job';
import { SourceRegistry } from '../sources/registry';
import { SourceVerificationStatus } from '../models/source';
import { logger } from '../utils/logger';

export class VerificationService {
  constructor(private registry: SourceRegistry) {}

  public verifySource(job: Job): boolean {
    const sourceConfig = this.registry.getSource(job.source);
    if (!sourceConfig) {
      logger.warn(`Source [${job.source}] not found in registry allowlist.`);
      job.source_verified = false;
      job.application_status = ApplicationStatus.NEEDS_REVIEW;
      job.review_reasons = job.review_reasons || [];
      job.review_reasons.push('NEEDS_MANUAL_VERIFICATION: Source not found in registry');
      return false;
    }

    if (!sourceConfig.enabled || sourceConfig.verification_status !== SourceVerificationStatus.VERIFIED) {
      logger.warn(`Source [${job.source}] verification failed. Status: ${sourceConfig.verification_status}`);
      job.source_verified = false;
      job.application_status = ApplicationStatus.NEEDS_REVIEW;
      job.review_reasons = job.review_reasons || [];
      job.review_reasons.push('NEEDS_MANUAL_VERIFICATION: Source is not verified');
      return false;
    }

    // Verify job URL domain matches source official domain
    try {
      const urlDomain = new URL(job.job_url).hostname.toLowerCase();
      const officialDomain = sourceConfig.official_domain.toLowerCase();

      if (!urlDomain.includes(officialDomain)) {
        logger.warn(`Job URL domain [${urlDomain}] does not match source official domain [${officialDomain}]`);
        job.source_verified = false;
        job.application_status = ApplicationStatus.NEEDS_REVIEW;
        job.review_reasons = job.review_reasons || [];
        job.review_reasons.push(`NEEDS_MANUAL_VERIFICATION: Domain mismatch (${urlDomain} vs ${officialDomain})`);
        return false;
      }
    } catch (e) {
      logger.warn(`Invalid job URL format for verification: ${job.job_url}`);
      job.source_verified = false;
      job.application_status = ApplicationStatus.NEEDS_REVIEW;
      job.review_reasons = job.review_reasons || [];
      job.review_reasons.push('NEEDS_MANUAL_VERIFICATION: Invalid job URL');
      return false;
    }

    job.source_verified = true;
    job.application_status = ApplicationStatus.SOURCE_VERIFIED;
    return true;
  }

  public verifyJobListing(job: Job): boolean {
    const missingFields: string[] = [];
    if (!job.company || job.company.trim() === '') missingFields.push('company');
    if (!job.title || job.title.trim() === '') missingFields.push('title');
    if (!job.source_job_id || job.source_job_id.trim() === '') missingFields.push('source_job_id');
    if (!job.job_url || job.job_url.trim() === '') missingFields.push('job_url');

    if (missingFields.length > 0) {
      job.job_verified = false;
      job.application_status = ApplicationStatus.FAILED;
      job.rejection_reasons = job.rejection_reasons || [];
      job.rejection_reasons.push(`Missing mandatory listing fields: ${missingFields.join(', ')}`);
      return false;
    }

    job.job_verified = true;
    job.application_status = ApplicationStatus.JOB_VERIFIED;
    return true;
  }
}
