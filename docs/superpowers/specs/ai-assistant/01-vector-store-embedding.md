# AI assistant, slice 01: vector store + embedding job

Date 2026-11-24 · Side: backend only · Decisions: `docs/ideas/ai-assistant.md`, shared names:
`00-backend-inventory.md` (use those names; propose changes as questions).
> Updated 2026-11-26 to match spec 07: chat uses the OpenAI format on the Hostinger AI Router; Gemini only embeds.
> Code paths are the current ones under `backend/src/modules/assistant/{llm,embedding,retrieval,places,chat}/`.

## Why
Slices 02–05 (hybrid search, chat, quick match AI, eval) need listing and knowledge text stored with embeddings
and a full-text column in the existing Supabase Postgres, kept fresh by a daily incremental job. This slice ships
the schema file (never run by agents), the Gemini client seam, the chunk builders and the job. No route, no UI.

## Scope
- Migration file `backend/migrations/0007_assistant.sql` (4 tables; the human applies it).
- `Embedder` interface (`llm/embedder.ts`), real impl with `@google/genai` (`llm/gemini.google.ts`), a fake for tests.
  (changed in 07: this was a Gemini client with a chat-stream signature declared for slice 03; chat is now a separate
  `ChatModel`, see 03 and 07.)
- Config/env: `GEMINI_API_KEY`, `GEMINI_EMBED_MODEL`, `EMBED_BATCH_SIZE`. (changed in 07: the Gemini chat-model
  placeholder was removed; chat keys are in 06.)
- Listing chunk builder, FAQ markdown loader + heading chunker, app-derived knowledge docs.
- Incremental embed run (`content_hash` + model check, batches, normalized vectors), daily job, `npm run embed:run`
  / `embed:rebuild`.

## Out of scope
Search/retrieval and the Redis query-embedding cache (02), chat/SSE/conversation endpoints (03, only their tables
are created here), quick match AI (04), eval (05), LLM rerank (v2), HNSW index (later, see migration comment),
scraping, the FAQ prose itself (drafted later by the researcher, reviewed by the human; see task 9).

## Decisions
From the human (2026-11-24):
1. One migration `0007_assistant.sql`, 4 tables: `assistant_knowledge_chunks`, `assistant_listing_chunks`
   (`listing_id` FK → `housing_options` ON DELETE CASCADE), `assistant_conversations`, `assistant_messages`.
2. `CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;` columns typed `extensions.vector(1536)`.
3. No HNSW in v1: exact `ORDER BY embedding <=> q` after SQL filters. Comment in the file:
   `-- shortcut: no HNSW yet (tables are small, exact search); add HNSW + hnsw.iterative_scan past ~10k rows.`
4. Generated `tsvector` (`'english'`) + GIN index on both chunk tables.
5. SDK `@google/genai`, version range `<3.0.0`. JS option names `config.taskType`, `config.outputDimensionality`.
   Batch size unknown from docs → env `EMBED_BATCH_SIZE`, default 20.
6. Knowledge has two sources: (a) hand-curated FAQ markdown in `backend/knowledge/*.md`; (b) app-derived docs
   generated in code each run from in-repo catalogues. **(b) is "confirm with human".**
7. The job runs only when `GEMINI_API_KEY` is set; otherwise one log line and skipped. The server starts without the
   key. Only `.env.example` is edited; the human adds the key to `.env`.
8. LLM rerank is v2.

My calls (check these):
- C1 `GEMINI_EMBED_MODEL` has no code default (no hard-coded model id); `.env.example` sets
  `gemini-embedding-001`. The job needs both key and embed model; either missing → skipped with one log line.
- C2 `Embedder.embed` returns **unit vectors** (the real impl normalizes and checks length 1536), so slice 02's
  query embeddings can't forget to normalize.
- C3 The embedding client has no chat part. (changed in 07: a `streamChat` stub was declared here for slice 03, then
  implemented on Gemini in 03; 07 moved chat to `ChatModel` in `llm/chat-model.ts` and Gemini now only embeds.)
