import { Router } from 'express';
import type { HousingController } from './housing.controller.js';
import type { HousingService } from './housing.service.js';
import { multipartBody } from '../../middleware/upload.js';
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

  const owner = requireListingOwner(housing, (req) => req.params.id);
  router.get('/api/admin/listings', authenticate, requireRole('admin'), controller.adminListings);
  router.get('/api/listings', optionalAuth, controller.searchListings);
  // Before /:id, so "recommended" is not read as a listing id.
  router.get('/api/listings/recommended', optionalAuth, controller.recommendListings);
  router.get('/api/listings/browse', optionalAuth, controller.browseListings);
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
