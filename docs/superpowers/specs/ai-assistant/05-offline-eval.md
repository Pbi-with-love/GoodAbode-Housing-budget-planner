# AI assistant, slice 05: offline retrieval eval (backend)

Date: 2026-11-25, updated 2026-11-26 for spec 07 (`Embedder` replaces `GeminiClient`; feature folders) ·
Side: backend only · Source of truth: `docs/ideas/ai-assistant.md` (## Eval), shared names:
`00-backend-inventory.md` (its `GeminiClient` name is overridden by 07). Depends on 01 (chunk tables, embeddings),
01b (places in listing text), 02 (`RetrievalService`, `RetrievalRepository`, `fuseRrf`, `mapListingFilters`) and 07
(`Embedder`, `fake-embedder.ts`), all merged on `integrate_backend`. Independent of chat (03/06/07 chat parts).

## Why
The hybrid search (02) was built from a design, not from measurements. Before the chat leans on it, we need to know
whether it finds the right listings and FAQ sections. We also need the evidence the idea doc asks for before anyone
proposes "a simpler variant": does RRF beat full-text alone or vector alone on our data? The eval is **offline only**:
it never gates or rewrites live answers, never writes to the DB and has no route (idea doc, ## Eval).

## Scope
- A reviewed fixture of ~30 golden retrieval questions: `backend/eval/retrieval-questions.json`.
- `npm run eval:retrieval`: runs every question through the real `RetrievalService.search` (fused) plus the
  full-text leg alone and the vector leg alone, sharing one embed call per question. It prints hit@k, recall@k and
  MRR@k for k = 8 and k = 20, read-only SQL coverage counts, and the misses per question.
- Pure logic in `backend/src/modules/assistant/retrieval/retrieval-eval.ts` and SQL in
  `backend/src/modules/assistant/retrieval/retrieval-eval.repository.ts` (next to the code they measure). Both are
  unit-tested with fakes, and the script stays thin like `scripts/embed.ts`.

## Out of scope (05b, a later spec; chat is merged, so it can start any time)
- Chat-model comparison on the Hostinger AI Router: `gpt-6-luna` (today's `HOSTINGER_CHAT_MODEL`) vs
  `claude-haiku-5.5`, both 12/60 credits per 1M tokens, so the comparison is on quality, tool use and latency, not
  price. Also prompt-injection cases, "no invented numbers" and "citations present" checks. 03's risks ask the eval to
  cover **"invented price" cases** (C12 unit-number grounding is heuristic) and to watch **the grounding drop rate**
  (sentences removed because the chat model rephrased a number, e.g. 0.73 km for 734 m). 04's risks add **quick-match
  parse cases** (soft wishes turned into hard filters). 05b owns all of these. Retrieval (this slice) does not
  depend on the chat model at all, only on the Gemini embedder.
- Pass/fail thresholds, CI gating, storing results (in the DB or in files), any HTTP route, LLM rerank (v2).
- Per-kind breakdown (listing / knowledge / mixed) in the report. Per-question misses are printed instead.

## Decisions
1. 05 = retrieval eval only; chat eval = 05b after 03 (human, 1a).
2. A TS script over the real service plus per-leg runs with one shared embed call, and read-only SQL coverage counts
   (human, 2a). A plain `.sql` metrics file was rejected because it can't embed the question.
3. It reads the shared Supabase DB, and every query runs inside `sql.begin('read only', …)`, so Postgres itself
   rejects any write. Only the human runs the real eval. Builders and CI run only the unit tests, with fakes (human, 3a).
4. Opus drafts the fixture from the seeded demo listing names and the FAQ titles/headings, the human reviews it, then
   it is committed. This is a data task, not a builder task (human, 4a).
5. The script never connects Redis (human, 5a). `RetrievalService`'s cache `get`/`set` then reject and are already
   caught (02 decision 10), so nothing is cached and each question costs one embed call.
6. `backend/package.json` gets `"eval:retrieval": "tsx scripts/eval-retrieval.ts"`. **APPROVED by the human
   (6)**. It is the only existing file this slice touches.
7. Pacing (human, after research R1): Gemini (embeddings only) free-tier limits are per account
   (aistudio.google.com/rate-limit), and no number is hard-coded. The script waits `--delay-ms=<n>` between questions (default **1000**, my call). On a 429 /
   `RESOURCE_EXHAUSTED` it prints a clear message (see T2).
8. Expected listings are matched **by name** (`ListingHit.title` = `h.name`), never by uuid: demo ids differ per DB,
   and `seed-demo-images` matches by name too. An expected name that is not a published listing is reported as
   **stale** and left out of the metrics. A question whose expected items are all stale is skipped and listed. My call.
9. Expected FAQ items are matched by `title` plus an optional `heading` (exact, case-sensitive, as `parseFaq` and
   `buildAppDocs` produce them). Chunk uuids are not stable. If `heading` is absent, any chunk with that title matches.
   An expected title/heading with no chunk in the DB is stale (same rule as 8). My call.
10. Metrics, per question and averaged over the scored questions:
    hit@k = 1 if any expected item is in the top k, else 0;
    recall@k = distinct expected items found in the top k / expected items (non-stale);
    MRR@k = 1 / (1-based rank of the first matching hit) if it is ≤ k, else 0.
    One hit matches at most one expected item; several chunks of one FAQ title count once. My call.
11. Three modes per question. **fused** = `service.search({ question, filters, sources, limit: 20 })`. **text** and
    **vector** = the repo legs for each source in `sources` (`CANDIDATES` = 50), merged with
    `fuseRrf(legs, sourceKey)`, which is the same merge `search` does. The key is `'listing:'+listing_id` or
    `'knowledge:'+chunk_id`. My call.
12. One embed per question: the script wraps the `Embedder` (`llm/embedder.ts`) in `recordingEmbedder`, which stores
    the first vector (or the error) the service's own `embed([q], 'RETRIEVAL_QUERY')` call produced. The vector leg
    reuses it, so the service's query normalization is not copied. If the embed failed or there is no key, the vector
    mode is "off" for that question and fused is text-only. The report counts and names those questions. The model
    name comes from `embedder.embedModel` (no separate parameter). My call.
13. No `GEMINI_API_KEY` / `GEMINI_EMBED_MODEL`: the script still runs, with an `Embedder` `{ embedModel: 'none',
    embed: () => Promise.reject(new Error('no Gemini key')) }`, and the header says "vector legs off". This costs no
    Gemini calls. My call.
14. Fixture filters go through the existing `mapListingFilters(filters, amenityKeys)`. Any dropped filter is a fixture
    error, and the script exits 1 before running any question. My call.
15. Exports: the script imports from `retrieval-eval.ts` and `retrieval-eval.repository.ts` directly, so `index.ts` is
    not touched. My call.

## Shapes
Fixture `backend/eval/retrieval-questions.json`:
```json
{
  "version": 1,
  "reviewed_by": "<human initials>, 2026-11-xx",
  "questions": [
    { "id": "l01", "question": "quiet studio near Tammela with a balcony", "sources": ["listing"],
      "filters": { "max_rent": 800 }, "expect": { "listings": ["Tammela Demo Studio"] } },
    { "id": "k01", "question": "how much deposit can a landlord ask?", "sources": ["knowledge"],
      "expect": { "knowledge": [{ "title": "Rental deposit", "heading": "How much" }] } },
    { "id": "m01", "question": "shared flat in Hervanta and how to split bills", "sources": ["listing", "knowledge"],
      "expect": { "listings": ["Hervanta Demo Shared Home"], "knowledge": [{ "title": "Shared apartments" }] } }
  ]
}
```
(The values above are illustrations; the real ones come from task 1.)

`retrieval/retrieval-eval.ts` (imports `Embedder` from `../llm/embedder.js`, `fuseRrf`/`RetrievalHit` from
`./retrieval.model.js`, `mapListingFilters` from `./listing-filters.js`):
```ts
export type ExpectedKnowledge = { title: string; heading?: string };
export type EvalQuestion = {
  id: string; question: string; sources: ('listing' | 'knowledge')[];
  filters?: Record<string, unknown>; expect: { listings?: string[]; knowledge?: ExpectedKnowledge[] };
};
export type Mode = 'fused' | 'text' | 'vector';
export type Score = { hit: number; recall: number; rr: number };
export type QuestionResult = {
  id: string; stale: string[]; skipped: boolean; vectorOff: boolean; rateLimited: boolean;
  scores: Record<Mode, Record<number, Score> | null>;   // vector null when off
  firstRank: Record<Mode, number | null>;               // rank of first match in the top 20, null = miss
};
export type EvalReport = {
  questions: QuestionResult[]; ks: number[];
  mean: Record<Mode, Record<number, Score & { n: number }>>;
  coverage: Coverage;
};
export function parseEvalFixture(raw: unknown): EvalQuestion[];
export function scoreRanking(hits: RetrievalHit[], expect: EvalQuestion['expect'], k: number): Score;
export function recordingEmbedder(inner: Embedder): Embedder & { last: { vec: number[] | null; error: unknown }; reset(): void };
export function readOnly<T>(sql: postgres.Sql, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T>;
export async function runRetrievalEval(deps: {
  service: Pick<RetrievalService, 'search'>;
  repo: Pick<RetrievalRepository, 'listingText' | 'listingVector' | 'knowledgeText' | 'knowledgeVector'>;
  embedder: ReturnType<typeof recordingEmbedder>;   // the same instance the service was built with
  known: { listingNames: Set<string>; knowledge: ExpectedKnowledge[] };   // from the DB, for stale detection
  coverage: Coverage; amenityKeys: readonly string[];
  delayMs: number; sleep?: (ms: number) => Promise<void>;
}, questions: EvalQuestion[], ks?: number[] /* [8, 20] */): Promise<EvalReport>;
export function formatReport(r: EvalReport): string;
```
`retrieval/retrieval-eval.repository.ts`:
```ts
export type Coverage = {
  published_listings: number; published_without_chunk: number; listing_chunks_other_model: number;
  knowledge_chunks: number; knowledge_chunks_other_model: number; knowledge_titles: { title: string; chunks: number }[];
};
export class EvalRepository {
  constructor(sql: postgres.Sql | postgres.TransactionSql);
  publishedListingNames(): Promise<string[]>;
  knowledgeKeys(): Promise<{ title: string; heading: string | null }[]>;   // DISTINCT title, heading
  coverage(model: string): Promise<Coverage>;
}
```

## Tasks

### 1 · main session (Opus) · draft the fixture, the human reviews (data task, like 01b task 1)
Files: `backend/eval/retrieval-questions.json` (new). Runs **before** test-writer.
About 30 questions: ~12 listing (some with `filters`; use only the nine `RetrievalFilters` fields and amenity keys
from `0004_amenity_catalogue.sql`), ~12 knowledge (titles and `##`/`###` headings copied exactly from
`backend/knowledge/*.md` and `assistant/embedding/app-docs.ts`), ~6 mixed. Listing names come from the seeded demo listings
(`scripts/demo-images.ts` `listing:` names, plus any other seed names Opus can read in the repo; never query the
shared DB to find them). Include paraphrases ("close to campus") and exact-word cases (a street name, "sauna"), since
those are the cases the hybrid exists for. No prompt-injection or invented-number cases (05b). The human reviews,
fills `reviewed_by`, then it is committed as `chore(assistant): add retrieval eval questions`.

### 2 · backend · eval logic
Files: `backend/src/modules/assistant/retrieval/retrieval-eval.ts` (new).
- `recordingEmbedder(inner)`: `embedModel` = `inner.embedModel`; `embed(texts, task)` calls `inner.embed` once, sets
  `last = { vec: result[0], error: null }` and returns the result unchanged; on a rejection sets
  `last = { vec: null, error }` and rethrows. `reset()` sets `last = { vec: null, error: null }`.
- `parseEvalFixture`: Zod. `version` must be 1. `id` must be non-empty and unique. `question` is trimmed, 1–500
  chars. `sources` is a non-empty subset of `listing | knowledge`, no duplicates. `expect` has at least one item; it
  may hold `listings` only if `sources` has `listing`, and `knowledge` only if `sources` has `knowledge`. Any error
  throws with the question id in the message.
- `runRetrievalEval`, per question, in fixture order:
  1. map `filters` with `mapListingFilters` (decision 14; any drop throws before the first question);
  2. stale items (decisions 8–9), and skip the question if nothing non-stale is left;
  3. `embedder.reset()`, then fused = `service.search({ question, filters, sources, limit: 20 })`;
  4. text = `fuseRrf` over `listingText(q, filters, 50)` and/or `knowledgeText(q, 50)` for the question's sources
     (q = `question.trim()`);
  5. if `embedder.last.vec` is set, run vector = `fuseRrf` over `listingVector(vec, embedder.embedModel, filters, 50)`
     and/or `knowledgeVector(vec, embedder.embedModel, 50)`. Otherwise the vector mode is off; `rateLimited` = the
     error text matches `/429|RESOURCE_EXHAUSTED/`;
  6. score each mode with `scoreRanking` at each k;
  7. `await sleep(delayMs)` between questions (not after the last one).
  Means are averaged over non-skipped questions; vector means only over questions where the vector mode ran (`n` says how many).
- `formatReport`: the header shows the embedding model, questions scored, skipped and vector-off counts. Then a table
  of rows `fused|text|vector`, columns `hit@8 recall@8 MRR@8 hit@20 recall@20 MRR@20 n`, 3 decimals; then the
  coverage counts; then one line per question that misses in fused at k = 8 (`id`, fused/text/vector first rank or
  `miss`); then the stale items. If any question is rate-limited, add the line
  `Gemini rate limit (429) on: <ids>. Vector results for these are missing; rerun with a larger --delay-ms or check aistudio.google.com/rate-limit.`
- `readOnly(sql, fn)` = `sql.begin('read only', fn)`.
Tests (`backend/tests/unit/assistant/retrieval-eval.test.ts`; fakes only, use `fakeEmbedder` from
`tests/unit/assistant/fake-embedder.ts` (its `failOnCall` makes the n-th embed reject), a fake service/repo returning
given hits, and `sleep` as `vi.fn()`. The fake service calls `embedder.embed([question], 'RETRIEVAL_QUERY')` once per
`search`, like the real one):
- `recordingEmbedder records the vector and the error` · inner `fakeEmbedder('m1')` → `embedModel 'm1'`; after one
  embed `last.vec` equals the returned `[0]` and `last.error` null; with `failOnCall 1` the call rejects, `last.vec`
  null and `last.error` set; `reset()` clears both.
- `parseEvalFixture accepts the committed fixture` · read `backend/eval/retrieval-questions.json` → ≥ 25 questions, ids unique.
- `parseEvalFixture rejects duplicate ids` · two questions with id `a` → throws, message contains `a`.
- `parseEvalFixture rejects empty expect` · `expect: {}` → throws.
- `parseEvalFixture rejects knowledge expect without the knowledge source` · `sources:['listing']`,
  `expect.knowledge` set → throws.
- `parseEvalFixture rejects a blank or 501-char question` → throws.
- `scoreRanking hit, recall and reciprocal rank` · hits titles `[X, A, Y, B]` (listing), expect listings `[A, B, C]`,
  k 8 → `{ hit: 1, recall: 2/3, rr: 1/2 }`; k 1 → `{ hit: 0, recall: 0, rr: 0 }`.
- `scoreRanking counts one FAQ title once` · three knowledge hits with title `T` (different headings), expect
  `[{ title: 'T' }]` → recall 1, rr 1.
- `scoreRanking matches heading when given` · hits `T/H1` at rank 1 and `T/H2` at rank 3, expect `[{ title:'T', heading:'H2' }]` → rr 1/3.
- `scoreRanking does not match a listing name against a FAQ title` · a knowledge hit titled `A`, expect listings `[A]` → hit 0.
- `stale names are excluded and reported` · expect `[A, Z]`, known listing names `{A}` → stale `['Z']`, recall
  computed over `[A]` only.
- `all-stale question is skipped` · expect `[Z]` only → `skipped: true`, not in the means.
- `one embed call per question shared with the vector leg` · 2 questions, `recordingEmbedder(fakeEmbedder('m1'))` →
  inner `calls.length` 2; `listingVector` got the same vector the service embedded and the model `'m1'`.
- `vector mode off when embedding fails` · inner `failOnCall 1` → `vectorOff: true`, `scores.vector` null, vector
  repo methods not called, fused and text still scored.
- `429 is flagged and printed` · inner is an inline `Embedder` whose `embed` rejects with
  `Error('429 RESOURCE_EXHAUSTED')` → `rateLimited: true`; `formatReport` output contains
  `Gemini rate limit (429) on: <id>` and `--delay-ms`.
- `respects sources` · `sources: ['knowledge']` → no listing repo call; service called with `sources: ['knowledge']`, `limit: 20`.
- `fixture filters go through mapListingFilters` · filters `{ max_rent: "700" }` → `listingText` and `service.search`
  got `{ max_rent: 700 }`; filters `{ amenities: ['pool'] }` with keys `['sauna']` → rejects before any service call.
- `sleeps between questions only` · 3 questions, `delayMs` 1000 → `sleep` called 2 times with 1000.
- `text and vector rankings merge sources like search` · listing text leg `[h1]`, knowledge text leg `[k1]` → text
  ranking has both, order by `fuseRrf` (equal score, key asc).
- `means average scored questions; vector n counts only vector runs` · 2 scored, 1 vector-off → `mean.fused[8].n` 2, `mean.vector[8].n` 1.
- `formatReport prints the table and misses` · a report with one fused miss at k 8 → output contains `hit@8`,
  `MRR@20`, `fused`, `text`, `vector`, and that question id with `miss`.
- `readOnly opens a read-only transaction` · fake `sql.begin` → called with `'read only'` and the callback; returns the callback result.

### 3 · backend · read-only SQL (stale detection + coverage)
Files: `backend/src/modules/assistant/retrieval/retrieval-eval.repository.ts` (new). SELECT only.
`publishedListingNames`: `SELECT name FROM housing_options WHERE status = 'published'`. `knowledgeKeys`:
`SELECT DISTINCT title, heading FROM assistant_knowledge_chunks`. `coverage(model)`: published listing count;
published listings with no row in `assistant_listing_chunks`; listing chunks with `model <> $model`; knowledge chunk
count; knowledge chunks with `model <> $model`; chunks per title (`GROUP BY title ORDER BY title`). Counts are `::int`.
Tests (`backend/tests/unit/assistant/retrieval-eval.repository.test.ts`, fake tagged-template `sql` recording text +
values like `retrieval.repository.test.ts`):
- `never writes` · call all three methods → no recorded SQL text matches `/\b(insert|update|delete|alter|drop|create|truncate)\b/i`.
- `published names only` · `publishedListingNames` → text contains `status = 'published'`; returns the `name` column as strings.
- `coverage binds the model as a parameter` · `coverage('m1')` → values contain `'m1'`, text never contains `m1`.
- `coverage maps counts` · fake returns rows for each query → `Coverage` with those numbers and `knowledge_titles` `[{ title, chunks }]`.

### 4 · backend · script and npm script
Files: `backend/scripts/eval-retrieval.ts` (new); `backend/package.json` (**existing file, approved by the human**:
add exactly one line under `scripts`: `"eval:retrieval": "tsx scripts/eval-retrieval.ts"`, nothing else changes).
The script, modelled on `scripts/embed.ts`: `import 'dotenv/config'`. Read `--delay-ms=<n>` (a non-negative integer,
else exit 1 with a message; default 1000) and `--fixture=<path>` (default `eval/retrieval-questions.json`, relative to
`backend/`). Load and parse the fixture **before** opening the DB. Build the embedder with the exported
`createGoogleGemini({ apiKey: config.geminiApiKey, embedModel: config.geminiEmbedModel, batchSize:
config.embedBatchSize })` when both keys are set, else the no-key embedder (decision 13), and wrap it in
`recordingEmbedder`. No chat model and no `HOSTINGER_*` key is needed. Then, inside `readOnly(sql, async (tx) => …)`:
build `RetrievalRepository(tx)`, `RetrievalService(repo, embedder, embedder.embedModel)`, `EvalRepository(tx)` and
amenity keys from `new AmenitiesService(new AmenitiesRepository(tx)).list()`, run `runRetrievalEval`, and print
`formatReport`. Imports come from `src/modules/assistant/index.js` (`createGoogleGemini`, `RetrievalService`,
`RetrievalRepository`) and directly from the two new `retrieval/retrieval-eval*.ts` files. Always end with `await sql.end()`. **Never import or connect `redisClient`'s `connectRedis`.** The
exit code is 0 after a report and 1 on a fixture or DB error.
Tests: none for the thin script (same as `embed.ts`); its parts are covered by tasks 2–3.
Manual check (human only, not builders): `cd backend && npm run eval:retrieval` prints the report. Running it twice
gives the same numbers, and the DB row counts before and after are unchanged.

## Done means
Inside `backend/`: `npm run build` and `npx vitest run` pass. No test calls a model API, Redis or a DB. No migration
and no route. Existing files touched: only `backend/package.json` (one line, approved). The assistant `index.ts` and
the chat code are untouched.

## Risks
- The shared DB changes under the fixture: listings renamed or unpublished show up as stale, never as a silent
  "miss". The human updates the fixture when the stale list grows.
- Gemini free-tier quota (embeddings only): ~30 embed calls per run (none without a key). No Hostinger credits are spent. A run on an exhausted quota reports vector-off and
  rate-limited questions instead of misleading numbers.
- ~30 hand-picked questions are a small sample: treat differences under ~0.05 between modes as noise.

## For frontend (memo)
No UI surface: no endpoint, no request/response, no SSE events. Offline developer tool only.
