import { randomBytes } from 'crypto';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

type Overrides = Record<string, string | undefined>;
const isolatedCwd = fs.mkdtempSync(path.join(os.tmpdir(), 'careeros-env-security-'));
const envModulePath = path.resolve(__dirname, '../../backend/config/env');

function loadEnv(overrides: Overrides = {}) {
  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    CAREEROS_ENV_MODULE: envModulePath,
    NODE_ENV: 'production',
    JWT_ACCESS_SECRET: randomBytes(48).toString('hex'),
    JWT_REFRESH_SECRET: randomBytes(48).toString('hex'),
    ALLOWED_ORIGINS: 'https://app.example.test',
    ...overrides,
  };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete childEnv[key];
  }

  return spawnSync(
    process.execPath,
    ['-r', require.resolve('ts-node/register'), '-e', "const config = require(process.env.CAREEROS_ENV_MODULE); if (process.env.PRINT_ORIGINS === 'true') process.stdout.write(config.env.ALLOWED_ORIGINS)"],
    { cwd: isolatedCwd, encoding: 'utf8', env: childEnv }
  );
}

describe('environment configuration security', () => {
  afterAll(() => {
    fs.rmSync(isolatedCwd, { recursive: true, force: true });
  });

  it('requires NODE_ENV to be explicitly set', () => {
    expect(loadEnv({ NODE_ENV: undefined }).status).not.toBe(0);
  });

  it('rejects missing, placeholder, short, identical, and repeated-character production JWT secrets', () => {
    expect(loadEnv({ JWT_ACCESS_SECRET: undefined }).status).not.toBe(0);
    expect(loadEnv({ JWT_ACCESS_SECRET: 'replace-with-a-random-access-secret-of-at-least-64-characters' }).status).not.toBe(0);
    expect(loadEnv({ JWT_ACCESS_SECRET: 'short', JWT_REFRESH_SECRET: 'also-short' }).status).not.toBe(0);

    const sameSecret = randomBytes(48).toString('hex');
    expect(loadEnv({ JWT_ACCESS_SECRET: sameSecret, JWT_REFRESH_SECRET: sameSecret }).status).not.toBe(0);
    expect(loadEnv({ JWT_ACCESS_SECRET: 'a'.repeat(64) }).status).not.toBe(0);
  });

  it('accepts independently generated production secrets', () => {
    expect(loadEnv().status).toBe(0);
  });

  it('accepts valid JWT duration formats and rejects malformed or excessive lifetimes', () => {
    expect(loadEnv({ JWT_ACCESS_EXPIRES_IN: '45 minutes', JWT_REFRESH_EXPIRES_IN: '30d' }).status).toBe(0);
    expect(loadEnv({ JWT_ACCESS_EXPIRES_IN: '.5m' }).status).toBe(0);
    expect(loadEnv({ JWT_ACCESS_EXPIRES_IN: 'not-a-duration' }).status).not.toBe(0);
    expect(loadEnv({ JWT_ACCESS_EXPIRES_IN: '61m' }).status).not.toBe(0);
    expect(loadEnv({ JWT_REFRESH_EXPIRES_IN: '31d' }).status).not.toBe(0);
  });

  it('enforces an integer bcrypt cost from 10 through 15', () => {
    expect(loadEnv({ BCRYPT_ROUNDS: '10' }).status).toBe(0);
    expect(loadEnv({ BCRYPT_ROUNDS: '15' }).status).toBe(0);
    for (const value of ['9', '16', '12.5', 'many']) {
      expect(loadEnv({ BCRYPT_ROUNDS: value }).status).not.toBe(0);
    }
  });

  it('normalizes comma-separated CORS origins, whitespace, and empty entries', () => {
    const result = loadEnv({
      ALLOWED_ORIGINS: ' https://app.example.test, , https://admin.example.test/ ',
      PRINT_ORIGINS: 'true',
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('https://app.example.test,https://admin.example.test');
  });

  it('rejects invalid origins, empty production origin lists, and localhost production origins', () => {
    expect(loadEnv({ ALLOWED_ORIGINS: 'not a URL' }).status).not.toBe(0);
    expect(loadEnv({ ALLOWED_ORIGINS: ' , ' }).status).not.toBe(0);
    expect(loadEnv({ ALLOWED_ORIGINS: 'http://localhost:5173' }).status).not.toBe(0);
    expect(loadEnv({ ALLOWED_ORIGINS: 'https://app.example.test/path' }).status).not.toBe(0);
    expect(loadEnv({ ALLOWED_ORIGINS: 'https://*' }).status).not.toBe(0);
  });
});
