# AI assistant, slice 06: chat model on the Hostinger AI Router — backend
> Updated 2026-11-26 to match spec 07: chat uses the OpenAI format on the Hostinger AI Router; Gemini only embeds.

Date: 2026-11-26 · Side: backend only · Depends on 03 (chat, merged and built). Source of truth:
`docs/ideas/ai-assistant.md`; shared names: `00-backend-inventory.md`. This slice did not edit 03; it overrode it only
where it says so (03 was later updated to the current state). Paths are the current ones (`assistant/llm/`, commit
`07a26b2`).

## Why
The human is moving the chat model from Gemini to the Hostinger AI Router, which has an OpenAI-compatible API, and
chose the model `gpt-6-luna`. Embeddings stay on Gemini exactly as they are. Only the model behind `streamChat`
changes. The tool loop, grounding, SSE, retry, the 90 s deadline and history stay as they are.

## Scope
- New file `assistant/llm/hostinger.chat.ts`: `createHostingerChat()` returns a `ChatModel` (only `streamChat`). It
  sends OpenAI chat messages and maps the streamed chunks to `ChatEvent`. (changed in 07: it first translated the
  Gemini message format both ways; now `ChatModel` uses OpenAI types and nothing is translated.)
- New export in `assistant/index.ts`, now `createAssistantModels(cfg)`: it returns `{ embedder, chat }` (Gemini
  `Embedder`, Hostinger `ChatModel`), which `createAssistant` takes. `chat` is `null` (chat 503) when any key is
  missing. (changed in 07: 06 built `createAssistantModel`, which merged both into one Gemini-shaped client.)
- Three new env keys in `config.ts`. `app.ts` swaps one expression (**NEEDS HUMAN APPROVAL**, see below).
- Human-run smoke test with the real key.

## Out of scope
- Embeddings: `gemini-embedding-001`, 1536 dims, `EmbeddingService`, the query embedding in `RetrievalService`,
  `embed-job.ts`, `server.ts`, `scripts/embed.ts`, `embed:run`/`embed:rebuild`. All untouched.
- `ChatService`, `chat-tools.ts`, `grounding.ts`, `sse.ts`, `chat.controller.ts`, routes, DB, migrations. All untouched.
- The `openai` npm package. Human decision 1a: `package.json` and the lockfile are untouched.
- Removing Gemini chat code. (changed in 07: the Gemini `streamChat`, its tests and the two Gemini chat config keys
  were removed; `llm/gemini.google.ts` now only embeds.)
- Spec 04 `generateJson` (not built). Note: when 04 is built, it should target the chat provider chosen here, for
  example a Hostinger `response_format: { type: 'json_schema' }` call in a new file. 04 must be re-checked before
  building. Not designed here.
- A fallback to Gemini chat, token/usage logging, `max_completion_tokens`, `temperature` (my call: none of these
  were asked for. `temperature` is not mentioned for Luna, so it is not sent).
- UI (memo below).

## Production rule: existing files touched
`main` has no assistant code (checked: `git show main:backend/src/app.ts` and `main:backend/src/config.ts` have no
assistant or Gemini lines). Everything below exists only on `integrate_backend`, so production routes are not
affected. The human still re-approves these edits when reading this spec:

1. **NEEDS HUMAN APPROVAL: `backend/src/config.ts`.** Add 3 lines inside `config`, right after line 33
   (`embedBatchSize: …`):
   ```ts
   hostingerApiKey: optionalValue('HOSTINGER_API_KEY'),
   hostingerChatModel: optionalValue('HOSTINGER_CHAT_MODEL'),
   chatReasoningEffort: optionalEnv('CHAT_REASONING_EFFORT', 'none'),
   ```
   Risk: none for existing routes, because no other code reads these keys. Additive alternative: read `process.env`
   inside `index.ts`. Rejected because it breaks the config convention.
