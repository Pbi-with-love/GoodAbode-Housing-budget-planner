import { Router } from 'express';
import type { CollectionsController } from './collections.controller.js';
import type { createAuthMiddleware } from '../../middleware/authenticate.js';

export function createCollectionsRouter(
  controller: CollectionsController,
  authenticate: ReturnType<typeof createAuthMiddleware>,
): Router {
  const router = Router();

  router.get('/api/collections', authenticate, controller.listCollections);
  router.post('/api/collections', authenticate, controller.createCollection);
  router.patch('/api/collections/:id', authenticate, controller.renameCollection);
  router.delete('/api/collections/:id', authenticate, controller.deleteCollection);
  router.get('/api/collections/:id/items', authenticate, controller.listCollectionItems);
  router.post('/api/collections/:id/items', authenticate, controller.addCollectionItem);
  router.delete(
    '/api/collections/:id/items/:housingId',
    authenticate,
    controller.removeCollectionItem,
  );

  return router;
}
