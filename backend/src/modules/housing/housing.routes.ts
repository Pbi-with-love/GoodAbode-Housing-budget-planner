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

  // Path-id (v2) routes
  const owner = requireListingOwner(housing, (req) => req.params.id);
  router.get('/api/listings', optionalAuth, controller.searchListings);
  router.get('/api/listings/:id', optionalAuth, controller.getListing);
  router.post('/api/listings', ...writer, controller.createListing);
  router.patch('/api/listings/:id', ...writer, owner, controller.patchListing);
  router.delete('/api/listings/:id', ...writer, owner, controller.deleteListing);
  for (const action of ['publish', 'mark-rented', 'archive'] as const) {
    router.post(`/api/listings/:id/${action}`, ...writer, owner, controller.transitionListing(action));
  }

  return router;
}