2. **NEEDS HUMAN APPROVAL: `backend/src/app.ts`.**
   - Line 21: replace
     `import { createAssistant, createGoogleGemini } from './modules/assistant/index.js';`
     with
     `import { createAssistant, createAssistantModel } from './modules/assistant/index.js';`
   - Lines 100–103: replace the `const assistantGemini = … : null;` expression with
     ```ts
     const assistantGemini = createAssistantModel(config);
     ```
   - Lines 99 and 104–105 (the comment and `app.use(createAssistant({ sql, gemini: assistantGemini, … }))`) stay.
   - Risk: chat now needs four keys (`GEMINI_API_KEY`, `GEMINI_EMBED_MODEL`, `HOSTINGER_API_KEY`,
     `HOSTINGER_CHAT_MODEL`). Until the human sets the Hostinger keys, chat answers 503 `assistant_unavailable`.
     An invalid `CHAT_REASONING_EFFORT` does NOT stop the app (human chose B, 2026-11-26): `createAssistantModel` logs one
     `console.error` naming `CHAT_REASONING_EFFORT` and returns `null`, so chat answers 503 and every other route runs.
   - Additive alternative: keep `app.ts` as it is and have `createAssistant` swap in Hostinger `streamChat` itself.
     Rejected because `app.ts` would still need the Gemini chat model key set for no reason.
   - (changed in 07: the import is now `createAssistantModels` and lines 100–102 spread `{ embedder, chat }` into
     `createAssistant`; see 03 task 8.)
3. `backend/.env.example` (unshipped section, comments plus one default only): see task 3.

Unshipped assistant files (no approval needed): `index.ts` gets one new export. One new source file, two new test
files and one new test helper. No existing test changes.

## Decisions
Human (2026-11-26):
1. The chat provider is the Hostinger AI Router. The chat model is `gpt-6-luna`.
2. Transport is Node's built-in `fetch` with hand-written SSE parsing. No new dependency.
3. Two separate keys for two jobs. `GEMINI_API_KEY` and `GEMINI_EMBED_MODEL` stay exactly as they are, for
   embeddings only. `HOSTINGER_API_KEY` is for chat only.
4. `HOSTINGER_CHAT_MODEL` is required and has no code default; the human sets it in `.env`.
5. Low credits or any provider error: the user sees the existing "The assistant could not answer. Try again." The
   server log shows the HTTP status and "check AI Router credits / key limits".
6. The frontend notice becomes "Messages are processed by an external AI service (Hostinger AI Router); don't share
   personal details." (memo only).
7. Nobody (builders, test-writer, this spec) reads `backend/.env` or prints a key.

My calls:
- C1 Adapter first, then OpenAI native. 06 built an adapter so `ChatService` and its 03 tests stayed as they were,
  rejecting (b) port `ChatService` to OpenAI messages (rewrites the service and its tests) and (c) a neutral message
  type (more code for one provider). (changed in 07: the human chose (b); `ChatService` now holds OpenAI
  `ChatMessage[]` and the client passes them through.)
- C2 Interface split. `ChatModel` (`llm/chat-model.ts`, only `streamChat`) and `Embedder` (`llm/embedder.ts`, only
  `embed`) are separate interfaces; `createAssistantModels` returns both. (changed in 07: 06 typed `ChatModel` as a
  `Pick` of the Gemini client and merged both into one object.)
- C3 Missing key: `createAssistantModels` returns `chat: null`, which gives chat 503 (existing path); `embedder` is
  `null` only without the Gemini keys. Embeddings and the
  embed job are unaffected because `server.ts` does not change. Chat also needs the Gemini embed keys, because the
  `search` tool embeds the query.
- C4 `reasoning_effort` defaults to `none`. OpenAI says function calling in Chat Completions needs `none`, and
  reasoning tokens may cost more. Allowed values: `none|minimal|low|medium|high|xhigh|max`; anything else makes
  `createHostingerChat` throw at creation; `createAssistantModels` catches that, logs it and returns `chat: null`
  (human choice B).
- C5 The last round sends `toolChoice: 'none'` → `tool_choice: 'none'` and keeps `tools`, because the history holds
  `tool_calls`. Otherwise `tool_choice` is omitted (defaults to `auto`). (changed in 07: the request flag was a
  Gemini-style `forceText`.)
- C6 One retry layer. A non-2xx reply throws `Error` with `.status`, so `ChatService.isTransient` (429/503) retries
  as today. `fetch` has no retry of its own.
- C7 Bad tool-argument JSON never crashes the stream. The client keeps `function.arguments` as the raw string;
  `ChatService` parses it once. If it does not parse, the raw string goes to `ToolRunner.run`, which answers
  `{ error: 'arguments must be an object' }`. That error goes back to the model as a tool message. (changed in 07:
  parsing moved from the client to `ChatService`.)
- C8 Tool schemas are passed as they are: `TOOL_DECLARATIONS` are `ToolSpec`s with `function.parameters` (changed in
  07: 06 mapped them from Gemini declarations). `strict` is not set, because the schemas use `minLength`/`maxItems`,
  which strict mode may reject.
