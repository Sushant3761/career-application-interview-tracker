import { ApprovedSource, SourceVerificationStatus } from '../models/source';
import { BaseJobSource } from './base';
import { LeverJobSource } from './lever';
import { logger } from '../utils/logger';

export class SourceRegistry {
  private sources: Map<string, ApprovedSource> = new Map();

  constructor(initialSources: ApprovedSource[] = []) {
    initialSources.forEach((src) => this.registerSource(src));
  }

  public registerSource(source: ApprovedSource): void {
    this.sources.set(source.id, source);
    logger.info(`Registered source [${source.id}] - ${source.name} (Status: ${source.verification_status})`);
  }

  public getSource(id: string): ApprovedSource | undefined {
    return this.sources.get(id);
  }

  public getAllSources(): ApprovedSource[] {
    return Array.from(this.sources.values());
  }

  public getEnabledSources(): ApprovedSource[] {
    return Array.from(this.sources.values()).filter((s) => s.enabled);
  }

  public createAdapter(source: ApprovedSource): BaseJobSource | null {
    if (!source.enabled) {
      logger.warn(`Source [${source.id}] is disabled. Skipping adapter creation.`);
      return null;
    }

    if (source.verification_status !== SourceVerificationStatus.VERIFIED) {
      logger.warn(`Source [${source.id}] is not verified (${source.verification_status}). Manual verification required.`);
      return null;
    }

    switch (source.source_type) {
      case 'ATS_API':
        if (source.official_domain === 'lever.co' || source.id.includes('lever')) {
          return new LeverJobSource(source);
        }
        logger.warn(`No specific adapter found for domain ${source.official_domain}`);
        return null;
      default:
        logger.warn(`Unsupported source type: ${source.source_type}`);
        return null;
    }
  }
}
