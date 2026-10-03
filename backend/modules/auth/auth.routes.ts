import { Router } from 'express';
import { z } from 'zod';
import { AuthController } from './auth.controller';
import { validateBody } from '../../middleware/validation.middleware';
import { authRateLimiter } from '../../middleware/rateLimiter.middleware';
import { authenticate } from '../../middleware/auth.middleware';

const router = Router();

const registerSchema = z.object({
  email: z.string().email('Must be a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters long.'),
  fullName: z.string().min(2, 'Full name must be at least 2 characters long.'),
});

const loginSchema = z.object({
  email: z.string().email('Must be a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required.'),
});

router.post('/register', authRateLimiter, validateBody(registerSchema), AuthController.register);
router.post('/login', authRateLimiter, validateBody(loginSchema), AuthController.login);
router.post('/refresh', authRateLimiter, validateBody(refreshSchema), AuthController.refresh);
router.post('/logout', authenticate, AuthController.logout);

export default router;
