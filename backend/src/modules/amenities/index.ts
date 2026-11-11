// Amenities module — public read of the amenity catalogue, admin-only writes
export { AmenitiesRepository } from './amenities.repository.js';
export { AmenitiesService } from './amenities.service.js';
export { AmenitiesController } from './amenities.controller.js';
export { createAmenitiesRouter } from './amenities.routes.js';
export type { Amenity } from './amenities.model.js';
