import { Router } from 'express';
import type { LocationController } from './location.controller.js';
import { requireRole, type createAuthMiddleware } from '../../middleware/authenticate.js';

export function createLocationRouter(
  controller: LocationController,
  authenticate: ReturnType<typeof createAuthMiddleware>,
): Router {
  const router = Router();
  const admin = [authenticate, requireRole('admin')];

  router.get('/api/locations', controller.listLocations);
  router.get('/api/locations/:id', controller.getLocation);
  router.post('/api/locations', ...admin, controller.createLocation);
  router.put('/api/locations/:id', ...admin, controller.updateLocation);
  router.delete('/api/locations/:id', ...admin, controller.deleteLocation);

  return router;
}
