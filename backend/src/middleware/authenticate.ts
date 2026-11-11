import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../shared/errors.js';
import type { AuthService } from '../modules/auth/auth.service.js';

export interface AuthenticatedRequest extends Request {
  user: import('../modules/user/user.model.js').User;
}

const SESSION_MSG = 'Session was not found or has expired.';

export function createOptionalAuthMiddleware(authService: AuthService) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const header = req.headers.authorization;
    if (!header) return next();
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) throw AppError.unauthorized(SESSION_MSG, 'session_invalid');

    (req as AuthenticatedRequest).user = await authService.authenticate(token);
    next();
  };
}

export function createAuthMiddleware(authService: AuthService) {
  const optional = createOptionalAuthMiddleware(authService);
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.headers.authorization) throw AppError.unauthorized(SESSION_MSG);
    return optional(req, res, next);
  };
}

export function requireRole(...roles: AuthenticatedRequest['user']['role'][]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = (req as Partial<AuthenticatedRequest>).user;
    if (!user) throw AppError.unauthorized(SESSION_MSG);
    if (!roles.includes(user.role)) {
      throw AppError.forbidden('You do not have permission to do this.');
    }
    next();
  };
}
