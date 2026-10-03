import { BaseJobSource } from '../sources/base';
import { Job, ApplicationStatus } from '../models/job';
import { logger } from '../utils/logger';

export class NormalizationService {
  public normalizeRawJob(adapter: BaseJobSource, rawJob: any): Job | null {
    try {
      const normalized = adapter.normalizeJob(rawJob);
      normalized.application_status = ApplicationStatus.DISCOVERED;
      return normalized;
    } catch (err: any) {
      logger.error('Failed to normalize raw job payload', { error: err.message, rawJob });
      return null;
    }
  }
}