- C4 `content_hash` = sha256 hex of the exact embedded text. A row is stale when missing, hash differs, or `model`
  differs from the configured model. `embed:rebuild` = `run({ force: true })`. A dimension change needs a new
  migration anyway (column type is fixed).
- C5 Listings: every status is embedded (unpublished filtered at query time per the idea). Text = name, type,
  address + postal code + city ("area" read as city/postal code; there is no district column), sorted amenity
  names, description. No price/rooms/size in the text.
- C6 Knowledge rows get an extra `source text` column (`faq/<file>.md` or `app:<name>`), unique `(source, chunk_index)`.
  Knowledge rows whose key no longer exists are deleted by the run; listing rows go via the FK cascade. A listing
  chunk row is never deleted by the run.
- C7 Token sizes approximated as 4 chars/token: a section above 2000 chars (~500 tokens) is split on paragraph
  boundaries into windows ≤ 2000 chars with ~200 chars (~50 tokens) overlap. Small sections are not merged
  (shortcut: may give some <300-token chunks; merge if retrieval suffers).
- C8 FAQ file format: line 1 `# <Title>`; then a `Sources:` line followed by `- <url>` lines; then `##`/`###`
  sections. A file without a title or without at least one source URL is rejected (run logs and skips that file).
  `url` column = first source URL. Text before the first `##` (after sources) is chunked under heading `null`.
- C9 Embedded knowledge text = `<title>\n<parent heading> > <heading>\n\n<body>` (parent only for `###`).
- C10 Upsert after each batch, so a quota cut-off keeps finished batches; the next run continues. No sleep between
  batches and no retry (the idea: Gemini cuts off by itself, no special handling).
- C11 Messages: `role` in (`user`, `assistant`); tool calls with args in `tool_calls jsonb`; cited sources in
  `cited_sources jsonb` (e.g. `[{"type":"listing","id":"…"},{"type":"knowledge","id":"…"}]`); `status` in
  (`complete`, `streaming`, `stopped`, `failed`). Slice 03 owns their use.
- C12 Several dev servers share the DB: runs are idempotent upserts, no lock (shortcut: duplicate embedding calls if
  two servers start together; add `pg_try_advisory_lock` if it matters).

## Tasks
Test files live under `backend/tests/unit/assistant/` unless stated. No test calls Gemini, needs a key, or touches a DB
(repositories are tested with the `fakeSql` pattern from `tests/unit/auth/auth.repository.test.ts`).

### 1. Migration `0007_assistant.sql` — backend
Files: `backend/migrations/0007_assistant.sql`, `backend/tests/unit/migrations/migrations.test.ts` (add a describe).
Header comment with `psql "$DATABASE_URL" -f backend/migrations/0007_assistant.sql`; `BEGIN;` … `COMMIT;`;
`CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`.
- `assistant_listing_chunks`: `listing_id uuid PRIMARY KEY REFERENCES housing_options (id) ON DELETE CASCADE`,
  `content text NOT NULL`, `content_hash text NOT NULL`, `model text NOT NULL`,
  `embedding extensions.vector(1536) NOT NULL`,
  `tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED`, `updated_at timestamptz NOT NULL DEFAULT now()`.
  GIN index on `tsv`.
