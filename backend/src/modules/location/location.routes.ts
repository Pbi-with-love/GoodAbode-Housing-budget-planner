import { Router } from 'express';
import { sql } from '../../infrastructure/database.js';
import { LocationRepository } from './location.repository.js';
import { LocationService } from './location.service.js';
import { LocationController } from './location.controller.js';

const repository = new LocationRepository(sql);
const service = new LocationService(repository);
const controller = new LocationController(service);

const locationRouter = Router();

locationRouter.get('/api/locations', controller.listLocations);
locationRouter.get('/api/locations/:id', controller.getLocation);
locationRouter.post('/api/locations', controller.createLocation);
locationRouter.put('/api/locations/:id', controller.updateLocation);
locationRouter.delete('/api/locations/:id', controller.deleteLocation);

export { locationRouter };
