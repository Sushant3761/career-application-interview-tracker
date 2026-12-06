import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';
import { env } from '../../backend/config/env';

describe('Auth Integration API Tests', () => {
  const app = createApp();

  beforeAll(async () => {
    await Database.initSchema();
  });

  afterAll(async () => {
    await Database.close();
  });

  const testUser = {
    email: 'john.doe@example.com',
    password: 'Password123!',
    fullName: 'John Doe',
  };

  it('should register a new user successfully', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send(testUser);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.email).toBe(testUser.email);
    expect(res.body.data.fullName).toBe(testUser.fullName);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
    expect(res.body.data.password_hash).toBeUndefined(); // Zero password leak

    const refreshClaims = jwt.decode(res.body.data.refreshToken) as jwt.JwtPayload;
    expect(await Database.queryOne<{ count: number }>(
      'SELECT COUNT(*) AS count FROM users WHERE id = ?', [res.body.data.userId]
    )).toEqual({ count: 1 });
    expect(await Database.queryOne<{ count: number }>(
      "SELECT COUNT(*) AS count FROM audit_logs WHERE user_id = ? AND entity_name = 'User' AND action = 'CREATE'",
      [res.body.data.userId]
    )).toEqual({ count: 1 });
    expect(await Database.queryOne<{ count: number }>(
      'SELECT COUNT(*) AS count FROM refresh_tokens WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
      [refreshClaims.jti, res.body.data.userId]
    )).toEqual({ count: 1 });
  });

  it('rolls back user and audit writes when initial refresh-token insertion fails', async () => {
    const registration = {
      email: 'refresh-insert-failure@example.com',
      password: 'Password123!',
      fullName: 'Refresh Insert Failure',
    };
    const countsBefore = await Database.queryOne<{ users: number; audits: number; tokens: number }>(`
      SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM audit_logs) AS audits,
        (SELECT COUNT(*) FROM refresh_tokens) AS tokens
    `);
    await Database.execute(`
      CREATE TRIGGER fail_initial_refresh_insert
      BEFORE INSERT ON refresh_tokens
      BEGIN SELECT RAISE(ABORT, 'Simulated initial refresh-token insert failure'); END
    `);

    try {
      const response = await request(app).post('/api/v1/auth/register').send(registration);
      expect(response.status).toBe(500);
      expect(response.body.success).toBe(false);
      expect(await Database.queryOne('SELECT id FROM users WHERE email = ?', [registration.email])).toBeNull();
      expect(await Database.query(
        "SELECT id FROM audit_logs WHERE entity_name = 'User' AND new_value LIKE ?",
        [`%${registration.email}%`]
      )).toHaveLength(0);
      expect(await Database.query(
        'SELECT token.id FROM refresh_tokens token JOIN users user ON user.id = token.user_id WHERE user.email = ?',
        [registration.email]
      )).toHaveLength(0);
      const countsAfter = await Database.queryOne(`
        SELECT
          (SELECT COUNT(*) FROM users) AS users,
          (SELECT COUNT(*) FROM audit_logs) AS audits,
          (SELECT COUNT(*) FROM refresh_tokens) AS tokens
      `);
      expect(countsAfter).toEqual(countsBefore);
    } finally {
      await Database.execute('DROP TRIGGER IF EXISTS fail_initial_refresh_insert');
    }
  }, 20000);

  it('rolls back user creation when registration audit insertion fails', async () => {
    const registration = {
      email: 'audit-insert-failure@example.com',
      password: 'Password123!',
      fullName: 'Audit Insert Failure',
    };
    const countsBefore = await Database.queryOne<{ users: number; audits: number; tokens: number }>(`
      SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM audit_logs) AS audits,
        (SELECT COUNT(*) FROM refresh_tokens) AS tokens
    `);
    await Database.execute(`
      CREATE TRIGGER fail_registration_audit_insert
      BEFORE INSERT ON audit_logs
      WHEN NEW.entity_name = 'User' AND NEW.action = 'CREATE'
      BEGIN SELECT RAISE(ABORT, 'Simulated registration audit insert failure'); END
    `);

    try {
      const response = await request(app).post('/api/v1/auth/register').send(registration);
      expect(response.status).toBe(500);
      expect(response.body.success).toBe(false);
      expect(await Database.queryOne('SELECT id FROM users WHERE email = ?', [registration.email])).toBeNull();
      expect(await Database.query(
        "SELECT id FROM audit_logs WHERE entity_name = 'User' AND new_value LIKE ?",
        [`%${registration.email}%`]
      )).toHaveLength(0);
      expect(await Database.query(
        'SELECT token.id FROM refresh_tokens token JOIN users user ON user.id = token.user_id WHERE user.email = ?',
        [registration.email]
      )).toHaveLength(0);
      const countsAfter = await Database.queryOne(`
        SELECT
          (SELECT COUNT(*) FROM users) AS users,
          (SELECT COUNT(*) FROM audit_logs) AS audits,
          (SELECT COUNT(*) FROM refresh_tokens) AS tokens
      `);
      expect(countsAfter).toEqual(countsBefore);
    } finally {
      await Database.execute('DROP TRIGGER IF EXISTS fail_registration_audit_insert');
    }
  }, 20000);

  it('should reject duplicate email registration', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send(testUser);

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('DUPLICATE_EMAIL');
  });

  it('should authenticate user with valid credentials', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: testUser.email,
        password: testUser.password,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
  });

  it('stores the configured refresh-token expiry instead of using a fixed seven-day lifetime', async () => {
    const originalExpiry = env.JWT_REFRESH_EXPIRES_IN;
    env.JWT_REFRESH_EXPIRES_IN = '30d';
    try {
      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: testUser.email, password: testUser.password });
      const claims = jwt.decode(login.body.data.refreshToken) as jwt.JwtPayload;
      const record = await Database.queryOne<{ expires_at: string }>(
        'SELECT expires_at FROM refresh_tokens WHERE id = ?',
        [claims.jti]
      );

      expect(login.status).toBe(200);
      expect(claims.exp).toBeDefined();
      expect(record).not.toBeNull();
      expect(Math.abs(new Date(record!.expires_at).getTime() - claims.exp! * 1000)).toBeLessThan(1000);
    } finally {
      env.JWT_REFRESH_EXPIRES_IN = originalExpiry;
    }
  });

  it('should reject login with wrong password', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: testUser.email,
        password: 'WrongPassword!',
      });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('should refresh tokens using valid refresh token', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: testUser.email,
        password: testUser.password,
      });

    const refreshToken = loginRes.body.data.refreshToken;

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.success).toBe(true);
    expect(refreshRes.body.data.accessToken).toBeDefined();
  });

  it('rejects reuse of a refresh token after rotation', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: testUser.email, password: testUser.password });
    const refreshToken = loginRes.body.data.refreshToken;

    const firstRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });
    expect(firstRefresh.status).toBe(200);
    expect(firstRefresh.body.data.refreshToken).not.toBe(refreshToken);

    const reusedRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });
    expect(reusedRefresh.status).toBe(401);
  }, 20000);

  it('allows exactly one of two simultaneous refresh requests to rotate a token', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: testUser.email, password: testUser.password });
    const refreshToken = loginRes.body.data.refreshToken;
    const oldTokenId = (jwt.decode(refreshToken) as jwt.JwtPayload).jti!;
    const tokenIdsBefore = (await Database.query<{ id: string }>(
      'SELECT id FROM refresh_tokens WHERE user_id = ? ORDER BY id', [loginRes.body.data.userId]
    )).map((row) => row.id);
    const idsBefore = new Set((await Database.query<{ id: string }>(
      'SELECT id FROM refresh_tokens WHERE user_id = ?', [loginRes.body.data.userId]
    )).map((row) => row.id));

    const responses = await Promise.all([
      request(app).post('/api/v1/auth/refresh').send({ refreshToken }),
      request(app).post('/api/v1/auth/refresh').send({ refreshToken }),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 401]);
    const successfulResponse = responses.find((response) => response.status === 200)!;
    const replacementToken = successfulResponse.body.data.refreshToken;
    const replacementId = (jwt.decode(replacementToken) as jwt.JwtPayload).jti!;
    expect(replacementToken).not.toBe(refreshToken);

    const oldRecord = await Database.queryOne<{ revoked_at: string | null }>(
      'SELECT revoked_at FROM refresh_tokens WHERE id = ? AND user_id = ?',
      [oldTokenId, loginRes.body.data.userId]
    );
    expect(oldRecord?.revoked_at).not.toBeNull();

    const idsAfter = await Database.query<{ id: string }>(
      'SELECT id FROM refresh_tokens WHERE user_id = ?', [loginRes.body.data.userId]
    );
    const replacements = idsAfter.filter((row) => !idsBefore.has(row.id));
    expect(replacements).toEqual([{ id: replacementId }]);
    expect(await Database.query(
      'SELECT id FROM refresh_tokens WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
      [replacementId, loginRes.body.data.userId]
    )).toHaveLength(1);

    const reused = await request(app).post('/api/v1/auth/refresh').send({ refreshToken });
    expect(reused.status).toBe(401);
    expect(await Database.query('SELECT id FROM refresh_tokens WHERE user_id = ?', [loginRes.body.data.userId]))
      .toHaveLength(idsAfter.length);
  }, 20000);

  it('rolls back old-token revocation if replacement-token insertion fails', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: testUser.email, password: testUser.password });
    const refreshToken = loginRes.body.data.refreshToken;
    const oldTokenId = (jwt.decode(refreshToken) as jwt.JwtPayload).jti!;
    const tokenIdsBefore = (await Database.query<{ id: string }>(
      'SELECT id FROM refresh_tokens WHERE user_id = ? ORDER BY id', [loginRes.body.data.userId]
    )).map((row) => row.id);

    await Database.execute(`
      CREATE TRIGGER fail_refresh_replacement
      BEFORE INSERT ON refresh_tokens
      BEGIN SELECT RAISE(ABORT, 'Simulated refresh replacement insert failure'); END
    `);
    try {
      const failedRotation = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken });
      expect(failedRotation.status).toBe(500);

      const oldRecord = await Database.queryOne<{ revoked_at: string | null }>(
        'SELECT revoked_at FROM refresh_tokens WHERE id = ?', [oldTokenId]
      );
      expect(oldRecord?.revoked_at).toBeNull();
      expect((await Database.query<{ id: string }>(
        'SELECT id FROM refresh_tokens WHERE user_id = ? ORDER BY id', [loginRes.body.data.userId]
      )).map((row) => row.id)).toEqual(tokenIdsBefore);
    } finally {
      await Database.execute('DROP TRIGGER IF EXISTS fail_refresh_replacement');
    }

    const retry = await request(app).post('/api/v1/auth/refresh').send({ refreshToken });
    expect(retry.status).toBe(200);
  }, 20000);

  it('should logout user and revoke refresh token', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: testUser.email,
        password: testUser.password,
      });

    const { accessToken } = loginRes.body.data;

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send();

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.success).toBe(true);
  });
});
