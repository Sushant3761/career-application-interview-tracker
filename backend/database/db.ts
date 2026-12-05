import BetterSqlite3 from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

type BetterDatabase = InstanceType<typeof BetterSqlite3>;
type ExecuteResult = { changes: number; lastID: number };

export interface TransactionContext {
  query<T = any>(sql: string, params?: any[]): T[];
  queryOne<T = any>(sql: string, params?: any[]): T | null;
  execute(sql: string, params?: any[]): ExecuteResult;
}

const DB_PATH =
  process.env.NODE_ENV === 'test'
    ? ':memory:'
    : path.resolve(process.cwd(), process.env.DATABASE_URL || 'career_tracker.db');

export class Database {
  private static instance: BetterDatabase | null = null;
  private static transactionActive = false;

  private static getDb(): BetterDatabase {
    if (!Database.instance) {
      Database.instance = new BetterSqlite3(DB_PATH);
      Database.instance.pragma('foreign_keys = ON');
    }
    return Database.instance;
  }

  public static async initSchema(): Promise<void> {
    const db = Database.getDb();
    const schemaPath = path.resolve(__dirname, 'schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf-8');

    db.exec(sql);

    // Safely attempt adding columns if table existed without them.
    try {
      db.prepare(`ALTER TABLE requirements ADD COLUMN operator TEXT DEFAULT 'EXACT_MATCH'`).run();
    } catch (_) {}
    try {
      db.prepare(`ALTER TABLE requirements ADD COLUMN is_mandatory INTEGER DEFAULT 1`).run();
    } catch (_) {}
  }

  public static async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    Database.assertNoActiveTransaction();
    return Database.getDb().prepare(sql).all(...params) as T[];
  }

  public static async queryOne<T = any>(sql: string, params: any[] = []): Promise<T | null> {
    Database.assertNoActiveTransaction();
    return (Database.getDb().prepare(sql).get(...params) as T | undefined) ?? null;
  }

  public static async execute(sql: string, params: any[] = []): Promise<ExecuteResult> {
    Database.assertNoActiveTransaction();
    return Database.toExecuteResult(Database.getDb().prepare(sql).run(...params));
  }

  public static runTransaction<T>(callback: (transaction: TransactionContext) => T): T {
    if (callback.constructor?.name.endsWith('AsyncFunction')) {
      throw new TypeError('Database transaction callbacks must be synchronous.');
    }
    if (Database.transactionActive) {
      throw new TypeError('Nested database transactions are not supported.');
    }

    const db = Database.getDb();
    let contextActive = false;
    const assertContextActive = () => {
      if (!contextActive) {
        throw new Error('Transaction context is no longer active.');
      }
    };
    const context: TransactionContext = {
      query: <T = any>(sql: string, params: any[] = []) => {
        assertContextActive();
        return db.prepare(sql).all(...params) as T[];
      },
      queryOne: <T = any>(sql: string, params: any[] = []) => {
        assertContextActive();
        return (db.prepare(sql).get(...params) as T | undefined) ?? null;
      },
      execute: (sql: string, params: any[] = []) => {
        assertContextActive();
        return Database.toExecuteResult(db.prepare(sql).run(...params));
      },
    };

    const transaction = db.transaction(() => {
      if (Database.transactionActive) {
        throw new TypeError('Nested database transactions are not supported.');
      }
      Database.transactionActive = true;
      contextActive = true;
      try {
        const result = callback(context);
        if (Database.isPromiseLike(result)) {
          // Handle eventual continuation errors without waiting inside SQLite's transaction.
          void Promise.resolve(result).catch(() => undefined);
          throw new TypeError('Database transaction callbacks must not return a promise.');
        }
        return result;
      } finally {
        Database.transactionActive = false;
      }
    });

    try {
      return transaction();
    } finally {
      // The Better SQLite transaction wrapper has committed or rolled back by this point.
      contextActive = false;
      Database.transactionActive = false;
    }
  }

  public static async close(): Promise<void> {
    if (Database.instance) {
      Database.instance.close();
      Database.instance = null;
      Database.transactionActive = false;
    }
  }

  private static isPromiseLike(value: unknown): value is PromiseLike<unknown> {
    return value !== null && (typeof value === 'object' || typeof value === 'function') &&
      typeof (value as PromiseLike<unknown>).then === 'function';
  }

  private static assertNoActiveTransaction(): void {
    if (Database.transactionActive) {
      throw new Error('Use the transaction context while a database transaction is active.');
    }
  }

  private static toExecuteResult(result: BetterSqlite3.RunResult): ExecuteResult {
    return { changes: result.changes, lastID: Number(result.lastInsertRowid) };
  }
}
