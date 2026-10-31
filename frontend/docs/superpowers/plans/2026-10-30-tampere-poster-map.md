# Tampere Poster Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Leaflet MapPanel on `/explore` with an interactive SVG poster-style map of Tampere that shows city landmarks, infrastructure distances, and housing locations from the database.

**Architecture:** A Node.js build script pre-processes the 18MB Overpass JSON into a compact geographic data file served from `public/data/`. The rendering engine — ported from the existing `frontend/example/tampere-map/index.html` prototype — runs as an imperative TypeScript module that constructs the SVG DOM via refs. A React wrapper manages lifecycle, fetches data, handles interaction state (card popups, selection sync), and bridges housing option props into location pins. The original warm earthy palette is preserved intact.

**Tech Stack:** React 19, TypeScript, SVG (imperative DOM), Vite, Node.js (build script)

**Spec:** Design contract established through grilling session (conversation context). Source prototype: `frontend/example/tampere-map/index.html`.

## Global Constraints

- Preserve the original map's color palette exactly (`#F3EBDD` bg, `#D9E3E3` water, `#C62828` project pin, `#4B5320` POI pin, `#2F5D62` location pin)
- Load Cinzel + Montserrat from Google Fonts
- ViewBox: `0 0 1200 1380` (no footer)
- Max-width: 900px for the map container
- No logo, render placeholder, or footer sections
- Drop edit mode, toolbar, help sections
- "Show route" button present in card UI but non-functional (disabled)
- Pre-computed distances (no live OSRM calls on page load)
- CSS: co-located CSS file, project naming conventions. Map uses its own hardcoded palette (not CSS variables)
- Existing ExplorePage tests must pass with updated mock
- Leaflet CSS import in `main.tsx` and `leaflet`/`react-leaflet` packages left in place (may be used elsewhere later)

## Review Focus

1. **Housing options with coordinates outside Tampere** — pins should be hidden (not rendered on map) but listed in the panel as "outside the map." Test in Task 4: pass a HousingOption with Helsinki coordinates.
2. **Empty housing options array** — map renders with just POI pins, no crash, no empty "Locations" section in panel. Test in Task 4: render with `options={[]}`.
3. **Card positioning on resize** — card must reposition when window resizes while open. Test in Task 3: dispatch resize event with card open.
4. **Fetch abort on unmount** — if the component unmounts before map data finishes loading, the fetch must be aborted and no state update attempted. Handled via AbortController in Task 3.
5. **Keyboard navigation** — pins focusable with Tab, activatable with Enter/Space. Test in Task 3: tab to pin, press Enter, verify card opens.

---

## File Structure

```
frontend/
├── scripts/
│   └── process-map-data.mjs          # Build script: export.json → processed JSON
├── public/data/
│   └── tampere-map.json              # Pre-processed geographic data (generated, committed)
├── src/components/TampereMap/
│   ├── index.ts                      # Barrel export
│   ├── TampereMap.tsx                 # React wrapper: refs, fetch, interaction state, card JSX
│   ├── TampereMap.css                 # Container, card popup, SVG interaction styles
│   ├── TampereMap.test.tsx            # Component tests
│   ├── mapEngine.ts                  # Rendering engine: projection, SVG construction, collision
│   ├── mapEngine.test.ts             # Pure math tests
│   ├── mapData.ts                    # MAP_DATA: pins, colors, sections, pre-computed distances
│   └── mapTypes.ts                   # TypeScript types for all map data structures
├── src/pages/
│   ├── ExplorePage.tsx               # Modified: swap MapPanel → TampereMap
│   └── ExplorePage.test.tsx          # Modified: update mock
├── src/App.css                       # Modified: .explore-map overflow
└── index.html                        # Modified: add Google Fonts link
```

---

### Task 1: Pre-process Map Data

**Files:**
- Create: `frontend/scripts/process-map-data.mjs`
- Create: `frontend/public/data/tampere-map.json` (generated output, committed)

