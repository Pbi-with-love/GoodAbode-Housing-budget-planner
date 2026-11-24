# 01b · Places catalogue: OSM cafés, kiosks, supermarkets, sights (backend)

Status: draft for human review · 2026-11-24 · Depends on: nothing · Runs after 01 (new categories change the listing text hash,
so the next embed run re-embeds those listings) · Shared names: `00-backend-inventory.md`.

## Why
The assistant must answer "which home is near a café?" and "how far is home X from Tampere Hall?" with real distances.
Today `PlacesService` knows 28 hand-picked places in 4 categories. The map's other POIs (cafés, kiosks, sights) come from
OpenFreeMap tiles in the browser, so the backend has no data for them.

## Decisions (human, 2026-11-24)
- MVP: scrape **once** from OpenStreetMap (Overpass), keep forever. No refresh job, no import pipeline, no "as of" line.
  Small errors are fine: distances are already straight-line estimates.
- Distances reuse existing code only: `nearestPlaces` / `PlacesService.nearest`, `distanceMetres`, `walkingMinutes`.
- Opus fetches the data (task 1), the human skims the file once before commit. Builders never call Overpass.
- Not n8n, no script, no new dependency.

## Scope / out of scope
In: data file, 3 new categories, supermarkets added to `grocery`, name lookup on `PlacesService`, wording and OpenAPI
updates. Out: chat tool wrapping (03), embedding lines (01 task 5 already iterates `PLACE_CATEGORIES`), any frontend
change (FE keeps its own 4 chips).

## Design
- New categories appended (order matters for `Near:` lines): `PLACE_CATEGORIES = ['transport', 'grocery', 'hospital',
  'kindergarten', 'cafe', 'kiosk', 'sights']`.
- Data: `backend/src/modules/places/osm-pois.json` (inside `src/` because `rootDir` is `./src`; imported with
  `with { type: 'json' }`, `resolveJsonModule` is already on). Shape:
  `{ "source": "© OpenStreetMap contributors (ODbL), via Overpass API", "fetched_at": "YYYY-MM-DD", "places": Place[] }`
  where `Place.id` = `osm-<node|way>-<id>` and `category` ∈ `grocery | cafe | kiosk | sights`.
- `PLACES` = existing hand-picked list + `osm-pois.json` places, **validated once at module load with Zod** (bad file →
  throw at startup, never silently skipped). Duplicates by id are a load error.
- `PlacesService.findByName(query: string, limit = 5): Place[]`: case- and diacritic-insensitive substring match on
  `name` (`ä` = `a`), exact matches first, then by name; empty/blank query → `[]`. The chat tool (03) then calls the
  existing `distanceMetres(listingPoint, place)` + `walkingMinutes`. No match → the tool says "no data", never guesses.
- Labels: `PLACE_CATEGORY_LABELS` adds `cafe: 'café'`, `kiosk: 'kiosk or convenience store'`, `sights: 'sight'`.
- User-facing messages listing the categories are built from `PLACE_CATEGORIES` (no hand-written list), so they stay in
  sync: `housing.schema.ts:38` and `:138`, OpenAPI descriptions at `openapi.ts:736` and `:761`.
- Recommendation score formula unchanged (70/30); new categories simply become valid `near` values.

## Tasks

### 1. Fetch the data — Opus (not a builder task), before test-writer runs
One Overpass request (`https://overpass-api.de/api/interpreter`), bbox Tampere urban area `61.40,23.60,61.56,23.95`,
nodes and ways (`out center`) with a `name` tag:
- `grocery`: `shop=supermarket`
- `cafe`: `amenity=cafe`, `shop=bakery`
- `kiosk`: `shop=kiosk`, `shop=convenience`
- `sights`: `tourism=attraction|museum`, `historic=monument`, `amenity=theatre`
Keep at most ~25 per category, preferring those closest to the city centre, the 4 campuses and the demo listings'
areas; address from `addr:street` + `addr:housenumber` + `addr:postcode` + "Tampere" (fallback: "Tampere");
coordinates rounded to 5 decimals. Drop places whose name duplicates a hand-picked one in the same category. Human
skims the file, then it is committed as `chore(places): add OSM POI snapshot`.

