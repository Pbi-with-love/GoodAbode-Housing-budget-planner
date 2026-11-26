import { Router } from 'express';
import type { createAuthMiddleware } from '../../../middleware/authenticate.js';
import type { QuickMatchController } from './quick-match.controller.js';

export function createQuickMatchRouter(controller: QuickMatchController, authenticate: ReturnType<typeof createAuthMiddleware>): Router {
  const router = Router();
  const optionalAuth = (req: Parameters<typeof authenticate>[0], res: Parameters<typeof authenticate>[1], next: Parameters<typeof authenticate>[2]) => req.headers.authorization ? authenticate(req, res, next) : next();
  router.post('/api/assistant/quick-match', optionalAuth, controller.match);
  return router;
}
