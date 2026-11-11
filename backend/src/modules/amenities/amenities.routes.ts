import { Router } from 'express';
import type { AmenitiesController } from './amenities.controller.js';
import { requireRole, type createAuthMiddleware } from '../../middleware/authenticate.js';

export function createAmenitiesRouter(
  controller: AmenitiesController,
  authenticate: ReturnType<typeof createAuthMiddleware>,
): Router {
  const router = Router();
  const admin = [authenticate, requireRole('admin')];
  router.get('/api/amenities', controller.list);
  router.post('/api/amenities', ...admin, controller.create);
  router.patch('/api/amenities/:id', ...admin, controller.update);
  router.delete('/api/amenities/:id', ...admin, controller.delete);
  return router;
}
