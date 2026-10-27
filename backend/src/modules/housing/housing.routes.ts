import { Router } from 'express';
import type { HousingController } from './housing.controller.js';

export function createHousingRouter(controller: HousingController): Router {
  const router = Router();

  router.get('/api/housing-option', controller.getHousingOption);
  router.post('/api/housing-option', controller.createHousingOption);
  router.put('/api/housing-option', controller.updateHousingOption);
  router.delete('/api/housing-option', controller.deleteHousingOption);

  return router;
}
