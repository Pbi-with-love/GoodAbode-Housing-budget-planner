# Architecture Document

**Team:** GoodCode
**Last Updated:** 2026-09-22  

---

## System Overview

> A brief description of the system — what it does, who uses it, and how it is structured at a high level.

A small web app that helps a user plan a monthly budget: the user sets how much they want to spend in a month, adds a housing option with its location and recurring costs, and the app shows whether that option fits the budget. The React frontend collects the input; the Rust backend validates it, persists it in PostgreSQL, calculates the monthly cost and decides the budget status. The map pin uses the option's stored coordinates, and a commute panel (currently sample data, labelled in the UI) lists campus travel times. There is no login yet: `GET /api/session` provisions one demo user so the budget can be user-scoped.

---

## Technology Stack

| Layer | Technology | Justification |
|-------|-----------|---------------|
| Frontend | React 19 + Vite + TypeScript, React Router, Leaflet | Fast to build a small SPA; routing separates the landing page from the planner; Leaflet renders the map |
| Backend | Rust + axum (on tokio) | Rust is the team's backend language; axum is a small, typed HTTP framework |
| Database | PostgreSQL through SQLx | Budgets, housing options, locations, images and amenities are persisted; migrations run at startup |
| Authentication | Not implemented; demo session user | The schema has a `users` table, but registration and login are still out of scope |
| Deployment | Docker Compose (nginx + backend) | The course VM has Docker but no Rust/Node toolchain, so both images build from source |
| CI/CD | GitLab CI | The project is hosted on GitLab; the pipeline lints, tests and builds both sides |

---

## Key Components

> Describe the main building blocks of the system and what each one is responsible for.

### Frontend
React 19 + Vite single-page app with two routes: the landing page and `/explore`, which is lazy-loaded so the landing page does not download Leaflet. `src/lib/api.ts` is the only module that knows the HTTP contract; it fetches the session user id, sends it with budget requests, parses `{ budget }` and `{ options }` envelopes and throws `ApiError` with the backend's message. Components consume domain types from `src/lib/housing.ts`, which also serialises the form and formats euros with `Intl.NumberFormat`. `ExplorePage` holds the form state, loads the stored budget and option, and calls create/update/delete; the housing form is prefilled from the stored option so submitting edits it rather than adding a duplicate. Totals and status are rendered exactly as the backend returns them.

### Backend
Rust binary using `axum` on top of `tokio`. It exposes `GET /api/session`, `GET`/`PUT`/`DELETE /api/budget`, and `GET`/`POST`/`PUT`/`DELETE /api/housing-option`.

