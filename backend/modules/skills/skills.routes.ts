import { Router } from 'express';
import { SkillGapController } from './skills.controller';
import { authenticate } from '../../middleware/auth.middleware';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.get('/', SkillGapController.getSkillGap);

export default router;