- C9 The system prompt is sent as `role: 'system'` (`messages[0]`, built by `ChatService`). The smoke test checks that
  it is accepted; if not, use `'developer'`.
- C10 No `stream_options.include_usage` (no usage logging asked for), but a usage-only chunk is tolerated anyway.

## How to find the model id (human, documented, not guessed)
- `curl -s https://router.hostinger.com/v1/models -H "Authorization: Bearer $HOSTINGER_API_KEY"`. Export the key in
  your own shell, never paste it into a file or chat. Or use hPanel > AI Router > Models, which also shows the
  credit price.
- The human ran this live on 2026-11-26. `GET /v1/models` works on the router, although the researcher found it
  undocumented. Among many ids it returned `gpt-6-luna`, `gpt-5.6-luna` (plus `-eu`/`-us` variants),
  `claude-haiku-5.5`, `gemini-3.5-flash-lite`, `text-embedding-3-small` and `text-embedding-3-large`. So
  `gpt-6-luna` is a valid id there.
- The meaning of the `-eu`/`-us` suffixes (data region?) and their price are **unknown**. Do not assume them. If EU
  data residency matters, ask Hostinger, then set `HOSTINGER_CHAT_MODEL` to that id; no code change is needed.

## Hostinger setup (human, before the smoke test)
- hPanel > AI Router > API keys: create a key (`sk-hstgr-…`) and put it in `backend/.env` as `HOSTINGER_API_KEY`.
  Set `HOSTINGER_CHAT_MODEL=gpt-6-luna`.
- Set a daily and a monthly spend limit on the key, and limit the key to the chat model. Per-key limits and the
  allowed-model list are reported but not verified in the UI.
- Credits are prepaid. Top-up credits expire 3 months after purchase. Check whether auto-refill charges a saved card,
  and turn it off if that is not wanted.
- Price (hPanel): `gpt-6-luna` is 12 credits/M input and 60 credits/M output (about 20% over OpenAI direct). Balance:
  5000 credits. Rough estimate: one message is 2–3 calls of a few thousand input tokens, so well under 1 credit per
  message. How reasoning tokens are billed is unknown.
- Hostinger says prompts and responses are not used for training.

## Shapes
Request: `POST https://router.hostinger.com/v1/chat/completions`, headers
`Authorization: Bearer <HOSTINGER_API_KEY>` and `Content-Type: application/json`. Body:
```json
{ "model": "<HOSTINGER_CHAT_MODEL>", "stream": true, "reasoning_effort": "none",
  "messages": [...], "tools": [...] /* omitted when empty */, "tool_choice": "none" /* only when toolChoice is given */ }
```
`messages` and `tools` are sent exactly as given in `ChatRequest` (types in `llm/chat-model.ts`, see 03 Shapes):
system first, then `user`/`assistant` history, the user message, and per tool round the assistant message with
`tool_calls` plus one `{ role: 'tool', tool_call_id, content }` per call. Tools are `{ type: 'function', function:
{ name, description, parameters } }`. (changed in 07: 06 translated the Gemini history and declarations here.)

Stream parsing (defensive):
- Split the body on `\n`, buffering partial lines across reads.
- Ignore blank lines, `:` comment lines and non-`data:` lines.
- `data: [DONE]` ends the stream. A body that ends without `[DONE]` also ends it normally.
- Each other `data:` line is JSON. Ignore unknown fields.
- A chunk with `choices: []` (usage-only) is skipped.
- A chunk with an `error` object throws `Error('Hostinger AI Router stream error: <message>')` (no `.status`, so no
  retry).
- `choices[0].delta.content` (a non-empty string) yields `{ type: 'text', text }`.
- `choices[0].delta.tool_calls[]` accumulate by `index`. The first `id`/`function.name` seen wins.
  `function.arguments` fragments are concatenated.
- `choices[0].finish_reason`: the last non-null value is kept.

End: yield `{ type: 'done', message: { role: 'assistant', content: <all text or null>, tool_calls? }, finishReason? }`
(changed in 07: was a Gemini model turn):
- `tool_calls` is one `{ id, type: 'function', function: { name, arguments } }` per tool call in index order (sparse
  indices skipped), omitted when there are none.
- `arguments` is the raw concatenated string, never parsed here; an empty string becomes `'{}'` (C7).
- A missing `id` becomes `call_<index>`; a missing name becomes `''`.
- `finishReason` is omitted when none came.

Errors:
- A non-2xx response throws
  `Object.assign(new Error('Hostinger AI Router HTTP <status>: <first 300 chars of the body>. Check AI Router credits / key limits.'), { status })`.
  Read the body best-effort; if reading it fails, use an empty snippet.
