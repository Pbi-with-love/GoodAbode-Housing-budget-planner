import { Router } from 'express';
import type { AuthController } from './auth.controller.js';
import type { createAuthMiddleware } from '../../middleware/authenticate.js';

export function createAuthRouter(
  controller: AuthController,
  authenticate: ReturnType<typeof createAuthMiddleware>,
): Router {
  const router = Router();

  router.post('/api/auth/register', controller.register);
  router.post('/api/auth/login', controller.login);
  router.post('/api/auth/logout', authenticate, controller.logout);
  router.get('/api/session', authenticate, controller.getSession);
  router.patch('/api/account', authenticate, controller.updateAccount);

  return router;
}
