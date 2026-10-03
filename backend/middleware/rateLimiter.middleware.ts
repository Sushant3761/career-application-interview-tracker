import rateLimit from 'express-rate-limit';
import { HTTP_STATUS, ERROR_CODES } from '../config/constants';

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: (req) => {
    if (process.env.TEST_RATE_LIMIT === 'true' || req.headers['x-test-rate-limit'] === 'true') {
      return 5;
    }
    if (process.env.NODE_ENV === 'test') {
      return 1000;
    }
    return 5;
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: ERROR_CODES.RATE_LIMIT_EXCEEDED,
      message: 'Too many authentication attempts. Please try again after 15 minutes.',
      timestamp: new Date().toISOString(),
    },
  },
});

export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: (req) => (process.env.NODE_ENV === 'test' ? 1000 : 100),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: ERROR_CODES.RATE_LIMIT_EXCEEDED,
      message: 'Too many requests. Please slow down.',
      timestamp: new Date().toISOString(),
    },
  },
});
