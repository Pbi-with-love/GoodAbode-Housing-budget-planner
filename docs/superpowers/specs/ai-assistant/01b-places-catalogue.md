# 01b · Assistant places catalogue: OSM cafés, kiosks, supermarkets, sights (backend, additive)

Status: draft for human review · 2026-11-24 (rewritten: additive only) · Depends on: 01 (merged) · Runs after 01, before 03 ·
Shared names: `00-backend-inventory.md`.
> Updated 2026-11-26: paths match the regrouped module (`assistant/{llm,embedding,retrieval,places,chat}/`, commit
> `07a26b2`). Nothing else changed by 07; Gemini still embeds the listing text.

## Why
The assistant must answer "which home is near a café?" and "how far is home X from Tampere Hall?" with real distances.
`PlacesService` knows only 28 hand-picked places in 4 categories. The map's other POIs come from OpenFreeMap tiles in the
browser, so the backend has no data for them.

## Production rule (human, 2026-11-24)
Production is live. **No existing endpoint, schema, validation, message or SQL changes in this slice.** Checked against the
frontend: it validates `category` against its own 4 values (`frontend/src/lib/housing.ts: isPlaceCategory`, used by
`isNearbyPlace`, `isRecommendation`, `isHousingOption`), so a new category in any existing response would make the FE
reject the whole listing. The public `PLACE_CATEGORIES` therefore stays exactly 4 values.
Untouched files: `places/places.model.ts`, `places/places.service.ts`, `housing/*`, `openapi.ts`, all FE files.
Touched (all new, unpushed slice-01 code): `assistant/embedding/embedding.service.ts`,
`assistant/embedding/listing-chunks.ts`, `assistant/index.ts`. **NEEDS HUMAN APPROVAL: none.**

## Decisions (human, 2026-11-24)
- MVP: scrape once from OpenStreetMap (Overpass), keep forever. No refresh job, no script, no n8n. Small errors are fine:
  distances are straight-line estimates.
- Distances reuse existing functions by import only: `distanceMetres`, `walkingMinutes` from `places/places.model.ts`.
- Data prepared by Opus (task 1), skimmed by the human, then committed. Builders never call Overpass.
- OSM cleanups chosen by the human: garbled names dropped, generic supermarket names get the street, non-sights dropped.
- **Storage (my call, see C5):** like the existing campuses and 28 places, the catalogue lives in code as a reviewed JSON
  file, not in a DB table. No migration, no seed script, no DB write.

## Design
- New `assistant/places/assistant-places.ts`:
  - `ASSISTANT_PLACE_CATEGORIES = [...PLACE_CATEGORIES, 'cafe', 'kiosk', 'sights']` (first four keep their order).
  - `AssistantPlace` / `AssistantNearby`: same shape as `Place` / `NearbyPlace` but with the wider category type.
  - `parseOsmCatalogue(raw: unknown): AssistantPlace[]`: Zod, validated once at module load. Bad file → throws at startup,
    never silently skipped.
  - `class AssistantPlaces(handPicked: Pick<PlacesService, 'list'>, osm: readonly AssistantPlace[] = bundled)`:
    `list(category?)`, `nearest(from, categories)` (closest first, categories without a place omitted, same as the public
    one), `findByName(query, limit = 5)`.
  - Catalogue = hand-picked 28 (read through the existing `PlacesService.list()`) + OSM places. In this catalogue the OSM
    supermarkets join `grocery`; that is invisible to the public API.
- Data file `assistant/osm-pois.json` (inside `src/` because `rootDir` is `./src`, imported as JSON; `resolveJsonModule` is on):
  `{ "source": "© OpenStreetMap contributors (ODbL), via Overpass API", "fetched_at": "2026-11-24", "places": [...] }`,
  `id` = `osm-<node|way>-<osm id>`, `category` ∈ `grocery | cafe | kiosk | sights`, coordinates rounded to 5 decimals.
- `findByName`: case- and diacritic-insensitive substring on `name` (`ä` = `a`); exact matches first, then alphabetical;
  blank query → `[]`. The chat tool (slice 03) then calls `distanceMetres(listingPoint, place)`; no match → "no data".
- Wiring (slice 01 code): `EmbeddingService` takes `geo.places` as `{ nearest(from, categories: readonly
  AssistantPlaceCategory[]): AssistantNearby[] }` and iterates `ASSISTANT_PLACE_CATEGORIES`; `buildListingText` accepts
  `AssistantNearby[]` and orders the `Near:` line by `ASSISTANT_PLACE_CATEGORIES`; `createEmbeddingService` passes
  `new AssistantPlaces(new PlacesService())`. Existing slice-01 tests must pass **unchanged**.
- Effect: listing text gains café/kiosk/sight names → `content_hash` changes → the next `npm run embed:run` re-embeds all
  listings once (a few Gemini calls). Names only, never distances.

## Tasks

