import { Response, NextFunction } from 'express';
import { SkillsService } from './skills.service';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { HTTP_STATUS, ERROR_CODES } from '../../config/constants';

export class SkillGapController {
  public static async getSkillGap(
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
            message: 'Unauthorized: Authentication required.',
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }

      const { id: applicationId } = req.params;
      const evaluation = await SkillsService.evaluateSkillGap(
        req.user.userId,
        applicationId
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: evaluation,
      });
    } catch (err) {
      next(err);
    }
  }
}
