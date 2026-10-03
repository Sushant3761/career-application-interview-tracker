import sqlite3 from 'sqlite3';
import path from 'path';
import { logger } from '../utils/logger';

export class Database {
  private db: sqlite3.Database;

  constructor(dbPath: string) {
    const absolutePath = path.isAbsolute(dbPath) ? dbPath : path.join(process.cwd(), dbPath);
    this.db = new sqlite3.Database(absolutePath, (err) => {
      if (err) {
        logger.error(`Failed to connect to SQLite database at ${absolutePath}`, { error: err.message });
      } else {
        logger.info(`Connected to SQLite database at ${absolutePath}`);
      }
    });
  }

  public run(sql: string, params: any[] = []): Promise<{ lastID: number; changes: number }> {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, function (err) {
        if (err) {
          reject(err);
        } else {
          resolve({ lastID: this.lastID, changes: this.changes });
        }
      });
    });
  }

  public get<T>(sql: string, params: any[] = []): Promise<T | undefined> {
    return new Promise((resolve, reject) => {
      this.db.get(sql, params, (err, row) => {
        if (err) {
          reject(err);
        } else {
          resolve(row as T);
        }
      });
    });
  }

  public all<T>(sql: string, params: any[] = []): Promise<T[]> {
    return new Promise((resolve, reject) => {
      this.db.all(sql, params, (err, rows) => {
        if (err) {
          reject(err);
        } else {
          resolve(rows as T[]);
        }
      });
    });
  }

  public async initializeSchema(): Promise<void> {
    const createSourcesTable = `
      CREATE TABLE IF NOT EXISTS sources (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        source_type TEXT NOT NULL,
        official_domain TEXT NOT NULL,
        api_base_url TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        verification_status TEXT NOT NULL,
        companies TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `;

    const createJobsTable = `
      CREATE TABLE IF NOT EXISTS jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source TEXT NOT NULL,
        source_job_id TEXT NOT NULL,
        company TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        location TEXT,
        workplace_type TEXT,
        employment_type TEXT,
        compensation TEXT,
        compensation_status TEXT,
        posted_date TEXT,
        deadline TEXT,
        job_url TEXT,
        application_url TEXT,
        source_domain TEXT,
        source_verified INTEGER NOT NULL DEFAULT 0,
        job_verified INTEGER NOT NULL DEFAULT 0,
        eligibility_status TEXT NOT NULL,
        application_status TEXT NOT NULL,
        first_seen_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        fingerprint TEXT UNIQUE NOT NULL,
        rejection_reasons TEXT,
        review_reasons TEXT
      );
    `;

    const createQueueTable = `
      CREATE TABLE IF NOT EXISTS application_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        job_id INTEGER UNIQUE NOT NULL,
        company TEXT NOT NULL,
        role TEXT NOT NULL,
        source TEXT NOT NULL,
        job_url TEXT NOT NULL,
        application_url TEXT NOT NULL,
        eligibility_result TEXT NOT NULL,
        verification_result TEXT NOT NULL,
        matching_info_placeholder TEXT,
        queue_timestamp TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'READY_TO_APPLY',
        FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
      );
    `;

    await this.run(createSourcesTable);
    await this.run(createJobsTable);
    await this.run(createQueueTable);
    logger.info('Database schema initialized successfully.');
  }

  public close(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.close((err) => {
        if (err) {
          logger.error('Error closing SQLite database', { error: err.message });
          reject(err);
        } else {
          logger.info('Database connection closed.');
          resolve();
        }
      });
    });
  }
}
