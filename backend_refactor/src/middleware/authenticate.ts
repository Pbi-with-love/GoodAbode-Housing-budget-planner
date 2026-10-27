import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../shared/errors.js';
import type { AuthService } from '../modules/auth/auth.service.js';

export interface AuthenticatedRequest extends Request {
  user: import('../modules/user/user.model.js').User;
}

export function createAuthMiddleware(authService: AuthService) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw AppError.unauthorized('Session was not found or has expired.');
    }
    const token = header.slice(7);
    if (!token) {
      throw AppError.unauthorized('Session was not found or has expired.');
    }

    const user = await authService.authenticate(token);
    (req as AuthenticatedRequest).user = user;
    next();
  };
}
