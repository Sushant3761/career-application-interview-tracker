import { Request, Response, NextFunction } from 'express';
import { JdIntelligenceService } from './jd-intelligence.service';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { HTTP_STATUS, ERROR_CODES } from '../../config/constants';

export class JdIntelligenceController {
  /**
   * POST /api/v1/jd-intelligence/extract
   * Pure staging endpoint: extracts candidate requirements without mutating the database.
   */
  public static async extract(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { jobDescriptionText } = req.body;
      const result = JdIntelligenceService.extractRequirements(jobDescriptionText);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/applications/:id/jd-intelligence/confirm
   * Explicit confirmation endpoint: persists verified candidate requirements atomically.
   */
  public static async confirm(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({
          success: false,
          error: {
            code: ERROR_CODES.UNAUTHORIZED,
            message: 'Unauthorized',
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }

      const { id: applicationId } = req.params;
      const { confirmedRequirements } = req.body;

      const persisted = await JdIntelligenceService.confirmRequirements(
        req.user.userId,
        applicationId,
        confirmedRequirements
      );

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        data: persisted,
      });
    } catch (err) {
      next(err);
    }
  }
}
