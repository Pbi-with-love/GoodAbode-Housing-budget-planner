import { Router } from 'express';
import type { FavoritesController } from './favorites.controller.js';
import type { createAuthMiddleware } from '../../middleware/authenticate.js';

export function createFavoritesRouter(
  controller: FavoritesController,
  authenticate: ReturnType<typeof createAuthMiddleware>,
): Router {
  const router = Router();

  router.get('/api/favorites', authenticate, controller.listFavorites);
  router.get('/api/favorites/ids', authenticate, controller.listFavoriteIds);
  router.post('/api/favorites', authenticate, controller.addFavorite);
  router.delete('/api/favorites/:housingId', authenticate, controller.removeFavorite);

  return router;
}
