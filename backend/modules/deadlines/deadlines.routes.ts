import { Router } from 'express';
import { DeadlineController } from './deadlines.controller';
import { authenticate } from '../../middleware/auth.middleware';
import { validateBody, validateQuery } from '../../middleware/validation.middleware';
import { createDeadlineSchema, getDeadlinesQuerySchema } from './deadlines.validation';

const router = Router();

router.use(authenticate);

router.get('/', validateQuery(getDeadlinesQuerySchema), DeadlineController.getDeadlines);
router.get('/:id', DeadlineController.getDeadlineById);
router.post('/', validateBody(createDeadlineSchema), DeadlineController.createDeadline);

export default router;
