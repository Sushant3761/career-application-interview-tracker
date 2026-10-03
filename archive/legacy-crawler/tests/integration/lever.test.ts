import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { LeverJobSource } from '../../src/sources/lever';
import { SourceVerificationStatus } from '../../src/models/source';
import { Database } from '../../src/database/db';
import { Repository } from '../../src/database/repository';
import { NormalizationService } from '../../src/services/normalization';
import { VerificationService } from '../../src/services/verification';
import { DeduplicationService } from '../../src/services/deduplication';
import { FilteringService } from '../../src/services/filtering';
import { QueueService } from '../../src/services/queue';
import { SourceRegistry } from '../../src/sources/registry';
import { EligibilityStatus, ApplicationStatus } from '../../src/models/job';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('Lever Adapter Integration Test with Mock Fixtures', () => {
  const testDbPath = path.join(__dirname, 'test_integration.db');
  let db: Database;
  let repo: Repository;
  let fixtureData: any[];

  beforeAll(async () => {
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
    db = new Database(testDbPath);
    await db.initializeSchema();
    repo = new Repository(db);

    const fixturePath = path.join(__dirname, '../fixtures/lever_postings.json');
    fixtureData = JSON.parse(fs.readFileSync(fixturePath, 'utf-8'));
  });

  afterAll(async () => {
    await db.close();
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  test('should execute full Phase 1 workflow deterministically on Lever fixture', async () => {
    const sourceConfig = {
      id: 'lever_official',
      name: 'Lever Public Postings API',
      source_type: 'ATS_API',
      official_domain: 'lever.co',
      enabled: true,
      verification_status: SourceVerificationStatus.VERIFIED,
      companies: ['cloudflare']
    };

    const mockAxiosInstance = {
      get: jest.fn().mockResolvedValue({
        status: 200,
        data: fixtureData
      })
    };
    (mockedAxios.create as jest.Mock).mockReturnValue(mockAxiosInstance);

    const registry = new SourceRegistry([sourceConfig]);
    const leverAdapter = new LeverJobSource(sourceConfig);

    // Services
    const normalizationService = new NormalizationService();
    const verificationService = new VerificationService(registry);
    const deduplicationService = new DeduplicationService(repo);
    const filteringService = new FilteringService({
      targetRoles: ['Software Engineer Intern', 'Full-Stack Developer Intern'],
      targetGraduationYear: 2028,
      allowedLocations: ['India', 'Remote'],
      allowRemoteIndia: true,
      employmentTypes: ['Internship'],
      requirePaid: false,
      preferPaid: true,
      allowUnknownCompensationForReview: true,
      allowUnknownGraduationForReview: true
    });
    const queueService = new QueueService(repo);

    // 1. Fetch
    const rawJobs = await leverAdapter.fetchJobs();
    expect(rawJobs.length).toBe(3);

    // 2. Process items
    let readyToApplyCount = 0;
    let ineligibleCount = 0;

    for (const rawItem of rawJobs) {
      const normalized = normalizationService.normalizeRawJob(leverAdapter, rawItem);
      expect(normalized).not.toBeNull();

      const sourceVerified = verificationService.verifySource(normalized!);
      expect(sourceVerified).toBe(true);

      const jobVerified = verificationService.verifyJobListing(normalized!);
      expect(jobVerified).toBe(true);

      const isDuplicate = await deduplicationService.checkAndMarkDuplicate(normalized!);
      expect(isDuplicate).toBe(false);

      const eligibility = filteringService.evaluateJob(normalized!);

      if (eligibility === EligibilityStatus.ELIGIBLE) {
        const saved = await repo.saveJob(normalized!);
        const queued = await queueService.enqueueJob(saved);
        if (queued) readyToApplyCount++;
      } else if (eligibility === EligibilityStatus.INELIGIBLE) {
        ineligibleCount++;
        await repo.saveJob(normalized!);
      }
    }

    expect(readyToApplyCount).toBeGreaterThanOrEqual(1);
    expect(ineligibleCount).toBeGreaterThanOrEqual(1); // Senior SDE should be ineligible

    const queueItems = await repo.getQueueItems();
    expect(queueItems.length).toBe(readyToApplyCount);
    expect(queueItems[0].status).toBe('READY_TO_APPLY');
  });
});
