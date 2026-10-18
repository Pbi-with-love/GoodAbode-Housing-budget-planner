# Frontend Audit

**Team:** GoodCode
**Date:** 2026-10-18
**Scope:** `frontend/` (React 19 + Vite + TypeScript), with backend contract checked against `backend/src/`
**Method:** read every file under `frontend/src`, compared each request/response shape against the Rust handlers, validators and migrations, and ran the project checks.

> **Status:** the findings in sections 1–6 were addressed in the `fix/frontend-api-integration` branch. The API client, tests and documentation sections below describe the state at the time of the audit; see the resolution log at the end of this file for what changed.

## Checks run

| Command | Result |
| --- | --- |
| `cd frontend && npm run build` (`tsc -b && vite build`) | passes, 86 modules, `index.js` 430.86 kB (131.83 kB gzip) |
| `cd frontend && npm run lint` | passes, no warnings |
| `cd frontend && npm run test:run` | 9 tests pass, all in `LandingPage.test.tsx` |

Green checks hide the main problem below: none of them exercises an API call.

---

## 1. Critical: the frontend no longer matches the backend API

The backend was moved to PostgreSQL and user-scoped resources (`52f3f34 add db, modify structure`). The frontend was not updated. Every budget/housing request it makes is now rejected or misread. Details, verified against source:

| Frontend call | Backend reality | Effect |
| --- | --- | --- |
| `GET /api/budget` (`ExplorePage.tsx:46`) | `BudgetQuery { user_id: Uuid }` is a required query param (`handlers/budget.rs:18-19`) | 400; the `catch {}` at `ExplorePage.tsx:62` swallows it, so the UI silently looks empty |
| `PUT /api/budget` with `{ amount }` (`ExplorePage.tsx:90-93`) | `parse_budget` requires `user_id` in the body (`validation/budget.rs:6-7`) | 400 `User ID is required.` — the budget form can never succeed |
| `GET /api/housing-option` (`ExplorePage.tsx:47`) | returns `{ "options": [...] }` (`handlers/housing.rs:25-26`) | `readOption` looks for `option`, so it always returns `null` — nothing is restored on reload |
| `POST /api/housing-option` with `{ name, rent, utilities, internet }` (`ExplorePage.tsx:118`) | requires `location { address, city, postal_code, country, latitude, longitude }`, `bedrooms`, `bathrooms`, `size_m2` (`validation/housing.rs:17-48`) | 400 `Location is required.` |
| Success branch after `POST` | returns `{ "options": [...] }` and `201` | even a successful save parses to `null`, so the UI reports `That did not work. Please try again.` while the row is created |
| `DELETE /api/housing-option` (`ExplorePage.tsx:148`) | requires `?id=<uuid>` (`handlers/housing.rs:71`) | 400 `Housing ID is required.` — **Remove option is dead** |
| “Replace option” button | `PUT /api/housing-option` exists (`routes.rs:24-27`) but the frontend never calls it, and `POST` inserts a new row | repeated submits accumulate duplicate housing + location rows |

There is also **no user identity anywhere in the frontend**: searching `user_id`, `userId`, `localStorage`, `Authorization`, `VITE_` under `frontend/src` returns zero matches. The backend is user-scoped and `users.password_hash` exists, so the UI has no legal way to obtain the `user_id` every endpoint now needs.

This is the first thing to fix; nothing else on this page can be validated until it is.

**Stale documentation:** `README.md` still documents `{ amount }` / `{ option }` and `DELETE` without an id, and `docs/ARCHITECTURE.md` still says “no database, in-memory only” and “no routing”. Both describe the pre-`52f3f34` system.

---

## 2. Demo data is presented as real data

- `mocks/mockCommuteRoutes.ts` supplies invented durations and transfers; `services/transportService.ts` only waits 400 ms and returns them.
- `mocks/mockHousingLocation.ts` places the housing at a fixed Kaleva pin.
- Both are statically imported, so they ship in the production bundle, and the map shows a real OpenStreetMap basemap with a fake home marker and fake commute times.

For a tool whose whole purpose is a cost/commute decision, this is a trust problem, not a styling detail. At minimum, label it “demo data” in the UI behind a build flag; ideally finish the transport integration (Proposed features, item 7).

The code itself is honest about this in comments — the risk is that nobody reads comments on a deployed page.

---

## 3. Test coverage is inverted relative to risk

- The only test file covers `LandingPage` — nine assertions on static marketing copy.
- `ExplorePage` (240 lines, all five fetches, all form state, all error handling) has **no tests**.
- `lib/housing.ts` parsing helpers (`readOption`, `readBudget`, `isHousingOption`, `invalidOptionField`, `money`) have **no tests**, and one of them being out of date is exactly what would have caught §1.
- `CommutePanel` loading/error/empty states and `MapPanel` fallback have **no tests**.
- There is no fetch mocking setup (no MSW, no `vi.stubGlobal("fetch", …)` helper), so API flows are currently untestable.
- `docs/TEST_PLAN.md` still claims “there is no unit test framework in the project yet”, although vitest + Testing Library are installed and configured.

