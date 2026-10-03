import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './auth.middleware';
import { HTTP_STATUS, ERROR_CODES } from '../config/constants';

export function verifyOwnership(resourceUserId: string, req: AuthenticatedRequest, res: Response): boolean {
  if (!req.user || req.user.userId !== resourceUserId) {
    res.status(HTTP_STATUS.FORBIDDEN).json({
      success: false,
      error: {
        code: ERROR_CODES.FORBIDDEN,
        message: 'Access denied: You do not own this resource.',
        timestamp: new Date().toISOString(),
      },
    });
    return false;
  }
  return true;
}
