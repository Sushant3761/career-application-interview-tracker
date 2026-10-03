import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().default('career_tracker.db'),
  JWT_ACCESS_SECRET: z.string().default('super-secret-jwt-access-key-minimum-64-bytes-entropy-career-tracker-prod'),
  JWT_REFRESH_SECRET: z.string().default('super-secret-jwt-refresh-key-minimum-64-bytes-entropy-career-tracker-prod'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  BCRYPT_ROUNDS: z.coerce.number().default(12),
  ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().default(10),
});

export const env = envSchema.parse(process.env);