CI (`.gitlab-ci.yml`) runs `npm run test:run` and `npm run build`, but **not** `npm run lint`, despite `README.md` listing lint as a check.

---

## 4. Architecture and maintainability

1. **No API layer.** `ExplorePage` owns the URLs, headers, JSON parsing, error strings and UI state for two resources. It is the only file that knows the wire format, and it does so five times. A `lib/api.ts` with typed `getBudget/putBudget/getHousing/createHousing/updateHousing/deleteHousing` would have turned §1 into one failed typecheck instead of five silent runtime failures.
2. **Hand-rolled guards are partial.** `isHousingOption` checks only `name/rent/utilities/internet/total/status`; it ignores the `id`, `location`, `bedrooms`, `bathrooms`, `size_m2`, `images` and `amenities` the backend now returns. Malformed-but-plausible payloads are silently treated as “no option” instead of surfacing an error.
3. **UI coupled to English error prose.** `invalidOptionField` maps messages by their `"Name"/"Rent"/…` prefix. Any backend rewording silently breaks field-level highlighting, and the new `Address`/`City`/`Size` fields have no mapping.
4. **Shared status flag.** One `optionStatus` drives create, update and remove. A failed delete therefore renders its error inside the housing form rather than next to the summary.
5. **Formatting.** `money()` is `€${value.toFixed(2)}`, so it renders `€1500.00` (no grouping) and assumes EUR everywhere. `Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR" })` fixes both and matches a Finnish audience.
6. **CSS is global.** `App.css` targets bare `form`, `label`, `input`, `button` and is imported only by `ExplorePage`, so it leaks into anything else that renders forms and depends on import order. Scope it under `.explore-page` or move to CSS modules.
7. **No page-level error boundary.** Only Leaflet is wrapped; a render error anywhere else blanks the app.
8. **Page component owns too much.** `ExplorePage.tsx` is 240 lines mixing transport-data plumbing, five request flows, twelve pieces of form state and layout.

---

## 5. UX gaps

| Issue | Where |
| --- | --- |
| “Replace option” requires retyping every value: the form is cleared after save and never prefilled from the stored option | `ExplorePage.tsx:126-132`, `HousingForm` |
| No loading state on first load; forms are live before the GETs resolve, so a submit can race the load and be overwritten | `ExplorePage.tsx:40-71` |
| No delete-budget UI although `DELETE /api/budget` exists | `BudgetForm` |
| On mobile the 320 px map renders **above** the planner, so the budget form is below the fold | `ExplorePage` layout, `App.css:900/600` breakpoints |
| Planner panel has border + shadow but no `background: var(--panel)`; over `--bg` it looks flat, and in dark mode the shadow is invisible | `App.css` `.planner-panel` |
| Desktop: fixed 620 px map next to a panel that can grow past 1200 px, leaving a large empty column; the map does not stick | `App.css` `.map-container` |
| `type="number"` blocks non-numeric input in the browser, contradicting the README claim that `abc` is sent to the server and rejected there | `BudgetForm`, `HousingForm` |
| No 404 — unknown routes silently redirect to `/` | `App.tsx` |
| Map has no accessible name or text alternative; Leaflet markers are not keyboard reachable, so the destinations are unreachable for keyboard/screen-reader users | `MapPanel` |
| No focus management on SPA navigation; focus stays on the clicked header link | `Navigation` |
| `index.html` title (`What does it actually cost?`) does not match the `GoodCode` brand; no meta description or Open Graph tags | `index.html` |

Good things worth keeping: semantic landmarks and labels on both forms, `aria-invalid`/`aria-describedby` wiring, `role="status"` feedback, visible focus styles, `prefers-reduced-motion` handling, a full light/dark token palette, and a `MapErrorBoundary`. The landing page is in noticeably better shape than the planner.

---

## 6. Performance and delivery

- **430.86 kB JS / 131.83 kB gzip in one chunk.** `App.tsx` statically imports `ExplorePage`, which statically imports Leaflet and react-leaflet, so the landing page downloads the whole mapping stack it never uses. Route-level `React.lazy()` + `Suspense` is the cheap fix.
- **No cache headers, compression or security headers in `nginx.conf`.** Hashed assets should be `immutable`, `index.html` should not be cached.
- **No frontend deployment config for the SPA fallback beyond `try_files`** — that part is correct.

---

# Proposed features

Ordered so each item is shippable on its own. Effort is my estimate: S ≤ 1 day, M ≈ 2–3 days, L ≥ 1 week.

## Tier 0 — make the product work

