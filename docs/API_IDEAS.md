# Backend API Ideas and Roadmap

**Team:** GoodCode
**Purpose:** backlog input for the next sprints. The team has no dedicated business analyst, so this document turns student needs into concrete API proposals, user stories, acceptance criteria and open decisions. It is a proposal, not a commitment; items marked _proposed_ do not exist yet.

---

## 1. Where the backend stands

The backend is an Express + TypeScript service with PostgreSQL and Redis. It already supports accounts and the core planning flow:

| Area           | Available                                                                                                   |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| Authentication | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/session`              |
| Budget         | `GET` / `PUT` / `DELETE /api/budget` (owner taken from the bearer token)                                    |
| Locations      | `GET` / `POST` / `PUT` / `DELETE /api/locations`                                                            |
| Housing        | `GET` / `POST` / `PUT` / `DELETE /api/housing-option`; summaries include `cost_per_m2` and optional commute |
| Cost rules     | `total = rent + utilities + internet`, compared with the monthly budget                                     |
| Destinations   | `GET /api/destinations` (fixed campus catalogue)                                                            |
| Distance       | `GET /api/distance` (straight-line distance and travel-time estimates)                                      |
| Operations     | `GET /api/health`, OpenAPI at `/api-doc/openapi.json`, Swagger UI at `/swagger-ui`                          |

The main gaps are discovery (finding and filtering homes), personal state (saved homes and preferences), realistic move-in planning, real transit data, and ownership rules for shared listings.

---

## 2. How to read this document

- **Priority** — **Now** (next sprint, small and unblocking), **Next** (needs a decision or a dependency), **Later** (valuable but not needed for the course demo).
- **Size** — S (about one developer-day), M (two to four), L (a sprint or an external integration).
- **Status** — _available_, _proposed_, _needs decision_.

Proposed endpoints follow the existing conventions: `/api` prefix, JSON envelopes, `{ "error": "…" }` failures, UUID identifiers, snake_case fields, money in euros rounded to cents. Protected writes use `Authorization: Bearer <access_token>`.

---

## 3. Implemented in this change

### A1. Destination catalogue — `GET /api/destinations`

**Story:** as a student, I want the app to know the campuses I might commute to, so I do not have to type coordinates.

```json
{
  "destinations": [
    {
      "id": "tamk-main",
      "institution": "TAMK",
      "campus": "Main Campus",
      "display_name": "TAMK — Main Campus",
      "address": "Kuntokatu 3, 33520 Tampere",
      "latitude": 61.5041278,
      "longitude": 23.8083919
    }
  ]
}
```

The catalogue is fixed configuration in `backend/src/modules/destination/destination.service.ts`. IDs match the frontend's existing destination IDs (`tuni-city-centre`, `tuni-hervanta`, `tamk-main`) and add `tamk-mediapolis`. Coordinates are OpenStreetMap campus centroids, not entrance coordinates.

**Why not the database:** destinations are identical for every deployment and change rarely. Code avoids a seed migration, an admin UI and environment drift. If campuses become editable, move them to a `destinations` table without changing the response shape.

### A2. Distance and commute estimate — `GET /api/distance`

**Story:** as a student, I want to know how far a home is from my campus before I commit to it.

| Query parameter         | Required        | Meaning                                                |
| ----------------------- | --------------- | ------------------------------------------------------ |
| `latitude`, `longitude` | one origin form | User's current position or a point on the map          |
| `housing_id`            | one origin form | Use a stored housing option's location                 |
| `destination`           | no              | Return one destination; omit to get all, nearest first |

Examples:

```
GET /api/distance?latitude=61.4938&longitude=23.7799&destination=tamk-main
GET /api/distance?housing_id=…&destination=tamk-main
GET /api/distance?latitude=61.4938&longitude=23.7799
GET /api/housing-option?destination=tamk-main
```

Adding `destination` to the housing list puts the same `commute` object on every
summary, so the UI can show distance and travel times without one request per
home. Every housing summary also carries `cost_per_m2` (`total / size_m2`,
rounded to cents), which makes side-by-side comparison possible without the
frontend repeating the calculation.

```json
{
  "origin": { "latitude": 61.4938, "longitude": 23.7799 },
  "distances": [
    {
      "destination": { "id": "tamk-main", "…": "…" },
      "distance_km": 1.96,
      "walking_minutes": 25,
      "cycling_minutes": 8,
      "transit_minutes": 11
    }
  ]
}
```

**Rules:**

- Distance is great-circle (haversine); it is **not** a route distance and must be labelled as straight-line in the UI.
- Travel times are planning heuristics: walking 4.8 km/h, cycling 15 km/h, transit 20 km/h plus five minutes waiting. They are deterministic, testable and need no API key.
- A request must provide either `housing_id` or both coordinates, never both forms.
- Unknown destination or housing → `404`; invalid coordinate or UUID → `400 { "error": … }`.

This is deliberately honest about its limits. Present it as "estimated" and replace it with A12 when real transit data is available.

### A3. Health check — `GET /api/health`

`200 { "status": "ok", "database": "ok" }` when PostgreSQL answers within three seconds; `503 { "status": "degraded", "database": "unavailable" }` otherwise. It never exposes connection strings or SQL errors. The VM deploy script uses this endpoint as its health probe.

---

## 4. Proposed APIs

### A4. Housing search, filter and sort — `GET /api/housing-options`

**Priority:** Now · **Size:** M · **Status:** proposed

The current list returns every option in insertion order. Once more than a handful exist, students need to narrow them down.

```
GET /api/housing-options
  ?q=sauna
  &min_rent=300&max_rent=900
  &min_size_m2=25&bedrooms=1
  &amenities=sauna,balcony
  &housing_type=studio
  &destination=tamk-main
  &max_commute_minutes=30
  &sort=price|distance|size|newest
  &page=1&page_size=20
