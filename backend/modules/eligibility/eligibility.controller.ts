import { Response, NextFunction } from 'express';
import { EligibilityEngineService } from './eligibility.service';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { HTTP_STATUS } from '../../config/constants';

export class EligibilityController {
  public static async getEligibility(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const { id: applicationId } = req.params;
      const evaluation = await EligibilityEngineService.evaluateApplicationEligibility(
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
