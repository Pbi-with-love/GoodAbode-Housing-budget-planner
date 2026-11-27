import { join } from 'node:path';
import type { Router } from 'express';
import type postgres from 'postgres';
import type { createAuthMiddleware } from '../../middleware/authenticate.js';
import type { BudgetService } from '../budget/budget.service.js';
import type { FavoritesService } from '../favorites/favorites.service.js';
import type { HousingService } from '../housing/housing.service.js';
import { createAssistantRouter } from './chat/assistant.routes.js';
import { ChatController } from './chat/chat.controller.js';
import { ChatService } from './chat/chat.service.js';
import { createToolRunner } from './chat/chat-tools.js';
import { ConversationRepository } from './chat/conversation.repository.js';
import type { ChatModel } from './llm/chat-model.js';
import type { Embedder } from './llm/embedder.js';
import { RetrievalRepository } from './retrieval/retrieval.repository.js';
import { RetrievalService } from './retrieval/retrieval.service.js';
import { AmenitiesRepository, AmenitiesService } from '../amenities/index.js';
import { DestinationService } from '../destination/destination.service.js';
import { PlacesService } from '../places/places.service.js';
import { AssistantPlaces } from './places/assistant-places.js';
import { buildAppDocs } from './embedding/app-docs.js';
import { EmbeddingRepository } from './embedding/embedding.repository.js';
import { EmbeddingService } from './embedding/embedding.service.js';
import { createGoogleGemini } from './llm/gemini.google.js';
import { createHostingerChat } from './llm/hostinger.chat.js';
import { loadFaqDir } from './embedding/knowledge.js';
import { jsonCallFrom } from './llm/json-call.js';
import { QuickMatchService } from './quick-match/quick-match.service.js';
import { QuickMatchController } from './quick-match/quick-match.controller.js';
import { createQuickMatchRouter } from './quick-match/quick-match.routes.js';

export { startEmbeddingJob } from './embedding/embed-job.js';
export { EmbeddingService };
export { QuickMatchService };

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
export { fuseRrf } from './retrieval/retrieval.model.js';
export type { RetrievalHit, ListingHit, KnowledgeHit, RetrievalInput, RetrievalFilters } from './retrieval/retrieval.model.js';
export { mapListingFilters, type DroppedFilter } from './retrieval/listing-filters.js';

export type { Embedder, ChatModel };
export { createAssistantRouter, ChatService, ConversationRepository, createGoogleGemini };

/** Wires chat for app.ts. Chat answers 503 unless both `embedder` and `chat` are set. */
export function createAssistant(deps: {
  sql: postgres.Sql;
  embedder: Embedder | null;
  chat: ChatModel | null;
  authenticate: ReturnType<typeof createAuthMiddleware>;
  housingService: HousingService;
  destinationService: DestinationService;
  favoritesService: FavoritesService;
  budgetService: BudgetService;
  amenitiesService: AmenitiesService;
}): Router {
  const { embedder, chat } = deps;
  const places = new AssistantPlaces(new PlacesService());
  const retrieval = embedder && new RetrievalService(new RetrievalRepository(deps.sql), embedder, embedder.embedModel);
  const service = new ChatService(new ConversationRepository(deps.sql), embedder && chat, (user, sources) =>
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
  const router = createAssistantRouter(new ChatController(service), deps.authenticate);
  const quickMatch = new QuickMatchService({
    json: chat && jsonCallFrom(chat),
    housing: deps.housingService,
    destinations: deps.destinationService,
    budget: deps.budgetService,
    amenityKeys: async () => (await deps.amenitiesService.list()).map((a) => a.key),
    retrieval,
  });
  router.use(createQuickMatchRouter(new QuickMatchController(quickMatch), deps.authenticate));
  return router;
}

/** Embeddings on Gemini, chat on the Hostinger AI Router. Each is null when its key is missing; chat is also null when the effort is invalid. */
export function createAssistantModels(cfg: {
  geminiApiKey?: string; geminiEmbedModel?: string; embedBatchSize: number;
  hostingerApiKey?: string; hostingerChatModel?: string; chatReasoningEffort: string;
}): { embedder: Embedder | null; chat: ChatModel | null } {
  const embedder = cfg.geminiApiKey && cfg.geminiEmbedModel
    ? createGoogleGemini({ apiKey: cfg.geminiApiKey, embedModel: cfg.geminiEmbedModel, batchSize: cfg.embedBatchSize })
    : null;
  if (!embedder || !cfg.hostingerApiKey || !cfg.hostingerChatModel) return { embedder, chat: null };
  try {
    return { embedder, chat: createHostingerChat({ apiKey: cfg.hostingerApiKey, model: cfg.hostingerChatModel, reasoningEffort: cfg.chatReasoningEffort }) };
  } catch (e) {
    console.error(`Assistant chat disabled, invalid CHAT_REASONING_EFFORT: ${(e as Error).message}`);
    return { embedder, chat: null };
  }
}
