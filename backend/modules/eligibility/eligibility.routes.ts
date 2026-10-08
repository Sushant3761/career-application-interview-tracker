import { Router } from 'express';
import { EligibilityController } from './eligibility.controller';
import { authenticate } from '../../middleware/auth.middleware';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.get('/', EligibilityController.getEligibility);

export default router;
