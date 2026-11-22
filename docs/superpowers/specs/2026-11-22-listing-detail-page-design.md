# Listing detail page (`/listings/:id`): design

Status: draft for builder (UI by Argon via Orca, backend by Opus)
Branch: `feature/listing-detail-page` (from `integrate_backend`)

## Why

Students browse homes on Explore, but a card only shows one photo and the
monthly costs. Before saving or shortlisting a home they need everything about
it on one page: all photos, what is inside, what is around it, how far each
campus is, and what else is similar. The page is modelled on Redfin's listing
page (photo header, "About this home", "Around this home", "Schools",
"Property details", "Similar homes"), adapted to student rentals in Tampere.

Success: from any Explore card or map marker, one click opens a page that
answers "can I afford it, what do I get, how do I get to campus" without
going back to the list, and the URL can be shared or reloaded.

## Goals

- A shareable route `/listings/:id` that loads one listing straight from the API.
- Six sections, top to bottom: About this home, Around this home, Lifestyle,
  Schools, Property details, Similar homes.
- Entry points from Explore: a "View details" link on each housing card and in
  the map marker popup.
- Main actions on the page: Save (existing `FavoriteButton`) and Back to Explore.

## Non-goals

- Contacting the landlord, booking a viewing, applying. The app has no
  messaging; do not add fake buttons for it.
- Real transit timetables or road routing. Commute numbers are the backend's
  straight-line estimates.
- A text list of nearby places ("R-Kioski 200 m"). Places exist only as map
  tiles; there is no places API.
- Walk Score / Transit Score style ratings.
- Landlord profile page (`/api/users/:id`).
- Changing Home page or Saved page cards to link here (later).
- Any change to the Explore card's existing click behaviour.

## Anti-goals (fail even if it "works")

- Showing invented data: no fake commute, ratings, year built, floor, etc.
  Show only fields the API returns; hide a row when its value is null.
- Commute numbers without an "estimate" label.
- A second source of distance (OSRM) on this page that disagrees with the
  backend numbers.
- Breaking the Explore card: clicking the card body must still select the home
  on the map.

## Constraints

- Frontend: React 19 + react-router, Vite, existing CSS tokens (`--accent`,
  etc.) with dark mode, no new dependencies. Follow the patterns in
  `frontend/src/services/*` (fetch, a private `requireSuccess` that each
  service file defines for itself, and `read*` validators in `lib/housing.ts`)
  and existing components.
- Must work at 390 px width with no horizontal scroll, keyboard reachable,
  meaningful headings (`h1` = listing name, `h2` per section).
- The page imports MapLibre, so it must be lazy-loaded like `ExplorePage`
  (`App.tsx` uses `lazy()` for the explorer).
- No writes to the shared Supabase DB for testing. Use the mocked-fetch test
  pattern already used in `*.test.tsx`.
- Backend work is done (see below). The UI builder must not edit `backend/`.

## Approaches considered

1. **Frontend page over existing APIs** (chosen). `GET /api/listings/:id`,
   `GET /api/distance?housing_id=` and `GET /api/listings` (filtered) already
   return everything. Only backend
   change: add a driving estimate. Smallest change, no new endpoint to
   maintain.
2. **New backend `GET /api/listings/:id/similar`.** Cleaner "similar" logic
   and one request, but it adds an endpoint, tests and docs for something the
   search API can already approximate. Revisit if the similar list needs
   ranking the search API cannot express.
3. **One aggregate endpoint `GET /api/listings/:id/detail`** returning listing,
   commutes and similar together. Fewer requests, but couples three features
   into one response and duplicates existing endpoints. Rejected.

## Backend (done by Opus on this branch)

`Commute` gained `driving_minutes` (30 km/h + 5 min parking, straight-line
like the others). Response of `GET /api/distance?housing_id=<uuid>`:

```json
{
  "origin": { "latitude": 61.49, "longitude": 23.78 },
  "distances": [
    {
      "destination": { "id": "tamk-main", "institution": "TAMK", "campus": "Main Campus",
        "display_name": "TAMK — Main Campus", "address": "Kuntokatu 3, 33520 Tampere",
        "latitude": 61.5041278, "longitude": 23.8083919 },
      "distance_km": 1.96, "walking_minutes": 25, "cycling_minutes": 8,
      "transit_minutes": 11, "driving_minutes": 9
    }
  ]
}
```

