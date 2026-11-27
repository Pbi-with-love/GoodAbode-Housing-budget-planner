# AI assistant: frontend memo (shared with the Antigravity UI builder)

Contracts the backend has built and merged on `integrate_backend` (specs 01–13, smoke-tested 2026-11-27). Rules:
`frontend/AGENTS.md`. English UI only. Errors use the usual `{ error, code }` body.

## No UI
- 01 embedding, 01b places catalogue (public `near` stays 4 categories), 02 hybrid search: internal only.

## Status — `GET /api/assistant/status` (no auth)
`200 { "chat": boolean }`. When `false`, hide or disable the chat box (do not wait for a 503).

## Chat — login required (Bearer header)
`POST /api/assistant/chat`, body (strict, exactly one of `message` / `retry`):
`{ conversation_id?: uuid, message?: string (1–2000, trimmed) }` or `{ conversation_id: uuid, retry: true }`.
No `conversation_id` starts a new conversation. Before streaming: `400` invalid body, `401`, `404
conversation_not_found`, `503 assistant_unavailable`.

The response is **SSE over a `fetch` POST** (not `EventSource`, which cannot send the header). Frames are
`event: <name>\ndata: <json>\n\n`, in this order:
1. `conversation` `{ conversation_id, title, user_message_id }` — always first; keep the id for follow-ups.
2. `status` `{ tool, text }` — zero or more, e.g. "Searching…", "Filtering listings…"; show as a status line.
3. `delta` `{ text }` — append. Text is **Markdown** (tables appear) with citations `[n]`.
4. End, one of:
   - `sources` `{ sources: [{ n, kind: 'listing'|'knowledge'|'place', id, title, url|null }] }` then `done { message_id }`.
   - `error` `{ code: 'assistant_failed', message, message_id }` — show `message` and a Retry button.
   - nothing (stream closes): the user pressed Stop.

Citations: render `[n]` as a link from `sources`: `listing` → `/listings/:id`; `knowledge` → `title` + external `url`;
`place` → place name (its `id` matches `NearbyPlace.place.id`, so the map can highlight it later). Only cited
sources are sent.

**Stop** = abort the `fetch` (`AbortController`). The answer is stored with `status: 'stopped'`. **Retry** = POST
`{ conversation_id, retry: true }`; it re-answers the last user message (after stopped or failed); when the last answer is complete it returns
`409 nothing_to_retry`, so show Retry only on stopped/failed answers.

Conversations (all login required):
- `GET /api/assistant/conversations?page&page_size` → `{ items: [{ id, title, created_at, updated_at }], total, page, page_size }`.
- `GET /api/assistant/conversations/:id` → conversation + `messages: [{ id, role: 'user'|'assistant', content,
  cited_sources, status: 'complete'|'streaming'|'stopped'|'failed', created_at }]`.
- `PATCH /api/assistant/conversations/:id` `{ title }` (1–100) → the conversation. `DELETE …/:id` → `204`.

Notice under the input: "Messages are processed by an external AI service (Hostinger AI Router); don't share
personal details."

## Quick match — `POST /api/assistant/quick-match` (guests allowed; Bearer optional)
Body (strict, exactly one): `{ text: string (1–500) }` or `{ filters: {...} }` (edited chips sent back; no AI parse).
`200`:
```ts
{
  filters: { city?, housing_type?, amenities?, min_rent?, max_rent?, max_total?, bedrooms_min?, min_size_m2?,
             available_by?, destination?, max_commute_min?, near?, max_nearby_m?: string; wishes: string[] },
  dropped: { field, value, reason }[],      // what could not be used; show as a hint
  preferences, total: number,
  items: (HousingOption & { nearby?, commute?, recommendation, why: string | null })[],  // max 10, best first
  ai: boolean,                               // true when the AI reordered and wrote "why"
  closest?: { relaxed: string[], price_cap_raised_pct: number | null, items: same item type }
}
```
- Show `filters` as editable chips; editing re-POSTs `{ filters }`. Comma lists (`housing_type`, `amenities`,
  `near`) are comma-separated strings.
- `recommendation` (score) is shown unchanged; `why` is a short sentence or `null` (show nothing).
- `items` empty and `closest` present → "No exact match. Closest options:" and name the `relaxed` filters; mention
  the price cap was raised by `price_cap_raised_pct` % when it is not null.
- `503 assistant_unavailable` in text mode → the AI is down; offer the normal filters instead.

## Later (not built, do not build)
- Map highlight of cited places.
