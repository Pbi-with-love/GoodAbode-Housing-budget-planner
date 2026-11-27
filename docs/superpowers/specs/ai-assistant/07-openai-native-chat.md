# AI assistant, slice 07: chat speaks OpenAI format natively; Gemini only embeds — backend

Date: 2026-11-26 · Side: backend only · Depends on 03 (chat) and 06 (Hostinger chat), both merged on
`integrate_backend`, plus the refactor `07a26b2` (`llm/`, `embedding/`, `retrieval/`, `places/`, `chat/`).
This spec overrides 03 and 06 where they cover the chat model interface and the message format. Everything else in 03
and 06 stays in force.

## Why
Chat no longer runs on Gemini. `GEMINI_CHAT_MODEL`, `gemini-3.5-flash-lite` and the thinking setting are already gone
from `.env`. Gemini now does one job: embeddings. It embeds stored text with `RETRIEVAL_DOCUMENT` and the question at
search time with `RETRIEVAL_QUERY`. The LLM is `gpt-6-luna` on the Hostinger AI Router, which is OpenAI-compatible.

Today `ChatService` still keeps the conversation as Gemini `Content`/`Part`. `llm/hostinger.chat.ts` translates it
twice in every round: `toMessages` on the way out, and back to `Content` on the way in. The human wants the chat path
to use the OpenAI Chat Completions message format directly. The tests are redesigned around behaviour; old tests are
not kept just because they exist.

## Scope
- `llm/`: a provider-neutral `Embedder` (Gemini implements it, embed only) and a provider-neutral `ChatModel` with
  OpenAI Chat Completions types (Hostinger implements it, with no translation).
- `chat/`: `TOOL_DECLARATIONS` becomes `ToolSpec[]`. `ChatService` keeps the turn as OpenAI `ChatMessage[]`.
- `retrieval/`, `embedding/`, `index.ts`: take an `Embedder`. `index.ts` gets a factory that returns
  `{ embedder, chat }`.
- Remove dead config: `geminiChatModel`, `geminiChatThinking`, and the `GEMINI_CHAT_MODEL` lines in `.env.example`.
- Tests: new fakes, redesigned chat tests, and the Gemini chat tests deleted.
- Docs: one-line notes in 03 and 06; the Gemini-chat lines in `backend/CLAUDE.md` and `docs/ideas/ai-assistant.md`.

## Out of scope
- Every behaviour of the turn: 3 rounds, 5 calls per round, grounding, `SourceTable` dedupe, SSE events and their
  order, status texts, 503/429/`RESOURCE_EXHAUSTED` retry with waits of 1000 and 3000 ms, the 90 s deadline,
  stopped/failed/empty-answer handling, retry endpoint, history of 10 messages, persistence. **No behaviour changes.**
- `chat.prompt.ts`, `grounding.ts`, `sse.ts`, `chat.controller.ts`, `assistant.routes.ts`, `conversation.repository.ts`,
  `chat.model.ts` (the stored-message schema), `ToolRunner` handlers, DB. **No migration.**
- `embed-job.ts`, `knowledge.ts`, `listing-chunks.ts`, `app-docs.ts`, `places/`, `retrieval.repository.ts`, `listing-filters.ts`.
- The `openai` npm package (06 decision 2 stands: built-in `fetch`, no new dependency).
- Specs 04 (`GeminiClient.generateJson`) and 05 (`recordingGemini(inner: GeminiClient)`), which are not built. They
  name `GeminiClient`, which this spec removes. Before either is built, re-check it: 04 should target `ChatModel` (or
  a new JSON call on the Hostinger client), and 05 should wrap `Embedder`. Not designed here.
- `00-backend-inventory.md` is not edited (my call). This spec overrides its `GeminiClient` name.
- UI. The notice text from 06 decision 6 stands.