Four destinations (TAU City Centre, TAU Hervanta, TAMK Main, TAMK Mediapolis),
nearest first. Draft listings are visible only to owner/admin, so send the
session token when there is one (same as the listing request).

Listing amenities now come with catalogue fields:
`{ id, key, name, category: basic|kitchen|building|outdoor|safety, icon }`.
The listing cache in Redis lives 5 minutes, so a listing may briefly come back
with only `{ id, name }`: treat a missing category as "Other".

## Data the page uses

| Need | Source |
|---|---|
| Listing | `GET /api/listings/:id` (optional auth; with auth it carries `budget_status`, `remaining`, `over_by`) |
| Commutes | `GET /api/distance?housing_id=:id` (optional auth) |
| Similar homes | `GET /api/listings?housing_type=…&max_total=…&bbox=…&page_size=12` |

`404` from the listing request → render the existing "not found" style page
inside this route (not a redirect). Other errors → an inline error with Retry.
Commutes and similar homes load independently; their failure only affects
their own section.

## Page layout

Desktop (≥ 960 px): photo gallery full width, then two columns: sections on
the left, a sticky summary card on the right. Tablet/phone: one column, the
summary card sits right under the gallery (not sticky).

```
┌ Navigation ──────────────────────────────────────────────┐
│ ← Back to Explore                                         │
│ ┌──────────── large photo ─────────────┐┌─ thumb ┐┌ thumb┐│
│ │                                      │├─ thumb ┤├ +5   ││
│ └──────────────────────────────────────┘└────────┘└──────┘│
│ Kaleva Demo Apartment                     ┌ Summary ─────┐│
│ Kalevantie 4, Tampere · Private apartment │ €812 / month │ │
│ 2 bd · 1 ba · 56 m²                       │ within budget│ │
│                                           │ [♥ Save]     │ │
│ About this home                           │ Available …  │ │
│ Around this home   (mini map)             └──────────────┘ │
│ Lifestyle          (amenity groups)                        │
│ Schools            (4 campuses × 4 modes)                  │
│ Property details   (fact table)                            │
│ Similar homes      (up to 4 cards)                         │
└──────────────────────────────────────────────────────────┘
```

## Sections

**Header + gallery.** Photos sorted by `display_order`, `urls.large` for the
main photo, `urls.medium`/`thumb` for the rest. Clicking a photo opens a
full-screen viewer (native `<dialog>`, arrow keys + Esc, focus returns to the
trigger; the comparison dialog in `HousingComparison.tsx` is the pattern).
No photos → the existing placeholder from `CardImage`. Below: `h1` name,
address + city, housing type label (`HOUSING_TYPES`), "2 bd · 1 ba · 56 m²".
If `status` is not `published` (owner/admin view), show a status badge.

**Summary card.** Monthly total (`money(total)`), the line "Rent, utilities
and internet", `HousingAffordability` when signed in with a budget,
otherwise a link "Set a budget" to `/budget` (signed in) or `/login`.
`FavoriteButton`. Deposit and "Available from" when not null.

**About this home.** `description` (preserve line breaks; long text clamps
to ~6 lines with a "Show more" toggle). Owner line: "Listed by {owner.name}
· {listing_count} listings" when `owner` is set. "Listed {date}" from
`published_at`.

**Around this home.** A small map (about 320 px tall) built on the existing
`MapPanel`: this listing as the only housing marker and selected, the four
campuses from the commutes response as destination markers, the POI chips
(Cafés, Groceries, Kiosks, Sights) as they are. No route line. If the
commutes request fails, show the map with the home only.
`MapPanel` takes frontend `Destination` objects (`{ id, institution, campus,
displayName, coordinates: { lat, lng } }`); map the API destinations to that
shape in the service layer.

**Lifestyle.** The listing's amenities grouped by `category` with readable
headings (Basics, Kitchen, Building, Outdoor, Safety, Other), in that order,
empty groups hidden. The frontend has no amenity icon set, so show text
only and ignore `icon`. No amenities → "The landlord has not listed any
amenities."