```

**Response:** `{ "options": [ … ], "pagination": { "page", "page_size", "total", "has_more" } }`.

**Acceptance criteria:**

- Filters combine with AND; `amenities` requires all listed amenities.
- `max_commute_minutes` uses the same heuristic as A2 and only works with `destination`.
- Sort is stable and has a documented default (`newest`).
- `page_size` is capped (for example 100) so a client cannot request the whole table.
- Invalid ranges (`min_rent > max_rent`) return `400` with a readable message.
- The query loads images and amenities in batched queries, not per option.

**Data work:** indexes on `housing_options (rent)`, `(size_m2)`, `(bedrooms)`, `(created_at)`, plus indexes for the location join. Distance sorting can be done in application code after filtering if the candidate set is small; do not add PostGIS just for this.

### A5. Saved homes (favourites) — `/api/saved-housing`

**Priority:** Now · **Size:** S · **Status:** proposed

| Method   | Path                              | Body               | Result                                            |
| -------- | --------------------------------- | ------------------ | ------------------------------------------------- |
| `GET`    | `/api/saved-housing`              | —                  | `{ "options": [ … ] }` for the authenticated user |
| `POST`   | `/api/saved-housing`              | `{ "housing_id" }` | `201`; repeated save → `200` (idempotent)         |
| `DELETE` | `/api/saved-housing?housing_id=…` | —                  | `204`; missing pair → `404`                       |

**Acceptance criteria:** one save per user and home (unique constraint); deleting a housing removes it from saved lists (cascade); ownership comes from the bearer token, never a query parameter; unknown housing → `404`.

**Why:** this is the cheapest personal feature and makes the planner feel like "mine".

### A6. Compare homes — `GET /api/housing-comparison?ids=…`

**Priority:** Next · **Size:** S · **Status:** proposed

Accept two or three housing ids and return the summaries side by side plus the differences that matter: monthly total, cost per m², size and distance to the selected destination.

**Acceptance criteria:** at least two and at most three ids; unknown ids are reported individually instead of failing the whole comparison; totals use the same calculation as the single-housing route.

### A7. Move-in cost calculator — `POST /api/move-in-cost`

**Priority:** Next · **Size:** S · **Status:** proposed

Students budget for rent but forget the cash needed on day one. This is a pure calculation and fits the existing "backend owns financial rules" principle.

```json
{
  "rent": 650,
  "deposit_months": 1,
  "agency_fee": 0,
  "first_month_rent": true,
  "utilities": 60,
  "internet": 20
}
```

```json
{
  "monthly_total": 730,
  "move_in_total": 1440,
  "items": [
    { "label": "First month rent", "amount": 650 },
    { "label": "Deposit (1 month)", "amount": 650 },
    { "label": "Utilities", "amount": 60 },
    { "label": "Internet", "amount": 20 }
  ]
}
```

**Rules:** validate like the housing form, cap the deposit (for example 0–3 months), return every line item, and accept `housing_id` instead of raw costs when the option is already stored.

**Acceptance criteria:** rent required and positive; optional values default to 0; totals rounded to cents; `400` for negative or oversized values.

### A8. Affordability guidance — `GET /api/affordability`

**Priority:** Next · **Size:** M · **Status:** needs decision

Given the authenticated user's budget, a destination and a commute limit, return the maximum rent they can afford after estimated utilities, internet and transit, plus the homes that fit.

```
GET /api/affordability?destination=tamk-main&max_commute_minutes=30
```

Response: `{ "budget", "recommended_max_rent", "monthly_transport_estimate", "fits": [ … ], "does_not_fit": [ … ] }`.

**Open decision:** food and other living costs are outside the current budget model. Adding them changes the meaning of every status, so agree with the Product Owner before implementing. The safer first version subtracts only housing and estimated transport.

### A9. Saved preferences — `/api/preferences`

**Priority:** Next · **Size:** S · **Status:** proposed

One row per authenticated user: `max_rent`, `max_commute_minutes`, `preferred_destination_id`, `required_amenities`, `updated_at`.

- `GET /api/preferences` → `{ "preferences": … }` or `null`
- `PUT /api/preferences` → upsert
- Preferences become defaults for A4/A8, not a replacement for query parameters.

**Acceptance criteria:** unknown destination rejected at write time; preferences scoped to the token; deleting a destination from the catalogue must not break old preferences (fall back to "no preferred destination").

### A10. Commute-aware ranking

**Priority:** Later · **Size:** M · **Status:** needs decision

Add a `score` and `reasons` field to housing summaries: for example 60 % monthly cost, 30 % commute, 10 % size, normalised across the result set. A transparent score with reasons is more useful than one opaque number.

**Open decision:** the weights are product policy. Either expose them as query parameters or fix and document them. Do not rank by a metric the user cannot see.

### A11. Real transit times (Digitransit / Nysse)

**Priority:** Later · **Size:** L · **Status:** needs decision

Replace the heuristic in A2 with a routing call to the national Digitransit API. Proposed:

```
GET /api/commute/route?from_lat=…&from_lon=…&to=tamk-main&depart_at=2026-11-04T08:00:00+02:00
```

Response: duration, walking duration, transfers, modes and optionally route geometry.

**Why it is not first:** it needs an API key, quota management and a privacy decision (coordinates leave our server); it adds an external dependency to a core screen; and caching by origin cell, destination and departure window is required to stay inside the quota.

**Acceptance criteria:** the UI shows a source and timestamp ("Nysse, updated 08:12"); failures fall back to the heuristic with a visible "estimated" label; no API key reaches the browser.

### A12. Address search and geocoding — `GET /api/geocode?q=…`

**Priority:** Next · **Size:** M · **Status:** needs decision

Today the user types an address and coordinates by hand. A geocoder turns "Kalevantie 4, Tampere" into a point and validates that an address exists.

- Proxy a provider such as Nominatim server-side; never call it from the browser with our identity.
- Cache results by normalised query; enforce a short timeout and a rate limit.
- Respect the provider's usage policy (attribution, request rate, no bulk geocoding).
- Return `{ "results": [{ "label", "latitude", "longitude", "confidence" }] }`; the user still confirms the point.

**Open decision:** provider, budget and privacy. If the project must stay dependency-free, keep manual coordinates with map-click input.

### A13. Image upload instead of image URLs

**Priority:** Later · **Size:** M · **Status:** proposed

The form currently accepts URLs. For real listings, use object storage with short-lived signed upload URLs, store only the public URL and enforce size/type limits. Do not accept arbitrary remote URLs for server-side fetching (SSRF risk); the backend does not fetch them today and should keep it that way.

### A14. Ownership and listing permissions

**Priority:** Next · **Size:** M · **Status:** needs decision

Housing mutations currently require a valid token but do not check who owns the option, so any logged-in user can edit or delete any listing. Decide whether listings are a shared curated pool (current behaviour) or owned by the user who created them.

If owned: add `created_by` to `housing_options`, fill it from the token on create, and return `403` when another user tries to update or delete. Also decide whether read access stays public.

### A15. API discoverability and operations

**Priority:** Next · **Size:** S · **Status:** proposed

- **OpenAPI** already exists; keep it updated whenever a route changes. Add the new destination, distance and health paths (done in this change).
- **Versioning:** decide before the first external client. Additive fields are compatible; removing fields is always breaking.
- **Request ids and structured logs:** one id per request, returned in a header and included in error logs. `console.error` is enough for the course, not for production.
- **Metrics:** request count, latency and error rate per route.
- **Rate limiting** on authentication and write endpoints.
- **CORS:** not needed while nginx/Vite proxy same-origin; document that decision so nobody adds a permissive `*` by accident.

---

## 5. Data model changes implied by the ideas

| Idea | Change                                                    | Notes                                             |
| ---- | --------------------------------------------------------- | ------------------------------------------------- |
| A4   | Indexes on rent, size, bedrooms, created_at, housing_type | Additive                                          |
| A5   | `saved_housings` table                                    | Unique `(user_id, housing_id)`, cascades          |
| A7   | No schema change                                          | Pure calculation                                  |
| A8   | No schema change for the first version                    | Food/transport categories would need a plan table |
| A9   | `user_preferences`                                        | One row per user, FK to users                     |
| A10  | No schema change                                          | Ranking computed per request                      |
| A11  | Optional `commute_cache`                                  | Origin cell + destination + time bucket           |
| A12  | Optional `geocode_cache`                                  | Normalised query string                           |
| A14  | `housing_options.created_by`                              | Backfill for existing rows needs a decision       |

The database schema is created outside this repository. Any change above needs a migration path agreed with whoever owns the deployed database; do not add columns by hand in one environment.

If distances must be queried and sorted in SQL at scale, enable PostGIS and store `geography(Point, 4326)`. For the current volume, compute in TypeScript and keep PostgreSQL simple.

---

## 6. Suggested sequencing

**Sprint 2 — make discovery usable**

1. A4 housing search, filter and pagination.
2. A5 saved homes.
3. A15 lightweight request ids and rate limiting on auth.
4. Keep A2/A3 and label estimates honestly.

**Sprint 3 — planning confidence**

1. A6 comparison.
2. A7 move-in costs.
3. A9 preferences.
4. A12 geocoding, if the provider decision is made.

**Sprint 4 — real data and clear ownership**

1. A11 real transit integration.
2. A14 ownership rules.
3. A8 affordability, once the budget definition is agreed.
4. A10 ranking, after enough real options exist.

---

## 7. Decisions the team must make

| #   | Decision                                       | Why it matters                                                  | Suggested default                                              |
| --- | ---------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------- |
| D1  | Is "distance" straight-line or route distance? | A straight line can understate a commute across water           | Keep straight-line and label it; route distance comes with A11 |
| D2  | Are travel times estimates or timetables?      | Users plan around them; a hidden heuristic looks like a promise | Label every estimate with its assumptions                      |
| D3  | Do we integrate a transit provider?            | Key, quota, privacy and failure handling                        | Only if the demo needs it; otherwise keep the heuristic        |
| D4  | Are listings shared or owned?                  | It determines authorization and moderation                      | Decide before adding favourites/preferences                    |
| D5  | Are destinations fixed or admin-managed?       | Admin UI, validation and audit work                             | Fixed for now                                                  |
| D6  | Does the budget include food and transport?    | Changes the meaning of every status                             | Do not change silently; document the definition                |
| D7  | Which geocoding provider and budget?           | Privacy, rate limits, terms                                     | Self-hosted/Nominatim only if needed                           |
| D8  | Do we version the API?                         | Breaking changes affect the frontend                            | Decide before the first external client                        |
| D9  | Tampere only or multiple cities?               | Destination catalogue and transit provider                      | Tampere only for the course scope                              |
| D10 | Who owns listing quality?                      | Fake or duplicate listings undermine trust                      | Out of scope; curated demo data only                           |

---

## 8. Non-functional expectations

- **Latency:** destination and coordinate-distance endpoints answer in under 50 ms locally; they do no I/O.
- **Failure behaviour:** the housing planner must still work if a transit provider is down. Degrade to estimates and label them.
- **Privacy:** coordinates are personal data. Do not log them at info level, do not send them to a third party without a documented reason, and do not store a user's live position.
- **Validation:** every number is finite, bounded and rounded where money is involved; every id is a UUID; every list has a page-size cap once it grows.
- **Error contract:** `{ "error": "readable message" }` for `400`/`401`/`404`/`409`; never leak SQL, stack traces or internal hostnames.
- **Explainability:** return components (rent, utilities, distance) as well as totals so the UI can explain every calculated number.

---

## 9. Explicitly out of scope

- Payments, deposits held in escrow and contracts.
- Landlord or agent accounts, listing moderation and verification.
- Chat between students and landlords.
- Long-term lease management, reminders and renewals.
- Multi-city expansion.
- Native mobile applications.

Keeping these out is a scope decision, not an oversight. If one becomes a course requirement, it needs its own user story and acceptance criteria before implementation.
