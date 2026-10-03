import { Database } from './db';
import { Job, ApplicationStatus, EligibilityStatus } from '../models/job';
import { ApprovedSource, SourceVerificationStatus } from '../models/source';
import { logger } from '../utils/logger';

export interface QueueItem {
  id?: number;
  job_id: number;
  company: string;
  role: string;
  source: string;
  job_url: string;
  application_url: string;
  eligibility_result: string;
  verification_result: string;
  matching_info_placeholder?: string;
  queue_timestamp: string;
  status: string;
}

export class Repository {
  constructor(private db: Database) {}

  public async upsertSource(source: ApprovedSource): Promise<void> {
    const existing = await this.db.get<any>('SELECT id FROM sources WHERE id = ?', [source.id]);
    const now = new Date().toISOString();
    const companiesJson = JSON.stringify(source.companies || []);

    if (existing) {
      const sql = `
        UPDATE sources 
        SET name = ?, source_type = ?, official_domain = ?, api_base_url = ?, enabled = ?, verification_status = ?, companies = ?, updated_at = ?
        WHERE id = ?
      `;
      await this.db.run(sql, [
        source.name,
        source.source_type,
        source.official_domain,
        source.api_base_url || null,
        source.enabled ? 1 : 0,
        source.verification_status,
        companiesJson,
        now,
        source.id
      ]);
    } else {
      const sql = `
        INSERT INTO sources (id, name, source_type, official_domain, api_base_url, enabled, verification_status, companies, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;
      await this.db.run(sql, [
        source.id,
        source.name,
        source.source_type,
        source.official_domain,
        source.api_base_url || null,
        source.enabled ? 1 : 0,
        source.verification_status,
        companiesJson,
        now,
        now
      ]);
    }
  }

  public async getApprovedSources(): Promise<ApprovedSource[]> {
    const rows = await this.db.all<any>('SELECT * FROM sources WHERE enabled = 1');
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      source_type: row.source_type,
      official_domain: row.official_domain,
      api_base_url: row.api_base_url,
      enabled: row.enabled === 1,
      verification_status: row.verification_status as SourceVerificationStatus,
      companies: row.companies ? JSON.parse(row.companies) : [],
      created_at: row.created_at,
      updated_at: row.updated_at
    }));
  }

  public async findJobByFingerprint(fingerprint: string): Promise<Job | undefined> {
    const row = await this.db.get<any>('SELECT * FROM jobs WHERE fingerprint = ?', [fingerprint]);
    if (!row) return undefined;
    return this.mapRowToJob(row);
  }

  public async saveJob(job: Job): Promise<Job> {
    const existing = await this.findJobByFingerprint(job.fingerprint);
    const now = new Date().toISOString();

    if (existing) {
      // Job already seen; update last_seen_at and metadata if duplicate
      const sql = `
        UPDATE jobs 
        SET last_seen_at = ?, application_status = ?, eligibility_status = ?, rejection_reasons = ?, review_reasons = ?
        WHERE id = ?
      `;
      await this.db.run(sql, [
        now,
        job.application_status === ApplicationStatus.DISCOVERED ? ApplicationStatus.DUPLICATE : job.application_status,
        job.eligibility_status,
        JSON.stringify(job.rejection_reasons || []),
        JSON.stringify(job.review_reasons || []),
        existing.id
      ]);
      return { ...existing, last_seen_at: now };
    } else {
      const sql = `
        INSERT INTO jobs (
          source, source_job_id, company, title, description, location, workplace_type,
          employment_type, compensation, compensation_status, posted_date, deadline,
          job_url, application_url, source_domain, source_verified, job_verified,
          eligibility_status, application_status, first_seen_at, last_seen_at, fingerprint,
          rejection_reasons, review_reasons
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;
      const res = await this.db.run(sql, [
        job.source,
        job.source_job_id,
        job.company,
        job.title,
        job.description,
        job.location,
        job.workplace_type,
        job.employment_type,
        job.compensation,
        job.compensation_status,
        job.posted_date,
        job.deadline,
        job.job_url,
        job.application_url,
        job.source_domain,
        job.source_verified ? 1 : 0,
        job.job_verified ? 1 : 0,
        job.eligibility_status,
        job.application_status,
        job.first_seen_at || now,
        job.last_seen_at || now,
        job.fingerprint,
        JSON.stringify(job.rejection_reasons || []),
        JSON.stringify(job.review_reasons || [])
      ]);
      return { ...job, id: res.lastID };
    }
  }

  public async addToQueue(item: QueueItem): Promise<number> {
    const existing = await this.db.get<any>('SELECT id FROM application_queue WHERE job_id = ?', [item.job_id]);
    if (existing) {
      logger.info(`Job ${item.job_id} is already in the application queue.`);
      return existing.id;
    }
    const sql = `
      INSERT INTO application_queue (
        job_id, company, role, source, job_url, application_url,
        eligibility_result, verification_result, matching_info_placeholder, queue_timestamp, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const res = await this.db.run(sql, [
      item.job_id,
      item.company,
      item.role,
      item.source,
      item.job_url,
      item.application_url,
      item.eligibility_result,
      item.verification_result,
      item.matching_info_placeholder || null,
      item.queue_timestamp || new Date().toISOString(),
      item.status || 'READY_TO_APPLY'
    ]);
    return res.lastID;
  }

  public async getQueueItems(): Promise<QueueItem[]> {
    const rows = await this.db.all<any>('SELECT * FROM application_queue');
    return rows.map((row) => ({
      id: row.id,
      job_id: row.job_id,
      company: row.company,
      role: row.role,
      source: row.source,
      job_url: row.job_url,
      application_url: row.application_url,
      eligibility_result: row.eligibility_result,
      verification_result: row.verification_result,
      matching_info_placeholder: row.matching_info_placeholder,
      queue_timestamp: row.queue_timestamp,
      status: row.status
    }));
  }

  private mapRowToJob(row: any): Job {
    return {
      id: row.id,
      source: row.source,
      source_job_id: row.source_job_id,
      company: row.company,
      title: row.title,
      description: row.description,
      location: row.location,
      workplace_type: row.workplace_type,
      employment_type: row.employment_type,
      compensation: row.compensation,
      compensation_status: row.compensation_status,
      posted_date: row.posted_date,
      deadline: row.deadline,
      job_url: row.job_url,
      application_url: row.application_url,
      source_domain: row.source_domain,
      source_verified: row.source_verified === 1,
      job_verified: row.job_verified === 1,
      eligibility_status: row.eligibility_status as EligibilityStatus,
      application_status: row.application_status as ApplicationStatus,
      first_seen_at: row.first_seen_at,
      last_seen_at: row.last_seen_at,
      fingerprint: row.fingerprint,
      rejection_reasons: row.rejection_reasons ? JSON.parse(row.rejection_reasons) : [],
      review_reasons: row.review_reasons ? JSON.parse(row.review_reasons) : []
    };
  }
}
