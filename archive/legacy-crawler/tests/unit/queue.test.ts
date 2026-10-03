import fs from 'fs';
import path from 'path';
import { Database } from '../../src/database/db';
import { Repository } from '../../src/database/repository';
import { QueueService } from '../../src/services/queue';
import { Job, EligibilityStatus, ApplicationStatus, CompensationStatus, WorkplaceType } from '../../src/models/job';

describe('QueueService Unit Tests', () => {
  const testDbPath = path.join(__dirname, 'test_queue.db');
  let db: Database;
  let repo: Repository;
  let queueService: QueueService;

  beforeAll(async () => {
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
    db = new Database(testDbPath);
    await db.initializeSchema();
    repo = new Repository(db);
    queueService = new QueueService(repo);
  });

  afterAll(async () => {
    await db.close();
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
  });

  test('should enqueue eligible verified job into application_queue as READY_TO_APPLY', async () => {
    const job: Job = {
      source: 'lever_official',
      source_job_id: 'q-100',
      company: 'TestCorp',
      title: 'Software Engineer Intern',
      description: 'Batch of 2028',
      location: 'India',
      workplace_type: WorkplaceType.REMOTE,
      employment_type: 'Internship',
      compensation: 'Paid',
      compensation_status: CompensationStatus.PAID,
      posted_date: new Date().toISOString(),
      deadline: null,
      job_url: 'https://jobs.lever.co/testcorp/q-100',
      application_url: 'https://jobs.lever.co/testcorp/q-100/apply',
      source_domain: 'lever.co',
      source_verified: true,
      job_verified: true,
      eligibility_status: EligibilityStatus.ELIGIBLE,
      application_status: ApplicationStatus.JOB_VERIFIED,
      first_seen_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString(),
      fingerprint: 'lever_official:q-100'
    };

    const saved = await repo.saveJob(job);
    const success = await queueService.enqueueJob(saved);

    expect(success).toBe(true);
    expect(saved.application_status).toBe(ApplicationStatus.READY_TO_APPLY);

    const queuedItems = await repo.getQueueItems();
    expect(queuedItems.length).toBe(1);
    expect(queuedItems[0].job_id).toBe(saved.id);
    expect(queuedItems[0].status).toBe('READY_TO_APPLY');
  });
});
