# All homes: a card grid of every available home

Date: 2026-12-05 · Status: design, ready for planning · Spec: Opus · Backend: Sonnet · Frontend: Antigravity (Gemini)

Decisions marked **(Opus call)** were settled by the spec writer from the request, the code and the research,
not by the user. Questions sent to the user/coordinator: none.

## 1. Intent

Explore stays the map-based search. Users (tenants, landlords, admins) also want a page that simply **shows every
home that is open for rent** as rich, scannable cards, like TOAS, Redfin or Zillow: photos, clear price and facts,
save, and a direct way to contact the landlord. The catalogue keeps growing, so the page loads in batches instead
of all at once (Explore today reads every page of `/api/listings` up front). Because the page is a wall of cards, it
must look brighter and livelier than the current single-tone UI while still clearly belonging to GoodAbode.

Success: a tenant opens "All homes", scans 24 cards in a few seconds, narrows with one or two chips, saves or
messages a landlord from the card, opens a detail page, presses Back and lands exactly where they were.

### Goals
- One page, one route, listing all **published** homes as cards, newest first, with sort and a few quick chips.
- Contact the landlord from the card, with correct behaviour for signed-out users, own listings and listings
  without a landlord.
- Batch loading with a stable order (no duplicates, no skipped homes) and Back-button position restore.
- A brighter, page-scoped colour layer that passes WCAG AA in light and dark mode.

### Non-goals
- No deep filtering (price sliders, amenities, commute, nearby places): that is Explore.
- No map on this page; a "View on map" link goes to Explore.
- No rented, draft or archived listings, also not for admins (admins have `/admin`).
- No change to `GET /api/listings` or any other existing endpoint, schema, message or SQL.
- No new npm dependency, no DB migration.

### Anti-goals (would be a failure even if it "works")
- A rainbow page where colour carries no meaning, or any text pair under 4.5:1.
- Cards that jump while images load (CLS), or a list that loses its place on Back.
- A contact button that fails silently on listings with `owner = null` (exists on the shared DB).
- Any edit to the files the concurrent Explore redesign owns (see 3).

## 2. What exists (verified in code)

- `GET /api/listings` (`backend/src/modules/housing/housing.routes.ts`, `optionalAuth`): published only
  (`WHERE h.status = 'published'`), `ListingSearchQuery` = `PageQuery` (page 1..10000, page_size 1..100, default 20)
  + `sort` newest | price_asc | price_desc | size_desc | commute + filters. SQL `LIMIT/OFFSET` plus a `COUNT(*)`.
  Order: `published_at DESC NULLS LAST, h.id` (and `total ASC/DESC, h.id`, `size_m2 DESC, h.id`).
  Commute / `near` filters are computed in JS over all points.
- Items are `HousingSummary` (`summarize()` in `housing.model.ts`): `HousingOption` + `total`, `cost_per_m2`,
  `budget_status` (within/over/no_budget), `remaining`, `over_by`. `owner: PublicUser | null`
  (`id, name, avatar_url (always null today), listing_count`). Images carry `urls.thumb` (320 px wide),
  `urls.medium` (1024), `urls.large` (1920), all WebP from the sharp pipeline, plus `width/height` of `large`.
- `listingFilterSql()` (exported, `housing.repository.ts`) builds every SQL filter; reusable as is.
- Keyset precedent: `backend/src/modules/social/posts.routes.ts` uses an opaque base64url JSON cursor
  `[time, id]`, microsecond timestamps via `to_char(... 'US')`, and `next_cursor`.
- Integration-test precedent: `backend/tests/integration/listing-stats.test.ts` (disposable schema, skipped unless
  an env DB URL is set).