**Interfaces:**
- Consumes: `frontend/example/tampere-map/export.json` (raw Overpass API response, 18MB)
- Produces: `public/data/tampere-map.json` with shape:
  ```typescript
  type ProcessedMapData = {
    roads: { c: "arterial" | "minor" | "street"; n: string; g: [number, number][] }[];
    rails: [number, number][][];
    waterAreas: [number, number][][][];
    waterLines: [number, number][][];
    parks: [number, number][][][];
    buildings: [number, number][][];
    lakesFound: number;
  };
  ```

- [ ] **Step 1: Write `scripts/process-map-data.mjs`**

Port `processOverpass()` from index.html (lines 478-499) and `roadClass()` (lines 436-440) as pure functions. The script:
1. Reads `../example/tampere-map/export.json`
2. Iterates `json.elements`, classifies by tags, extracts geometry as `[lon, lat]` pairs
3. Rounds coordinates to 5 decimal places (~1m precision) to reduce file size
4. Fetches lake polygons for Näsijärvi and Pyhäjärvi from Nominatim (same URLs as index.html lines 458-477 — `polygon_geojson=1&polygon_threshold=0.00015`). On failure, log warning and continue.
5. Appends lakes to `waterAreas`
6. Writes JSON to `../public/data/tampere-map.json`
7. Prints counts per category

- [ ] **Step 2: Run the script**

Run: `cd frontend && node scripts/process-map-data.mjs`
Expected: `public/data/tampere-map.json` created. Console shows non-zero counts for roads, water, parks. File size < 8MB.

- [ ] **Step 3: Verify output shape**

Run: `cd frontend && node -e "const d=JSON.parse(require('fs').readFileSync('public/data/tampere-map.json','utf8')); console.log('roads:', d.roads.length, 'rails:', d.rails.length, 'water:', d.waterAreas.length, 'parks:', d.parks.length, 'buildings:', d.buildings.length, 'lakes:', d.lakesFound)"`
Expected: Non-zero counts. `lakesFound` = 2 (or 0 with warning if Nominatim was unreachable).

- [ ] **Step 4: Commit**

```bash
git add frontend/scripts/process-map-data.mjs frontend/public/data/tampere-map.json
git commit -m "feat(map): pre-process Overpass data for Tampere poster map"
```

---

### Task 2: Map Rendering Engine + Static Config

**Files:**
- Create: `frontend/src/components/TampereMap/mapTypes.ts`
- Create: `frontend/src/components/TampereMap/mapData.ts`
- Create: `frontend/src/components/TampereMap/mapEngine.ts`
- Test: `frontend/src/components/TampereMap/mapEngine.test.ts`

**Interfaces:**
- Consumes: `ProcessedMapData` type (fetched JSON)
- Produces:
  - `MapEngine` class:
    - `init(svg: SVGSVGElement): void` — create layer `<g>` elements
    - `renderBaseMap(data: ProcessedMapData): void` — water, parks, roads, rail, blocks, trees
    - `renderPins(dist: Record<string, string>): void` — POI pins, labels, parcel, leaders
    - `renderPanel(dist: Record<string, string>): void` — section headings, distance rows with `data-id` + `.srow` class
    - `renderRoadLabels(): void` — text along road paths
    - `renderNeighbourhoods(): void` — faint district names
    - `addLocationPins(pins: LocationPin[], dist: Record<string, string>): void` — teal pins for housing
    - `clearLocationPins(): void`
    - `setHighlight(id: string | null): void` — add/remove `.hot` class, scale pin
    - `projectPoint(lon: number, lat: number): [number, number]` — for runtime pin projection
    - `isInFrame(lon: number, lat: number): boolean` — check if point is visible on map
    - `destroy(): void` — cleanup
  - `MAP_DATA` constant with project, sections, 11 POI pins, neighbourhoods, colors
  - `PRECOMPUTED_DISTANCES: Record<string, string>` — e.g. `{ station: "0.6 km", tays: "2.8 km", ... }`
  - `PRECOMPUTED_META: Record<string, { straightM: number; roadM: number | null; durS: number | null }>` — for card detail display
  - Exported pure functions: `merc()`, `invMerc()`, `haversine()`

