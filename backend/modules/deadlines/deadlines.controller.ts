import { Response, NextFunction } from 'express';
import { DeadlineService } from './deadlines.service';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { HTTP_STATUS } from '../../config/constants';

export class DeadlineController {
  public static async getDeadlines(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const result = await DeadlineService.getDeadlines(req.user.userId, req.query as any);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getDeadlineById(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const deadline = await DeadlineService.getDeadlineById(req.user.userId, req.params.id);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: deadline,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async createDeadline(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const deadline = await DeadlineService.createDeadline(req.user.userId, req.body);
      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        data: deadline,
      });
    } catch (err) {
      next(err);
    }
  }
}
