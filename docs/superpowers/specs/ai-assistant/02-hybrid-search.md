# AI assistant, slice 02: hybrid retrieval (backend)

Date: 2026-11-24 · Side: backend only · Source of truth: `docs/ideas/ai-assistant.md`,
shared names: `00-backend-inventory.md`. Depends on slice 01 (tables + `Embedder.embed`).
> Updated 2026-11-26 to match spec 07: the query is embedded through the `Embedder` interface (Gemini, embed only).
> Paths are the current ones (`assistant/retrieval/`, `assistant/llm/`).

## Why
The chat (slice 03) must answer from our own data: listings and the hand-written FAQ. Keyword search alone misses
paraphrases ("near the uni" vs "close to campus"); vector search alone misses exact words (street names, "sauna").
Hybrid = Postgres full-text + pgvector, fused with Reciprocal Rank Fusion (RRF). Published-only and hard filters
are enforced in SQL so the model can never see a hidden listing, and numbers never come from retrieved text.

## Scope
- `RetrievalService` with three calls: `searchListings`, `searchKnowledge`, `search` (both sources, fused).
- Per source: one full-text leg + one exact vector leg, fused with RRF (k = 60) in TypeScript.
- Listing legs join `housing_options` + `locations`: `h.status = 'published'` + the existing hard filters, reused
  through the exported `searchFilters` (renamed `listingFilterSql`, pure move).