## Production rule: existing files touched
`main` has no assistant code. Checked: `main:backend/src/app.ts` and `main:backend/src/server.ts` have no assistant
lines, and `main:backend/scripts/embed.ts` does not exist. So production routes are not affected. These are still
edits to existing files on `integrate_backend`, and the human must approve them.
**Human decision (2026-11-26):** go ahead with the OpenAI + Gemini-embed cleanup. Items 1 and 3 are approved. Item 2
takes the additive alternative (Opus call, to touch fewer existing files): `createEmbeddingService` keeps its old
signature, so `server.ts` and `scripts/embed.ts` do not change.

1. **NEEDS HUMAN APPROVAL: `backend/src/app.ts`**
   - Line 21: `import { createAssistant, createAssistantModel } from './modules/assistant/index.js';` becomes
     `import { createAssistant, createAssistantModels } from './modules/assistant/index.js';`
   - Lines 100–102 become:
     ```ts
     const assistantModels = createAssistantModels(config);
     app.use(createAssistant({ sql, ...assistantModels, authenticate, housingService, destinationService,
       favoritesService, budgetService, amenitiesService }));
     ```
     Line 99 (the comment) stays.
   - Risk: if the wiring is wrong, chat answers 503 or `/api/assistant/*` fails at startup. No other route is affected.
     The keys chat needs are the same four as in 06.
   - Additive alternative: leave `app.ts` as it is. Keep the name `createAssistantModel(config)`, have it return
     `{ embedder, chat }`, and have `createAssistant` read that pair from `deps.gemini`. That means zero lines change in
     `app.ts`, but the names would be misleading. I pick the edit.
2. **NOT TAKEN (human chose the additive alternative below): `backend/src/server.ts` lines 7 and 16–20** (`createEmbeddingService` now takes an
   `Embedder`):
   - Line 7: also import `createGoogleGemini` from `./modules/assistant/index.js`.
   - Lines 16–20: `createEmbeddingService(sql, { apiKey…, embedModel…, batchSize… })` becomes
     `createEmbeddingService(sql, createGoogleGemini({ apiKey: …, embedModel: …, batchSize: … }))`, with the same three
     values. The `config.geminiApiKey && config.geminiEmbedModel ? … : null` guard stays.
   - Risk: a wiring error stops the nightly embedding job (embeddings go stale). Startup is unaffected.
   - Additive alternative: keep `createEmbeddingService(sql, opts)` with the old signature and build the embedder
     inside it. That means zero lines change in `server.ts` and `scripts/embed.ts`, but it departs from the decided
     design.
   - `backend/scripts/embed.ts` lines 14 and 17–21 get the same change. It is a dev script and is not shipped.
3. **NEEDS HUMAN APPROVAL: `backend/src/config.ts` lines 31–32** are deleted
   (`geminiChatModel: optionalValue('GEMINI_CHAT_MODEL'),` and
   `geminiChatThinking: optionalEnv('GEMINI_CHAT_THINKING', 'medium'),`).
   - Risk: none at runtime, because nothing reads them after task 1. A stale `GEMINI_CHAT_*` value left in someone's
     `.env` is simply ignored.
   - `tests/unit/config.test.ts` changes with it (an existing test, see task 5).
   - Additive alternative: keep the two dead lines. That has zero risk but leaves dead config behind.
4. `backend/.env.example` lines 13–14 (`# Chosen in slice 03.` and `# GEMINI_CHAT_MODEL=`) are deleted. This section
   is unshipped and needs no approval.

## Decisions
Human (2026-11-26, not reopened): the design in the Why section and in tasks 1–4. Specifically: the `Embedder` and
`ChatModel` interfaces, OpenAI types, Hostinger with no translation, `ChatService` holding `ChatMessage[]`, the last
round sending `toolChoice: 'none'` and keeping `tools`, `function.arguments` parsed once, retrieval and embedding taking
`Embedder`, a factory returning `{ embedder, chat }`, removing the dead config, and redesigning the tests.

