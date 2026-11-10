// Collections module — user-defined groups of saved housing options
export { CollectionsRepository } from './collections.repository.js';
export { CollectionsService } from './collections.service.js';
export { CollectionsController } from './collections.controller.js';
export { createCollectionsRouter } from './collections.routes.js';
export {
  CreateCollectionInput,
  RenameCollectionInput,
  AddCollectionItemInput,
} from './collections.schema.js';
export type { Collection } from './collections.model.js';
