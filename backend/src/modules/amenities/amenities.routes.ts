import { Router } from 'express';
import type { AmenitiesController } from './amenities.controller.js';

export function createAmenitiesRouter(controller: AmenitiesController): Router {
  const router = Router();
  router.get('/api/amenities', controller.list);
  return router;
}
