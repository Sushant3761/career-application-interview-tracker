import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError, ZodIssue } from 'zod';
import { HTTP_STATUS, ERROR_CODES } from '../config/constants';

export function validateBody(schema: ZodSchema) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err: any) {
      if (err instanceof ZodError) {
        res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: 'Invalid request payload validation failure.',
            details: err.issues.map((e: ZodIssue) => ({
              field: e.path.join('.'),
              message: e.message,
            })),
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }
      next(err);
    }
  };
}

export function validateQuery(schema: ZodSchema) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      req.query = schema.parse(req.query) as any;
      next();
    } catch (err: any) {
      if (err instanceof ZodError) {
        res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: 'Invalid query parameters validation failure.',
            details: err.issues.map((e: ZodIssue) => ({
              field: e.path.join('.'),
              message: e.message,
            })),
            timestamp: new Date().toISOString(),
          },
        });
        return;
      }
      next(err);
    }
  };
}

