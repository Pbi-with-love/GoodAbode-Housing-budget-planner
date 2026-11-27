# 10 — Closest matches when filter_listings finds nothing

Side: backend. Size: small. Touches only assistant code (`src/modules/assistant/chat/`), no production module.

## Why
Real log (after spec 09): "Studios under 700 € near Hervanta?" → `filter_listings` {studio, max_rent 700,
destination tuni-hervanta, max_commute_min 30} returns 0. gpt-6-luna then repeats the same call and, on the last
round, answers "I can't broaden the search". The prompt's "relax one constraint" rule is not followed. The right answer
is "no studio, but Hervanta Demo Shared Home at 585 €".

Fix in the tool, not the model: when the exact filter finds nothing, the tool itself runs the existing hybrid search
(text + vector, RRF) with the price cap kept (raised by 10 %) and the soft filters removed, and returns up to 3
closest listings. Prices are a hard SQL filter (embeddings do not understand numbers); type, place and commute are
left to relevance.

## Tasks
1. **Fallback in `filter_listings`** (`chat/chat-tools.ts`). Only when `page.total === 0`:
   - `question`: words built from the mapped args, joined with spaces, in this order: housing types with `_` as space
     (e.g. `shared apartment`), amenity keys, `near` categories, the destination's `display_name`, `city`.
     Empty → `student housing`.
   - `filters`: only `max_rent` and `max_total` from the mapped `query`, each `Math.round(value * 1.1)`; nothing else.
   - Call `deps.retrieval.search({ question, filters, limit: 3, sources: ['listing'] })`, load the listings with
     `deps.housing.getMany`, map each with `facts(o)`; when a valid destination was given, add
     `commute: commuteFacts(deps.destinations.estimates(o.location, destination)[0])`.
   - `relaxed`: the keys of the mapped `query` except `max_rent`, `max_total`, `sort`, `page`, `page_size` (sorted).
   - Result gains `closest: { relaxed, price_cap_raised_pct: 10 | null, results }` (`null` when no price cap was given).
     Without hits, `closest.results` is `[]`. If `retrieval.search` throws, omit `closest` (best effort) — do not fail
     the tool call.
   - When `total > 0` the result is unchanged (no `closest` key, no retrieval call).
2. **Prompt** (`chat/chat.prompt.ts`): add one bullet: `- When filter_listings returns "closest", present those listings as
   the nearest options and name the filters listed in "relaxed". Do not repeat the same filter_listings call.`
   Keep every existing bullet.

## Tests (write first, commit before the implementation)
In `backend/tests/unit/assistant/chat-tools.test.ts` (fakes only, no DB, no model):
- total 0 with {housing_type: ['studio'], max_rent: 700, destination: 'tuni-hervanta', max_commute_min: 30}:
  retrieval.search called once with `{ question: 'studio Tampere University — Hervanta Campus', filters: { max_rent: 770 },
  limit: 3, sources: ['listing'] }`; result `closest.relaxed` = `['destination','housing_type','max_commute_min']`,
  `price_cap_raised_pct` 10, `results` holds the fake listing with facts (`rent_eur`, `ref`) and `commute.destination_id`
  `tuni-hervanta`.
- total 0 without price cap and no args: question `student housing`, filters `{}`, `price_cap_raised_pct` null.
- total > 0: retrieval.search not called, no `closest` key.
- retrieval.search rejects: tool still succeeds with `total: 0` and no `closest`.
- `SYSTEM_PROMPT` matches `/closest/` and `/relaxed/` and still passes the existing prompt tests.

## Out of scope
The `search` tool; quick match; any change to `HousingService`, `RetrievalService` or SQL; deduping repeated calls.
