import { join } from 'node:path';
import type { Router } from 'express';
import type postgres from 'postgres';
import type { createAuthMiddleware } from '../../middleware/authenticate.js';
import type { BudgetService } from '../budget/budget.service.js';
import type { FavoritesService } from '../favorites/favorites.service.js';
import type { HousingService } from '../housing/housing.service.js';
import { createAssistantRouter } from './assistant.routes.js';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';
import { createToolRunner } from './chat-tools.js';
import { ConversationRepository } from './conversation.repository.js';
import type { GeminiClient } from './gemini.client.js';
import { RetrievalRepository } from './retrieval.repository.js';
import { RetrievalService } from './retrieval.service.js';
import { AmenitiesRepository, AmenitiesService } from '../amenities/index.js';
import { DestinationService } from '../destination/destination.service.js';
import { PlacesService } from '../places/places.service.js';
import { AssistantPlaces } from './assistant-places.js';
import { buildAppDocs } from './app-docs.js';
import { EmbeddingRepository } from './embedding.repository.js';
import { EmbeddingService } from './embedding.service.js';
import { createGoogleGemini } from './gemini.google.js';
import { createHostingerChat } from './hostinger.chat.js';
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

export { RetrievalService, RetrievalRepository };
export { fuseRrf } from './retrieval.model.js';
export type { RetrievalHit, ListingHit, KnowledgeHit, RetrievalInput, RetrievalFilters } from './retrieval.model.js';
export { mapListingFilters, type DroppedFilter } from './listing-filters.js';

export { createAssistantRouter, ChatService, ConversationRepository, createGoogleGemini };

/** Wires chat for app.ts. `gemini` is null when the Gemini env keys are missing: chat then answers 503. */
export function createAssistant(deps: {
  sql: postgres.Sql;
  gemini: GeminiClient | null;
  authenticate: ReturnType<typeof createAuthMiddleware>;
  housingService: HousingService;
  destinationService: DestinationService;
  favoritesService: FavoritesService;
  budgetService: BudgetService;
  amenitiesService: AmenitiesService;
}): Router {
  const { gemini } = deps;
  const places = new AssistantPlaces(new PlacesService());
  const retrieval = gemini && new RetrievalService(new RetrievalRepository(deps.sql), gemini, gemini.embedModel);
  const service = new ChatService(new ConversationRepository(deps.sql), gemini, (user, sources) =>
    createToolRunner(
      {
        retrieval: retrieval!,
        housing: deps.housingService,
        destinations: deps.destinationService,
        places,
        favorites: deps.favoritesService,
        budget: deps.budgetService,
        amenityKeys: async () => (await deps.amenitiesService.list()).map((a) => a.key),
      },
      user,
      sources,
    ),
  );
  return createAssistantRouter(new ChatController(service), deps.authenticate);
}

/** Embeddings on Gemini, chat on the Hostinger AI Router. Null (chat answers 503) when a key is missing or the effort is invalid. */
export function createAssistantModel(cfg: {
  geminiApiKey?: string; geminiEmbedModel?: string; embedBatchSize: number;
  hostingerApiKey?: string; hostingerChatModel?: string; chatReasoningEffort: string;
}): GeminiClient | null {
  if (!cfg.geminiApiKey || !cfg.geminiEmbedModel || !cfg.hostingerApiKey || !cfg.hostingerChatModel) return null;
  try {
    const chat = createHostingerChat({ apiKey: cfg.hostingerApiKey, model: cfg.hostingerChatModel, reasoningEffort: cfg.chatReasoningEffort });
    return {
      ...createGoogleGemini({ apiKey: cfg.geminiApiKey, embedModel: cfg.geminiEmbedModel, batchSize: cfg.embedBatchSize }),
      streamChat: chat.streamChat,
    };
  } catch (e) {
    console.error(`Assistant chat disabled, invalid CHAT_REASONING_EFFORT: ${(e as Error).message}`);
    return null;
  }
}