**mapTypes.ts** — types for `ProcessedMapData`, `PinDef`, `LocationPin`, `MapColors`, `Rect`, `ProjectionParams`.

**mapData.ts** — hardcode `MAP_DATA` from index.html lines 202-255. Hardcode `PRECOMPUTED_DISTANCES` and `PRECOMPUTED_META` by running the original HTML once and reading the rendered values. Skip `renderSrc` field (no render image).

**mapEngine.ts** — port from index.html, organized by section:

| Function group | Source lines | Notes |
|---|---|---|
| Helpers: `el()`, `clear()`, `mulberry32()`, `r1()` | 264-295 | `el()` uses `document.createElementNS` |
| Projection: `merc()`, `invMerc()`, `setupProjection()`, `P()`, `Pinv()` | 298-315 | Export `merc`/`invMerc`/`haversine` for tests |
| Geometry: `clipRing()`, `clipLine()`, `simplify()`, `toPath()`, `ringsToPath()`, `linesOf()`, `pointInRing()` | 318-385 | Pure math, no DOM |
| Collision: `rect()`, `inflate()`, `overlap()`, `inBounds()`, `cost()` | 558-569 | Track obstacles in instance state |
| drawMap (base layers) | 635-716 | Water, parks, roads, rail, blocks (canvas occupancy), trees |
| drawParcel + drawPins | 722-798 | Collision-aware label placement. Pins get `class="pin"`, `data-id`, `tabindex="0"`, `role="button"` |
| drawPanel | 584-610 | Rows get `class="srow"`, `data-id`. Highlight rect gets `class="hl"` |
| drawRoadLabels | 800-879 | textPath along road paths |
| drawNeighbourhoods | 880-889 | Faint uppercase district names |

Key adaptations:
- Skip `drawLogo()`, `drawRender()`, `drawFooter()` — don't call them
- `ZONE.logo`, `ZONE.panel`, `ZONE.render`, `ZONE.footer` still exist as collision avoidance rectangles in `zones()` — keeps pins/labels from overlapping those areas. Remove `ZONE.logo` and `ZONE.render` from `zones()` since we don't draw them (frees up space for pins).
- `addLocationPins()`: same logic as `locationToPin()` from index.html lines 1291-1303. Renders teal pins (`C.pinLocation`). Adds "Locations" section to panel if any exist. Calls `renderPins()` + `renderPanel()` to re-render with new pins included.
- `isInFrame()`: port from index.html line 1304-1307.

- [ ] **Step 1: Write failing test for projection roundtrip**

```typescript
// mapEngine.test.ts
import { describe, expect, test } from 'vitest';
import { merc, invMerc, haversine } from './mapEngine';

describe('projection math', () => {
  test('merc/invMerc roundtrip preserves coordinates', () => {
    const [x, y] = merc(23.77, 61.494);
    const [lon, lat] = invMerc(x, y);
    expect(lon).toBeCloseTo(23.77, 4);
    expect(lat).toBeCloseTo(61.494, 4);
  });

  test('haversine returns known distance', () => {
    // Tampere station to Nokia Arena ≈ 540m
    const d = haversine(
      { lat: 61.4986, lon: 23.7736 },
      { lat: 61.4939, lon: 23.7772 }
    );
    expect(d).toBeGreaterThan(400);
    expect(d).toBeLessThan(700);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/components/TampereMap/mapEngine.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Create mapTypes.ts, mapData.ts, mapEngine.ts**

Implement all three files. The engine is ~800 lines ported from the prototype. Export `merc`, `invMerc`, `haversine` as named exports for testing. The `MapEngine` class is the default export.

To obtain `PRECOMPUTED_DISTANCES` and `PRECOMPUTED_META`: open `frontend/example/tampere-map/index.html` in a browser, wait for distances to load, then inspect `DIST` and `META` in the console. Hardcode the values in `mapData.ts`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npx vitest run src/components/TampereMap/mapEngine.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/TampereMap/mapTypes.ts frontend/src/components/TampereMap/mapData.ts frontend/src/components/TampereMap/mapEngine.ts frontend/src/components/TampereMap/mapEngine.test.ts
git commit -m "feat(map): add Tampere poster map rendering engine with projection, geometry, and SVG layer construction"
```

