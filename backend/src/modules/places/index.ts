// Places module — fixed catalogue of nearby services used by search preferences
export { PlacesService } from './places.service.js';
export {
  DEFAULT_NEARBY_M,
  PLACE_CATEGORIES,
  distanceMetres,
  isNearAll,
  nearestPlaces,
  walkingMinutes,
} from './places.model.js';
export type { NearbyPlace, Place, PlaceCategory } from './places.model.js';