- Frontend: routes in `App.tsx`; nav in `components/Navigation.tsx` ("Home, Explore, Housing (landlord/admin),
  Community, Messages, AI assistant, Admin"). `/housing` is the landlord workspace, so it cannot be reused.
  `HomeHousingCard` (+ `CardImage`, `FavoriteButton`, `Badge`, `BudgetStatus`) is the nearest card.
  `ListingDetailPage` has the contact flow: no owner → hint; signed out → `Link to="/login" state={{from}}`;
  own listing → nothing; else `startConversation(session, { listing_id })` then
  `navigate('/messages/:id', { state: { focusComposer: true } })`. `LoginPage` honours `state.from`.
  `FavoriteButton` sends signed-out users to `/login`. `money()` formats `€1,115`.
  Theme: Palette B tokens in `src/index.css`, dark mode by `prefers-color-scheme` only.
  `components/ScrollToTop.tsx` smooth-scrolls to top on every pathname change (including Back).
  Community feed uses keyset + IntersectionObserver infinite scroll.
- Research: `/private/tmp/claude-501/s/195597147133/scratchpad/listings-page-research.md` (partial, Haiku) plus a
  direct read of toas.fi by Opus: TOAS "Quickly available" is a table of location, type, m², floor and
  "Rent €/month" written as base + fee ("782,45 + 35"), grouped by start date ("beginning immediately"), with
  email-only contact; "Find your apartment" filters by area, rent, type and "No deposit". Baymard/NN/g: prefer
  "Load more" over infinite scroll for comparison, show the result count, restore position on Back.

## 3. Constraints

- **Production is live** (root `CLAUDE.md`, `backend/CLAUDE.md`): backend work is additive only: new files, new
  route, new exports. Existing `/api/listings`, its validation messages and its SQL stay byte-for-byte the same.
- **Concurrent Explore redesign** owns `ExplorePage.tsx`, `HousingSearchBar`, `DestinationSearch`,
  `HousingPreferences`, `HousingCard`, `App.css`, `lib/commute.ts` (and the dirty files in `git status`:
  `HousingList`, `RecommendedHomes`, `FindHomesPanel`). This feature must **not edit any of them**; read-only
  imports are fine.
- Shared Supabase DB: no queries, no test data. Lanes: Sonnet edits only `backend/`, Gemini only `frontend/`.
- Tests first (repo workflow): test-writer commits failing tests, builders make them pass without weakening them.

## 4. Approaches

### 4.1 Route and placement
| Option | Trade-off |
|---|---|
| **A. New page `/homes`, nav label "All homes", after Explore** (pick) | Clear split: Explore = map + deep search, All homes = browse. "All homes" avoids clashing with the existing "Home" nav item. One more nav item (header width at 390 px must be checked). |
| B. A "List" tab inside Explore | Couples the page to the files the concurrent worker is editing; Explore loads everything at once. |
| C. Reuse `/housing` | Already the landlord workspace. |

### 4.2 Loading strategy and backend contract
| Option | Trade-off |
|---|---|
| A. Reuse `GET /api/listings` (offset) + "Load more" | Zero backend work. But with newest-first, a listing published mid-session duplicates a card at the page edge, and a listing rented/unpublished mid-session silently **skips** one home. The detail page drives exactly that churn. |
| **B. New additive `GET /api/listings/browse` with a keyset cursor + "Load more" button** (pick) | Stable under inserts/removals, ties broken by id, matches the social feed's cursor design, existing endpoint untouched. Costs one schema file, one repository/service/controller method and one route line. No "jump to page 7", which this page does not need. |
| C. Infinite scroll (on A or B) | Most items browsed, but Baymard/NN/g: hard to compare and to find items again, unreachable footer, and hard Back restore. Rejected; a button also gives keyboard and screen-reader users control. |

Card-sized payload: **not now** (Opus call). The page reuses the full `HousingSummary` so the existing validator
`isHousingOption` and card helpers work unchanged; 24 items are ~100 KB JSON. `shortcut:` upgrade to a slim
projection if a page exceeds 150 KB.

Index / migration 0013: **not needed** (Opus call). Explore already reads the whole published catalogue per
visit; keyset over a few hundred rows is trivial. `shortcut:` add
`CREATE INDEX IF NOT EXISTS housing_options_published_feed_idx ON housing_options (published_at DESC, id DESC) WHERE status = 'published'`
when published listings pass ~5,000.

### 4.3 Photo on the card
| Option | Trade-off |
|---|---|
| **Cover image + photo count pill** (pick) | One image per card, one tap target, cheap. Gallery stays on the detail page (Zillow uses one lead photo per card). |
| Swipe carousel per card | Loads several images per card, adds arrow buttons inside a clickable card, poor keyboard story. |

### 4.4 Colour layer
| Option | Trade-off |
|---|---|
| **Page-scoped tokens under `.homes-page` in `HomesPage.css`** (pick) | Brighter page without changing other pages; no conflict with the concurrent `App.css` work. Can be promoted to `index.css` later if liked. |
| New app-wide tokens in `index.css` | Touches every page; the user asked for this page to be livelier, not a re-theme. |

## 5. Design

### 5.1 Route, access and links
- Route `/homes` → `pages/HomesPage.tsx`. Nav: `<NavLink to="/homes">All homes</NavLink>` right after Explore,
  **visible to everyone, signed-out too** (Opus call: listings are public, as on Explore and the detail page).
- Header has a "View on map" link to `/explore` (no params; Explore's URL state is being redesigned).
- Card title links to `/listings/:id` (existing `ListingDetailPage`). Contact also exists there.
- URL holds filters and sort only: `/homes?sort=price_asc&type=studio,shared&available=now&budget=within`.
  The cursor never goes in the URL.

### 5.2 Card anatomy (`components/HomeListingCard.tsx`)

```
┌──────────────────────────────────────┐
│ ┌──────────────────────────────────┐ │
│ │[Available now]              (♡)  │ │  badge top-left; FavoriteButton top-right
│ │                                  │ │
│ │          cover photo 4:3         │ │  16:10 below 600 px
│ │ [Your listing]          ▣ 6     │ │  own-listing badge; photo-count pill (scrim)
│ └──────────────────────────────────┘ │
│ (Studio) (Sauna)            [Within] │  type chip (coloured) + ≤1 highlight; budget badge
│ €1,115 / month                       │  total, largest text, ink colour, tabular nums
│ Rent €890 + utilities €150 + net €75 │  breakdown, small, muted
│ Hämeenkatu 12 B (title link)         │  listing name = the link to details
│ Hämeenkatu 12, Tampere               │  address, city
│ Studio · 1 ba · 32 m² · From 1 Jan   │  facts; "Studio" when bedrooms = 0, else "2 bd"
│ Listed by Maria K.                   │  only when owner != null
│ ──────────────────────────────────── │
│ [ Message landlord ]  View details → │  contact (see rules) + text link
└──────────────────────────────────────┘
```

Field rules:
- Total = `option.total` via `money()`, then " / month". Breakdown line uses `rent`, `utilities`, `internet`
  (TOAS shows rent + fee; renters compare totals). Deposit stays on the detail page.
- Type chip: `housingTypeLabel()`; colour by type (5.6). Highlight chip, at most one, first match:
  "No deposit" when `deposit === 0`, else "Sauna" when an amenity is named Sauna (same check as
  `HomeHousingCard`). (Opus call)
- Availability: `available_from` ≤ today → photo badge "Available now"; future → fact "From 1 Jan 2027";
  `null` → nothing. (Opus call)
- Budget: when `budget_status` is within/over, show the existing `Badge` variants; nothing for `no_budget`.
- Photo: first image; no image or broken → existing placeholder style. Count pill only when ≥ 2 images, text
  "6" with `aria-label="6 photos"`.
- Landlord name shows on the card (Opus call: the detail page already shows it publicly; it builds trust).

Contact rules (same logic as `ListingDetailPage`; the button sits above the card's stretched link):
| Viewer | Card shows |
|---|---|
| `owner === null` | No button; muted text "No landlord linked" (with visually-hidden "Messaging is unavailable for this home"). |
| Signed out | `Link to="/login" state={{ from: "/homes" + search }}` "Message landlord". After login the user returns to the same grid; the conversation is not auto-started (Opus call). |
| Signed in, own listing (landlord or admin) | No contact. "Your listing" badge on the photo; footer link "Manage" → `/housing`. |
| Signed in, someone else's listing (tenant, landlord, admin) | Button "Message landlord" → `startConversation(session, { listing_id })` → `navigate('/messages/:id', { state: { focusComposer: true } })`. Pending: disabled + "Opening…". Error: `role="alert"` text under the button, card stays. |

Role differences beyond that: none (Opus call). Every item is published, so status/owner columns would add
nothing for admins; admin tools stay on `/admin`.

Stays on the detail page: gallery, description, deposit, full amenities, map, commute, postal code.

### 5.3 Page (`pages/HomesPage.tsx`)

```
┌ gradient band ─────────────────────────────────────────────────────────┐
│ All homes                                      [ 128 homes ]           │  h1 + count pill (aria-live)
│ Every home open for rent on GoodAbode.         View on map →           │
└────────────────────────────────────────────────────────────────────────┘
 Quick filters: (Studio)(Private apartment)(Shared / room)(Family)(Available now)(Within my budget)  Clear
 Sort: [ Newest ▾ ]
 ┌card┐ ┌card┐ ┌card┐ ┌card┐
 ┌card┐ ┌card┐ ┌card┐ ┌card┐  ...
            Showing 24 of 128   [ Show more homes ]
```

- Chips are toggle buttons (`aria-pressed`) in a `role="group"` labelled "Quick filters". Type chips are
  multi-select → `housing_type=a,b`. "Available now" → `available_by=<today YYYY-MM-DD, local>`.
  "Within my budget" → `within_budget=true`, shown only when signed in. "Clear" only when any chip is on.
- Sort `<select>` with label: Newest (default), Price: low to high, Price: high to low, Largest first.
- Any chip/sort change: `setSearchParams(..., { replace: true })`, abort the in-flight request, reset the list,
  fetch the first batch.
- Grid: `<ul>` of `<li><article>`; `grid-template-columns: repeat(auto-fill, minmax(260px, 1fr))`, gap 20 px,
  container max 1280 px. Result: 1 column < 600 px (16 px side padding, 390 px with no horizontal scroll),
  2 at 600–959, 3 at 960–1279, 4 at ≥ 1280.
- States:
  - Initial loading: 8 skeleton cards the same height as real ones (`aria-hidden`), plus a visually hidden
    `role="status"` "Loading homes…". Shimmer off under `prefers-reduced-motion`.
  - Loading more: button disabled with "Loading…", 4 skeletons appended.
  - End: button removed; text "You've seen all 128 homes." + "View on map".
  - Empty, no filters: "No homes are listed right now." Landlord/admin also get "List a home" → `/housing`.
  - Empty with filters: "No homes match these filters." + Clear filters button. With "Within my budget" and no
    budget set (API returns an empty page): add "Set a budget" → `/budget`.
  - Error on first load: `role="alert"` message from the API (`readErrorMessage`) + Retry.
  - Error on load more: inline alert under the grid + Retry; loaded cards stay.
  - 400 "Invalid cursor." on load more (stale cursor): restart from the first batch once, silently.

### 5.4 Loading, Back and the API contract

Frontend flow (`services/homesService.ts`, new):
- `fetchHomes(params, { cursor?, session?, signal? })` → `GET /api/listings/browse?...&limit=24[&cursor=]`,
  `authenticatedFetch` when signed in (budget status), plain `fetch` otherwise. Validates
  `{ items: isHousingOption[], next_cursor: string|null, total: number }`, else throws.
- Append batches, dedupe by `id` (cheap guard).
- **Focus**: after "Show more homes", move focus to the first new card's title link.
- **Back restore**: on unmount (navigating to a card) save `{ items, nextCursor, total, scrollY, savedAt }` to
  `sessionStorage["homes:v1:" + location.search]` (try/catch, at most 200 items). On mount, if an entry exists and
  `savedAt` is under 30 minutes old, render it without fetching and restore `scrollY` with
  `window.scrollTo({ top, behavior: "instant" })` inside `requestAnimationFrame` after the cards render (this
  overrides `ScrollToTop`'s smooth scroll; do **not** edit `ScrollToTop`). Otherwise fetch fresh. Changing filters
  drops the entry for the old search.

Backend: **`GET /api/listings/browse`** (new, `optionalAuth`, registered before `/api/listings/:id`).

Query:
| Param | Rule | Error (400) |
|---|---|---|
| `sort` | `newest` (default) \| `price_asc` \| `price_desc` \| `size_desc`; blank = default | `Sort must be one of newest, price_asc, price_desc, size_desc.` |
| `limit` | int 1..48, default 24; blank = default | `Limit must be a whole number from 1 to 48.` |
| `cursor` | opaque string from `next_cursor` | `Invalid cursor.` (malformed, wrong shape, bad uuid/value, or a cursor made for another sort) |
| `destination`, `max_commute_min`, `near`, `max_nearby_m` | not supported | `Browse does not support commute or nearby filters.` |
| `city`, `housing_type`, `amenities`, `min_rent`, `max_rent`, `max_total`, `bedrooms_min`, `min_size_m2`, `available_by`, `within_budget`, `bbox` | same parsing and **same messages** as `/api/listings`: parse them by calling the existing `ListingSearchQuery.safeParse` on the query minus `cursor`, `limit`, `page`, `page_size`, `sort` | existing messages |
| `page`, `page_size` | ignored | – |

`within_budget=true`: signed out → 401 `Log in to filter by budget.`; signed in without a budget →
`{ items: [], next_cursor: null, total: 0 }` (same as search). Filters use `total_below = budget`.

Response 200:
```json
{ "items": [HousingSummary, ...], "next_cursor": "eyJ...", "total": 128 }
```
Items are exactly what `/api/listings` returns per item (`summarize(option, budget)`). `total` = count of all
published listings matching the filters (no cursor), recomputed each call. `next_cursor` is `null` on the last
batch (fetch `limit + 1` rows to know).

Ordering and cursor (every sort has a unique, same-direction tie-breaker so a row-value comparison works):
| sort | ORDER BY | after-cursor predicate | cursor key text |
|---|---|---|---|
| newest | `COALESCE(h.published_at, h.created_at) DESC, h.id DESC` | `(COALESCE(h.published_at, h.created_at), h.id) < (${key}::timestamptz, ${id}::uuid)` | `to_char(COALESCE(h.published_at,h.created_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')` (microseconds, as in social) |
| price_asc | `(h.rent + h.utilities + h.internet) ASC, h.id ASC` | `((h.rent + h.utilities + h.internet), h.id) > (${key}::numeric, ${id}::uuid)` | `(h.rent + h.utilities + h.internet)::text` |
| price_desc | `(h.rent + h.utilities + h.internet) DESC, h.id DESC` | `... < (...)` | same |
| size_desc | `h.size_m2 DESC, h.id DESC` | `(h.size_m2, h.id) < (${key}::numeric, ${id}::uuid)` | `h.size_m2::text` |

Cursor = `base64url(JSON.stringify([sort, key, id]))`. Decode check: `/^[A-Za-z0-9_-]+$/`, JSON array of three
strings, `sort` equals the request's sort, `id` a uuid, `key` matches the social timestamp regex (newest) or
`/^\d{1,12}(\.\d{1,6})?$/` (numeric sorts). Any failure → `Invalid cursor.` Values are always bound parameters;
the ORDER BY fragment is chosen by a `switch`, never from input. Ties differ from `/api/listings` (`id DESC` vs
`id`); that is fine, the two endpoints are independent.

Where it goes (all additive):
- `backend/src/modules/housing/housing.browse.ts` (new): `BrowseQuery` parsing, `encodeBrowseCursor`,
  `decodeBrowseCursor`, `BROWSE_SORTS`.
- `HousingRepository.listPublishedPage(filters, { sort, after, limit })` (new method): same SELECT columns and
  joins as `listPublished`, `WHERE h.status = 'published' ${listingFilterSql(...)} ${afterPredicate}`, plus the
  cursor key column; separate `COUNT(*)` with the same filters and no cursor; `hydrate()` the rows.
- `HousingService.browse(query, user?)` (new method), `HousingController.browseListings` (new handler, same budget
  enrichment as `searchListings`), one new route line in `housing.routes.ts` above `/api/listings/:id`.
- OpenAPI: if the housing module registers paths, add the new path the same way (additive).

### 5.5 Images
- Card `<img>` uses `srcSet="{thumb} 320w, {medium} 1024w"` and
  `sizes="(max-width: 599px) 100vw, (max-width: 959px) 50vw, (max-width: 1279px) 33vw, 300px"`,
  `width`/`height` from the image (fallback 4:3), CSS `aspect-ratio` on the frame, `object-fit: cover`,
  `decoding="async"`. First 4 cards `loading="eager"` (first card `fetchPriority="high"`), the rest `lazy`.
- Gemini may add optional `srcSet`, `sizes`, `decoding`, `fetchPriority` props to `CardImage` (backwards compatible;
  existing callers unchanged) or render the `<img>` in the new card with the same placeholder fallback.

### 5.6 Visual direction: "bright Tampere morning"

Keep the brand (cream base, terracotta accent, teal links, system font). Add colour where it **means** something:
housing type, availability, budget, and one warm gradient band at the top. Photos carry the rest. White cards
(16 px radius, `0 1px 2px` rest shadow, `0 8px 24px` lift on hover, no lift under reduced motion), price in bold
ink, everything else calm. The Gemini worker must run `/ui-ux-pro-max:design` and `/ui-ux-pro-max:ui-ux-pro-max`
for layout, type scale and motion details; the tokens below are the contract, the art is theirs.

Tokens, declared on `.homes-page` in `pages/HomesPage.css` (not in `index.css`); dark values inside
`@media (prefers-color-scheme: dark) { .homes-page { ... } }`. Reuse `--text`, `--text-h`, `--text-muted`,
`--panel`, `--accent`, `--link`, `--input-border` from `index.css` where listed.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--homes-bg` | `#FBF8F3` | `var(--bg)` `#211B17` | page background |
| `--homes-band` | `linear-gradient(120deg, #FFE7D6, #FFF4D6 45%, #DDF1F7)` | `linear-gradient(120deg, #3A2620, #3A3218 45%, #17323A)` | header band |
| `--homes-card` | `#FFFFFF` | `var(--panel)` `#2D241E` | card surface |
| `--homes-sun` | `#F2B33D` | `#F2C66B` | decorative only (heading underline, count pill bg) |
| `--homes-type-studio-bg / -fg` | `#E0F0FF / #0B4F8A` | `#16324A / #A9D4FF` | Studio chip |
| `--homes-type-private-bg / -fg` | `#DDF4EC / #0E5E47` | `#143A30 / #8EE0C4` | Private apartment chip |
| `--homes-type-shared-bg / -fg` | `#FFF0CC / #7A4B00` | `#3D2E0A / #FFD27A` | Shared / room chip |
| `--homes-type-family-bg / -fg` | `#F1E4FA / #6A2D8C` | `#33203F / #DDB8F5` | Family chip |
| `--homes-available-bg / -fg` | `#DFF5E1 / #1D6B2F` | `#173A20 / #9EE2A9` | "Available now" |
| `--homes-nodeposit-bg / -fg` | `#FDE3EC / #9A1F4F` | `#42192A / #FFB3CC` | "No deposit" |
| `--homes-scrim` | `rgba(43,37,33,.78)` | same | photo-count pill bg, white text |

Accent use: selected filter chip = `--accent` bg / `--on-accent` text (type colours stay on the card chips, so
"selected" reads the same for every filter; Opus call); "Message landlord" = `--link` bg with white text (light) /
`#11241F` text (dark); count pill = `--homes-sun` bg with `#2B2521` text in both themes.

Contrast (computed, WCAG 2.x): every chip/badge text pair above ≥ 5.7:1 light and ≥ 8.1:1 dark; price
15.1:1 / 13.3:1; muted text on card 7.5:1 / 7.9:1, on the band ≥ 6.4:1 / ≥ 6.6:1; selected chip 6.4:1 / 7.5:1;
contact button 6.8:1 / 8.9:1; unselected chip border `--input-border` on page/card 3.8:1–4.1:1 light,
4.8:1–5.3:1 dark. Targets: text ≥ 4.5:1, control borders and focus ring ≥ 3:1, both themes. The card outline is
decorative (shadow + surface contrast), exempt. Any new pair the builder adds must be checked to the same targets.

### 5.7 Accessibility
- One `h1` "All homes"; visually hidden `h2` "Results"; card title is an `h3` containing the only link to the
  detail page, stretched over the card with `::after`; heart and contact controls sit above it (`z-index`), so no
  nested interactive elements.
- Labels: heart keeps `FavoriteButton`'s label; contact `aria-label="Message the landlord of {name}"`; photo count
  `aria-label="{n} photos"`; image `alt={name}`.
- Count pill `aria-live="polite"`; loading `role="status"`; errors `role="alert"`.
- Keyboard: chips, sort, cards, Load more all in DOM order; visible focus ring 2 px `var(--link)` offset 2 px;
  focus moves to the first new card after loading more.
- Tap targets ≥ 44×44 px; 390 px with no horizontal scroll; the nav with the new item must still fit or wrap
  cleanly at 390 px (check; the nav component is not otherwise changed).
- Colour never alone: chips have text, budget badges have words.
- `prefers-reduced-motion`: no shimmer, no hover lift, no smooth scroll.

### 5.8 Performance budget
- Browse API: ≤ 300 ms p95 on the current catalogue; ≤ 150 KB JSON per 24-item batch.
- `/homes` on a mid-range phone, 4G: LCP ≤ 2.5 s, CLS < 0.1, no long task > 200 ms from rendering a batch.
- Only cover images load; below-the-fold covers lazy; no new dependencies.

## 6. Tests (written first by the test-writer, then made green)

Backend (`backend/tests/unit/housing/`, vitest, fakes as in the existing housing tests):
- `housing.browse.test.ts`: defaults (sort newest, limit 24); limit 0, 49, 1.5, "x" → limit message; sort
  `commute` → sort message; `destination`/`near`/`max_commute_min`/`max_nearby_m` → "Browse does not support
  commute or nearby filters."; a filter error keeps the existing message (e.g. `housing_type=castle`); cursor round
  trip for each sort; tampered cursors (not base64url, not JSON, 2 items, bad uuid, bad timestamp, bad number,
  sort mismatch) → "Invalid cursor.".
- Service: `within_budget` signed out → 401 "Log in to filter by budget."; no budget → empty page with
  `next_cursor: null, total: 0`; filters + `total_below` reach the repository.
- Routes/controller: `GET /api/listings/browse` is not captured by `/:id`; items carry `budget_status` for a
  signed-in user with a budget; `next_cursor` null when fewer than `limit + 1` rows.
- Existing housing tests pass **unchanged** (proof that `/api/listings` did not move).

Backend integration (`backend/tests/integration/listings-browse.test.ts`,
`describe.skipIf(!process.env.LISTINGS_BROWSE_TEST_DATABASE_URL)`, disposable schema like
`listing-stats.test.ts`; never the shared DB):
- Seed ~30 published listings plus draft/rented/archived ones, several with equal price, equal size and equal
  `published_at`, one with `owner_id = NULL`.
- For each sort, walk all batches with `limit=7`: every published listing appears exactly once, in the documented
  order; no non-published listing ever appears; `total` equals the published count; null-owner listing has
  `owner: null`.
- Newest: publish a new listing between batch 1 and batch 2 → batch 2 has no duplicate and nothing is skipped.
- Filters (`housing_type`, `available_by`) combine with the cursor and with `total`.

Frontend (`frontend/src/**.test.ts(x)`, vitest + Testing Library, fetch mocked):
- `services/homesService.test.ts`: builds the URL (filters, `limit=24`, cursor only when given), uses
  `authenticatedFetch` when a session is given, accepts a valid page, throws on a malformed one.
- `components/HomeListingCard.test.tsx`: total `€1,115 / month` and breakdown; "Studio" for 0 bedrooms, "2 bd"
  otherwise; type chip label; "Available now" vs "From …" vs nothing; "No deposit" only for `deposit === 0`;
  photo count only for ≥ 2 images; placeholder without images; contact matrix: null owner → "No landlord linked",
  no button; signed out → link to `/login` with `state.from` = `/homes?...`; own listing → "Your listing", no
  contact, "Manage" link; other's listing → click calls `startConversation` with `listing_id` and navigates to
  `/messages/:id`; failure shows an alert and keeps the card.
- `pages/HomesPage.test.tsx`: skeleton then cards and "128 homes"; "Show more homes" sends `next_cursor`, appends,
  moves focus to the first new card; button gone and end text shown when `next_cursor` is null; chip toggles
  update the URL and refetch without a cursor; sort select does the same; "Within my budget" hidden when signed
  out; empty (no filters / with filters) and error + Retry; load-more error keeps cards; restores from
  `sessionStorage` without a fetch on remount.
- Navigation (new test file or new case, existing tests untouched): "All homes" visible signed out, as tenant,
  landlord and admin.

## 7. Tasks and file ownership

**Task B1 – Sonnet (backend), after the test-writer's backend tests are committed**
Owns: `backend/src/modules/housing/housing.browse.ts` (new); additive methods in `housing.repository.ts`
(`listPublishedPage`), `housing.service.ts` (`browse`), `housing.controller.ts` (`browseListings`); one route line
in `housing.routes.ts`; optional OpenAPI registration. No edit to existing methods, SQL, schemas or messages.
No migration. Done: `npm run build`, `npx vitest run` in `backend/`.

**Task F1 – Gemini / Antigravity (frontend), after B1 and the frontend tests are committed**
Owns (new): `pages/HomesPage.tsx`, `pages/HomesPage.css`, `components/HomeListingCard.tsx`,
`components/HomeListingCard.css`, `services/homesService.ts`.
Small additive edits: `App.tsx` (one `<Route path="/homes">`), `components/Navigation.tsx` (one `NavLink`),
optionally `components/CardImage.tsx` (optional props only).
Read-only reuse: `lib/housing.ts` (`money`, `housingTypeLabel`, `isHousingOption`, `readErrorMessage`, types),
`FavoriteButton`, `Badge`, `services/messagingService.startConversation`, `services/authService.authenticatedFetch`,
`auth/AuthContext`.
Must not touch: `ExplorePage.tsx`, `HousingSearchBar`, `DestinationSearch`, `HousingPreferences`, `HousingCard`,
`App.css`, `lib/commute.ts`, `HousingList`, `RecommendedHomes`, `FindHomesPanel`, `ScrollToTop`, `index.css`.
Use `/ui-ux-pro-max:design` and `/ui-ux-pro-max:ui-ux-pro-max`. Screenshot light + dark at 1280 and 390 px.
Done: `npx tsc -b`, `npm run lint`, `npx vitest run`, `npm run build` (then delete `frontend/dist`).

## 8. Later: one shared card

`HomeListingCard` (this page), `HomeHousingCard` (home page) and `HousingCard` (Explore, being redesigned) show
nearly the same data. Once the Explore redesign lands, fold them into one card with slots (actions, extra facts),
starting from `HomeListingCard` because it covers the contact and role states. Not part of this work.

## 9. Calls made by Opus (check these while reading)

1. Route `/homes`, nav label "All homes", after Explore, visible to everyone including signed-out visitors.
2. Published listings only, for every role; no admin extras on the card.
3. New additive endpoint `GET /api/listings/browse` with a keyset cursor; existing `/api/listings` untouched.
4. "Show more homes" button, 24 per batch, no infinite scroll; filters/sort in the URL, cursor not.
5. Back restore through a 30-minute `sessionStorage` snapshot; `ScrollToTop` left as is.
6. Full `HousingSummary` items (no slim payload) and no index/migration for now, both with upgrade notes.
7. Cover photo + count, no per-card carousel.
8. Contact on the card; signed-out → login and back to the grid (no auto-start); own listing → "Your listing" +
   Manage; null owner → "No landlord linked".
9. Landlord name shown on the card.
10. Quick chips: four housing types, Available now, Within my budget (signed in); sorts: newest, price both ways,
    largest first.
11. "Available now" = `available_from` ≤ today; "No deposit" = `deposit === 0`; at most one highlight chip.
12. Colour tokens scoped to `.homes-page`, with the values and contrast in 5.6.