---

### Task 3: React Component + Interaction + CSS

**Files:**
- Create: `frontend/src/components/TampereMap/TampereMap.tsx`
- Create: `frontend/src/components/TampereMap/TampereMap.css`
- Create: `frontend/src/components/TampereMap/index.ts`
- Modify: `frontend/index.html:4` — add Google Fonts `<link>` for Cinzel + Montserrat
- Test: `frontend/src/components/TampereMap/TampereMap.test.tsx`

**Interfaces:**
- Consumes: `MapEngine` (Task 2), `ProcessedMapData`, `MAP_DATA`, `PRECOMPUTED_DISTANCES`, `PRECOMPUTED_META`, `haversine` (all from Task 2)
- Produces: `TampereMap` default export with props:
  ```typescript
  type TampereMapProps = {
    options: HousingOption[];
    selectedHousingId: string | null;
    onSelectHousing: (id: string) => void;
  };
  ```

**TampereMap.tsx structure:**

State: `mapData: ProcessedMapData | null`, `openPinId: string | null`, `loading: boolean`, `error: string | null`

Refs: `containerRef` (div), `svgRef` (SVGSVGElement), `engineRef` (MapEngine instance), `cardRef` (card div for positioning)

Lifecycle:
- `useEffect` #1 (mount): fetch `/data/tampere-map.json` with AbortController. On success, instantiate `MapEngine`, call `init(svg)`, then `renderBaseMap`, `renderPanel`, `renderPins`, `renderRoadLabels`, `renderNeighbourhoods`. On unmount, abort fetch + call `engine.destroy()`.
- `useEffect` #2 (options change): convert `HousingOption[]` → `LocationPin[]`, call `engine.clearLocationPins()` then `engine.addLocationPins()`.
- `useEffect` #3 (selectedHousingId change): call `engine.setHighlight("housing:" + id)`.

Event handling:
- Attach SVG event listeners in the engine's `init()` method. The engine accepts callback functions: `onPinClick: (id: string) => void` and these are wired to update `openPinId` state.
- Actually, cleaner approach: attach a single `click` handler on the SVG element from React. Use event delegation: `e.target.closest('[data-id]')` to find the clicked pin/row. This keeps event handling in React land.
- Hover: CSS-only via `.pin:hover` / `.srow:hover` where possible. For `.hot` class toggle (needed for labels and scale transforms), use `pointerover`/`pointerout` listeners on the SVG element from React.
- Keyboard: `keydown` on SVG for Enter/Space on focused `.pin` elements.
- Escape: `useEffect` with `document.addEventListener('keydown', ...)` to close card.
- Resize: `useEffect` with `window.addEventListener('resize', repositionCard)`.

Card popup (JSX):
```tsx
{openPinId && (
  <div ref={cardRef} className="tampere-card" style={{ left, top }}>
    {/* Category chip */}
    {/* Name (h3) */}
    {/* Description */}
    {/* Distance details (dl) */}
    {/* Action buttons: Show route (disabled), Google Maps link, Copy coords */}
  </div>
)}
```

Card positioning: port `positionCard()` logic from index.html lines 1145-1158. Calculate position relative to the clicked pin's SVG bounding rect vs the container rect. Flip left/right if overflowing.

**TampereMap.css** — port from index.html:
- Container: `.tampere-map { position: relative; max-width: 900px; }`, `.tampere-map__svg { display: block; width: 100%; height: auto; }`
- Card: port all `.card` styles from index.html lines 46-71. Rename to `.tampere-card` to avoid collision.
- SVG interaction: `.tampere-map__svg .pin { cursor: pointer; outline: none; }`, `.plabel.hot text:first-child { fill: #1F1A15; }`, `.srow .hl` transition, `.plabel.hot text { stroke-width: 7px; }`
- Mobile: `@media (max-width: 560px)` card fixed at bottom
- Loading: `.tampere-map__loading` centered text
- Reduced motion: `@media (prefers-reduced-motion: reduce)` disable transitions