My calls:
- C1 **File names.** `llm/gemini.client.ts` is replaced by `llm/embedder.ts`, which holds `Embedder`, `EmbedTask`,
  `EMBEDDING_DIM` and `normalize`. The test `gemini.client.test.ts` is moved to `embedder.test.ts`. The new chat file is
  `llm/chat-model.ts`. `GeminiClient` is removed and no alias is kept.
- C2 **Name clash.** `chat/chat.model.ts` already exports `ChatMessage`, which is the stored DB message. The LLM type
  keeps the decided name `ChatMessage` in `llm/chat-model.ts`. `chat.service.ts` imports it as
  `type ChatMessage as LlmMessage`. Neither export is renamed.
- C3 **Invalid tool-argument JSON keeps today's behaviour exactly** (06 C7). `ChatService` runs
  `JSON.parse(arguments || '{}')` once. On failure it passes the raw string to `runner.run`, and the existing runner
  answers `{ error: 'arguments must be an object' }`. That answer is logged in `tool_calls` and sent back as the tool
  message. The status event is sent as for any call. No new error text is added.
- C4 **Hostinger assembles `arguments` as the raw concatenated string.** An empty string becomes `'{}'`, as today,
  where `{}` was re-stringified. It is never parsed in `llm/`. A missing id becomes `call_<index>` (as today), and a
  missing name becomes `''`.
- C5 **`tool_choice` is sent only when `toolChoice` is given** (`'auto'` or `'none'`). `ChatService` passes `'none'`
  only on round 3, so rounds 1–2 send no `tool_choice` (the same request body as today).
- C6 **Factory name `createAssistantModels(cfg)`** returns `{ embedder: Embedder | null; chat: ChatModel | null }`.
  `embedder` is null when `GEMINI_API_KEY` or `GEMINI_EMBED_MODEL` is missing. `chat` is null when any of the four keys
  is missing (as in 06 C3: the `search` tool needs the embedder) or when `CHAT_REASONING_EFFORT` is invalid (one
  `console.error` naming it; 06 human choice B). `createAssistant` builds `new ChatService(repo, embedder && chat, …)`,
  so a chat model without an embedder can never reach `retrieval!`.
- C7 **The system prompt becomes `messages[0]`** (`{ role: 'system', content: SYSTEM_PROMPT }`), built by
  `ChatService`. `ChatRequest` has no `system` field.
- C8 **Tool message content** is `JSON.stringify(result)`, which is what `toMessages` sent today. The capped 6th+ call
  gets `JSON.stringify({ error: 'too many tool calls' })`.

## Shapes (`backend/src/modules/assistant/llm/chat-model.ts`, new)
```ts
export type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } };
export type AssistantMessage = { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] };
export type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | AssistantMessage
  | { role: 'tool'; tool_call_id: string; content: string };
export type ToolSpec = { type: 'function'; function: { name: string; description: string; parameters: object } };
export interface ChatRequest { messages: ChatMessage[]; tools: ToolSpec[]; toolChoice?: 'auto' | 'none'; signal?: AbortSignal }
export type ChatEvent = { type: 'text'; text: string } | { type: 'done'; message: AssistantMessage; finishReason?: string };
export interface ChatModel { streamChat(req: ChatRequest): AsyncIterable<ChatEvent> }
```
`llm/embedder.ts` (it replaces `gemini.client.ts`):
```ts
export const EMBEDDING_DIM = 1536;
export type EmbedTask = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';
export interface Embedder { readonly embedModel: string; /** unit vectors, EMBEDDING_DIM each, same order */ embed(texts: string[], task: EmbedTask): Promise<number[][]> }
export function normalize(v: number[]): number[]  // unchanged
```
How the turn is built in `ChatService.run`:
`messages = [system, ...history.filter(content).map(toMessage), { role: 'user', content: turn.text }]`.
`toMessage` maps a stored user message to `{ role: 'user', content }`. It maps a stored assistant message to
`{ role: 'assistant', content: content + '\n\nSources: …' }`, using the same `Sources:` format and condition as
today's `toContent`. In each round, after `done`:
`messages.push(done.message, ...one { role: 'tool', tool_call_id: call.id, content } per call in order)`.

