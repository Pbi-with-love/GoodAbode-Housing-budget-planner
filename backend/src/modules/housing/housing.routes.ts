import { Router, type RequestHandler } from 'express';
import type { HousingController } from './housing.controller.js';
import type { HousingService } from './housing.service.js';
import { multipartBody } from '../../middleware/upload.js';
import {
  requireListingOwner,
  requireRole,
  type createAuthMiddleware,
  type createOptionalAuthMiddleware,
} from '../../middleware/authenticate.js';

// RFC 9745 date (2026-11-12); v1 paths are aliases for one release (API-PLAN-02 §2).
export const V1_DEPRECATION = '@1794441600';
const deprecated: RequestHandler = (_req, res, next) => {
  res.set('Deprecation', V1_DEPRECATION);
  next();
};

export function createHousingRouter(
  controller: HousingController,
  authenticate: ReturnType<typeof createAuthMiddleware>,
  optionalAuth: ReturnType<typeof createOptionalAuthMiddleware>,
  housing: Pick<HousingService, 'get'>,
): Router {
  const router = Router();
  const writer = [authenticate, requireRole('landlord', 'admin')];

  router.use('/api/housing-option', deprecated);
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
  router.post('/api/listings/:id/images', ...writer, owner, multipartBody, controller.uploadListingImage);
  router.delete('/api/listings/:id/images/:imageId', ...writer, owner, controller.deleteListingImage);
  router.put('/api/listings/:id/images/order', ...writer, owner, controller.reorderListingImages);

  return router;
}
