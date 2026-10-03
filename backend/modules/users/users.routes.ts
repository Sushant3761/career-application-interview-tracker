import { Router } from 'express';
import { z } from 'zod';
import { UserController } from './users.controller';
import { authenticate } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validation.middleware';

const router = Router();

const updateProfileSchema = z.object({
  fullName: z.string().min(2, 'Full name must be at least 2 characters long.').optional(),
  educationDegree: z.string().optional(),
  educationBranch: z.string().optional(),
  graduationYear: z.number().int().min(1900).max(2100).optional(),
  cgpa: z.number().min(0).max(10).optional(),
  skillsList: z.array(z.string()).optional(),
  resumeUrl: z.string().url().or(z.string().length(0)).optional(),
  portfolioUrl: z.string().url().or(z.string().length(0)).optional(),
});

router.get('/me', authenticate, UserController.getProfile);
router.put('/me', authenticate, validateBody(updateProfileSchema), UserController.updateProfile);

export default router;
