# GoodAbode architecture

GoodCode · 16 December 2026

## System overview

The browser loads a React application from nginx. Each page calls the same Express server. For example, Budget and Explore both use the signed-in user’s budget, even when Explore has its own maximum price filter. Express owns the listing data and monthly totals. PostgreSQL holds the records we need to keep across restarts.

```mermaid
flowchart LR
  UI["React in the browser"] -->|HTTP and WebSocket| N["nginx :80"]
  N -->|API and social events| E["Express :3000"]
  N -->|Local media| E
  E --> P[("PostgreSQL + pgvector")]
  E --> R[("Redis")]
  E --> V["Media volume"]
  E --> G["Destination search"]
  UI --> M["Map tiles and OSRM"]
  E -.-> A["Chat and embedding providers"]
  E -.-> S["Amazon S3"]
  E -.-> Q["Amazon SQS"]
  Q -.-> L["Embedding Lambda"]
  L -.-> P
```

Docker publishes nginx on port 8080. Dashed arrows show optional services. PostgreSQL runs outside Compose. See the [database diagram](database/schema.md) for table relationships.

## Technology stack and key components

| Component | Where to start | Responsibility |
| --- | --- | --- |
| React, Vite, TypeScript | [Pages](../frontend/src/pages), [components](../frontend/src/components) | Routing, form state, housing cards, map and comparison selection |
| Browser API clients | [Services](../frontend/src/services) | Build requests, attach sessions and check response shapes before rendering |
| Express 5 | [app.ts](../backend/src/app.ts), [server.ts](../backend/src/server.ts) | Register routers and error handling, start HTTP, sockets and background jobs |
| Business logic | [Modules](../backend/src/modules) | Route middleware checks access, controllers parse input, services apply rules and repositories query PostgreSQL |
| PostgreSQL | [Migrations](../backend/migrations) | Users, sessions, budgets, listings, favourites, messages, community and assistant data |
| Redis | [Infrastructure](../backend/src/infrastructure) | Cache repeated reads and pass social events between server processes |
| Media | [Compose](../compose.yaml), [AWS setup](aws-setup.md) | Store processed images on a named volume or in S3 |

## Data flow

### Budget preview requested during peer testing

