import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { HTTP_STATUS, ERROR_CODES } from '../../config/constants';
import { DashboardService } from './dashboard.service';

export class DashboardController {
  public static async getDashboard(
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
            message: 'Authentication required.',
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }

      const dashboard = await DashboardService.getDashboard(req.user.userId);
      res.status(HTTP_STATUS.OK).json({ success: true, data: dashboard });
    } catch (error) {
      next(error);
    }
  }
}