Validation lives in `src/validation/budget.rs` and `src/validation/housing.rs`, so the rules can be unit tested without a server: money is rounded to cents, capped at 1,000,000, coordinates are range-checked and optional costs default to 0. Handlers delegate to services, which own the business rules (`HousingService` asks `BudgetService` for the user's budget) and to SQLx repositories, which own the SQL. `AppState` carries the three services. The calculation (`total = rent + utilities + internet`) and the status comparison happen here, not in the frontend, and the calculated values are returned with the option. Validation failures return `400 { "error": "..." }`; missing rows return `404`; both are produced by `AppError`.

### Database
PostgreSQL, accessed with SQLx. `backend/migrations/0001_initial.sql` defines `users`, `monthly_budgets` (one per user), `locations`, `housing_options`, `housing_images`, `saved_housings`, `amenities` and `housing_amenities`. Migrations run automatically at startup. The `saved_housings` table exists but no route uses it yet.

### External Services
OpenStreetMap raster tiles (no key, attribution shown on the map). The commute panel uses local sample data, not a live transit API.

---

## Data Flow

> Describe how data moves through the system for a typical user interaction.

On load:

1. The frontend calls `GET /api/session` once and caches the returned `user_id`.
2. It requests `GET /api/budget?user_id=…` and `GET /api/housing-option?user_id=…` in parallel.
3. `api.ts` validates both envelopes and hands the typed records to the page, which prefills the budget input and the housing form.

A *Set monthly budget* interaction:

1. The user types an amount and submits the form.
2. The frontend sends `{ user_id, amount }` to `PUT /api/budget` (proxied by Vite in development, nginx in the container).
3. The backend validates and rounds the amount, then upserts the row in `monthly_budgets`.
4. It returns the stored budget; on failure it returns `400 { error }` with a field-prefixed message.
5. The frontend shows the confirmation, then re-reads the options so their status reflects the new budget.

An *Add or edit housing option* interaction:

1. The user fills the form and submits.
2. With no stored option the frontend sends the draft to `POST /api/housing-option?user_id=…`; with one, it sends the draft plus `id` to `PUT /api/housing-option?user_id=…`.
3. The backend validates every field, writes the location, housing option, images and amenities in one transaction, and calculates `total` and `status` against the user's budget.
4. It returns `{ options: [ … ] }`; `DELETE /api/housing-option?id=…` removes the option.
5. The frontend re-renders the summary and moves the map pin to the stored coordinates.

---

## Security Considerations

- [ ] Authentication and authorisation implemented — not yet; `GET /api/session` hands out a shared demo user
- [x] Sensitive data (passwords, keys) not stored in the repository
- [x] Environment variables used for configuration (`DATABASE_URL`, `BIND_ADDRESS`)
- [x] Input validation in place — every field is parsed and range-checked in `src/validation/`
- [x] SQL uses bound parameters through SQLx
- [ ] Rate limiting and CSRF protection — not implemented

---

## Deployment

> Where is the system deployed and how?

- **Live URL:** `http://172.16.7.120:8080` (frontend; the VM is reachable only over the course VPN)
- **VM access:** `student@172.16.7.120`
- **Environment:** `docker compose up -d --build` builds the Rust backend and the Vite bundle, runs nginx on port 8080 and proxies `/api` to the backend container
- **Deployment process:** The VM pulls and restarts the stack with its own systemd timer; `DATABASE_URL` is provided by the VM environment, never committed. CI runs lint, tests and builds, and a pipeline must be green before deployment

---

## Architecture Decision Records (ADRs)

> Document each significant technical decision made during the project. Add a new entry as decisions are made — do not leave this to the end.

---

### ADR-001 — Set monthly budget is validated in the Rust backend and held in memory

**Date:** 2026-09-22  
**Authors:** GoodCode team  
**Status:** Accepted

**Context**  
Issue #3 asks the user to set a monthly budget. The project is at the Week 1 foundation stage: the frontend is a React + Vite skeleton and the backend is a Rust binary with no dependencies. There is no database yet and issue #3 does not introduce one.

**Decision**  
- The React frontend renders a form for the monthly budget and sends the raw amount to `PUT /api/budget`.
- The Rust backend owns the validation rules: the amount is required, must be a finite number greater than 0, at most 1,000,000, and is rounded to cents.
- The accepted amount is held in an in-memory `BudgetState` for the lifetime of the process.
- The UI shows an explicit success or error state and states that the budget lasts for the current session only.

**Alternatives Considered**  
- Frontend-only validation with no backend call — rejected because it would spread business rules into the UI and leave the backend unused.
- Persisting the budget in a database — out of scope for issue #3 and explicitly excluded at this stage.
- Adding CORS middleware — not needed: the Vite dev server proxies `/api` to the backend, so the browser talks to a single origin.

**Consequences**  
- The feature is testable now, and adding persistence later only means replacing `BudgetState`.
- The budget is **not** persisted; it resets when the backend restarts. This is shown in the UI and documented rather than hidden.
- Backend dependencies grow to `axum`, `tokio`, `serde` and `serde_json`; the frontend needs none.
- Files changed: `backend/Cargo.toml`, `backend/src/main.rs`, `backend/src/budget.rs` (new), `frontend/src/App.tsx`, `frontend/src/App.css`, `frontend/vite.config.ts`, `.gitignore`, `README.md`, `docs/ARCHITECTURE.md`, `docs/TEST_PLAN.md`.

---

### ADR-002 — Housing costs are calculated and compared with the budget in the backend

**Date:** 2026-09-22  
**Authors:** GoodCode team  
**Status:** Accepted

**Context**  
Issues #4, #5 and #6 add a housing option, calculate its monthly cost and show whether it fits the budget set by issue #3. The issues were not readable from the development environment, so the team agreed an explicit minimal field set and calculation rule up front instead of inventing cost categories the issues do not mention. This ADR records those agreed rules; they are assumptions, not quoted requirements.

**Decision**  
- A housing option has `name` (required text), `rent` (required, greater than 0), `utilities` and `internet` (optional, defaulting to 0). Every money value is rounded to cents and capped at 1,000,000 — the limit already used for the budget.
- The monthly cost is the sum of recurring costs only: `total = rent + utilities + internet`. There are no deposits, one-off fees or other categories.
- The calculation and the comparison are business rules, so they live in the backend: `src/housing.rs` holds `parse_option`, `HousingOption::total`, `status_for` and `summarize` as pure functions that are unit tested without a server.
- An option is `over` as soon as its total reaches the budget; only a total strictly below the budget is `within`. A total equal to the budget is therefore `over` with `over_by: 0`.
- The app keeps one option at a time: `POST` replaces it, `DELETE` removes it, and every response carrying an option also carries `total` and `status`.
- `GET /api/budget` was added so the page can read back the budget of the session; without it a reload would hide the value that the status depends on.

**Alternatives Considered**  
- Calculating the total in the frontend — rejected: the rule from issue #5 would live in the UI and would have to be repeated everywhere a total appears.
- Persisting options in a database, or keeping several saved options — rejected: none of issues #3–#6 asks for persistence, and the agreed flow needs a single option.
- Returning only raw fields and letting the UI derive the status — rejected: the status is a business rule and belongs beside the calculation, where it can be tested.
- Treating a total equal to the budget as `within` — rejected by the team: spending the whole budget leaves nothing, so it counts as `over`.

**Consequences**  
- The cost rule and the status rule are covered by unit tests, and the UI cannot disagree with the API about a total.
- Because one option replaces the previous one, the app cannot compare options side by side; supporting that means storing a list.
- The budget and the option are **not** persisted and reset when the backend restarts. This is shown in the UI and documented rather than hidden.
- Files changed: `backend/src/main.rs`, `backend/src/housing.rs` (new), `backend/src/budget.rs` (added a read accessor for the stored budget), `frontend/src/App.tsx`, `frontend/src/App.css`, `README.md`, `docs/ARCHITECTURE.md`, `docs/TEST_PLAN.md`, `docs/CHARTER.md`, `docs/FINAL_REFLECTION.md`.

---

### ADR-003 — Persist budgets and housing options in PostgreSQL and move the contract into one frontend client

**Date:** 2026-10-06  
**Authors:** GoodCode team  
**Status:** Accepted

**Context**  
The in-memory implementation lost every value when the backend restarted, and the frontend had its request and response shapes inline in a single page. When the backend moved to PostgreSQL and user-scoped resources, the frontend was not updated and silently failed against every endpoint.

**Decision**  
- Budgets, locations, housing options, images and amenities are stored in PostgreSQL through SQLx repositories; migrations run at startup.
- Budget reads take `user_id` as a query parameter, writes take it in the body, and housing routes accept it to compute the status. Responses are enveloped: `{ budget }` and `{ options }`.
- The frontend keeps the wire format in `src/lib/api.ts` only. It validates envelopes, throws `ApiError` carrying the backend message, and returns typed domain objects.
- The housing form covers the full validated model, and the stored option is editable through `PUT` instead of being replaced by another `POST`.

**Alternatives Considered**  
- Leaving the JSON handling in `ExplorePage` — rejected: it hid five contract mismatches behind a `catch {}`.
- A generated client or OpenAPI schema — deferred: the API is small and hand-written types plus tests are enough for this stage.
- Keeping a local cache in `localStorage` — rejected: PostgreSQL is the source of truth and stale caches would hide backend errors.

**Consequences**  
- The contract is exercised by `api.test.ts` and `ExplorePage.test.tsx`, so a shape change fails a test instead of silently blanking the UI.
- Editing no longer accumulates duplicate housing and location rows.
- The frontend now sends the full housing payload, so adding a backend field means updating one client module and its tests.

---

### ADR-004 — Use a single demo session user until authentication exists

**Date:** 2026-10-06  
**Authors:** GoodCode team  
**Status:** Accepted (temporary)

**Context**  
Budgets are scoped by `user_id` with a foreign key to `users`, but there is no registration, login or session handling. The frontend still needs a valid id to read and write a budget.

**Decision**  
`GET /api/session` ensures one stable user row exists (`demo@goodcode.local`, fixed UUID) and returns its id. The frontend fetches it once and caches it for the page session. No table or column is added and no per-visitor rows are created.

**Alternatives Considered**  
- Generating a user per browser — rejected: it grows the table for no benefit while all users still share the same UI.
- Hard-coding the UUID in the frontend — rejected: the foreign key would fail on a fresh database.
- Building full authentication now — rejected: out of scope for the current backlog.

**Consequences**  
- Every visitor shares one budget; this is a known limitation, not a bug.
- Replacing the endpoint with real authentication only changes `api.ts` and the handler, not the storage schema.
- The demo user's password hash is an empty string, which is safe only because no login path exists.

---

*Add a new ADR entry for each significant decision. Copy the block above.*  
*This document should be updated continuously throughout the project, not just at the end.*
