import { spawnSync } from 'child_process';

function loadProductionEnv(accessSecret: string, refreshSecret: string) {
  return spawnSync(
    process.execPath,
    ['-r', require.resolve('ts-node/register'), '-e', "require('./backend/config/env')"],
    {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: accessSecret,
        JWT_REFRESH_SECRET: refreshSecret,
      },
    }
  );
}

describe('production JWT secret configuration', () => {
  it('rejects example placeholders', () => {
    const result = loadProductionEnv(
      'replace-with-a-random-access-secret-of-at-least-64-characters',
      'replace-with-a-different-random-refresh-secret-of-at-least-64-characters'
    );

    expect(result.status).not.toBe(0);
  });

  it('rejects short or identical secrets', () => {
    expect(loadProductionEnv('short-access-secret', 'short-refresh-secret').status).not.toBe(0);

    const sameSecret = 's'.repeat(64);
    expect(loadProductionEnv(sameSecret, sameSecret).status).not.toBe(0);
  });

  it('accepts distinct secrets with at least 64 characters', () => {
    const result = loadProductionEnv('a'.repeat(64), 'b'.repeat(64));

    expect(result.status).toBe(0);
  });
});
