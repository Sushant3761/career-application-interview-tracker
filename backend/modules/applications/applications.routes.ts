import { Router } from 'express';
import { ApplicationController } from './applications.controller';
import { authenticate } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validation.middleware';
import {
  createApplicationSchema,
  updateApplicationSchema,
  updateStatusSchema,
} from './applications.validation';

const router = Router();

router.use(authenticate);

router.get('/', ApplicationController.getApplications);
router.post('/', validateBody(createApplicationSchema), ApplicationController.createApplication);
router.get('/:id', ApplicationController.getApplicationById);
router.put('/:id', validateBody(updateApplicationSchema), ApplicationController.updateApplication);
router.patch('/:id/status', validateBody(updateStatusSchema), ApplicationController.updateStatus);

export default router;
