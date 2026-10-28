import { Router } from 'express';
import type { LocationController } from './location.controller.js';
import type { createAuthMiddleware } from '../../middleware/authenticate.js';

export function createLocationRouter(
  controller: LocationController,
  authenticate: ReturnType<typeof createAuthMiddleware>,
): Router {
  const router = Router();

  router.get('/api/locations', authenticate, controller.listLocations);
  router.get('/api/locations/:id', authenticate, controller.getLocation);
  router.post('/api/locations', authenticate, controller.createLocation);
  router.put('/api/locations/:id', authenticate, controller.updateLocation);
  router.delete('/api/locations/:id', authenticate, controller.deleteLocation);

  return router;
}
