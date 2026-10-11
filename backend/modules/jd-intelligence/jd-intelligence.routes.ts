import { Router, Response, NextFunction } from 'express';
import { JdIntelligenceController } from './jd-intelligence.controller';
import { authenticate, AuthenticatedRequest } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validation.middleware';
import {
  extractRequirementsSchema,
  confirmRequirementsSchema,
} from './jd-intelligence.validation';
import { verifyAccessToken } from '../../utils/jwt';
import { HTTP_STATUS, ERROR_CODES } from '../../config/constants';

function optionalAuthenticate(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const payload = verifyAccessToken(token);
      req.user = payload;
    } catch (err: any) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        error: {
          code: ERROR_CODES.UNAUTHORIZED,
          message: 'Invalid or expired authentication token.',
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }
  }
  next();
}

// Router for /api/v1/jd-intelligence
export const jdIntelligenceRouter = Router();

jdIntelligenceRouter.post(
  '/extract',
  optionalAuthenticate,
  validateBody(extractRequirementsSchema),
  JdIntelligenceController.extract
);

// Router for /api/v1/applications/:id/jd-intelligence
export const applicationJdIntelligenceRouter = Router({ mergeParams: true });

applicationJdIntelligenceRouter.use(authenticate);

applicationJdIntelligenceRouter.post(
  '/confirm',
  validateBody(confirmRequirementsSchema),
  JdIntelligenceController.confirm
);

export default jdIntelligenceRouter;
