// Destination module — fixed campus catalogue and distance estimates
export { DestinationService } from './destination.service.js';
export { DestinationController } from './destination.controller.js';
export { createDestinationRouter } from './destination.routes.js';
export { parseDistanceQuery } from './destination.schema.js';
export type { DistanceQuery } from './destination.schema.js';
export { estimate, haversineKm } from './destination.model.js';
export type { Commute, Destination, GeoPoint } from './destination.model.js';
