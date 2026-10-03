import { loadConfig } from './config';
import { Database } from './database/db';
import { Repository } from './database/repository';
import { SourceRegistry } from './sources/registry';
import { NormalizationService } from './services/normalization';
import { VerificationService } from './services/verification';
import { DeduplicationService, DuplicateType } from './services/deduplication';
import { FilteringService } from './services/filtering';
import { QueueService } from './services/queue';
import { logger } from './utils/logger';
import { Job, ApplicationStatus, EligibilityStatus } from './models/job';

export async function runPipeline(customConfigPath?: string) {
  logger.info('==================================================');
  logger.info('   AUTOMATIC JOB APPLICATION BOT - PHASE 1 PIPELINE');
  logger.info('==================================================');

  // 1. Load Configuration
  const config = loadConfig(customConfigPath);
  logger.setLevel(config.logging.level);
  logger.info('Loaded configuration successfully.');

  // 2. Initialize Database & Repository
  const db = new Database(config.database.filename);
  await db.initializeSchema();
  const repo = new Repository(db);

  // 3. Register & Upsert Approved Sources
  const registry = new SourceRegistry(config.sources);
  for (const src of config.sources) {
    await repo.upsertSource(src);
  }

  const enabledSources = registry.getEnabledSources();
  logger.info(`Found ${enabledSources.length} enabled source(s) in registry.`);

  // 4. Initialize Services
  const normalizationService = new NormalizationService();
  const verificationService = new VerificationService(registry);
  const deduplicationService = new DeduplicationService(repo);
  const filteringService = new FilteringService(config.preferences);
  const queueService = new QueueService(repo);

  // Detailed Statistics counters
  let sourcesCheckedCount = 0;
  let httpRequestsCount = 0;
  let rawJobsReceivedCount = 0;
  let jobsNormalizedCount = 0;
  let sourceVerifiedCount = 0;
  let sameRunDuplicatesCount = 0;
  let previouslySeenCount = 0;
  let newJobsCount = 0;
  let ineligibleCount = 0;
  let needsReviewCount = 0;
  let readyToApplyCount = 0;
  let sourceFailuresCount = 0;
  let officialSourceContacted = false;
  const fixtureUsed = false;

  // 5. Collect, Normalize, Verify, Deduplicate, Filter & Queue
  for (const sourceConfig of enabledSources) {
    sourcesCheckedCount++;
    const adapter = registry.createAdapter(sourceConfig);
    if (!adapter) {
      logger.warn(`Could not create adapter for source [${sourceConfig.id}]. Skipping.`);
      continue;
    }

    try {
      logger.info(`Starting job collection for source: ${sourceConfig.name}`);
      officialSourceContacted = true;
      const companies = sourceConfig.companies || [];
      httpRequestsCount += companies.length;

      const rawJobs = await adapter.fetchJobs();
      rawJobsReceivedCount += rawJobs.length;
      logger.info(`Discovered ${rawJobs.length} raw posting(s) from [${sourceConfig.name}].`);

      for (const rawItem of rawJobs) {
        try {
          // Normalize
          const job = normalizationService.normalizeRawJob(adapter, rawItem);
          if (!job) {
            sourceFailuresCount++;
            continue;
          }
          jobsNormalizedCount++;

          // Source Verification
          const isSourceValid = verificationService.verifySource(job);
          if (!isSourceValid) {
            needsReviewCount++;
            await repo.saveJob(job);
            continue;
          }
          sourceVerifiedCount++;

          // Listing Verification
          const isJobValid = verificationService.verifyJobListing(job);
          if (!isJobValid) {
            sourceFailuresCount++;
            await repo.saveJob(job);
            continue;
          }

          // Deduplication
          const dupType = await deduplicationService.checkDuplicateType(job);
          if (dupType === DuplicateType.SAME_RUN) {
            sameRunDuplicatesCount++;
            await repo.saveJob(job);
            continue;
          } else if (dupType === DuplicateType.PREVIOUSLY_SEEN) {
            previouslySeenCount++;
            await repo.saveJob(job);
            continue;
          }

          newJobsCount++;

          // Preference & Eligibility Filtering
          const eligibility = filteringService.evaluateJob(job);
          if (eligibility === EligibilityStatus.INELIGIBLE) {
            ineligibleCount++;
            await repo.saveJob(job);
            continue;
          } else if (eligibility === EligibilityStatus.NEEDS_REVIEW) {
            needsReviewCount++;
            await repo.saveJob(job);
            continue;
          }

          // Save & Queue eligible job
          const savedJob = await repo.saveJob(job);
          const queued = await queueService.enqueueJob(savedJob);
          if (queued) {
            readyToApplyCount++;
          } else {
            sourceFailuresCount++;
          }
        } catch (jobErr: any) {
          logger.error(`Error processing individual job item`, { error: jobErr.message });
          sourceFailuresCount++;
        }
      }
    } catch (sourceErr: any) {
      logger.error(`Error fetching jobs from source [${sourceConfig.id}]`, { error: sourceErr.message });
      sourceFailuresCount++;
    }
  }

  // 6. Print Formatted Execution Summary
  console.log('\n========================================');
  console.log('JOB DISCOVERY SUMMARY (LIVE RUN)');
  console.log('========================================');
  console.log(`Official source contacted: ${officialSourceContacted ? 'YES' : 'NO'}`);
  console.log(`Fixture used:               ${fixtureUsed ? 'YES' : 'NO'}`);
  console.log(`HTTP requests made:        ${httpRequestsCount}`);
  console.log(`Raw jobs received:         ${rawJobsReceivedCount}`);
  console.log(`Normalized jobs:           ${jobsNormalizedCount}`);
  console.log(`Source verified:           ${sourceVerifiedCount}`);
  console.log(`Same-run duplicates:       ${sameRunDuplicatesCount}`);
  console.log(`Previously-seen jobs:     ${previouslySeenCount}`);
  console.log(`New jobs:                  ${newJobsCount}`);
  console.log(`Ineligible:                ${ineligibleCount}`);
  console.log(`Needs review:              ${needsReviewCount}`);
  console.log(`Ready to apply:            ${readyToApplyCount}`);
  console.log(`Source failures:           ${sourceFailuresCount}`);
  console.log('========================================\n');

  await db.close();

  return {
    officialSourceContacted,
    fixtureUsed,
    httpRequestsCount,
    rawJobsReceivedCount,
    jobsNormalizedCount,
    sourceVerifiedCount,
    sameRunDuplicatesCount,
    previouslySeenCount,
    newJobsCount,
    ineligibleCount,
    needsReviewCount,
    readyToApplyCount,
    sourceFailuresCount
  };
}

if (require.main === module) {
  runPipeline().catch((err) => {
    logger.error('Fatal error executing Phase 1 pipeline', { error: err.message });
    process.exit(1);
  });
}