- Query-embedding cache in Redis (best-effort, 7 days), keyed by model + normalized question hash.
- If embedding fails: full-text only (log, no error to the caller).
- `mapListingFilters`: strict mapper from LLM tool args to validated listing filters (slice 03's tools call it).

## Out of scope
- Embedding job, tables, migration, `Embedder` (slice 01). Chat, tools, SSE (03). Quick match AI (04). Eval (05).
- LLM rerank (v2, human decision). HNSW / `hnsw.iterative_scan` (v1 is exact search, see decisions).
- Proximity (`near`), commute (`destination`, `max_commute_min`), `within_budget`, `bbox`, sort, paging as retrieval
  filters: those are computed in JS / need the user, and stay with `HousingService.search` (a chat tool in 03).
- Any HTTP endpoint (no debug route).

## Requirements on slice 01 (checked against 01's spec)
- `assistant_listing_chunks`: `listing_id uuid` FK (one row per listing), `content text`, `tsv tsvector`
  (generated `to_tsvector('english', content)`, GIN index), `embedding extensions.vector(1536) NOT NULL`, `model text`.
- `assistant_knowledge_chunks`: `id uuid` PK, `title text`, `heading text NULL`, `url text NULL`, `chunk_index int`,
  `content text`, `tsv tsvector` (same generated column + GIN), `embedding extensions.vector(1536)`, `model text`.
- `Embedder.embed` (`llm/embedder.ts`) with task type `RETRIEVAL_QUERY` returns one normalized 1536-number vector per
  input text. Signature (01): `embed(texts: string[], task: EmbedTask): Promise<number[][]>`; model name from
  `config.geminiEmbedModel`. This slice calls it once per question.
- Config exposes the embedding model name (01 adds it). `RetrievalService` takes it as a constructor argument.

## Decisions
1. Rerank: **v2** (human). Chat reads the top `limit` hits directly.
2. Two tables, join `h.id = c.listing_id` (human, per inventory).
3. **No HNSW in v1** (human): filters in SQL first, then `ORDER BY c.embedding <=> $q LIMIT 50`: exact, never
   drops filtered matches. Code comment: `// shortcut: exact scan, add HNSW + hnsw.iterative_scan past ~10k rows.`
4. LLM filter output is strict (human): tool args → `mapListingFilters` (coerce, lowercase, drop unknown amenity keys)
   → existing `ListingSearchQuery` → bound params via `listingFilterSql`. Invalid fields are dropped and reported,
   never guessed.
5. Vector legs only compare rows with `c.model = <configured embedding model>`
   (rows from another model or not embedded yet are skipped by the vector leg, still found by full-text). My call.
6. Full-text query is OR over the question's terms: `replace(plainto_tsquery('english', $q)::text, '&', '|')::tsquery`
   (plain `plainto_tsquery` ANDs every word, so long questions would match nothing). Ranked by
   `ts_rank_cd(c.tsv, q) DESC`. A stop-words-only question gives an empty tsquery → no full-text hits. My call.
7. Each leg returns at most 50 candidates (`CANDIDATES = 50`). RRF score = Σ 1/(60 + rank), rank 1-based. My call.
8. `search` (both sources) = merge the two per-source fused lists and sort by score. Because RRF is a sum and the
   key sets are disjoint, this equals RRF over all four legs; no second fusion. Ties: score desc, then listing before
   knowledge, then id asc (deterministic). My call.
9. `limit` default 8, max 20. Question: trimmed, 1–500 chars, else `AppError.badRequest`. My call.
10. Query embedding cache: normalize question (trim, collapse whitespace, lowercase); embed the normalized text;
    key `assistant:qemb:<sha256(model + "\n" + normalized)>`, value JSON number array, `EX 604800` (7 days).
    Redis errors are ignored (same try/catch pattern as `HousingService.get`). A cached value that is not an array of
    1536 numbers is treated as a miss. My call.
11. Embed failure (throws, e.g. quota): `console.error` once, run full-text legs only. My call.
12. Hits carry text and ids only, no prices/rooms/distances (numbers come from tools). Listing title = `h.name` from
    the join (always current). My call.
13. No HTTP endpoint; slice 03 constructs `RetrievalService` and wires it into its tool. My call.

## Shapes (`backend/src/modules/assistant/retrieval/retrieval.model.ts`)
```ts
export type ListingHit = { source: 'listing'; listing_id: string; title: string; content: string; score: number };
export type KnowledgeHit = {
  source: 'knowledge'; chunk_id: string; title: string; heading: string | null; url: string | null;
  content: string; score: number;
};
export type RetrievalHit = ListingHit | KnowledgeHit;
export type RetrievalFilters = Pick<ListingSearch,
  'city' | 'housing_type' | 'amenities' | 'min_rent' | 'max_rent' | 'max_total' | 'bedrooms_min' | 'min_size_m2' | 'available_by'>;
export type RetrievalInput = { question: string; filters?: RetrievalFilters; limit?: number };
export function fuseRrf<T>(legs: T[][], key: (item: T) => string, k?: number): (T & { score: number })[];
```
`RetrievalService` (`retrieval.service.ts`):
`searchListings(input): Promise<ListingHit[]>`, `searchKnowledge(input): Promise<KnowledgeHit[]>`
(ignores `filters`), `search(input & { sources?: ('listing' | 'knowledge')[] }): Promise<RetrievalHit[]>`
(default both; embeds the question once and shares it).

Mapper (`listing-filters.ts`):
```ts
export type DroppedFilter = { field: string; value: unknown; reason: string };
export function mapListingFilters(args: unknown, amenityKeys: readonly string[]):
  { filters: RetrievalFilters; dropped: DroppedFilter[] };
```
Rules: `args` not a plain object → `{ filters: {}, dropped: [] }`. Allowed fields = the nine in `RetrievalFilters`;
any other key is dropped with reason `not supported`. Numbers: a finite number or a string that is a plain number
after trim (`"700"`, `" 700 "`) → its string form; anything else (`"700€"`, `"cheap"`) dropped. Enum lists
(`housing_type`): array or comma string; each item trimmed, lowercased, spaces/hyphens → `_`; items not in
`HOUSING_TYPES` dropped individually. `amenities`: same normalization; keys not in `amenityKeys` dropped individually
with reason `unknown amenity`. Each surviving field is validated alone with `ListingSearchQuery.safeParse` (Zod message
becomes the drop reason). Then the whole object is parsed; if `min_rent > max_rent` both are dropped with that
message. Output contains only the validated values (no defaults like `page`, `sort`).
Amenity keys come from `AmenitiesService.list()` (caller passes `.map(a => a.key)`).

## Tasks

### T1 · backend · export the listing filter fragment
Files: `backend/src/modules/housing/housing.repository.ts`.
Move the private `searchFilters(p)` to an exported `listingFilterSql(sql: postgres.Sql, p: ListingFilters)`;
the class calls it. No SQL change.
Tests:
- existing `backend/tests/unit/housing/housing.repository.test.ts` passes unchanged (regression guard).
- `backend/tests/unit/housing/housing.repository.test.ts` · `listingFilterSql binds filters as parameters` ·
  given the fake `sql` from that file and `{ city: 'Tampere', max_rent: 700 }` → the fragment's values contain
  `'Tampere'` and `700`, and the text contains `lower(l.city)` and `h.rent <=`.

### T2 · backend · RRF fusion
Files: `backend/src/modules/assistant/retrieval/retrieval.model.ts`.
Tests (`backend/tests/unit/assistant/retrieval.model.test.ts`):
- `fuseRrf scores 1/(k+rank) summed over legs` · legs `[[a,b],[b,c]]`, k 60 → b = 1/62+1/61, a = 1/61, c = 1/62;
  order b, a, c.
- `fuseRrf keeps first item data for duplicates` · same key in two legs with different objects → one result, fields
  from the first leg's object.
- `fuseRrf empty legs` · `[[],[]]` → `[]`.
- `fuseRrf breaks ties by key asc` · `[[x],[y]]` with keys `'b'`,`'a'` → order a, b.

### T3 · backend · retrieval repository (SQL)
Files: `backend/src/modules/assistant/retrieval/retrieval.repository.ts` (`RetrievalRepository(sql)`), methods
`listingText(q, filters, n)`, `listingVector(vec, model, filters, n)`, `knowledgeText(q, n)`,
`knowledgeVector(vec, model, n)`. Vector bound as `${JSON.stringify(vec)}::extensions.vector`.
Tests (`backend/tests/unit/assistant/retrieval.repository.test.ts`, fake tagged-template `sql` like
`housing.repository.test.ts`, recording text + values):
- `listing legs only return published listings` · any listing call → text contains `JOIN housing_options h ON h.id = c.listing_id`
  and `h.status = 'published'`.
- `listing legs apply hard filters as bound params` · filters `{ max_rent: 700, amenities: ['sauna'] }` → values
  contain `700` and `['sauna']`; no filter value appears in the SQL text.
- `vector legs filter by model and embedded rows, order by cosine distance, limit n` · `listingVector(v,'m1',{},50)` →
  text has `c.model =`, `<=>`, `LIMIT`; values contain `'m1'`, `50`, and the vector as
  a JSON string of 1536 numbers.
- `text legs use OR tsquery and ts_rank_cd` · `knowledgeText('quiet balcony', 50)` → text contains `plainto_tsquery`,
  `'&', '|'` replace and `ts_rank_cd`; values contain `'quiet balcony'`.
- `knowledge rows map to KnowledgeHit fields` · fake returns `{ id, title, heading: null, url: 'https://x', content }`
  → result has `chunk_id`, `title`, `heading: null`, `url`.
- `listing rows map title from h.name` · fake returns `{ listing_id: 'h1', name: 'Studio', content }` →
  `{ listing_id: 'h1', title: 'Studio', content }`.

### T4 · backend · retrieval service (embedding cache, fusion, fallback)
Files: `backend/src/modules/assistant/retrieval/retrieval.service.ts`; export `RetrievalService`, `fuseRrf`,
`mapListingFilters` and types from `backend/src/modules/assistant/index.ts` (create it if 01 has not).
Constructor `(repo: RetrievalRepository, embedder: Embedder, embeddingModel: string)` (changed in 07: the field was
`gemini`); Redis via the
`redisClient` import, mocked with `vi.mock('../../../src/infrastructure/redis.js')` as in `housing.service.test.ts`.
Tests (`backend/tests/unit/assistant/retrieval.service.test.ts`, fake repo + `fakeEmbedder`):
- `searchListings fuses text and vector legs` · text leg [h1,h2], vector leg [h2,h3] → order h2, h1, h3 with RRF scores.
- `searchListings passes filters to both legs` · filters `{ city: 'Tampere' }` → both repo listing calls got them.
- `searchKnowledge ignores filters` · filters given → knowledge repo calls receive none.
- `search merges sources by score` · listing legs [h1], knowledge legs [k1,k1] → k1 first (2 legs), then h1.
- `search embeds the question once for both sources` · → `embedder.embed` called once.
- `search respects sources` · `sources: ['knowledge']` → no listing repo call, only knowledge hits.
- `limit defaults to 8 and caps at 20` · 30 fused candidates → 8 hits; `limit: 50` → `AppError` 400.
- `rejects blank or too long questions` · `'   '` → 400; 501 chars → 400; no repo or embedder call.
- `uses cached query embedding` · Redis `get` returns a valid 1536 array under key
  `assistant:qemb:<sha256('m1\nquiet studio')>` for question `'  Quiet   STUDIO '` → `embedder.embed` not called.
- `caches a new embedding for 7 days` · cache miss → `redisClient.set(key, JSON array, { EX: 604800 })`.
- `ignores a malformed cache value` · cached `'[1,2]'` → `embedder.embed` called.
- `works without Redis` · Redis `get` and `set` throw → hits still returned, embed called.
- `falls back to full-text when embedding fails` · `embedder.embed` rejects → vector legs not called, text-leg hits
  returned in text rank order, no throw.
- `hits carry no numbers from retrieval` · listing hit keys are exactly `source, listing_id, title, content, score`.

### T5 · backend · strict filter mapper
Files: `backend/src/modules/assistant/retrieval/listing-filters.ts`.
Tests (`backend/tests/unit/assistant/listing-filters.test.ts`, `amenityKeys = ['sauna','balcony']`):
- `coerces numeric strings` · `{ max_rent: "700" }` → `filters.max_rent === 700`, `dropped` empty.
- `accepts numbers` · `{ bedrooms_min: 2 }` → `2`.
- `drops non-numeric numbers` · `{ max_rent: "700€" }` → no `max_rent`; dropped `{ field: 'max_rent', value: '700€' }`.
- `drops out-of-range values with the Zod message` · `{ bedrooms_min: 1.5 }` → dropped, reason contains `whole number`.
- `normalizes housing types` · `{ housing_type: ['Studio', 'private apartment'] }` →
  `['studio','private_apartment']`.
- `drops unknown housing types one by one` · `{ housing_type: 'studio,castle' }` → `['studio']`; dropped castle.
- `keeps known amenity keys and drops unknown` · `{ amenities: ['Sauna','pool'] }` → `['sauna']`; dropped
  `{ field: 'amenities', value: 'pool', reason: 'unknown amenity' }`.
- `drops unsupported fields` · `{ near: 'transport', sort: 'price_asc', page: 2 }` → `filters` `{}`; three drops,
  reason `not supported`.
- `drops min and max rent when min > max` · `{ min_rent: 900, max_rent: 500 }` → neither present; two drops.
- `accepts a valid date, drops a bad one` · `'2027-01-01'` kept; `'next week'` dropped.
- `non-object input` · `null`, `'x'`, `[]` → `{ filters: {}, dropped: [] }`.
- `output has no defaults` · `{ city: 'Tampere' }` → `filters` deep-equals `{ city: 'Tampere' }`.

## Done means
Inside `backend/`: `npm run build` and `npx vitest run` pass. No Gemini call, no DB, no migration in this slice.

## For frontend (memo)
No UI surface in this slice: no endpoint, no request/response, no SSE events. Retrieval is used inside the
chat (slice 03). The only UI-visible effect is in 03's citations: listing hits carry `listing_id` + `title` (link
`/listings/:id`), knowledge hits carry `title`, `heading`, `url` (show title + original URL).
