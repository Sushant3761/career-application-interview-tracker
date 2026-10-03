import request from 'supertest';
import { createApp } from '../../backend/app';
import { Database } from '../../backend/database/db';

describe('Security Audit: Rate Limiting Enforcement', () => {
  beforeAll(async () => {
    process.env.TEST_RATE_LIMIT = 'true';
    await Database.initSchema();
  });

  afterAll(async () => {
    delete process.env.TEST_RATE_LIMIT;
    await Database.close();
  });

  it('should enforce rate limit after multiple consecutive failed auth attempts', async () => {
    const app = createApp();
    const credentials = { email: 'rate.test@example.com', password: 'WrongPassword!' };

    // Fire 5 requests
    for (let i = 0; i < 5; i++) {
      await request(app).post('/api/v1/auth/login').send(credentials);
    }

    // 6th request must trigger 429 Too Many Requests
    const res = await request(app).post('/api/v1/auth/login').send(credentials);
    expect(res.status).toBe(429);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
