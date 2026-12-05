import fs from 'fs';
import os from 'os';
import path from 'path';
import { Database, TransactionContext } from '../../backend/database/db';

const userInsert = 'INSERT INTO users (id, email, password_hash, full_name) VALUES (?, ?, ?, ?)';

describe('better-sqlite3 database wrapper', () => {
  beforeEach(async () => {
    await Database.close();
    await Database.initSchema();
  });

  afterAll(async () => {
    await Database.close();
  });

  it('binds parameters and maps query, queryOne, insert, update, and delete results', async () => {
    expect(await Database.query('SELECT id FROM users')).toEqual([]);
    expect(await Database.queryOne('SELECT id FROM users WHERE id = ?', ['missing'])).toBeNull();

    const first = await Database.execute(userInsert, ['first', 'first@example.com', 'hash', 'First']);
    const second = await Database.execute(userInsert, ['second', 'second@example.com', 'hash', 'Second']);
    expect(first).toEqual({ changes: 1, lastID: 1 });
    expect(second).toEqual({ changes: 1, lastID: 2 });
    expect(await Database.query('SELECT id FROM users ORDER BY id')).toEqual([{ id: 'first' }, { id: 'second' }]);

    const update = await Database.execute('UPDATE users SET full_name = ? WHERE id = ?', ['Updated', 'first']);
    expect(update.changes).toBe(1);
    expect(await Database.queryOne('SELECT full_name FROM users WHERE id = ?', ['first']))
      .toEqual({ full_name: 'Updated' });

    const deletion = await Database.execute('DELETE FROM users WHERE id = ?', ['second']);
    expect(deletion.changes).toBe(1);
    expect(await Database.query('SELECT id FROM users ORDER BY id')).toEqual([{ id: 'first' }]);
    // The prior sqlite3 wrapper exposes lastID as meaningful for successful INSERTs only.
  });

  it('commits synchronous transaction operations and rolls back failures', async () => {
    await Database.runTransaction((transaction) => {
      transaction.execute(userInsert, ['commit-user', 'commit@example.com', 'hash', 'Commit']);
    });
    expect(await Database.queryOne('SELECT id FROM users WHERE id = ?', ['commit-user']))
      .toEqual({ id: 'commit-user' });

    expect(() => Database.runTransaction((transaction) => {
      transaction.execute(userInsert, ['rollback-user', 'rollback@example.com', 'hash', 'Rollback']);
      throw new Error('force rollback');
    })).toThrow('force rollback');
    expect(await Database.queryOne('SELECT id FROM users WHERE id = ?', ['rollback-user'])).toBeNull();
  });

  it('rejects async function callbacks before they run', () => {
    let callbackStarted = false;
    expect(() => Database.runTransaction(async () => {
      callbackStarted = true;
    })).toThrow('Database transaction callbacks must be synchronous.');
    expect(callbackStarted).toBe(false);
  });

  it('rejects deferred work using a context after a Promise-returning callback rolls back', async () => {
    let deferredWrite!: Promise<unknown>;
    expect(() => Database.runTransaction((transaction) => {
      deferredWrite = Promise.resolve().then(() => transaction.execute(
        userInsert,
        ['deferred-user', 'deferred@example.com', 'hash', 'Deferred']
      ));
      return deferredWrite;
    })).toThrow('Database transaction callbacks must not return a promise.');

    await expect(deferredWrite).rejects.toThrow('Transaction context is no longer active.');
    expect(await Database.queryOne('SELECT id FROM users WHERE id = ?', ['deferred-user'])).toBeNull();
  });

  it('invalidates a transaction context after commit and after rollback', async () => {
    let committedContext!: TransactionContext;
    await Database.runTransaction((transaction) => {
      committedContext = transaction;
      transaction.execute(userInsert, ['committed-context', 'committed-context@example.com', 'hash', 'Committed']);
    });
    expect(() => committedContext.query('SELECT 1')).toThrow('Transaction context is no longer active.');
    await Database.runTransaction((newContext) => {
      expect(() => committedContext.execute('SELECT 1')).toThrow('Transaction context is no longer active.');
      newContext.execute(userInsert, ['new-context', 'new-context@example.com', 'hash', 'New context']);
    });

    let rolledBackContext!: TransactionContext;
    expect(() => Database.runTransaction((transaction) => {
      rolledBackContext = transaction;
      transaction.execute(userInsert, ['rolled-context', 'rolled-context@example.com', 'hash', 'Rolled']);
      throw new Error('rollback context');
    })).toThrow('rollback context');
    expect(() => rolledBackContext.execute('SELECT 1')).toThrow('Transaction context is no longer active.');
    expect(await Database.queryOne('SELECT id FROM users WHERE id = ?', ['rolled-context'])).toBeNull();
  });

  it('rejects nested transactions and enforces foreign keys', () => {
    expect(() => Database.runTransaction(() => Database.runTransaction(() => undefined)))
      .toThrow('Nested database transactions are not supported.');
    expect(() => Database.runTransaction((transaction) => transaction.execute(
      'INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)',
      ['orphan-token', 'missing-user', 'orphan-hash', '2099-01-01']
    ))).toThrow(/FOREIGN KEY constraint failed/);
  });

  it('prevents global database operations from bypassing an active transaction context', async () => {
    let bypassAttempt!: Promise<unknown>;
    await Database.runTransaction((transaction) => {
      transaction.execute(userInsert, ['guarded-user', 'guarded@example.com', 'hash', 'Guarded']);
      bypassAttempt = Database.execute(userInsert, ['bypass-user', 'bypass@example.com', 'hash', 'Bypass']);
    });
    await expect(bypassAttempt).rejects.toThrow('Use the transaction context while a database transaction is active.');
    await expect(Database.queryOne('SELECT id FROM users WHERE id = ?', ['guarded-user']))
      .resolves.toEqual({ id: 'guarded-user' });
    await expect(Database.queryOne('SELECT id FROM users WHERE id = ?', ['bypass-user']))
      .resolves.toBeNull();
  });

  it('persists rows across close and reopen of a disposable file-backed database', async () => {
    const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'careeros-sqlite-reopen-'));
    const databasePath = path.join(tempDirectory, 'persistence.sqlite');
    const previousNodeEnv = process.env.NODE_ENV;
    const previousDatabaseUrl = process.env.DATABASE_URL;
    let FileDatabase!: typeof Database;

    try {
      process.env.NODE_ENV = 'development';
      process.env.DATABASE_URL = databasePath;
      jest.isolateModules(() => {
        FileDatabase = require('../../backend/database/db').Database;
      });

      await FileDatabase!.initSchema();
      await FileDatabase!.execute(userInsert, ['persisted-user', 'persisted@example.com', 'hash', 'Persisted']);
      await FileDatabase!.close();
      await FileDatabase!.initSchema();
      await expect(FileDatabase!.queryOne('SELECT email FROM users WHERE id = ?', ['persisted-user']))
        .resolves.toEqual({ email: 'persisted@example.com' });
    } finally {
      await FileDatabase!.close();
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
      if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDatabaseUrl;
      fs.rmSync(tempDirectory, { recursive: true, force: true });
    }
  });
});
