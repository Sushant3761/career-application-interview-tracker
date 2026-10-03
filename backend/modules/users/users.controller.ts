import { Response, NextFunction } from 'express';
import { UserService } from './users.service';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { HTTP_STATUS } from '../../config/constants';

export class UserController {
  public static async getProfile(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const profile = await UserService.getProfile(req.user.userId);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: profile,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateProfile(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const updatedProfile = await UserService.updateProfile(req.user.userId, req.body);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: updatedProfile,
      });
    } catch (err) {
      next(err);
    }
  }
}