- Never put the key or headers in an error or a log line.
- Abort: `signal` is passed to `fetch`. An abort rejects the read, and `ChatService` already treats that as
  `stopped`.

## Tasks

### 1 · backend · `hostinger.chat.ts` (the chat client)
Files: new `backend/src/modules/assistant/llm/hostinger.chat.ts`.

Exports:
- `createHostingerChat(opts: { apiKey: string; model: string; reasoningEffort: string; baseUrl?: string }): ChatModel`
  (`ChatModel` from `llm/chat-model.ts`; changed in 07: 06 exported a `Pick` of the Gemini client type here).
  `baseUrl` defaults to `https://router.hostinger.com/v1`. That is the endpoint, not a model id; it is overridable
  for tests only if needed.

Behaviour is exactly as in Shapes. `streamChat` is an async generator closure (no `this`).

Test-writer adds a helper, new file `backend/tests/unit/assistant/fake-sse.ts`:
- `sseResponse(lines: string[], opts?: { status?: number; splitAt?: number[] })` returns a `Response` whose body is
  `lines.join('\n') + '\n'`, cut into byte chunks at `splitAt` offsets.
- `chunk(delta, finish_reason = null)` returns `` `data: ${JSON.stringify({ object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] })}` ``.

Tests use `vi.stubGlobal('fetch', vi.fn(...))` and `vi.unstubAllGlobals()` in `afterEach`. File
`backend/tests/unit/assistant/hostinger.chat.test.ts`:
- `posts to the router with bearer key, model, stream and reasoning effort` · opts `{ apiKey: 'k', model: 'm1',
  reasoningEffort: 'none' }`, one request → `fetch` called once with URL
  `https://router.hostinger.com/v1/chat/completions` and `method 'POST'`; headers `Authorization: 'Bearer k'` and
  `Content-Type: 'application/json'`; body JSON with `model 'm1'`, `stream true`, `reasoning_effort 'none'`; no
  `temperature` and no `max_tokens` keys.
- `passes the abort signal to fetch` · request with `signal` S → `fetch` init `.signal === S`.
(changed in 07: the message-translation tests were replaced by pass-through tests; the request helper is
`{ messages: [{ role: 'system', content: 'SYS' }], tools: [] }`.)
- `sends messages exactly as given` · system, user 'hi', assistant 'yo', user 'q' → body `messages` deep-equals the
  input.
- `sends assistant tool_calls and tool messages unchanged` · user 'q', `{role:'assistant',content:'Let me check.',
  tool_calls:[{id:'c1',type:'function',function:{name:'search',arguments:'{"query":"x"}'}}]}`,
  `{role:'tool',tool_call_id:'c1',content:'{"results":[1]}'}` → body `messages` deep-equals the input.
- `sends tools as given with no tool_choice by default` · one `ToolSpec` → body `tools` deep-equals the input, and
  there is no `tool_choice` key.
- `omits tools when none are given` · `tools: []` → body has no `tools` key.
- `toolChoice none sends tool_choice none and keeps tools` · `toolChoice: 'none'`, one tool → `tool_choice: 'none'`
  and `tools` has length 1.
- `yields text deltas in order` · lines `chunk({role:'assistant',content:''})`, `chunk({content:'Hi '})`,
  `chunk({content:'there'})`, `chunk({},'stop')`, `'data: [DONE]'` → events `text 'Hi '`, `text 'there'`, then
  `{type:'done',message:{role:'assistant',content:'Hi there'},finishReason:'stop'}` (no `tool_calls` key).
- `accumulates tool call fragments across chunks` · deltas:
  - `{tool_calls:[{index:0,id:'c1',type:'function',function:{name:'search',arguments:''}}]}`
  - `{tool_calls:[{index:0,function:{arguments:'{"que'}}]}`
  - `{tool_calls:[{index:0,function:{arguments:'ry":"x"}'}}]}`
  - `{tool_calls:[{index:1,id:'c2',function:{name:'saved_homes',arguments:''}}]}`
  - then finish `'tool_calls'` and `[DONE]`

  → no text events; the done message is `{role:'assistant',content:null,tool_calls:[{id:'c1',type:'function',
  function:{name:'search',arguments:'{"query":"x"}'}},{id:'c2',type:'function',function:{name:'saved_homes',
  arguments:'{}'}}]}` and `finishReason 'tool_calls'`.