**index.ts:**
```typescript
export { default } from './TampereMap';
```

**index.html** — add before `</head>`:
```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Montserrat:wght@400;500;600;700;800&display=swap" rel="stylesheet">
```

- [ ] **Step 1: Write failing smoke test**

```typescript
// TampereMap.test.tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, test, vi, beforeEach } from 'vitest';
import TampereMap from './TampereMap';

const emptyMapData = { roads: [], rails: [], waterAreas: [], waterLines: [], parks: [], buildings: [], lakesFound: 0 };

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(emptyMapData) });
});

test('renders loading state then SVG', async () => {
  render(<TampereMap options={[]} selectedHousingId={null} onSelectHousing={() => {}} />);
  expect(screen.getByText(/loading/i)).toBeInTheDocument();
  expect(await screen.findByRole('img', { name: /location map/i })).toBeInTheDocument();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/components/TampereMap/TampereMap.test.tsx`
Expected: FAIL — module not found

- [ ] **Step 3: Create TampereMap.tsx, TampereMap.css, index.ts. Add Google Fonts to index.html.**

- [ ] **Step 4: Write keyboard navigation test (Review Focus item 5)**

```typescript
test('pin opens card on Enter keypress', async () => {
  // render with real map data that produces a pin
  // find a .pin element, focus it, press Enter
  // verify card content appears
});
```

- [ ] **Step 5: Write card reposition on resize test (Review Focus item 3)**

```typescript
test('card repositions on window resize', async () => {
  // open a card, record position
  // dispatch resize event
  // verify positionCard was called (or card style changed)
});
```

- [ ] **Step 6: Run all component tests**

Run: `cd frontend && npx vitest run src/components/TampereMap/`
Expected: All PASS

- [ ] **Step 7: Commit**

```bash
git add frontend/src/components/TampereMap/TampereMap.tsx frontend/src/components/TampereMap/TampereMap.css frontend/src/components/TampereMap/index.ts frontend/src/components/TampereMap/TampereMap.test.tsx frontend/index.html
git commit -m "feat(map): add TampereMap React component with detail cards, keyboard nav, and interaction"
```

---

### Task 4: Housing Integration + ExplorePage Swap

**Files:**
- Modify: `frontend/src/components/TampereMap/TampereMap.tsx` — add housing→pin conversion
- Modify: `frontend/src/pages/ExplorePage.tsx:5,280-287` — swap MapPanel → TampereMap
- Modify: `frontend/src/pages/ExplorePage.test.tsx:19-29` — update mock
- Modify: `frontend/src/App.css` — adjust `.explore-map` for poster aspect ratio
- Test: `frontend/src/components/TampereMap/TampereMap.test.tsx` (add housing tests)

**Interfaces:**
- Consumes: `TampereMap` (Task 3), `MapEngine.addLocationPins()` / `clearLocationPins()` / `isInFrame()` (Task 2), `HousingOption` type from `lib/housing`, `filteredOptions` / `visibleSelectedHousingId` / `setSelectedHousingId` from ExplorePage state
- Produces: Working `/explore` page with poster map showing housing pins

**Housing → LocationPin conversion (inside TampereMap.tsx):**

In `useEffect` #2, map `options` prop to `LocationPin[]`:
```typescript
const pins: LocationPin[] = options.map(opt => ({
  id: "housing:" + opt.id,
  name: opt.name || opt.location.address.split(",")[0].trim(),
  lat: opt.location.latitude,
  lon: opt.location.longitude,
  address: opt.location.address,
  info: [opt.location.address, [opt.location.postal_code, opt.location.city].filter(Boolean).join(" ")].filter(Boolean).join(", "),
  sourceId: opt.id,
}));
```

Pass to `engine.addLocationPins(pins, dist)`. The engine renders teal pins for those inside the frame, and adds a "Locations" section to the panel listing all with distances.

**Selection sync:**
- Pin click: when `onPinClick` fires with `id = "housing:xxx"`, call `onSelectHousing(pin.sourceId)`.
- Prop change: when `selectedHousingId` changes, call `engine.setHighlight("housing:" + selectedHousingId)`.