### 1. Data file: Opus, before test-writer runs (not a builder task)
Done by Opus from one Overpass call (bbox `61.40,23.60,61.56,23.95`, named nodes/ways, `out center`), max ~25 per category
nearest the centre, the campuses and the demo listings. Cleanups: dropped `Aal!onmurt?ja` (garbled),
`Laivaravintola Suvi`, `Liberty`, `TTT-Klubi` (not sights); supermarket names get the street, e.g. `Lidl (Pietilänkatu)`.
Result 78 places: grocery 7, cafe 25, kiosk 25, sights 21; ids unique. Copied to `backend/src/modules/assistant/places/osm-pois.json`
on the feature branch; the human skims it, then it is committed as `chore(assistant): add OSM POI snapshot`.

### 2. Catalogue + name lookup: backend
Files: `backend/src/modules/assistant/places/assistant-places.ts`, `places/osm-pois.json`, `index.ts` (export only).
Tests (`backend/tests/unit/assistant/assistant-places.test.ts`):
- `accepts a valid catalogue` · `parseOsmCatalogue({ places: [valid cafe] })` → 1 place.
- `rejects a malformed catalogue` · each of: empty name; `category: 'bar'`; `category: 'hospital'` (not an OSM category);
  latitude 62.5; id `x-1` (not `osm-(node|way)-N`); duplicate id → throws.
- `bundled file is valid` · `new AssistantPlaces(new PlacesService())` constructs; ≥1 place in each of grocery, cafe, kiosk,
  sights from OSM; every id unique across hand-picked + OSM; all inside lat 61.40–61.56, lon 23.60–23.95.
- `public categories are untouched` · `PLACE_CATEGORIES` equals `['transport','grocery','hospital','kindergarten']` and
  `new PlacesService().list()` has the same 28 ids as before (guard for production).
- `lists by category` · `list('cafe')` → only cafés; `list()` → hand-picked + OSM.
- `nearest finds a café` · TAMK main campus point, `['cafe']` → one item, `category: 'cafe'`,
  `distance_m = distanceMetres(point, item.place)`, `walking_minutes = walkingMinutes(distance_m)`.
- `nearest matches the public service for old categories` · `['transport']` → equal to `PlacesService.nearest(point, ['transport'])`.
- `nearest is closest first and skips empty categories` · injected catalogue with a café and a kiosk, ask for
  `['cafe','kiosk','sights']` → two items ordered by distance, no `sights`.
- `finds by name ignoring case and diacritics` · catalogue has `Hatanpää Hospital`; query `hatanpaa` → that place.
- `exact match comes first` · `Tullikamari` and `Tullikamari Café`; query `tullikamari` → `Tullikamari` first.
- `limits results` · 8 matches, limit 3 → 3 items. `blank query finds nothing` · `'  '` → `[]`.

### 3. Embedding uses the assistant catalogue: backend
Files: `backend/src/modules/assistant/embedding/embedding.service.ts`, `embedding/listing-chunks.ts`, `index.ts`.
Tests (new file `backend/tests/unit/assistant/embedding.places.test.ts`; slice-01 tests stay untouched):
- `near line includes cafés` · `buildListingText` with nearby `[transport stop, café]` → `Near: <stop> (transport), <café> (cafe)`.
- `near line follows the assistant order` · nearby given as `[sights, cafe, grocery]` → text order grocery, cafe, sights.
- `embedding asks for every assistant category within range` · fake `geo.places.nearest` called with
  `ASSISTANT_PLACE_CATEGORIES`; a café at 900 m is left out, one at 300 m is kept (`DEFAULT_NEARBY_M` = 800).
- `listing text has no distances` · text contains neither `300` nor `m)`.

## Done
`npm run build` and `npx vitest run` pass in `backend/`. No existing test file is edited.

## Risks / calls to check
- C1 Two catalogues now exist (public 4 categories; assistant 7). Merging them needs a separate spec that changes the API and
  the frontend together, after approval.
- C2 `AssistantPlaces.nearest` repeats the ~15-line loop of `nearestPlaces` instead of editing `places.model.ts`
  (`shortcut: duplicates nearestPlaces; merge after the human approves touching the places module`).
- C3 Overpass quality: ~20 places have only "Tampere" as address; some names are odd. The human skim is the only check.
- C4 Attribution "© OpenStreetMap contributors" must appear wherever the UI shows a place from this file.
- C5 Places live in code (JSON), not in a DB table, like the existing `PLACES` and campuses. Option if the human wants a
  table: migration `assistant_places` + loader into `AssistantPlaces` at startup (needs the human to apply SQL on the shared
  DB; the JSON would stay the reviewed source or be dropped). Decided 2026-11-24: keep in code. Why (checked with
  CodeGraph): `PlacesService` has no route and no persisted reference; its only consumers are `HousingService.search/recommend`
  (in-memory `nearest` per listing) and `EmbeddingService`; `list()` has no production caller. ~106 read-only rows, scanned
  in memory. Revisit when: places need runtime editing (admin CRUD), exceed a few thousand rows, or distance filtering moves
  into SQL (that is the real scaling limit: `HousingService.search` loads all published points and loops in JS).
- C6 Slice 03 stores cited ids in `assistant_messages.cited_sources` (jsonb): store a title snapshot with the id, so an old
  chat still reads correctly if a place is later removed from the file.

## For frontend (memo)
- No change. No endpoint changes, no new response fields. Chips keep the 4 categories.
- Later (slice 03): when a chat answer cites a place, show "© OpenStreetMap contributors" next to OSM places (ids start with `osm-`).