1. [BudgetSettings](../frontend/src/components/BudgetSettings.tsx) loads `GET /api/budget`. Saving sends `PUT /api/budget` with `{ "amount": 800 }`. The authenticated session identifies the user.
2. The budget schema rounds to cents and rejects values outside €0.01 to €1,000,000. Removing the budget is a separate action.
3. The housing client loads the published listings. [The housing model](../backend/src/modules/housing/housing.model.ts) adds rent, utilities and internet. The browser counts totals at or below the saved amount in cents. A failed listing request leaves the saved amount alone.
4. Explore applies temporary filters separately. At exact equality, the backend summary still uses a strict comparison. See [defect tracking](TEST_PLAN.md#10-defect-tracking).

### Publishing a home

A landlord creates a draft with `POST /api/listings`, uploads a photo and requests publication. A listing needs an image before publication. The owner can mark it rented or archive it. Public queries return published listings. Housing uses `GET /api/me/listings` for the owner’s inventory and the admin view uses `GET /api/admin/listings`.

### Finding a home

All Homes uses the cursor returned by `/api/listings/browse` to fetch subsequent results. Explore uses `/api/listings` for ordinary searches. For nearby services, `/api/listings/recommended` receives the requested categories and maximum distance. Each selected category must have a match within range before ranking.

The map uses MapLibre. Destination search uses a configurable geocoder. The [routing client](../frontend/src/services/routingService.ts) sends home and destination coordinates to OSRM for a driving route. A straight line to a nearby service shows proximity. It is not a walking route or timetable.

### Messages, community and assistant

Private conversations belong to their participants. A user can contact the assigned listing owner or start a conversation using a registered email. Removing a conversation changes inbox visibility for that user. Community posts, group membership, comments and reactions have separate access rules. REST requests retrieve the stored state after reconnecting. Socket.IO pushes changes through `/api/social/socket.io`.

The [assistant](../backend/src/modules/assistant) uses listing data and [housing guidance](../backend/knowledge). PostgreSQL stores searchable text, 1,536-dimensional vectors and chat history. Gemini generates embeddings. Chat uses the configured Hostinger endpoint and streams responses over HTTP. The filter checks restrict tool arguments to preferences supported by the conversation. Check `/api/assistant/status` if the providers are unavailable.

## Security considerations

- Express authenticates protected requests. The [middleware](../backend/src/middleware/authenticate.ts) checks role and ownership before listing changes. Public registration does not grant administrator access.
- Keep database credentials and model provider keys on the server. Configure allowed socket origins for each deployment. The Compose network assigns nginx a fixed address so Express can identify the trusted proxy.
- Use disposable accounts for permission tests. Avoid sending personal addresses to external routing or AI services during demonstrations.

## Deployment

Follow the [setup guide](../README.md#run-locally-with-docker-compose). [GitLab CI](../.gitlab-ci.yml) runs two Node 22 jobs. The backend builds and runs Vitest. The frontend runs ESLint, Vitest and a production build. Deployment is separate. The CI file describes a VM timer called `app-deploy` running the deployment script. Check the VM configuration before relying on that timer.

On startup the backend checks PostgreSQL connectivity and starts session cleanup. Missing migrations can still break individual features after a successful health check. Keep uploaded files on the media volume across deployments. With `EMBED_QUEUE_URL` configured, SQS and Lambda replace the in-process embedding job. Neither this option nor S3 is required for a normal local run.

## Architecture Decision Records (ADRs)

Entries 001–004 preserve early project decisions. References there to Rust, demo sessions and old endpoints describe earlier versions. Entries 005–012 are a December review of implementation choices. The alternatives explain the trade-offs in hindsight.

### ADR-001 — Set monthly budget is validated in the Rust backend and held in memory

**Date:** 2026-09-22
**Authors:** GoodCode team
**Status:** Superseded by ADR-003 and ADR-005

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
**Status:** Superseded by ADR-008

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


### ADR-005 — Express and TypeScript (October)

The Rust prototype had working calculation tests. We moved to Express so the team could work in TypeScript on both sides and organise each feature in a module. Keeping axum would have avoided a port but required two toolchains. A separate service per feature would have added deployment work on one VM. The port required new API tests and left some early documentation behind.

### ADR-006 — React and Vite (September)

The results list, map and comparison dialog share selection state. React lets us keep that state in the page and pass it to the relevant components. Plain JavaScript would require manual DOM updates in several places. Server-rendered pages would need extra client code to preserve selections across filters. The browser now downloads a sizeable map library.

### ADR-007 — Redis alongside PostgreSQL (October)

Repeated housing reads can reuse cached data and multiple server processes can share live events. A process-local cache would be isolated per instance. PostgreSQL alone would simplify setup but put every read back on the database. Redis adds invalidation work. Listing data remains in PostgreSQL.

### ADR-008 — Sessions and ownership checks (October–November)

A shared demo account could not keep budgets private. Passing a user ID from the browser would let the caller choose whose budget to load. We use server-checked sessions and check listing ownership on writes. Sessions require expiry and cleanup. Roles alone do not identify which landlord owns a home.

### ADR-009 — Docker Compose on the course VM (October)

Compose connects nginx, Express and Redis on one host. Installing Node and nginx by hand would tie the setup to the VM. A cluster would add administration for a single course deployment. We still have to manage the external database and retain the media volume.

### ADR-010 — A street map and driving routes (November)

The poster map made it hard to recognise streets. Straight-line distance alone could not show how roads cross the city. We use MapLibre for navigation and OSRM for driving directions. Routing depends on an external service and does not provide public transport times.

### ADR-011 — Search before generating an answer (November–December)

A model answering from memory cannot know our current listings. Keyword search alone can miss differently worded questions. We combine structured listing filters with text and vector retrieval. Users can inspect the sources. The trade-off is keeping the search index current and testing what happens when providers fail.

### ADR-012 — Optional cloud storage and background processing (December)

A local volume is convenient on one VM but tied to that host. Storing every image in PostgreSQL would increase backup size. S3 gives deployments a shared storage option. For embedding updates, a queue separates listing writes from the worker and allows retries, unlike a direct invocation. It also adds permissions and queue monitoring. The local defaults keep the course setup smaller.
