import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware';
import { DashboardController } from './dashboard.controller';

const router = Router();
router.use(authenticate);
router.get('/', DashboardController.getDashboard);

export default router;