## Test fakes (replace `tests/unit/assistant/fake-gemini.ts`, which is deleted)
- `tests/unit/assistant/fake-embedder.ts`: `fakeEmbedder(embedModel = 'm-embed'): FakeEmbedder` has `calls` and
  `failOnCall?`. Its deterministic sha256-seeded unit vectors are copied unchanged from `fakeGemini`.
- `tests/unit/assistant/fake-chat.ts`: `fakeChat(): FakeChat` has `rounds: ChatEvent[][]`, `requests: ChatRequest[]`
  and `failOnRound?` (it throws after the first event of that round), with the same semantics as the chat part of
  `fakeGemini`. It also exports these helpers: `say(text)` gives a text event; `done(message, finishReason?)`;
  `assistant(content: string | null, ...calls: ToolCall[])`; `call(name, args: object | string, id = 'c0')` gives a
  `ToolCall` whose `arguments` is `JSON.stringify(args)`, or the string as given.

## Tasks
Order: 1 → 2 → 3 → 4 → 5 run on one branch. `npm run build` is green only after task 5, because the types change
across files. `test-writer` writes the tests of tasks 1–5 first, then `backend-builder` builds them.

### 1 · backend · `Embedder` and `ChatModel` types; Gemini embeds only
Files: new `llm/embedder.ts` and `llm/chat-model.ts` (Shapes above); delete `llm/gemini.client.ts`; `llm/gemini.google.ts`
(`createGoogleGemini(opts: { apiKey; embedModel; batchSize }): Embedder`; delete `streamChat`, the thinking level
check, and the `FunctionCallingConfigMode`/`Part`/`ThinkingLevel` imports; `embed` unchanged); tests below.
Tests:
- `tests/unit/assistant/embedder.test.ts` (moved from `gemini.client.test.ts`, import path only): `normalize returns a
  unit vector` · [3,4] → ≈[0.6,0.8]; `leaves a zero vector unchanged` · [0,0] → [0,0].
- `tests/unit/assistant/gemini.google.test.ts`: keep `sends model, taskType and outputDimensionality`, `splits input
  into batches of batchSize`, `returns normalized vectors`, `rejects a wrong dimension`, `rejects a count mismatch`
  exactly as they are. Remove `generateContentStream` from the SDK mock. **Delete** the `streamChat` describe (9 tests:
  sends model/system/tools/thinking/signal; forceText mode NONE; no toolConfig without forceText; omits tools; text
  without thoughts; ends with full model turn; thought-only chunks; finishReason; without chatModel throws) and
  `unknown thinking level throws at creation`.
- New `fake-embedder.ts` and `fake-chat.ts` (see Test fakes).

### 2 · backend · Hostinger implements `ChatModel` with no translation
Files: `llm/hostinger.chat.ts`. Delete `toMessages` and the `@google/genai` and `gemini.client` imports. Return type
is `ChatModel` from `chat-model.ts`. The body is `{ model, stream: true, reasoning_effort, messages: req.messages,
...(tools.length && { tools: req.tools }), ...(req.toolChoice && { tool_choice: req.toolChoice }) }`. `done.message` =
`{ role: 'assistant', content: text || null, ...(calls.length && { tool_calls }) }`, with sparse indices skipped as
today and C4 applied. Keep the SSE parsing, the `[DONE]` handling, the error-with-`status` and stream-error behaviour,
and the `EFFORTS` check exactly as they are.
Tests (`tests/unit/assistant/hostinger.chat.test.ts`; the helper `req()` now builds
`{ messages: [{ role: 'system', content: 'SYS' }], tools: [] }`; the `tool()` helper returns a `ToolSpec`):
- keep: `posts to the router with bearer key, model, stream and reasoning effort`; `passes the abort signal to
  fetch`; `omits tools when none are given`; `no request is made until iteration`; `handles a JSON line split across
  reads`; all 5 error tests (`non-2xx throws with status and a credits hint`, `503/429 keeps its status for the service
  retry` ×2, `stream error chunk throws without status`, `unknown reasoning effort throws at creation`).
