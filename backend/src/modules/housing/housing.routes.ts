import { Router } from 'express';
import type { HousingController } from './housing.controller.js';
import type { HousingService } from './housing.service.js';
import {
  requireListingOwner,
  requireRole,
  type createAuthMiddleware,
  type createOptionalAuthMiddleware,
} from '../../middleware/authenticate.js';

export function createHousingRouter(
  controller: HousingController,
  authenticate: ReturnType<typeof createAuthMiddleware>,
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>,
  housing: Pick<HousingService, 'get'>,
): Router {
  const router = Router();
  const writer = [authenticate, requireRole('landlord', 'admin')];

  router.get('/api/housing-option', optionalAuth, controller.getHousingOption);
  router.post('/api/housing-option', ...writer, controller.createHousingOption);
  router.put(
    '/api/housing-option',
    ...writer,
    requireListingOwner(housing, (req) => req.body?.id),
    controller.updateHousingOption,
  );
  router.delete(
    '/api/housing-option',
    ...writer,
    requireListingOwner(housing, (req) => req.query.id),
    controller.deleteHousingOption,
  );

  return router;
}
