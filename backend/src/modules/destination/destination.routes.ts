import { Router } from 'express';
import type { DestinationController } from './destination.controller.js';
import type { createOptionalAuthMiddleware } from '../../middleware/authenticate.js';

export function createDestinationRouter(
  controller: DestinationController,
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>,
): Router {
  const router = Router();

  router.get('/api/destinations', controller.listDestinations);
  router.get('/api/destinations/search', controller.searchDestinations);
  router.get('/api/distance', optionalAuth, controller.getDistance);

  return router;
}