**ExplorePage.tsx changes:**
- Line 5: `import TampereMap from "../components/TampereMap"` (replace MapPanel import)
- Lines 280-287: replace `<MapPanel>` JSX:
  ```tsx
  <section className="explore-map" aria-label="Housing map">
    <TampereMap
      options={filteredOptions}
      selectedHousingId={visibleSelectedHousingId}
      onSelectHousing={setSelectedHousingId}
    />
  </section>
  ```
- Keep `destinations`, `destinationId`, `selectedDestinationId` state — still used by `HousingSearchBar` for the destination filter dropdown.

**ExplorePage.test.tsx changes (lines 19-29):**
```typescript
vi.mock("../components/TampereMap", () => ({
  default: () => <div data-testid="map-panel">Map</div>,
}));
```
Keep `data-testid="map-panel"` to minimize changes to existing test assertions.

**App.css changes:**
- `.explore-map`: add `overflow-y: auto` so the poster map scrolls independently when taller than viewport.

- [ ] **Step 1: Write failing test for housing pins**

```typescript
// TampereMap.test.tsx (append)
test('converts housing options to location pins', async () => {
  const option = {
    id: 'h1', name: 'Test Apt',
    location: { id: 'loc1', address: 'Hämeenkatu 10', city: 'Tampere', postal_code: '33100', country: 'Finland', latitude: 61.497, longitude: 23.764 },
    rent: 500, utilities: 50, internet: 20, total: 570,
    bedrooms: 1, bathrooms: 1, size_m2: 30, housing_type: 'studio' as const,
    description: null, images: [], amenities: [], status: 'no_budget' as const,
  };
  const onSelect = vi.fn();
  render(<TampereMap options={[option]} selectedHousingId={null} onSelectHousing={onSelect} />);
  // After map renders, verify a teal pin element exists for the housing option
});
```

- [ ] **Step 2: Write test for empty options (Review Focus item 2)**

```typescript
test('renders without crash when options is empty', async () => {
  render(<TampereMap options={[]} selectedHousingId={null} onSelectHousing={() => {}} />);
  const svg = await screen.findByRole('img', { name: /location map/i });
  expect(svg).toBeInTheDocument();
  // No "Locations" section header in the SVG panel
});
```

- [ ] **Step 3: Write test for out-of-bounds housing (Review Focus item 1)**

```typescript
test('housing outside Tampere is not shown as pin on map', async () => {
  const helsinkiOption = {
    ...baseOption,
    id: 'h-helsinki',
    location: { ...baseOption.location, latitude: 60.17, longitude: 24.94 }, // Helsinki
  };
  render(<TampereMap options={[helsinkiOption]} selectedHousingId={null} onSelectHousing={() => {}} />);
  // After render, no pin with data-id="housing:h-helsinki" in the SVG
  // But "Locations" section in panel shows it as "outside the map"
});
```

- [ ] **Step 4: Run tests to verify they fail**

Run: `cd frontend && npx vitest run src/components/TampereMap/TampereMap.test.tsx`
Expected: FAIL — housing pin logic not implemented yet

- [ ] **Step 5: Implement housing→pin conversion in TampereMap.tsx**

Add the `useEffect` for options, the `LocationPin` conversion, and the `onSelectHousing` callback wiring.

- [ ] **Step 6: Swap MapPanel in ExplorePage.tsx**

Replace import and JSX as described above.

- [ ] **Step 7: Update ExplorePage.test.tsx mock**

Replace MapPanel mock with TampereMap mock.

- [ ] **Step 8: Adjust App.css**

Add `overflow-y: auto` to `.explore-map`.

- [ ] **Step 9: Run full test suite**

Run: `cd frontend && npx vitest run`
Expected: All PASS

- [ ] **Step 10: Commit**

```bash
git add frontend/src/components/TampereMap/ frontend/src/pages/ExplorePage.tsx frontend/src/pages/ExplorePage.test.tsx frontend/src/App.css
git commit -m "feat(map): integrate housing options as location pins and replace Leaflet MapPanel"
```