- `assistant_knowledge_chunks`: `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, `source text NOT NULL`,
  `chunk_index int NOT NULL`, `title text NOT NULL`, `heading text`, `url text`, `content text NOT NULL`,
  `content_hash text NOT NULL`, `model text NOT NULL`, `embedding extensions.vector(1536) NOT NULL`,
  `tsv` generated from `title || ' ' || coalesce(heading, '') || ' ' || content` ('english'), `updated_at`,
  `UNIQUE (source, chunk_index)`. GIN index on `tsv`.
- `assistant_conversations`: `id uuid PK DEFAULT gen_random_uuid()`, `user_id uuid NOT NULL REFERENCES users (id)
  ON DELETE CASCADE`, `title text NOT NULL DEFAULT 'New conversation'`, `created_at`, `updated_at` (timestamptz NOT
  NULL DEFAULT now()). Index `(user_id, updated_at DESC)`.
- `assistant_messages`: `id uuid PK DEFAULT gen_random_uuid()`, `conversation_id uuid NOT NULL REFERENCES
  assistant_conversations (id) ON DELETE CASCADE`, `role text NOT NULL CHECK (role IN ('user','assistant'))`,
  `content text NOT NULL DEFAULT ''`, `tool_calls jsonb NOT NULL DEFAULT '[]'`, `cited_sources jsonb NOT NULL
  DEFAULT '[]'`, `status text NOT NULL DEFAULT 'complete' CHECK (status IN ('complete','streaming','stopped','failed'))`,
  `created_at`. Index `(conversation_id, created_at)`.
- No `USING hnsw` anywhere; the shortcut comment from decision 3.

Tests (`migrations.test.ts` · describe `0007_assistant.sql`, text checks on comment-stripped SQL):
- `follows the idempotent migration style` · file → `expectMigrationStyle` passes.
- `enables pgvector in the extensions schema` · → matches `CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions`.
- `creates the four assistant tables` · → each of the 4 names appears after `CREATE TABLE IF NOT EXISTS`.
- `stores 1536-dimension vectors` · → `extensions.vector(1536)` appears exactly 2 times.
- `cascades listing and user deletes` · → `REFERENCES housing_options (id) ON DELETE CASCADE`,
  `REFERENCES users (id) ON DELETE CASCADE`, `REFERENCES assistant_conversations (id) ON DELETE CASCADE`.
- `has english full-text columns with GIN indexes` · → `to_tsvector('english'` 2×, `USING gin` 2×.
- `has no HNSW index yet` · → no `hnsw` in code; raw file contains `iterative_scan` (the shortcut comment).
- `constrains message role and status` · → `CHECK (role IN ('user', 'assistant'))` (spacing-tolerant regex) and
  the status CHECK with the 4 values incl. `'stopped'`.
- `keeps knowledge chunks unique per source` · → `UNIQUE (source, chunk_index)`.

### 2. Config + env — backend
Files: `backend/src/config.ts`, `backend/.env.example`, `backend/tests/unit/config.test.ts`.
Add `geminiApiKey: string | undefined` (empty string → undefined), `geminiEmbedModel: string | undefined`,
`embedBatchSize: number` (default 20). `.env.example`: commented `# GEMINI_API_KEY=` with a note "only in
backend/.env, never commit", `GEMINI_EMBED_MODEL=gemini-embedding-001`, `EMBED_BATCH_SIZE=20`.
(changed in 07: a `geminiChatModel` / chat-model placeholder was added here and later removed as dead config.)
Tests (`config.test.ts`):
- `leaves Gemini settings undefined when unset` · DATABASE_URL only → key and embed model undefined; batch 20.
- `treats an empty GEMINI_API_KEY as unset` · `GEMINI_API_KEY=''` → undefined.
- `reads the Gemini settings` · key, embed model, batch set (`k`, `m-embed`, `7`) → same values, batch 7 (number);
  config has no `geminiChatModel` / `geminiChatThinking` property (07).
- `does not require a Gemini key` · no key → import does not throw.

### 3. Dependency — backend
Files: `backend/package.json`, `backend/package-lock.json`. Add `@google/genai` with range `<3.0.0` (latest below 3
at install time). No test.

### 4. Embedder interface, real impl, fake — backend
Files: `backend/src/modules/assistant/llm/embedder.ts` (interface + types + `normalize`),
`backend/src/modules/assistant/llm/gemini.google.ts` (real impl), `backend/tests/unit/assistant/fake-embedder.ts` (fake).
(changed in 07: the interface was a Gemini client in `gemini.client.ts` with chat types; it is now embed only.)
```ts
export const EMBEDDING_DIM = 1536;
export type EmbedTask = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';
export interface Embedder {
  readonly embedModel: string;
  /** One unit-length vector of EMBEDDING_DIM per input, same order. */
  embed(texts: string[], task: EmbedTask): Promise<number[][]>;
}
export function normalize(v: number[]): number[];
```
Real impl `createGoogleGemini({ apiKey, embedModel, batchSize }): Embedder`: `new GoogleGenAI({ apiKey })`; for each
slice of `batchSize` texts call `ai.models.embedContent({ model, contents, config: { taskType, outputDimensionality: 1536 } })`;
map `embeddings[i].values` → `normalize`; throw if a vector length ≠ 1536 or the count ≠ inputs. The fake
`fakeEmbedder(embedModel = 'm-embed')`: deterministic vectors from a sha256 of the text, already normalized, records
`calls`, `failOnCall?` makes the n-th call reject.
Tests (`embedder.test.ts`):
- `normalize returns a unit vector` · `[3,4]` → `[0.6,0.8]`.
- `normalize leaves a zero vector unchanged` · `[0,0]` → `[0,0]` (no NaN).
Tests (`gemini.google.test.ts`, `vi.mock('@google/genai')` with a stub `GoogleGenAI` whose `models.embedContent` returns vectors):
- `sends model, taskType and outputDimensionality` · embed(['a'], 'RETRIEVAL_DOCUMENT') → called with
  `{ model: 'm', contents: ['a'], config: { taskType: 'RETRIEVAL_DOCUMENT', outputDimensionality: 1536 } }`.
- `splits input into batches of batchSize` · batchSize 2, 5 texts → 3 calls with sizes 2,2,1; result length 5 in order.
- `returns normalized vectors` · stub returns 1536 values all `2` → every value ≈ `1/sqrt(1536)`.
- `rejects a wrong dimension` · stub returns 768 values → rejects with an error mentioning 1536.
- `rejects a count mismatch` · 2 texts, stub returns 1 embedding → rejects.

### 5. Listing chunk builder — backend
Files: `backend/src/modules/assistant/embedding/listing-chunks.ts`.
`buildListingText(row: { name; housing_type; address; postal_code; city; description: string | null; amenities: string[] }): string`
→ lines: `name`; `Type: <housing_type with _ → space>`; `Address: <address>, <postal_code> <city>`;
`Amenities: <names sorted, joined ", ">` (line omitted if none); blank line + description (omitted if null/blank).
Nearby (human, 2026-11-24): the row also takes `nearby: NearbyPlace[]` and `campus: string | null`. The caller (task 8)
fills them by reusing `PlacesService.nearest(point, PLACE_CATEGORIES)` keeping only places within `DEFAULT_NEARBY_M`
(one per category), and `DestinationService.estimates(point)[0].destination.display_name`. Added lines, names only,
never metres or minutes (numbers come from tools): `Near: <place name> (<category>), …` in `PLACE_CATEGORIES` order
(line omitted if none) and `Closest campus: <display_name>`. A catalogue change changes the text → `content_hash`
changes → the listing is re-embedded by the normal incremental run.
Tests (`listing-chunks.test.ts`):
- `lists nearby place names without distances` · nearby Kaleva tram stop (transport, 320 m) + K-Market Kaleva
  (grocery, 410 m), campus `TAMK — Main Campus` → contains `Near: Kaleva tram stop (transport), K-Market Kaleva
  (grocery)` and `Closest campus: TAMK — Main Campus`; contains neither `320` nor `410`.
- `omits the Near line when nothing is within range` · `nearby: []` → no `Near:` line.
- `nearby order is stable` · same places given in reverse order → identical text.
- `builds the embedded text` · full row → exact expected multiline string.
- `omits empty amenities and description` · `amenities: []`, `description: null` → no `Amenities:` line, no trailing blank.
- `sorts amenities so the hash is stable` · `['Sauna','Balcony']` vs `['Balcony','Sauna']` → identical text.
- `never includes numbers from rent or size` · row object with extra `rent: 650, size_m2: 40` → text contains neither `650` nor `40`.

### 6. FAQ loader + heading chunker — backend
Files: `backend/src/modules/assistant/embedding/knowledge.ts`, fixtures `backend/tests/fixtures/knowledge/deposit.md`,
`backend/tests/fixtures/knowledge/no-sources.md`.
`type KnowledgeChunk = { source; chunk_index; title; heading: string | null; url: string | null; text }` (`text` = the
C9 embedded text; `content` stored = body).
`parseFaq(source: string, markdown: string): KnowledgeChunk[]` (throws on missing title/sources, C8);
`loadFaqDir(dir): Promise<KnowledgeChunk[]>` reads `*.md` sorted by name, source = `faq/<file>`, logs and skips
files that throw; missing dir → `[]`.
Tests (`knowledge.test.ts`):
- `reads title and first source url` · fixture deposit.md → every chunk `title` = its `# ` line, `url` = first `- ` URL.
- `one chunk per ## section with ### parents carried` · md with `## A`, `### A1`, `## B` → headings `A`, `A1`, `B`;
  the A1 text contains `A > A1`.
- `numbers chunks from 0 in order` · → chunk_index `0..n-1`.
- `splits a long section with overlap` · a section of 5000 chars in 100-char paragraphs → every chunk text body
  ≤ 2000 chars; consecutive chunks share ≥ 1 paragraph.
- `keeps intro text before the first ##` · → a chunk with `heading: null`.
- `rejects a file without sources` · no-sources.md → throws `/source/i`.
- `loadFaqDir skips bad files and keeps good ones` · fixtures dir → chunks only from `faq/deposit.md`; `console.error` called once.
- `loadFaqDir returns [] for a missing dir` · `/nonexistent` → `[]`.

### 7. App-derived knowledge docs (confirm with human) — backend
Files: `backend/src/modules/assistant/embedding/app-docs.ts`; export `PROXIMITY_WEIGHT`, `BUDGET_WEIGHT` from
`backend/src/modules/housing/housing.recommendation.ts` (export only, no behaviour change).
`buildAppDocs(amenities: Amenity[]): KnowledgeChunk[]` — one chunk per doc, `url: null`, sources
`app:campuses` (from `new DestinationService().list()`: display names, note commute minutes are estimates),
`app:amenities` (catalogue names by category, from `AmenitiesService.list()` passed in by the run),
`app:nearby-places` (`PLACE_CATEGORY_LABELS`, `DEFAULT_NEARBY_M`, straight-line distance note),
`app:recommendation-score` (proximity weight / budget weight, wording from the constants). Pure; no DB.
Tests (`app-docs.test.ts`):
- `describes every campus` · → `app:campuses` text contains each `DestinationService().list()` display_name and `estimate`.
- `lists the amenity catalogue` · 2 fake amenities → `app:amenities` text contains both names.
- `explains the score with the real weights` · → text contains `70` and `30` taken from the exported constants.
- `has stable keys` · → sources exactly `['app:campuses','app:amenities','app:nearby-places','app:recommendation-score']`, chunk_index 0.

### 8. Repository + embed run + job + scripts — backend
Files: `backend/src/modules/assistant/embedding/embedding.repository.ts`, `embedding.service.ts`, `embed-job.ts`,
`backend/src/modules/assistant/index.ts`, `backend/src/server.ts`, `backend/scripts/embed.ts`, `backend/package.json`
(scripts `"embed:run": "tsx scripts/embed.ts"`, `"embed:rebuild": "tsx scripts/embed.ts --rebuild"`).
Repository (postgres `sql` injected; vectors sent as `'[…]'` text cast `::extensions.vector`):
`listListingSources()` (housing_options ⋈ locations, `array_agg` amenity names via housing_amenities, all statuses,
plus `latitude`/`longitude` for the task-5 nearby lines; the service gets `PlacesService` + `DestinationService` injected
and fills `nearby`/`campus` before `buildListingText`; test: `embeds listing text with nearby names` · fake places →
upserted content contains `Near:`);
`listingState(): Map<listing_id, {content_hash, model}>`; `upsertListingChunks(rows)` (`ON CONFLICT (listing_id) DO UPDATE`,
sets `updated_at = now()`); `knowledgeState(): Map<"source#index", {content_hash, model}>`; `upsertKnowledgeChunks(rows)`
(`ON CONFLICT (source, chunk_index)`); `deleteKnowledgeExcept(keys: {source; chunk_index}[])`.
Service `EmbeddingService(repo, embedder: Embedder, loadKnowledge: () => Promise<KnowledgeChunk[]>, geo)` (`geo` added
in 01b; `createEmbeddingService(sql, { apiKey, embedModel, batchSize })` in `index.ts` builds the Gemini embedder);
`run({ force = false }) → { embedded: number; unchanged: number; deleted: number }`: build listing texts + knowledge
(FAQ + app docs), hash each, pick stale (C4), embed in batches of `config.embedBatchSize` with
`RETRIEVAL_DOCUMENT`, upsert after each batch (C10), then `deleteKnowledgeExcept(current keys)`.
`startEmbeddingJob(service: Pick<EmbeddingService,'run'> | null): NodeJS.Timeout | undefined` — null → one
`console.log` "Embedding job skipped: GEMINI_API_KEY or GEMINI_EMBED_MODEL not set", returns undefined; otherwise
copy of `startSessionCleanup` (run now, `setInterval(DAY).unref()`, catch + `console.error`).
`server.ts`: build the service only when key + embed model are set (C1), pass to `startEmbeddingJob` after the DB check.
`scripts/embed.ts`: dotenv, exits 1 with a clear message if key/model missing, prints the run result, closes sql.
Tests (`embedding.repository.test.ts`, fakeSql):
- `upsertListingChunks casts the vector and upserts on listing_id` · 1 row → SQL text contains `::extensions.vector`
  and `ON CONFLICT (listing_id)`; a value equals `'[0.6,0.8]'`-style text of the vector.
- `deleteKnowledgeExcept keeps only current keys` · 2 keys → one DELETE on `assistant_knowledge_chunks` with both keys bound.
- `listListingSources does not filter by status` · → SQL text has no `status =`.
Tests (`embedding.service.test.ts`, in-memory fake repo + `fakeEmbedder`, batch size 2):
- `embeds missing rows` · 3 listings, empty state → embed called with all 3 texts and `RETRIEVAL_DOCUMENT`; result `embedded: 3`.
- `skips unchanged rows` · state has same hash + model → no embed call; `unchanged` counts them.
- `re-embeds when text changes` · one hash differs → only that text embedded.
- `re-embeds when the model changes` · state model `old` → all stale.
- `force re-embeds everything` · same hashes, `force: true` → all embedded.
- `upserts after each batch` · 5 stale, batch 2 → 3 upserts; second embed call rejects → first batch already
  upserted, run rejects.
- `deletes knowledge rows that no longer exist` · state has `faq/old.md#0` → `deleteKnowledgeExcept` called with
  only the current keys; `deleted` from the repo's return.
- `stores model and content hash` · → upserted rows carry `model = embedder.embedModel` and sha256 hex (64 chars) of the text.
Tests (`embed-job.test.ts`, fake timers, same shape as `session-cleanup.test.ts`):
- `runs at startup and every 24 hours` · → 1 call, +DAY → 2.
- `logs a failed run and keeps the schedule` · run rejects → `console.error`, next DAY runs again.
- `is skipped without a service` · null → returns undefined, `console.log` once with `GEMINI_API_KEY`, no timer.

### 9. FAQ content — not a builder task
`backend/knowledge/*.md` are drafted later by the Haiku researcher from official pages (sources at the top, C8 format)
and reviewed by the human. Builders ship no FAQ prose. Proposed topics (Tampere): lease contracts (fixed vs open-ended,
notice periods); rental deposits; Kela general housing allowance for students; student housing (POAS, TOAS);
electricity contracts and utilities; internet at home; home insurance; registering your address (DVV) and moving
notice; Nysse public transport zones and tickets; moving-in checklist; moving-out and getting the deposit back;
tenant rights, repairs and the landlord's access; shared apartments; rental scams.

## Done means
Inside `backend/`: `npm run build` and `npx vitest run` pass; no test needs a key or a DB. The migration is not run.

## For frontend (memo)
Nothing for this slice: no endpoint, no UI state. (Chat history tables exist but their API comes in slice 03.)
