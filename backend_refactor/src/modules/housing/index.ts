// Housing module — housing options CRUD + HousingSummary computation
export { HousingRepository } from './housing.repository.js';
export { HousingService } from './housing.service.js';
export { HousingController } from './housing.controller.js';
export { createHousingRouter } from './housing.routes.js';
export { CreateHousingInput, UpdateHousingInput, toDraft } from './housing.schema.js';
export type {
  HousingOption,
  HousingDraft,
  HousingImage,
  HousingImageDraft,
  Amenity,
  AmenityDraft,
  HousingSummary,
} from './housing.model.js';
export { total, summarize } from './housing.model.js';