- `tool arguments stay the raw string, even invalid JSON` · one tool call with arguments `'{"query":'` →
  `message.tool_calls[0].function.arguments === '{"query":'`, and iteration does not throw.
- `missing tool call id gets call_<index>` · tool call delta without `id` at index 0 → `tool_calls[0].id ===
  'call_0'`.
- `text and tool calls in one turn give content and tool_calls` · content 'Let me check.' plus tool call c1 →
  `message.content === 'Let me check.'`, `tool_calls` has length 1.
- `tolerates blank lines, comments, unknown fields and a usage-only chunk` · lines `''`, `': ping'`,
  `chunk({content:'a'})` with an extra top-level `foo:1`, `'data: {"choices":[],"usage":{"total_tokens":5}}'`,
  `'data: [DONE]'` → events `text 'a'` and done with message `{role:'assistant',content:'a'}`.
- `handles a JSON line split across reads` · `chunk({content:'hello'})` with `splitAt` in the middle of the JSON →
  one `text 'hello'`.
- `ends cleanly without [DONE] or finish_reason` · lines `chunk({content:'x'})` only → events `text 'x'`, then done
  with no `finishReason` key.
- `non-2xx throws with status and a credits hint` · `sseResponse(['{"error":{"message":"insufficient"}}'],
  {status:402})` → iteration rejects with an error where `.status === 402` and the message contains `HTTP 402`,
  `insufficient` and `check AI Router credits`. The message does not contain the API key.
- `%i keeps its status for the service retry` (503, 429) · status 503 → `.status === 503`; status 429 →
  `.status === 429`.
- `stream error chunk throws without status` · line `'data: {"error":{"message":"boom"}}'` → rejects, the message
  contains `boom`, and `.status` is undefined.
- `unknown reasoning effort throws at creation` · `reasoningEffort: 'extreme'` → `createHostingerChat` throws;
  `'none'`, `'medium'` and `'max'` → OK.
- `no request is made until iteration` · create and call `streamChat` without iterating → `fetch` not called.
  Optional: drop it if the generator form makes it trivial.

### 2 · backend · `createAssistantModels` (wiring, unit-testable)
Files: `backend/src/modules/assistant/index.ts`. (changed in 07: 06 built `createAssistantModel`, returning one merged
client or `null`; 07 renamed it and split the result.)
```ts
export function createAssistantModels(cfg: {
  geminiApiKey?: string; geminiEmbedModel?: string; embedBatchSize: number;
  hostingerApiKey?: string; hostingerChatModel?: string; chatReasoningEffort: string;
}): { embedder: Embedder | null; chat: ChatModel | null }
```
- `embedder` = `createGoogleGemini({ apiKey, embedModel, batchSize })` when `geminiApiKey` and `geminiEmbedModel` are
  set, else `null`.
- `chat` is `null` unless the embedder exists and `hostingerApiKey` and `hostingerChatModel` are set.
- If those keys are set but `chatReasoningEffort` is invalid, log `console.error` (message names
  `CHAT_REASONING_EFFORT`) and return `chat: null`. Never throw from here, so a typo cannot stop the app from booting.
- Otherwise `chat` = `createHostingerChat({ apiKey: hostingerApiKey, model: hostingerChatModel, reasoningEffort:
  chatReasoningEffort })`.
- The `config` object fits this parameter type as is.

Tests (`backend/tests/unit/assistant/assistant-model.test.ts`):
- Mock `@google/genai` as `gemini.google.test.ts` does (`embedContent` returns 1536-length vectors); stub global
  `fetch` with `sseResponse`.
- `returns no embedder and no chat when %s is missing` · `geminiApiKey` or `geminiEmbedModel` blanked → both `null`.
- `returns no chat but a working embedder when %s is missing` · `hostingerApiKey` or `hostingerChatModel` blanked →
  `chat` `null`, `embedder.embedModel === 'ge'`.
- `embeds with Gemini` · full cfg (`geminiEmbedModel 'ge'`) → `embedder.embed(['a'],'RETRIEVAL_QUERY')` calls
  `embedContent` with `model 'ge'`, and `fetch` is not called.
- `chats through the Hostinger router` · full cfg (`hostingerChatModel 'gpt-6-luna'`, `chatReasoningEffort
  'none'`); drain `chat.streamChat({ messages:[{ role:'user', content:'hi' }], tools:[] })` → `fetch` URL ends with
  `/chat/completions`, the body has `model 'gpt-6-luna'` and those messages, and `embedContent` is not called.
