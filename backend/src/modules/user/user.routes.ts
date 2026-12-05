import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../middleware/authenticate.js';
import type { UserController } from './user.controller.js';

export function createUserRouter(
  controller: UserController,
  authenticate: RequestHandler,
  optionalAuth: RequestHandler,
): Router {
  const router = Router();
  router.get('/api/users/:id', controller.getUser);
  router.get('/api/users/:id/listings', optionalAuth, controller.getUserListings);
  router.get('/api/me/listings/stats', authenticate, requireRole('landlord', 'admin'), controller.getMyListingStats);
  router.get('/api/me/listings', authenticate, requireRole('landlord', 'admin'), controller.getMyListings);
  return router;
}
