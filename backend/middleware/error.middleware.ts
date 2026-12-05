import { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS, ERROR_CODES } from '../config/constants';

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const statusCode = err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR;
  const isServerError = statusCode >= HTTP_STATUS.INTERNAL_SERVER_ERROR;
  const errorCode = statusCode === HTTP_STATUS.SERVICE_UNAVAILABLE && err.code === ERROR_CODES.SERVICE_UNAVAILABLE
    ? ERROR_CODES.SERVICE_UNAVAILABLE
    : isServerError
      ? ERROR_CODES.INTERNAL_ERROR
      : err.code || ERROR_CODES.INTERNAL_ERROR;
  const message = isServerError
    ? 'An unexpected internal error occurred.'
    : err.message || 'An unexpected internal error occurred.';

  console.error(`[ERROR] ${new Date().toISOString()} ${req.method} ${req.url}:`, err);

  res.status(statusCode).json({
    success: false,
    error: {
      code: errorCode,
      message,
      timestamp: new Date().toISOString(),
    },
  });
}