- `invalid reasoning effort disables chat without throwing` · `chatReasoningEffort 'extreme'` with the other 4 keys set
  → does not throw, `chat` is `null`, `embedder` is not null, and `console.error` is called once with a message
  containing `CHAT_REASONING_EFFORT`.

### 3 · backend · config + `app.ts` wiring (**NEEDS HUMAN APPROVAL**, exact lines above)
Files: `backend/src/config.ts` (3 lines after line 33), `backend/src/app.ts` (line 21 import, lines 100–103), and
`backend/.env.example`. In the latter, after the Gemini embed lines, add (changed in 07: the old Gemini chat
placeholder above it was removed):
```
# Chat runs on the Hostinger AI Router (slice 06). Key only in backend/.env.
# Find model ids: GET https://router.hostinger.com/v1/models or hPanel > AI Router > Models.
# HOSTINGER_API_KEY=
# HOSTINGER_CHAT_MODEL=
CHAT_REASONING_EFFORT=none
```
Nothing else in `app.ts` or `config.ts` moved at the time. (changed in 07: the Gemini chat config lines were then
deleted.)
Tests: none new. All existing tests, including `assistant.routes.test.ts`, `chat.controller.test.ts` and
`chat.service.test.ts`, pass unchanged. `npm run build` passes.

### 4 · human · smoke test with the real key (not in CI; builders never read `.env`)
- Setup: the human has done "Hostinger setup" above and set `HOSTINGER_API_KEY`, `HOSTINGER_CHAT_MODEL=gpt-6-luna`
  and the existing Gemini keys in `backend/.env`.
- Run the backend and log in. Then `curl -N` POST `/api/assistant/chat` with a Bearer token, asking "Studios under
  700 € near Hervanta?". Record the results in the merge notes:
  - (a) Model accepted: no 400/404 from the router, and `delta` events arrive.
  - (b) Streaming: deltas arrive over time, not all at the end.
  - (c) Tool round-trip: `status` events, then an answer with `[n]` and `sources`. The stored message's `tool_calls`
    lists the tools.
  - (d) `reasoning_effort: 'none'` together with tools is accepted (no 400).
  - (e) `tool_choice: 'none'`: either a question that reaches round 3, or a direct `curl` to the router with one tool,
    `tool_choice: 'none'` and `stream: true` (key from `$HOSTINGER_API_KEY` in the shell, never echoed) → text only,
    no `tool_calls`.
  - (f) `role: 'system'` accepted (C9).
  - (g) Abort: Ctrl-C mid-answer → the message is stored as `stopped`.
  - (h) A wrong key (temporarily, in your shell env) → the user gets "The assistant could not answer.", and the
    server log shows `HTTP 401 … check AI Router credits / key limits` without the key.
  - (i) Look at hPanel credit usage after the run.
- If (a), (c), (d), (e) or (f) fails, the builder changes only `llm/hostinger.chat.ts` (and its tests, as named in the
  review notes) and reports it.
- Clean up: `DELETE /api/assistant/conversations/:id` for the smoke conversations. The DB schema is never touched.

## Done means
Inside `backend/`: `npm run build` and `npx vitest run` pass. No test calls Gemini or the router, or needs a key.
`package.json` and the lockfile are unchanged. Existing files touched: `config.ts`, `app.ts`, `.env.example`
(task 3, approval) and `index.ts` (one new export).

## Risks
- Router pass-through of `stream`, `tools`, `tool_choice` and `reasoning_effort` is not documented by Hostinger. The
  smoke test (d)/(e) is the check.
- The low-credit "declined" reply has no documented status or body. It surfaces as a generic failure plus a log line.
  If the router uses 429 for it, the user gets two retries and then "busy".
- Raising `CHAT_REASONING_EFFORT` above `none` may break tool calling (OpenAI rule) and may raise cost.
- Abort does not stop generation or billing on the router side.
- A new model phrases numbers differently, so the grounding drop rate may change. Re-run the 05 eval on
  `gpt-6-luna` if it exists.
- User messages now go to Hostinger (and on to OpenAI). The rule "never send email/phone/name" still applies, and
  the tools still get only the user id. The data region of the `-eu`/`-us` variants is unknown.
- Top-up credits expire after 3 months. Auto-refill may charge a card.

## For frontend (memo)
- API, events and errors are unchanged from 03. When the Hostinger keys are missing, chat answers 503
  `assistant_unavailable` as before.
- Only the notice text changes. Above the input, show: "Messages are processed by an external AI service (Hostinger
  AI Router); don't share personal details."
