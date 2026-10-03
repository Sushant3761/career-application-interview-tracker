import { Job, ApplicationStatus, EligibilityStatus } from '../models/job';
import { Repository, QueueItem } from '../database/repository';
import { logger } from '../utils/logger';

export class QueueService {
  constructor(private repo: Repository) {}

  public async enqueueJob(job: Job): Promise<boolean> {
    if (job.eligibility_status !== EligibilityStatus.ELIGIBLE) {
      logger.warn(`Cannot queue job [${job.company}] ${job.title}: Eligibility status is ${job.eligibility_status}`);
      return false;
    }

    if (!job.source_verified || !job.job_verified) {
      logger.warn(`Cannot queue job [${job.company}] ${job.title}: Verification incomplete (Source: ${job.source_verified}, Job: ${job.job_verified})`);
      return false;
    }

    if (!job.id) {
      // Ensure job is saved first
      const saved = await this.repo.saveJob(job);
      job.id = saved.id;
    }

    // Set application status to READY_TO_APPLY
    // IMPORTANT: READY_TO_APPLY means only that the job has passed Phase 1 checks
    // and is queued waiting for later application workflow or human confirmation.
    // It NEVER submits automatically in Phase 1.
    job.application_status = ApplicationStatus.READY_TO_APPLY;
    await this.repo.saveJob(job);

    const queueItem: QueueItem = {
      job_id: job.id!,
      company: job.company,
      role: job.title,
      source: job.source,
      job_url: job.job_url,
      application_url: job.application_url,
      eligibility_result: job.eligibility_status,
      verification_result: `source_verified:${job.source_verified};job_verified:${job.job_verified}`,
      matching_info_placeholder: JSON.stringify({
        targetGraduationYear: 2028,
        matchScore: 100,
        queuedForPhase2Workflow: true
      }),
      queue_timestamp: new Date().toISOString(),
      status: ApplicationStatus.READY_TO_APPLY
    };

    await this.repo.addToQueue(queueItem);
    logger.info(`Queued job [${job.company}] ${job.title} into application_queue as READY_TO_APPLY`);
    return true;
  }
}