### 2. Catalogue load + validation — backend
Files: `backend/src/modules/places/places.model.ts`, `places.service.ts`, `osm-pois.json` (from task 1).
Tests (`backend/tests/unit/places/places.service.test.ts`, `places.model.test.ts`):
- `every category has at least one place` · (existing test, now covers 7 categories) → passes for cafe, kiosk, sights.
- `loads OSM places with their osm id` · `list('cafe')` → non-empty, every id matches `/^osm-(node|way)-\d+$/`.
- `rejects a malformed catalogue` · `parseCatalogue({ places: [{ id: 'x', name: '', category: 'cafe', … }] })` →
  throws (empty name); also throws for `category: 'bar'`, latitude 200, and a duplicate id.
- `keeps every place inside Tampere` · all places → latitude 61.40–61.56, longitude 23.60–23.95.
- `nearest finds a café` · `nearest(TAMK main campus point, ['cafe'])` → one item, `category: 'cafe'`,
  `distance_m` = `distanceMetres(point, item.place)`.
(`parseCatalogue(raw: unknown): Place[]` is the exported Zod loader the module calls at load time.)

### 3. Name lookup — backend
Files: `backend/src/modules/places/places.service.ts`.
Tests (`places.service.test.ts`, with a small injected catalogue via constructor arg `places?: readonly Place[]`,
default = the real `PLACES`):
- `finds by name ignoring case and diacritics` · catalogue has `Hatanpää Hospital`; query `hatanpaa` → that place.
- `exact match comes first` · `Tullikamari` and `Tullikamari Café`; query `tullikamari` → `Tullikamari` first.
- `limits results` · 8 matches, limit 3 → 3 items.
- `blank query finds nothing` · `'  '` → `[]`.

### 4. Labels and messages from the category list — backend
Files: `housing.recommendation.ts`, `housing.schema.ts`, `openapi.ts`, tests `housing.nearby.test.ts` (2 expected
messages updated by test-writer), `housing.recommendation.test.ts`.
Tests:
- `explains a café preference` · option with a café 200 m away, `near: ['cafe']`, radius 800 → reasons contain
  `200 m to <name> (café).`
- `rejects an unknown preference` (existing, message updated) · `near=bar` → `Preferences must be a comma-separated list
  of: transport, grocery, hospital, kindergarten, cafe, kiosk, sights.`
- `requires a preference` (existing, message updated) · no `near` → `Choose at least one preference: transport,
  grocery, hospital, kindergarten, cafe, kiosk or sights.`
- `accepts the new categories in search` · `GET /api/listings?near=cafe,sights` parses to `['cafe','sights']`.
- OpenAPI: `near` enum lists 7 values (existing openapi test pattern).

## Done
`npm run build` and `npx vitest run` pass in `backend/`. Existing GET behaviour for the 4 old categories is unchanged.

## Risks / calls to check
- C1 (my call) Supermarkets from OSM join the existing `grocery` category, so `near=grocery` results may change (more
  stores → more listings match). Say if `grocery` must stay hand-picked only.
- C2 (my call) ~25 per category keeps the file small (~100 places); `nearestPlaces` is a linear scan, fine at this size.
- C3 Overpass data quality: some names/addresses may be missing or odd; the human skim in task 1 is the only check.
- Attribution "© OpenStreetMap contributors" must appear wherever the UI shows a place from this file (memo).

## For frontend (memo)
- No change needed now. FE chips keep the 4 categories; the backend only returns `nearby` for requested categories, so
  `isNearbyPlace` never sees the new ones unless the UI asks for them.
- Later (if the UI adds café/kiosk/sights chips): extend FE `PLACE_CATEGORIES` in `frontend/src/lib/housing.ts` with
  labels/colours, and show "© OpenStreetMap contributors" next to OSM places.
