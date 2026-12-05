import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().default('career_tracker.db'),
  JWT_ACCESS_SECRET: z.string().default('development-only-access-secret-change-before-deployment'),
  JWT_REFRESH_SECRET: z.string().default('development-only-refresh-secret-change-before-deployment'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  BCRYPT_ROUNDS: z.coerce.number().default(12),
  ALLOWED_ORIGINS: z.string().default('http://localhost:3000,http://localhost:5173'),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().default(10),
});

export const env = envSchema.parse(process.env);

if (
  env.NODE_ENV === 'production' &&
  (!process.env.JWT_ACCESS_SECRET ||
    !process.env.JWT_REFRESH_SECRET ||
    env.JWT_ACCESS_SECRET.startsWith('development-only-') ||
    env.JWT_REFRESH_SECRET.startsWith('development-only-') ||
    env.JWT_ACCESS_SECRET.startsWith('replace-with-') ||
    env.JWT_REFRESH_SECRET.startsWith('replace-with-') ||
    env.JWT_ACCESS_SECRET.length < 64 ||
    env.JWT_REFRESH_SECRET.length < 64 ||
    env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET)
) {
  throw new Error('Production requires distinct JWT access and refresh secrets of at least 64 characters; replace all example placeholders.');
}
