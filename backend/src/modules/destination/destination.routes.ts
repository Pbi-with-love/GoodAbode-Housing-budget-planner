import { Router } from 'express';
import type { DestinationController } from './destination.controller.js';

export function createDestinationRouter(controller: DestinationController): Router {
  const router = Router();

  router.get('/api/destinations', controller.listDestinations);
  router.get('/api/distance', controller.getDistance);

  return router;
}
