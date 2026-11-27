# 11 — Quick match: no invented filters, cleaner "why", closest matches

Side: backend. Size: small. Touches only assistant code (`src/modules/assistant/`), no production module.

## Why (real smoke, 2026-11-27, gpt-6-luna via Hostinger)
- "cheap shared room near Hervanta campus under 700" → right items, but the parse invented
  `available_by: "2026-03-07"` and `city: "Tampere"` that the text never mentioned. An invented date can hide listings.
- The rerank `why` says "no price is supplied…" — the model talks about data it was not given; useless to a user.
- "studio under 500 near Hervanta with sauna" → `total 0`, `items []`. Chat now offers closest matches (spec 10);
  quick match should too.

## Tasks
1. **Shared helper** (`chat/listing-search-args.ts`): export
   `closestQuery(query: Record<string,string>, destinations: readonly Destination[])` →
   `{ question, filters, relaxed, price_cap_raised_pct, destination }`, moving the logic spec 10 put inline in
   `filter_listings` (same question words and order, `max_rent`/`max_total` × 1.1 rounded, same `relaxed` rule,
   `price_cap_raised_pct` 10 or null, `destination` = the matched Destination or undefined). `filter_listings` uses it;
   its behaviour and existing tests stay unchanged.
2. **No invented filters** (`quick-match.service.ts`, text mode only — never in `filters` mode): before mapping,
   silently remove `available_by` unless the user text contains a date signal
   (`/\b\d{4}-\d{2}(-\d{2})?\b|\b\d{1,2}[./]\d{1,2}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(asap|now|today|tomorrow|next (week|month))\b/i`),
   and remove `city` unless the text contains that city name (case-insensitive). Not reported in `dropped`.
3. **Rerank prompt** (`quick-match.prompt.ts`): append to `RERANK_PROMPT`:
   `Say why the listing fits the wishes. Never mention prices or information that was not supplied.`
4. **Closest matches** (`quick-match.service.ts`): `QuickMatchDeps` gains optional
   `retrieval?: Pick<RetrievalService, 'search'> | null`, `housing` adds `'getMany'`, `destinations` adds `'estimates'`.
   When `page.total === 0` and `retrieval` is set: `closestQuery(query, destinations.list())`, then
   `retrieval.search({ question, filters, limit: 3, sources: ['listing'] })`, `housing.getMany(ids)`, each item gets
   `recommendation` (same `prefs`), `why: null`, and `commute` from `destinations.estimates(o.location, destination)[0]`
   when a destination was given. Result gains `closest: { relaxed, price_cap_raised_pct, items }`; `items` stays `[]`,
   `total` stays 0, no rerank call. If retrieval throws, omit `closest`. `QuickMatchResult` type gets optional `closest`.
   `index.ts`: pass `retrieval` (may be null) into `QuickMatchService`.

## Tests (write first, commit before the implementation)
- `listing-search-args.test.ts`: `closestQuery` for {housing_type 'studio', max_rent '700', destination 'tuni-hervanta',
  max_commute_min '30', page, page_size} → question `studio Tampere University — Hervanta Campus`, filters `{max_rent: 770}`,
  relaxed `['destination','housing_type','max_commute_min']`, pct 10; empty query → `student housing`, `{}`, `[]`, null.
- Existing `chat-tools.test.ts` spec-10 tests keep passing unchanged.
- `quick-match.service.test.ts`:
  - text mode, parse returns `available_by: '2026-03-07', city: 'Tampere'` for text "cheap room under 700" → the
    housing query has neither key, `dropped` has neither; text "room in Tampere from March" keeps both.
  - filters mode keeps `available_by` and `city`.
  - total 0 with retrieval fake returning one hit → `closest.items[0]` has `recommendation`, `why: null`, `commute`
    when destination given; `items` `[]`; retrieval called with `limit: 3, sources: ['listing']`; no rerank call.
  - total 0, retrieval throws → no `closest`, no error. total 0, no retrieval dep → no `closest`.
- `quick-match` prompt: `RERANK_PROMPT` matches `/Never mention prices/`.

## Out of scope
Frontend; the parse prompt; dedupe; changes to HousingService, RetrievalService or SQL.
