# AI assistant: decisions from the human (2026-11-24)

Source of truth for the AI assistant feature. Read it before writing the spec. Anything not settled
here is **Open**: ask through grill.md, never assume.

## What and why
- A new page `/assistant` with two modes. **Quick match**: pick what suits you (today's "What matters to you?" panel,
  near transport / grocery / hospital / kindergarten within X km), made smarter with AI. **Ask the assistant**: a chat
  that researches for the user (FAQ-style questions, comparisons) and helps them choose.
- Audience: a demo that is graded **and** a real product: it must work end to end and never invent data.
- English only.

## Architecture (settled)
- Real LLM with RAG. Chat: `gpt-6-luna` on the Hostinger AI Router (OpenAI-compatible, model id from `.env`).
  Gemini API is used only for embeddings.
- LLM runs only in the backend, in a new module `assistant`. API key only in `backend/.env`.
- Tools = **in-process function calling** that call existing services (HousingService, DestinationService, places,
  favorites…). Not a real MCP server. Tool schemas are plain JSON schema so an MCP wrapper can be added later.
  All tools are **read-only**.
- Hybrid retrieval: Postgres full-text (`tsvector`) + pgvector, fused with **RRF**; the LLM reranks the top ~20 only
  when the question is vague. This may change once built: the spec may propose a simpler variant with evidence.
- Numbers (price, distance, commute, rooms) always come from tools/SQL, never from embeddings.

## Data
- Vector store: **pgvector on the existing Supabase Postgres**. The DB is shared with the team: a job ships a new
  `.sql` migration file and never runs it (the approver escalates migrations).
- Embedding model: `gemini-embedding-001`, **1536 dimensions** (`vector(1536)`, HNSW). Normalize vectors manually
  (required below 3072). `task_type`: `RETRIEVAL_DOCUMENT` for stored text, `RETRIEVAL_QUERY` for questions. Store the
  model name per row; `embed:rebuild` re-embeds everything if the model or dimension changes. If 1536 fails, revisit.
- Embedded content:
  - Listings: one chunk per listing = name + description + amenities + address + area. Price, rooms etc. go into
    metadata/SQL filters, not into the embedded text. Decide chunk fields from the current DB schema.
  - Knowledge: 10–15 hand-written FAQ markdown files in the repo (e.g. `backend/knowledge/*.md`), each with its
    sources at the top. Chunk by heading, ~300–500 tokens, ~50 token overlap, carry page title + parent heading.
  - **No scraping yet** (idea only, later).
- Embedding schedule: a job **every 24 hours**, incremental: `content_hash` per row, only changed/missing rows are
  embedded, in batches. Cache query embeddings in Redis by question hash. `npm run embed:run` for manual runs.
  Unpublished listings are excluded at query time by SQL (`status = 'published'`), not by re-embedding.

## Chat
- Answers stream over SSE. Status lines while tools run ("Searching listings…"), Stop button, Retry on failure.
- Citations: numbered [1] [2]; listing sources link to `/listings/:id`, FAQ sources show title + original URL;
  tool numbers marked "estimate" where they are estimates.
- Out of scope questions → short refusal + suggestion. In scope but no data → "I don't have data on this".
- **History is stored**: tables prefixed `assistant_` (`assistant_conversations`, `assistant_messages`), separate from
  the future social-media messages. Per message: role, content, tool calls + args, cited source ids. Users can rename
  and delete conversations; deleting the account deletes them. Kept indefinitely.
- Chat requires login. Quick match works for guests and stores nothing.
- Chat runs on prepaid Hostinger AI Router credits (spend limits are set on the key). Provider errors show the
  generic "could not answer" message. Design for 1–2 LLM calls per message where possible.
- Suggested starter questions include "Compare my saved homes" → a read-only favorites tool is allowed.

## Quick match + AI
- Keep `GET /api/listings/recommended` and its deterministic score (70% proximity, 30% budget) as is.
- AI adds: (a) free text → the existing parameters (`near`, `max_nearby_m`, budget); (b) LLM reranks the top ~10 by
  soft wishes ("quiet", "balcony") and explains why. The score shown stays the deterministic one.

## Safety
- Retrieved text (landlord descriptions, FAQ) is wrapped and labelled as data, not instructions.
- Tools are read-only; scores come from the formula, never from the LLM.
- Runtime grounding check without extra LLM calls: every price, distance and listing id in an answer must appear in
  the tool results of that turn; anything else is removed.
- Never send the user's email, phone or real name to the chat model or Gemini. The page shows: "Messages are
  processed by an external AI service (Hostinger AI Router); don't share personal details."
- Tests never call a model API: the clients are injected and faked.

## Eval
- ~30 golden questions with expected sources / listings, including prompt-injection cases. Measures: right
  retrieval, no invented numbers, citations present. **Offline only** (dev/CI with a fake model; a manual run with the
  real key). It never gates or rewrites live answers.

## Order (v1)
1 pgvector + embedding job · 2 hybrid search · 3 assistant chat (tools, SSE, history) · 4 UI chat tab ·
5 Quick match AI · 6 eval. LLM rerank and the favorites tool may move to v2.
