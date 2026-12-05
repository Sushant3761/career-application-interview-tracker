import { NextFunction, Request, Response } from 'express';
import { errorHandler } from '../../backend/middleware/error.middleware';

describe('central error response safety', () => {
  let response: Response;
  let status: jest.Mock;
  let json: jest.Mock;
  let logError: jest.SpyInstance;

  beforeEach(() => {
    status = jest.fn().mockReturnThis();
    json = jest.fn();
    response = { status, json } as unknown as Response;
    logError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    logError.mockRestore();
  });

  it('does not expose unexpected server exception messages', () => {
    const request = { method: 'GET', url: '/api/v1/dashboard' } as Request;
    const error = Object.assign(new Error('SQLITE_ERROR: private schema detail'), {
      statusCode: 500,
      code: 'SQLITE_ERROR',
    });

    errorHandler(error, request, response, jest.fn() as NextFunction);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({
      error: expect.objectContaining({
        code: 'INTERNAL_ERROR',
        message: 'An unexpected internal error occurred.',
      }),
    }));
  });
});
