# AI assistant: backend inventory (2026-11-24, from CodeGraph)

Shared input for every AI-assistant backend spec. Decisions: `docs/ideas/ai-assistant.md`.
> Updated 2026-11-26 to match spec 07: chat uses the OpenAI format on the Hostinger AI Router; Gemini only embeds.

## Reuse as is (call the service in-process; no new route needed)
| Need | Existing | Notes |
|---|---|---|
| Search listings by hard filters | `HousingService.search(query, user?)` (`GET /api/listings`) | `ListingSearchQuery`: sort, destination, max_commute_min, within_budget, city, housing_type[], amenities[], min/max_rent, max_total, bedrooms_min, min_size_m2, available_by, near[], max_nearby_m, bbox, page/page_size(≤100). Published only. |
| Quick-match score | `HousingService.recommend(query, user?)` (`GET /api/listings/recommended`) | near (transport, grocery, hospital, kindergarten) + max_nearby_m + limit≤50; 70% proximity / 30% budget; returns reasons. Must stay unchanged. |
| One listing / many | `HousingService.getVisible(id, viewer)`, `getMany(ids)` | Redis-cached `housing:<id>`, 5 min. `canView` hides unpublished from others. |
| Commute | `DestinationService.list()/get()/estimates(point)` (`GET /api/destinations`, `GET /api/distance`) | 4 fixed campuses, heuristic minutes (estimates). |
| Nearby places | `PlacesService.list(category)`, `nearest(point, categories)` | In-code catalogue, straight-line. |
| Saved homes | `FavoritesService.list(userId, page)` (`GET /api/favorites`) | Needs login; user id from `req.user`. |
| Amenity catalogue | `AmenitiesService` (`GET /api/amenities`) | Keys for the amenities filter. |
| Budget | `BudgetService` (`GET /api/budget`) | Monthly budget for within_budget / scoring. |
| Auth | `authenticate`, `optionalAuth` middleware | Chat = authenticate; Quick match = optionalAuth. |
| Daily job pattern | `startSessionCleanup` (`setInterval(DAY).unref()`, catch+log) | Copy for the embedding job. |
| Redis best-effort | `redisClient` try/catch pattern in HousingService | Use for query-embedding cache. |
| Errors / paging / validation | `AppError`, `PageQuery`/`Page<T>`, Zod at the boundary, `openapi.ts` registry | |

## Does not exist yet (must be built)
- Module `src/modules/assistant/` (nothing AI in the repo; no Gemini SDK in `package.json`).
- Config: `GEMINI_API_KEY`, embedding model, chat model in `src/config.ts` (today: DATABASE_URL, REDIS_URL…).
  (changed in 06/07: chat is configured by `HOSTINGER_API_KEY`, `HOSTINGER_CHAT_MODEL`, `CHAT_REASONING_EFFORT`;
  Gemini keeps `GEMINI_API_KEY` + `GEMINI_EMBED_MODEL` for embeddings only.)
- Migration `0007_*` (next free number): pgvector extension, chunk/embedding table, full-text column,
  `assistant_conversations`, `assistant_messages`. Files only; the human applies them.
- FAQ knowledge files (`backend/knowledge/*.md`, 10–15, hand-written with sources).
- Scripts `embed:run` (and `embed:rebuild`) in `package.json`.
- Routes: `/api/assistant/*` (chat SSE, conversations CRUD, quick-match AI). No SSE anywhere in the backend yet.
- Offline eval harness.

## Shared names (all specs use these; propose changes as a question, don't diverge silently)
- Module folder `backend/src/modules/assistant/`, grouped as `llm/`, `embedding/`, `retrieval/`, `places/`, `chat/`
  with `index.ts` on top. Two injected interfaces, faked in tests: `Embedder` (`llm/embedder.ts`, Gemini, embed only;
  fake `tests/unit/assistant/fake-embedder.ts`) and `ChatModel` (`llm/chat-model.ts`, OpenAI Chat Completions format,
  Hostinger AI Router; fake `fake-chat.ts`). (changed in 07: was one Gemini client for embed + chat.)
- Table names prefixed `assistant_`. Migration `0007_assistant.sql` (one file, human applies) creates 4 tables:
  `assistant_knowledge_chunks`, `assistant_listing_chunks` (listing_id uuid FK → housing_options ON DELETE CASCADE),
  `assistant_conversations`, `assistant_messages` (agent↔user only; user↔user social chat is out of scope).
  Vectors are a column in the same Supabase Postgres (`extensions.vector(1536)`), no separate vector DB.
  **No HNSW in v1** (tables are small): SQL filters first, then `ORDER BY embedding <=> q LIMIT k` (exact, never drops
  matches). shortcut: add HNSW + `hnsw.iterative_scan` when a table passes ~10k rows.
- LLM output never reaches SQL directly: tool JSON schema (enum/min/max) → code mapper → existing Zod
  `ListingSearchQuery` → bound params via the existing `searchFilters`. Invalid fields are dropped, never guessed.
- Places: 01b adds an assistant-only catalogue (hand-picked + one-off OSM snapshot: cafe, kiosk, sights, more grocery);
  the public `PlacesService`/`PLACE_CATEGORIES` stay untouched (production, FE validators). Distances reuse `distanceMetres`.
  Order done/planned: 01 ✔, 02 ✔, 01b ✔, 03 ✔, 06 ✔, 07 ✔; 04 and 05 planned.
- Production rule: no edits to existing endpoints/schema/validation/SQL without the human's approval; specs mark such tasks NEEDS HUMAN APPROVAL.
- Backend stays TypeScript; no n8n, no webhooks. SDK `@google/genai` (<3.0.0), embeddings only; chat calls the router
  with built-in `fetch` (06), no OpenAI SDK. LLM rerank is v2.
- Each spec ends with `## For frontend (memo)`: endpoints, request/response shapes, SSE events, states the UI must show.
  Opus copies those into `frontend-memo.md`.
