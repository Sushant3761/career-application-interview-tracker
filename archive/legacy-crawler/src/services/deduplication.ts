import crypto from 'crypto';
import { Job, ApplicationStatus } from '../models/job';
import { Repository } from '../database/repository';
import { logger } from '../utils/logger';

export enum DuplicateType {
  NONE = 'NONE',
  SAME_RUN = 'SAME_RUN',
  PREVIOUSLY_SEEN = 'PREVIOUSLY_SEEN'
}

export class DeduplicationService {
  private seenInCurrentRun: Set<string> = new Set();

  constructor(private repo: Repository) {}

  public static generateFingerprint(job: Job): string {
    if (job.source && job.source_job_id) {
      return `${job.source}:${job.source_job_id.trim()}`;
    }

    // Fallback deterministic hash
    const rawString = `${job.company.toLowerCase().trim()}:${job.title.toLowerCase().trim()}:${(job.application_url || job.job_url).toLowerCase().trim()}`;
    return crypto.createHash('sha256').update(rawString).digest('hex');
  }

  public async checkDuplicateType(job: Job): Promise<DuplicateType> {
    const fingerprint = DeduplicationService.generateFingerprint(job);
    job.fingerprint = fingerprint;

    if (this.seenInCurrentRun.has(fingerprint)) {
      logger.info(`Same-run duplicate job detected: [${job.company}] ${job.title} (Fingerprint: ${fingerprint})`);
      job.application_status = ApplicationStatus.DUPLICATE;
      job.rejection_reasons = job.rejection_reasons || [];
      job.rejection_reasons.push('DUPLICATE: Duplicate listing encountered in current batch run');
      return DuplicateType.SAME_RUN;
    }

    const existing = await this.repo.findJobByFingerprint(fingerprint);
    if (existing) {
      logger.info(`Previously-seen job detected in database: [${job.company}] ${job.title} (Fingerprint: ${fingerprint})`);
      job.application_status = ApplicationStatus.DUPLICATE;
      job.rejection_reasons = job.rejection_reasons || [];
      job.rejection_reasons.push('DUPLICATE: Job fingerprint already exists in database from prior run');
      this.seenInCurrentRun.add(fingerprint);
      return DuplicateType.PREVIOUSLY_SEEN;
    }

    this.seenInCurrentRun.add(fingerprint);
    return DuplicateType.NONE;
  }

  public async checkAndMarkDuplicate(job: Job): Promise<boolean> {
    const dupType = await this.checkDuplicateType(job);
    return dupType !== DuplicateType.NONE;
  }
}
