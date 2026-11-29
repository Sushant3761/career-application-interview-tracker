import sqlite3 from 'sqlite3';
import path from 'path';
import fs from 'fs';

const DB_PATH =
  process.env.NODE_ENV === 'test'
    ? ':memory:'
    : path.resolve(process.cwd(), process.env.DATABASE_URL || 'career_tracker.db');

export class Database {
  private static instance: sqlite3.Database | null = null;

  public static getDb(): sqlite3.Database {
    if (!Database.instance) {
      sqlite3.verbose();
      Database.instance = new sqlite3.Database(DB_PATH);
      Database.instance.run('PRAGMA foreign_keys = ON;');
    }
    return Database.instance;
  }

  public static async initSchema(): Promise<void> {
    const db = Database.getDb();
    const schemaPath = path.resolve(__dirname, 'schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf-8');

    await new Promise<void>((resolve, reject) => {
      db.exec(sql, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });

    // Safely attempt adding columns if table existed without them
    try {
      await Database.execute(`ALTER TABLE requirements ADD COLUMN operator TEXT DEFAULT 'EXACT_MATCH'`);
    } catch (_) {}
    try {
      await Database.execute(`ALTER TABLE requirements ADD COLUMN is_mandatory INTEGER DEFAULT 1`);
    } catch (_) {}
  }

  public static query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    const db = Database.getDb();
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => {
        if (err) return reject(err);
        resolve(rows as T[]);
      });
    });
  }

  public static queryOne<T = any>(sql: string, params: any[] = []): Promise<T | null> {
    const db = Database.getDb();
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => {
        if (err) return reject(err);
        resolve((row as T) || null);
      });
    });
  }

  public static execute(sql: string, params: any[] = []): Promise<{ changes: number; lastID: number }> {
    const db = Database.getDb();
    return new Promise((resolve, reject) => {
      db.run(sql, params, function (err) {
        if (err) return reject(err);
        resolve({ changes: this.changes, lastID: this.lastID });
      });
    });
  }

  public static async runTransaction<T>(
    callback: () => Promise<T>
  ): Promise<T> {
    await Database.execute('BEGIN TRANSACTION');
    try {
      const result = await callback();
      await Database.execute('COMMIT');
      return result;
    } catch (error) {
      await Database.execute('ROLLBACK');
      throw error;
    }
  }

  public static close(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (Database.instance) {
        Database.instance.close((err) => {
          if (err) return reject(err);
          Database.instance = null;
          resolve();
        });
      } else {
        resolve();
      }
    });
  }
}
