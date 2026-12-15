// Housing module — housing options CRUD + HousingSummary computation
export { HousingRepository } from './housing.repository.js';
export { HousingService } from './housing.service.js';
export { HousingController } from './housing.controller.js';
export { createHousingRouter } from './housing.routes.js';
export type {
  HousingOption,
  HousingDraft,
  HousingImage,
  Amenity,
  HousingSummary,
} from './housing.model.js';
export { total, summarize } from './housing.model.js';
export { recommend } from './housing.recommendation.js';
export type { Recommendation, RecommendationPreferences } from './housing.recommendation.js';
export { noEmbeddingTrigger, type EmbeddingTrigger } from './embedding-trigger.js';
export { LambdaEmbeddingTrigger } from './embedding-trigger.lambda.js';
export { createEmbeddingTrigger } from './embedding-trigger.factory.js';
