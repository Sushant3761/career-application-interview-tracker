import { Response, NextFunction } from 'express';
import { ApplicationService } from './applications.service';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { HTTP_STATUS } from '../../config/constants';

export class ApplicationController {
  public static async getApplications(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const result = await ApplicationService.getApplications(req.user.userId, req.query as any);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getApplicationById(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const application = await ApplicationService.getApplicationById(req.user.userId, req.params.id);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: application,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async createApplication(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const application = await ApplicationService.createApplication(req.user.userId, req.body);
      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        data: application,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateApplication(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const application = await ApplicationService.updateApplication(req.user.userId, req.params.id, req.body);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: application,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateStatus(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const application = await ApplicationService.updateApplicationStatus(req.user.userId, req.params.id, req.body.status);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: application,
      });
    } catch (err) {
      next(err);
    }
  }
}