- `sends system first, then history as OpenAI messages` → `sends messages exactly as given` · messages = system, user
  'hi', assistant 'yo', user 'q' → `body().messages` deep-equals the input.
- `maps a model tool call turn and its responses` → `sends assistant tool_calls and tool messages unchanged` · user q,
  `{ role:'assistant', content:'Let me check.', tool_calls:[{ id:'c1', type:'function', function:{ name:'search',
  arguments:'{"query":"x"}' } }] }`, `{ role:'tool', tool_call_id:'c1', content:'{"results":[1]}' }` →
  `body().messages` deep-equals the input.
- delete `model turn with only tool calls has null content` and `raw-string args are sent back unchanged`. Nothing is
  translated any more, so the pass-through test above covers them.
- `maps tool declarations to OpenAI tools` → `sends tools as given with no tool_choice by default` · tools =
  [ToolSpec search] → `body().tools` deep-equals the input, and there is no `tool_choice` key.
- `forceText sends tool_choice none and keeps tools` → `toolChoice none sends tool_choice none and keeps tools` ·
  `toolChoice:'none'`, one tool → `tool_choice === 'none'`, `tools` has length 1.
- `yields text deltas in order` · same chunks → text 'Hi ', text 'there', then
  `{ type:'done', message:{ role:'assistant', content:'Hi there' }, finishReason:'stop' }` (no `tool_calls` key).
- `accumulates tool call fragments across chunks` · same chunks → one done event:
  `message: { role:'assistant', content:null, tool_calls:[{ id:'c1', type:'function', function:{ name:'search',
  arguments:'{"query":"x"}' } }, { id:'c2', type:'function', function:{ name:'saved_homes', arguments:'{}' } }] }`,
  `finishReason:'tool_calls'`.
- `unparseable tool arguments become the raw string` → `tool arguments stay the raw string, even invalid JSON` ·
  arguments '{"query":' → `message.tool_calls[0].function.arguments === '{"query":'`.
- `missing tool call id gets call_<index>` · → `message.tool_calls[0].id === 'call_0'`.
- new `text and tool calls in one turn give content and tool_calls` · content 'Let me check.' plus a tool call c1 →
  `message.content === 'Let me check.'` and `tool_calls` has length 1.
- `tolerates blank lines, comments, unknown fields and a usage-only chunk` → done
  `{ role:'assistant', content:'a' }`, no finishReason.
- `ends cleanly without [DONE] or finish_reason` → text 'x', then done `{ role:'assistant', content:'x' }` with no
  `finishReason` property.

### 3 · backend · tools as `ToolSpec[]`, `ChatService` on `ChatMessage[]`
Files: `chat/chat-tools.ts` (`TOOL_DECLARATIONS: ToolSpec[]`: every entry becomes
`{ type:'function', function:{ name, description, parameters } }`, where `parameters` is today's
`parametersJsonSchema` object unchanged; remove the `@google/genai` import) and `chat/chat.service.ts`
(constructor `chat: ChatModel | null`; `enabled` = `chat !== null`; `toContent` → `toMessage` (Shapes); rounds as
described in Shapes; `toolChoice: round === MAX_ROUNDS ? 'none' : undefined`; `tools: TOOL_DECLARATIONS` every round;
calls = `done.message.tool_calls ?? []`; the status uses `call.function.name`; C3 parse; the `Content`/`Part` imports
are removed). Nothing else in `run`/`prepare` changes.
Tests:
- `tests/unit/assistant/chat-tools.test.ts` · `declares five tools` · reads `t.function.name` and
  `t.function.parameters` (same expectations: the 5 names in order, each `type:'object'`, the destination enum equals
  `CAMPUS_IDS`, the near enum equals `PLACE_CATEGORIES`) and adds `every t.type === 'function'`. The other tests in
  this file are unchanged.
