import type postgres from 'postgres';
import { AmenitiesRepository } from '../../amenities/amenities.repository.js';
import { AmenitiesService } from '../../amenities/amenities.service.js';
import { DestinationService } from '../../destination/destination.service.js';
import { PlacesService } from '../../places/places.service.js';
import { createGoogleGemini } from '../llm/gemini.google.js';
import { AssistantPlaces } from '../places/assistant-places.js';
import { buildAppDocs } from './app-docs.js';
import { EmbeddingRepository } from './embedding.repository.js';
import { EmbeddingService } from './embedding.service.js';
import { loadFaqDir } from './knowledge.js';

/** Slim wiring for the embedding run: server, `scripts/embed.ts` and the Lambda all use it. */
export function buildEmbeddingService(
  sql: postgres.Sql,
  gemini: { apiKey: string; embedModel: string; batchSize: number },
  knowledgeDir: string,
): EmbeddingService {
  const amenities = new AmenitiesService(new AmenitiesRepository(sql));
  return new EmbeddingService(
    new EmbeddingRepository(sql),
    createGoogleGemini(gemini),
    async () => [...(await loadFaqDir(knowledgeDir)), ...buildAppDocs(await amenities.list())],
    { places: new AssistantPlaces(new PlacesService()), destinations: new DestinationService() },
  );
}