**1. Session identity + typed API client (M)**
Add an anonymous session user (UUID in `localStorage`, created via a small `POST /api/session` that inserts into `users`), then one `lib/api.ts` that injects `user_id` and parses `{ budget }` / `{ options }`. Add contract tests with a mocked `fetch`. This unblocks the entire existing UI and makes §1 impossible to regress.
*Touches: `frontend/src/lib/api.ts` (new), `ExplorePage`, both form components, backend `handlers/users.rs`.*

**2. CI parity (S)**
Add `npm run lint` to `frontend_test`, and a test that asserts response shapes match fixtures generated from the backend. Update `README.md`/`ARCHITECTURE.md`/`TEST_PLAN.md` in the same MR.

## Tier 1 — high value, schema already supports it

**3. Multiple options + side-by-side comparison (M)**
The backend already lists many options and returns a summarized total/status per option; the UI shows exactly one. Add a comparison table: total, €/m², budget delta, and “apply as my option”. This is the feature that makes the app a planning tool instead of a calculator.
*Uses existing `GET /api/housing-option` list response.*

**4. Full housing profile / listing detail (M)**
`location`, `bedrooms`, `bathrooms`, `size_m2`, `description`, `images` and `amenities` are validated, stored and returned by the backend — and completely invisible in the UI. Add a detail card with photo gallery, amenity chips, €/m² and price per person. This is the largest amount of unused backend value for the least new backend work.
*Uses `POST/PUT /api/housing-option` as-is; only new UI.*

**5. Saved shortlist (S–M)**
The `saved_housings` table exists with a unique constraint and cascade deletes but no routes. Add `GET/POST/DELETE /api/saved-housings` and a bookmark toggle. Pairs naturally with feature 3 and gives you a reason to add accounts later without losing data.

**6. Affordability guidance, not just a verdict (S–M)**
Today the UI says “over by €150” and stops. Turn the budget into a decision aid:
- maximum affordable rent = budget − utilities − internet,
- first-month / move-in cost (rent + deposit) — currently excluded by design, so this needs a backend field,
- cost per person for shared flats.
Cheap to compute, high perceived value, and it deepens the single feature the app already has.

## Tier 2 — differentiation

**7. Real commute integration (L)**
`transportService.getRoutes` and `CommuteRoute.geometry` are already seams, and `MapPanel` already renders a `routeGeometry` polyline. Add a backend `/api/commute` that normalizes Digitransit/Nysse responses; the frontend then only swaps the service implementation and draws real routes. This removes §2 and becomes the app's second real capability after cost.

**8. Campus/commute-based search and filters (M, after 7)**
Filter options by “≤ 25 min to Hervanta”, budget band, bedrooms and amenities. Needs a filter endpoint or client-side filtering over the (currently small) list.

**9. Accounts and authentication (L)**
`users` has `password_hash` and `saved_housings` references it, so the schema is ready but no routes exist. Only worth doing once 3–5 exist and users have data to lose.

## Recommended sequence

`1 → 2 → 4 → 3 → 6 → 5 → 7`

Rationale: fix the broken contract and lock it with tests, then surface data the backend already returns (4), then add the comparison workflow that justifies the app (3), then make the budget actionable (6), then persistence (5), then the expensive commute integration (7).

---

## Resolution log

| Finding | Fix in this branch |
| --- | --- |
| §1 contract drift | Frontend now speaks the current API: session id, `?user_id=`, `{ budget }` / `{ options }` envelopes, full housing payload, `PUT` for edits and `?id=` for deletes |
| §2 fake data presented as real | Commute panel carries a visible `Sample data` badge; the hardcoded housing pin is removed and the map uses the stored option coordinates |
| §3 test coverage | 33 frontend tests across the API client, helpers and page flows; CI now runs lint as well as tests and build |
| §4 no API layer | `src/lib/api.ts` is the single wire-format module; `lib/housing.ts` holds typed helpers and serialisation |
| §4 partial guards | Guards now validate the full option shape and malformed envelopes throw `ApiError` instead of rendering empty state |
| §4 English error coupling | Field mapping covers every new field; unmapped messages still show in the shared feedback area |
| §4 shared status flag | Create/update/remove have separate pending state, and removal reports next to the summary |
| §4 formatting | `Intl.NumberFormat("fi-FI", …)` for euro amounts |
| §4 global CSS | Form/control styles scoped under `.explore-page` with `:where()` |
| §4 error boundary | `PageErrorBoundary` wraps the router |
| §5 UX gaps | Form prefill for editing, initial loading state, remove-budget action, planner before map on mobile, planner panel background, 404 page, accessible map name and text alternative |
| §6 bundle | `/explore` is lazy-loaded; the main chunk dropped from 430.86 kB to 262.35 kB (83.32 kB gzip), with Leaflet in the 176.03 kB explore chunk |
| §6 nginx headers | Not addressed in this branch (delivery configuration) |

The backend gained one endpoint, `GET /api/session`, backed by the existing
`users` table; no migration or schema change was made.