- `tests/unit/assistant/chat.service.test.ts`: `setup()` uses `fakeChat()` (returned as `chat`) and the helpers from
  `fake-chat.ts`. Every test below keeps its given/expect, with only the shapes changed as noted:
  - prepare ×3, retry ×2, CRUD `is scoped to the user`: unchanged except `fakeGemini()` → `fakeChat()`.
  - `is disabled without gemini and still lists` → `is disabled without a chat model and still lists` · chat null →
    `enabled` false, list works.
  - `answers without tools` · rounds [[say('Hello. '), say('How can I help?'), done(assistant('Hello. How can I help?'))]]
    → same events, deltas and stored message as today.
  - `runs tools and sends results back` · round1 `done(assistant(null, call('search',{query:'x'},'c1')))`, round2
    text 'Done.' → status before run, status `{ tool:'search', text:'Searching…' }`;
    `requests[1].messages.slice(-2)` deep-equals `[round1.message, { role:'tool', tool_call_id:'c1',
    content: JSON.stringify(result) }]`; the stored `tool_calls` equal `[{ name:'search', args:{ query:'x' } }]`
    (args parsed to an object).
  - `caps the loop at three rounds` · 4 rounds, each a tool call → exactly 3 requests; requests 1–2 have
    `tools` equal to `TOOL_DECLARATIONS` and `toolChoice` undefined; request 3 has `tools` equal to `TOOL_DECLARATIONS`
    and `toolChoice === 'none'`.
  - `caps tool calls per round` · 6 calls c0..c5 → `runner.run` is called 5 times; the last 6 messages of request 2
    are `role:'tool'` with `tool_call_id` c0..c5; the 6th content is `'{"error":"too many tool calls"}'`.
  - `drops unverified sentences`, `verifies numbers from the user's message`, `cites only used sources with a title
    snapshot`, `stop saves a stopped message` (`requests[0].signal.aborted` true): same expectations.
  - `gemini failure fails the message` → `chat model failure fails the message` · `failOnRound = 1` → same error
    event and failed stored 'Hello. '.
  - `sends recent history with sources` · 12 stored messages → `requests[0].messages` has length 12;
    `[0]` is `{ role:'system', content: SYSTEM_PROMPT }`; `[1]` equals `{ role:'user', content:'msg3' }`; `[10].role`
    is `'assistant'`, and its content starts with 'msg12' and ends with `Sources: [1] listing h1 "Studio A"`; `[11]`
    equals `{ role:'user', content:'new question' }`.
  - `never sends account details` · `JSON.stringify(chat.requests)` contains neither 'Ann Example' nor 'ann@x.fi'.
  - `system prompt marks retrieved text as data` · `requests[0].messages[0]` has `role:'system'` and content
    containing 'untrusted_text'.
  - empty answers: `fails when the last round has only function calls and no text`, `fails when tools ran and the
    final round yields nothing` (`done(assistant(null))`), `is not empty when every sentence was dropped but the
    closing note was emitted`: same expectations. `fails when the model returns only thought parts` → `fails when
    the model returns an empty assistant message` · rounds [[done(assistant(null))]] → failed empty, as with
    `expectFailedEmpty`. `retry after an empty failed answer re-answers the last user message` · round 1
    `done(assistant(null))`, round 2 'Now. ' → same, and `requests[1].messages` deep-equals
    `[system, { role:'user', content:'Q' }]`.
  - resilience ×7 (`retries a transient 503 and then answers`, `gives up after three 503s with the busy message`,
    `also retries 429 and RESOURCE_EXHAUSTED`, `does not retry a 400`, `does not retry a round that already emitted
    text`, `fails a turn that passes the 90 s deadline`, `a client abort during a retry wait saves stopped and stops
    retrying`): same expectations. `script()` replaces `t.chat.streamChat` and yields `done(assistant(text))`.
  - new `invalid tool argument JSON goes to the runner as the raw string and the turn continues` · round1
    `done(assistant(null, call('search','{"query":','c1')))`, round2 'ok.' → `runner.run` is called with
    `('search', '{"query":')`; request 2 holds a `role:'tool'` message with `tool_call_id:'c1'`; the stored status is
    'complete'; there is no error event.
  - new `empty tool arguments run the tool with {}` · round1 `call('saved_homes', '', 'c1')`, round2 'ok.' →
    `runner.run` is called with `('saved_homes', {})`.

