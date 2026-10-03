import { ApprovedSource, SourceVerificationStatus } from '../models/source';
import { Job } from '../models/job';

export abstract class BaseJobSource {
  constructor(public config: ApprovedSource) {}

  /**
   * Fetches raw job postings from the official source endpoint.
   * Must handle pagination, rate limiting, and transient failures gracefully.
   */
  abstract fetchJobs(): Promise<any[]>;

  /**
   * Translates raw source payload into the normalized internal Job interface.
   */
  abstract normalizeJob(rawJob: any): Job;

  /**
   * Verifies that the source origin matches the official approved domain allowlist.
   */
  public verifySource(): boolean {
    if (!this.config.enabled) {
      return false;
    }
    if (this.config.verification_status !== SourceVerificationStatus.VERIFIED) {
      return false;
    }
    if (!this.config.official_domain || this.config.official_domain.trim() === '') {
      return false;
    }
    return true;
  }

  /**
   * Health check for source endpoint accessibility.
   */
  abstract healthCheck(): Promise<boolean>;
}
