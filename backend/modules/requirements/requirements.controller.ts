import { Response, NextFunction } from 'express';
import { RequirementsService } from './requirements.service';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { HTTP_STATUS } from '../../config/constants';

export class RequirementsController {
  public static async getRequirements(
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
      const requirements = await RequirementsService.getRequirementsByApplication(
        req.user.userId,
        applicationId
      );
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: requirements,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async createRequirement(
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
      const requirement = await RequirementsService.createRequirement(
        req.user.userId,
        applicationId,
        req.body
      );
      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        data: requirement,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateRequirement(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const { id: applicationId, reqId } = req.params;
      const requirement = await RequirementsService.updateRequirement(
        req.user.userId,
        applicationId,
        reqId,
        req.body
      );
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: requirement,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async deleteRequirement(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.user) {
        res.status(HTTP_STATUS.UNAUTHORIZED).json({ success: false, error: 'Unauthorized' });
        return;
      }
      const { id: applicationId, reqId } = req.params;
      await RequirementsService.deleteRequirement(req.user.userId, applicationId, reqId);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Requirement deleted successfully.',
      });
    } catch (err) {
      next(err);
    }
  }
}