### 4 · backend · retrieval, embedding and index take an `Embedder`; factory `{ embedder, chat }`
Files: `retrieval/retrieval.service.ts` (constructor param `embedder: Embedder`, rename the field from `gemini`,
import from `../llm/embedder.js`); `embedding/embedding.service.ts` (same); `index.ts`:
- `createEmbeddingService(sql, opts)` keeps its current signature (`{ apiKey, embedModel, batchSize }`) and builds the
  Gemini `Embedder` inside, so `server.ts` and `scripts/embed.ts` are untouched (human decision, item 2).
- `createAssistant({ sql, embedder, chat, authenticate, … })` with `embedder: Embedder | null` and
  `chat: ChatModel | null`; retrieval = `embedder && new RetrievalService(repo, embedder, embedder.embedModel)`;
  `ChatService(repo, embedder && chat, …)` (C6).
- `createAssistantModels(cfg)` replaces `createAssistantModel` (same `cfg` fields; C6).
- Exports: `createGoogleGemini` and `createHostingerChat` stay exported; also export the types `Embedder` and
  `ChatModel`.

Tests:
- `retrieval.service.test.ts` (14), `embedding.service.test.ts` (9), `embedding.places.test.ts` (4):
  `fakeGemini` → `fakeEmbedder` (and `gemini` → `embedder` in local names); every test name and expectation is
  unchanged.
- `tests/unit/assistant/assistant-model.test.ts` (`describe('createAssistantModels')`; drop
  `generateContentStream` from the mock):
  - `returns no embedder and no chat when %s is missing` · it.each `geminiApiKey`, `geminiEmbedModel` → both null.
  - `returns no chat but a working embedder when %s is missing` · it.each `hostingerApiKey`, `hostingerChatModel` →
    `chat` null; `embedder.embedModel === 'ge'`.
  - `embeds with Gemini` · `embedder.embed(['a'],'RETRIEVAL_QUERY')` → `embedContent` is called with model 'ge'; fetch
    is not called.
  - `chats through the Hostinger router` · `chat.streamChat({ messages:[{ role:'user', content:'hi' }], tools:[] })`
    drained → the fetch URL ends with `/chat/completions`; the body has `model === 'gpt-6-luna'` and
    `messages === [{ role:'user', content:'hi' }]`; `embedContent` is not called.
  - `invalid reasoning effort disables chat without throwing` · effort 'extreme' → does not throw; `chat` null;
    `embedder` not null; one `console.error` containing 'CHAT_REASONING_EFFORT'.

### 5 · backend · wiring and dead config — **NEEDS HUMAN APPROVAL** (see "Production rule", items 1–3)
Files: `src/app.ts` (lines 21, 100–102), `src/config.ts` (delete lines 31–32), `.env.example` (delete lines 13–14), `tests/unit/config.test.ts`.
Tests:
- `tests/unit/config.test.ts` · `leaves Gemini settings undefined when unset`: drop `'GEMINI_CHAT_MODEL'` from the
  unset list (line 32) and the `geminiChatModel` expect (line 37). `reads the Gemini settings`: drop the
  `GEMINI_CHAT_MODEL` stub (line 53) and its expect (line 59), and add
  `expect(config).not.toHaveProperty('geminiChatModel')` and `expect(config).not.toHaveProperty('geminiChatThinking')`.
  The test count stays the same.
