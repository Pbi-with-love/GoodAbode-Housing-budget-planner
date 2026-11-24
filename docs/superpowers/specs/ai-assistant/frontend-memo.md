# AI assistant: frontend memo (shared with the Antigravity UI builder)

Filled from each backend spec's "For frontend (memo)" section. Only **settled** items are contracts; "planned" items
change when their backend spec is written. Rules: `frontend/AGENTS.md`.

## Settled
- 01 vector store + embedding: no UI.
- 01b places catalogue: no change now. Backend `near` accepts 3 more categories (cafe, kiosk, sights) but only returns
  `nearby` for categories the UI requests, so today's 4 chips keep working. If chips are added later: extend FE
  `PLACE_CATEGORIES` and show "© OpenStreetMap contributors" next to OSM places.
- 02 hybrid search: no UI (internal service, no route).

## Planned (not specced yet, do not build)
- Map + assistant: when the chat or a listing answer cites a nearby place, the backend will return its `place.id`
  (same ids as `NearbyPlace.place.id` used by `MapPanel` spokes today). The UI can then highlight that marker / spoke.
  No map change is needed until slice 03 defines the citation shape. OSM cafés, kiosks, supermarkets and sights are in
  the backend catalogue (01b, ~25 per category), so the assistant can cite them too.
- Page `/assistant`, two tabs: "Quick match" and "Ask the assistant". English only.
- Chat (03): login required; answers stream over SSE via `fetch` POST with the Bearer header (not EventSource);
  status line while tools run, Stop button, Retry on failure; numbered citations [1] [2] (listing → `/listings/:id`,
  FAQ → title + source URL); conversation list with rename/delete; notice text:
  "Messages are processed by Google Gemini; don't share personal details."
- Quick match AI (04): guests allowed; free text → editable chips of the interpreted filters; deterministic score
  shown unchanged; AI "why" per card; falls back to the normal order when AI is unavailable.
