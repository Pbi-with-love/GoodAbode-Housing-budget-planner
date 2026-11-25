import { join } from 'node:path';
import type postgres from 'postgres';
import { AmenitiesRepository, AmenitiesService } from '../amenities/index.js';
import { DestinationService } from '../destination/destination.service.js';
import { PlacesService } from '../places/places.service.js';
import { AssistantPlaces } from './assistant-places.js';
import { buildAppDocs } from './app-docs.js';
import { EmbeddingRepository } from './embedding.repository.js';
import { EmbeddingService } from './embedding.service.js';
import { createGoogleGemini } from './gemini.google.js';
import { loadFaqDir } from './knowledge.js';

export { startEmbeddingJob } from './embed-job.js';
export { EmbeddingService };

/** Wires the embedding run for the server and `scripts/embed.ts`. FAQ files live in backend/knowledge/. */
export function createEmbeddingService(
  sql: postgres.Sql,
  gemini: { apiKey: string; embedModel: string; batchSize: number },
): EmbeddingService {
  const amenities = new AmenitiesService(new AmenitiesRepository(sql));
  const faqDir = join(import.meta.dirname, '..', '..', '..', 'knowledge');
  return new EmbeddingService(
    new EmbeddingRepository(sql),
    createGoogleGemini(gemini),
    async () => [...(await loadFaqDir(faqDir)), ...buildAppDocs(await amenities.list())],
    { places: new AssistantPlaces(new PlacesService()), destinations: new DestinationService() },
  );
}

export { RetrievalService } from './retrieval.service.js';
export { RetrievalRepository } from './retrieval.repository.js';
export { fuseRrf } from './retrieval.model.js';
export type { RetrievalHit, ListingHit, KnowledgeHit, RetrievalInput, RetrievalFilters } from './retrieval.model.js';
export { mapListingFilters, type DroppedFilter } from './listing-filters.js';