**Schools.** One row per campus, nearest first: campus name, institution,
distance ("1.96 km"), then walking, cycling, bus/tram, car minutes. A short
note under the table: "Estimated from straight-line distance and average
speeds, not timetables." If Explore passed a destination (see entry points),
highlight that row. Loading → skeleton rows; error → "Commute estimates are
unavailable" + Retry. On phones the table becomes stacked rows; it must not
scroll horizontally.

**Property details.** A fact list (`<dl>`), rows hidden when null:
Housing type, Bedrooms, Bathrooms, Size (m²), Cost per m² (`cost_per_m2`),
Rent, Utilities, Internet, Monthly total, Deposit, Available from, Listed on,
Last updated.

**Similar homes.** Up to 4 published listings, excluding this one:
1. Request `GET /api/listings?housing_type=<same>&max_total=<total×1.2>&bbox=<±0.03° lat, ±0.06° lng around the home>&page_size=12`.
2. Keep those with `total ≥ total×0.8`, drop the current id, order by
   absolute difference in `total`, take 4.
3. Fewer than 4 → repeat without `bbox`, merge without duplicates.
4. None → hide the whole section.
Cards: reuse `HomeHousingCard`. Its only action today is a `<button>` labelled
"Explore" calling `onExplore`. Decision (Opus): add an optional `href` prop;
when given, the action renders as a router `<Link>` labelled "View details"
to that URL instead of the button. Home page and `CardPaginator` keep the
current button, so their tests do not change.
Send the session when there is one so cards carry budget status.

## Entry points

- `HousingCard` (Explore list): add a "View details" link to
  `/listings/:id`, separate from the card's select button. The card's select
  behaviour stays.
- `MapPanel` housing popup: add a "View details" link. Decision (Opus): add an
  optional prop `detailsHref?: (housingId: string) => string`; the link renders
  only when it is passed. Explore passes it (via `TampereMap`); the detail
  page's mini map does not, so it never links to itself.
- When Explore has a destination selected, carry it:
  `/listings/:id?destination=tamk-main` (used only to highlight the Schools row).
  `HousingList` does not receive the selected destination today; pass it down
  from `ExplorePage`. Explore's static list (`data/destinations.ts`) has only 3
  campuses, so `tamk-mediapolis` can never be passed from Explore; that is fine,
  do not change that list in this work. An unknown `destination` value is
  ignored.
- "Back to Explore" goes to `/explore` (browser back is fine if the user came
  from Explore; otherwise link to `/explore`).

## What the builder needs to add (frontend)

- Route `/listings/:id` in `App.tsx`, lazy-loaded.
- `fetchListing(id, session?)` in `housingService.ts`, using `readListing`.
- Widen the frontend `Amenity` type to `{ id, name, key?, category?, icon? }`
  (optional because of the Redis cache above) and keep `isAmenity` accepting
  both shapes; validate `category` only when present.
- `fetchCommutes(housingId, session?)` (new file or `routingService.ts`'s
  neighbour), with a `read*` validator; add `driving_minutes` to the frontend
  `Commute` type and `isCommute` so Explore keeps validating.
- The page component and section components, plus CSS in the existing style.
- Tests (vitest + Testing Library, mocked fetch like `ExplorePage.test.tsx`):
  page renders listing data; 404 shows not found; amenities grouped and
  unknown category goes to Other; Schools shows 4 rows nearest first with
  the estimate note and survives a failed request; similar homes excludes the
  current id and hides when empty; Explore card still selects on click and has
  a working "View details" link.
- Playwright screenshots (desktop 1280 and phone 390, light and dark) saved
  under `docs/screenshots/` (gitignored, do not commit them).

## Left to the builder

Visual design within the existing look, component split, skeleton design,
exact breakpoints, copy wording beyond what is given, whether the gallery
viewer is its own component.

## How to work

Read the code with codegraph (`codegraph_explore`) before editing; follow
ponytail (smallest complete change, reuse existing components, no new
dependencies). Run `npx tsc -b`, `npm run lint`, `npx vitest run` and
`npm run build` in `frontend/` before reporting done.
