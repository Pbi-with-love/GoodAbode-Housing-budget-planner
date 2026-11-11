import type { NextFunction, Request, Response } from 'express';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { AppError } from '../../../src/shared/errors.js';

function run(err: unknown) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  errorHandler(err, {} as Request, res as unknown as Response, vi.fn() as NextFunction);
  return res;
}

describe('errorHandler', () => {
  it('returns a coded 500 for unhandled errors', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = run(new Error('boom'));

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Internal server error', code: 'internal_error' });
    } finally {
      consoleError.mockRestore();
    }
  });

  it('passes an AppError with an explicit code through', () => {
    const res = run(AppError.conflict('Taken', 'email_taken'));

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({ error: 'Taken', code: 'email_taken' });
  });
});
