import { Router } from 'express';
import type { HousingController } from './housing.controller.js';
import type { createAuthMiddleware } from '../../middleware/authenticate.js';

export function createHousingRouter(
  controller: HousingController,
  authenticate: ReturnType<typeof createAuthMiddleware>,
): Router {
  const router = Router();

  router.get('/api/housing-option', authenticate, controller.getHousingOption);
  router.post('/api/housing-option', authenticate, controller.createHousingOption);
  router.put('/api/housing-option', authenticate, controller.updateHousingOption);
  router.delete('/api/housing-option', authenticate, controller.deleteHousingOption);

  return router;
}