- Done means `npm run build` and `npx vitest run` pass inside `backend/`. Also, `grep -rn "@google/genai"
  backend/src` matches only `llm/gemini.google.ts`, and `grep -rn "GeminiClient\|fake-gemini" backend/src
  backend/tests backend/scripts` finds nothing.

### 6 · backend (docs, the Opus session may do it) · notes and rule lines
- `docs/superpowers/specs/ai-assistant/03-chat.md` and `06-hostinger-chat.md`: insert one line after line 1:
  `> Superseded in part by spec 07 (chat model and message format).` Nothing else changes.
- `backend/CLAUDE.md`:
  - line 22 becomes `- Models are reached only through injected clients: an \`Embedder\` (Gemini) and a \`ChatModel\`
    (OpenAI format, Hostinger AI Router); tests use fakes. No test may call a model API or need a key.`
  - line 23 becomes `- Config from env: \`GEMINI_API_KEY\`, \`GEMINI_EMBED_MODEL\` (embeddings only);
    \`HOSTINGER_API_KEY\`, \`HOSTINGER_CHAT_MODEL\`, \`CHAT_REASONING_EFFORT\` (chat). Never hard-code a model id or a key.`
  - line 28 changes "to Gemini" to "to the chat model or Gemini".
- `docs/ideas/ai-assistant.md`:
  - line 14 becomes `- Real LLM with RAG. Chat: \`gpt-6-luna\` on the Hostinger AI Router (OpenAI-compatible, model id from
    \`.env\`). Gemini API is used only for embeddings.`
  - lines 48–49 become `- Chat runs on prepaid Hostinger AI Router credits (spend limits are set on the key).
    Provider errors show the generic "could not answer" message. Design for 1–2 LLM calls per message where possible.`
    (my call: the old text described Gemini free-tier chat quota.)
  - lines 62–63: "to Gemini" becomes "to the chat model or Gemini", and the notice text becomes "Messages are
    processed by an external AI service (Hostinger AI Router); don't share personal details." (06 decision 6).
  - line 64 becomes `- Tests never call a model API: the clients are injected and faked.`
Tests: none.

### 7 · human · smoke test with the real keys (after the merge into `integrate_backend`, local server)
1. Ask "Find me a cheap studio in Hervanta". Expect status events (Searching…/Filtering listings…), an answer that
   cites [n] sources, and a `sources` event then `done`. The server log has no HTTP 400 from the router. A 400 would
   mean the message shapes, especially `tool` messages or `tool_choice`, were rejected.
2. In the same conversation, ask "Do I get Kela housing allowance?". Expect a FAQ-sourced answer with a knowledge
   source. The history from question 1 is accepted (assistant messages with `Sources:` text).
3. Ask a long question and press stop after the first delta. Expect the message to be stored with status `stopped`,
   with no `error` or `done` event. Then use retry, and expect a complete answer.
4. Run `npm run embed:run`. Expect it to finish without errors (Gemini embeds only).

## Expected test count
Baseline on `integrate_backend` today: 94 files, 1137 tests.
- `gemini.google.test.ts` −10 (the 9 `streamChat` tests and the thinking test).
- `hostinger.chat.test.ts` −1 (−2 removed by pass-through, +1 for text plus tool calls).
- `chat.service.test.ts` +2 (invalid JSON arguments, empty arguments).
- `assistant-model.test.ts` ±0 (7 → 7), `gemini.client.test.ts` → `embedder.test.ts` ±0, `config.test.ts` ±0,
  `chat-tools.test.ts` ±0, `retrieval`/`embedding` ±0.

After: **94 files, 1128 tests (−9).** `fake-gemini.ts` is replaced by `fake-embedder.ts` and `fake-chat.ts`. These
are helpers, not test files.
