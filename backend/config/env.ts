import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  // Requiring an explicit value prevents a production launch from silently
  // inheriting development-only defaults.
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  DATABASE_URL: z.string().min(1).default('career_tracker.db'),
  JWT_ACCESS_SECRET: z.string().default('development-only-access-secret-change-before-deployment'),
  JWT_REFRESH_SECRET: z.string().default('development-only-refresh-secret-change-before-deployment'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  ALLOWED_ORIGINS: z.string().default('http://localhost:3000,http://localhost:5173'),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().default(10),
});

function parseDurationSeconds(value: string, variableName: string): number {
  // Match the duration grammar used by the `ms` package used by jsonwebtoken.
  const match = /^\s*((?:\d+(?:\.\d+)?|\.\d+))\s*(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)?\s*$/i.exec(value);
  if (!match) {
    throw new Error(`${variableName} must be a positive JWT duration such as 15m, 12h, or 7d.`);
  }

  const amount = Number(match[1]);
  const unit = (match[2] || 'ms').toLowerCase();
  const multipliers: Record<string, number> = {
    ms: 0.001, millisecond: 0.001, milliseconds: 0.001, msec: 0.001, msecs: 0.001,
    s: 1, second: 1, seconds: 1, sec: 1, secs: 1,
    m: 60, minute: 60, minutes: 60, min: 60, mins: 60,
    h: 3600, hour: 3600, hours: 3600, hr: 3600, hrs: 3600,
    d: 86400, day: 86400, days: 86400,
    w: 604800, week: 604800, weeks: 604800,
    y: 31557600, year: 31557600, years: 31557600, yr: 31557600, yrs: 31557600,
  };
  const seconds = amount * multipliers[unit];
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new Error(`${variableName} must be a positive JWT duration.`);
  }
  return seconds;
}

function isPlaceholderSecret(secret: string): boolean {
  return /development-only|replace-with|change[-_ ]?me|placeholder|example|your[-_ ]?secret/i.test(secret);
}

function isLocalhost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '::1' || host === '127.0.0.1' || host.startsWith('127.');
}

function normalizeOrigins(configured: string, production: boolean): string[] {
  const origins = configured.split(',').map((origin) => origin.trim()).filter(Boolean);
  if (origins.length === 0) {
    throw new Error('ALLOWED_ORIGINS must contain at least one frontend origin.');
  }

  const normalized = origins.map((origin) => {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error('ALLOWED_ORIGINS must contain valid HTTP or HTTPS origins.');
    }
    if (origin.includes('*') || !['http:', 'https:'].includes(parsed.protocol) ||
        (origin !== parsed.origin && origin !== `${parsed.origin}/`) ||
        parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new Error('ALLOWED_ORIGINS entries must be valid HTTP or HTTPS origins without paths or credentials.');
    }
    if (production && (parsed.protocol !== 'https:' || isLocalhost(parsed.hostname))) {
      throw new Error('Production ALLOWED_ORIGINS entries must use HTTPS and must not point to localhost.');
    }
    return parsed.origin;
  });

  return [...new Set(normalized)];
}

const parsedEnv = envSchema.safeParse(process.env);
if (!parsedEnv.success) {
  const fields = [...new Set(parsedEnv.error.issues.map((issue) => String(issue.path[0] || 'environment')))].join(', ');
  throw new Error(`Invalid environment configuration for: ${fields}. Set NODE_ENV explicitly and check the documented value formats.`);
}

const values = parsedEnv.data;
const accessLifetimeSeconds = parseDurationSeconds(values.JWT_ACCESS_EXPIRES_IN, 'JWT_ACCESS_EXPIRES_IN');
const refreshLifetimeSeconds = parseDurationSeconds(values.JWT_REFRESH_EXPIRES_IN, 'JWT_REFRESH_EXPIRES_IN');
if (accessLifetimeSeconds > 3600) {
  throw new Error('JWT_ACCESS_EXPIRES_IN must not exceed 1 hour.');
}
if (refreshLifetimeSeconds > 30 * 86400) {
  throw new Error('JWT_REFRESH_EXPIRES_IN must not exceed 30 days.');
}

if (values.NODE_ENV === 'production') {
  const accessSecret = process.env.JWT_ACCESS_SECRET;
  const refreshSecret = process.env.JWT_REFRESH_SECRET;
  if (!accessSecret || !refreshSecret ||
      accessSecret.length < 64 || refreshSecret.length < 64 ||
      isPlaceholderSecret(accessSecret) || isPlaceholderSecret(refreshSecret) ||
      new Set(accessSecret).size === 1 || new Set(refreshSecret).size === 1 ||
      accessSecret === refreshSecret) {
    throw new Error('Production requires distinct, non-placeholder JWT secrets of at least 64 characters with non-repeated content.');
  }
}

const allowedOrigins = normalizeOrigins(values.ALLOWED_ORIGINS, values.NODE_ENV === 'production');

export const env = {
  ...values,
  ALLOWED_ORIGINS: allowedOrigins.join(','),
};
