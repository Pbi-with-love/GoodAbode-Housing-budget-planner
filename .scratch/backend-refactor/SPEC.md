# Backend Refactor: Rust Axum → Express TypeScript

**Label:** `ready-for-agent`

## Problem Statement

The project's backend is written in Rust (Axum + SQLx). The team wants to migrate to Express TypeScript to unify the stack, improve iteration speed, and align with the team's existing Spring Boot / TypeScript experience. The Rust backend will be deleted after the refactor is complete. The new backend must be a 1:1 functional port — same database, same API contract, same behavior — with the addition of a Redis caching layer.

## Solution

Port the entire backend into `backend_refactor/` as a domain-modular Express 5 TypeScript project. The new backend connects to the same Supabase PostgreSQL database, exposes the same REST API endpoints with identical request/response shapes, and adds Redis read-through caching for session tokens and housing listings. Migrations are managed externally via Supabase SQL editor (not in this project). The existing `backend/` directory is read-only reference material throughout.

## User Stories

1. As a user, I want to register an account with name, email, and password, so that I can access the system.
2. As a user, I want to log in with email and password, so that I receive a bearer token for authenticated requests.
3. As a user, I want to log out, so that my session token is revoked and can no longer be used.
4. As a user, I want to retrieve my current session (user profile), so that the frontend can display who is logged in.
5. As a user, I want my password stored securely with Argon2id hashing, so that my credentials are protected.
6. As a user, I want session tokens to expire after 30 days, so that stale sessions don't persist indefinitely.
7. As a user, I want session lookups to be cached in Redis, so that every authenticated request doesn't hit the database.
8. As a user, I want to set my monthly budget, so that I can track housing affordability.
9. As a user, I want to update my monthly budget, so that I can adjust as my finances change.
10. As a user, I want to delete my monthly budget, so that I can remove the budget constraint.
11. As a user, I want to retrieve my budget (or null if none set), so that the frontend can display my budget status.
12. As a user, I want budget amounts validated (non-negative, max 1,000,000, rounded to cents), so that invalid data is rejected.
13. As a user, I want to list all locations, so that I can browse available areas.
14. As a user, I want to view a single location by ID, so that I can see its details.
15. As a user, I want to create a location with address, city, postal code, country, and coordinates, so that housing options can reference it.
16. As a user, I want to update a location, so that I can correct address information.
17. As a user, I want to delete a location, so that unused locations can be removed — but not if a housing option references it.
18. As a user, I want coordinates validated (-90..90 latitude, -180..180 longitude), so that invalid geographic data is rejected.
19. As a user, I want to list all housing options with their locations, images, and amenities, so that I can browse listings.
20. As a user, I want to view a single housing option by ID with full nested data, so that I can see all details.
21. As a user, I want each housing listing enriched with a budget summary (total, status, remaining/over_by) when I provide my user_id, so that I can see affordability at a glance.
22. As a user, I want to create a housing option with location, images, amenities, and all cost fields, so that I can add new listings.
23. As a user, I want to update a housing option, so that I can correct listing information.
24. As a user, I want to delete a housing option, so that I can remove listings.
25. As a user, I want housing type validated against the allowed enum (studio, private_apartment, shared_apartment, family_apartment), so that only valid types are accepted.
26. As a user, I want housing listings cached in Redis and invalidated on write, so that list queries are fast.
27. As a developer, I want OpenAPI/Swagger documentation auto-generated from Zod schemas, so that the API is self-documenting.
28. As a developer, I want all validation errors returned as structured JSON with clear messages, so that the frontend can display them.
29. As a developer, I want a central error handler that maps AppError types to HTTP status codes, so that error handling is consistent.
30. As a developer, I want the seed data (2 demo users, 6 locations, 6 housing options, amenities) to work against the new backend, so that demo/dev workflows are unbroken.

## Implementation Decisions

### Architecture: Domain-Modular Structure

The project uses a domain-modular layout, not flat layers:

```
src/
├── modules/
│   ├── auth/        — login, register, logout, session lookup
│   ├── user/        — User entity, user repository (shared by auth and budget)
│   ├── budget/      — monthly budget CRUD
│   ├── housing/     — housing options CRUD + HousingSummary computation
│   └── location/    — location CRUD
├── infrastructure/
│   ├── database.ts  — postgres.js connection pool
│   └── redis.ts     — node-redis client
├── middleware/
│   ├── error-handler.ts
│   └── authenticate.ts
├── shared/
│   ├── errors.ts    — AppError class hierarchy
│   ├── types.ts     — shared TypeScript types
│   └── utils.ts     — roundToCents(), etc.
├── app.ts           — Express app assembly
└── server.ts        — entry point
```

Each module contains: `*.routes.ts`, `*.controller.ts`, `*.service.ts`, `*.repository.ts`, `*.schema.ts` (Zod), `*.model.ts` (re-exported inferred types).

### Module Pattern: Class-Based Controllers

Controllers and services are classes with constructor-injected dependencies (Spring Boot style):

- `AuthController` receives `AuthService`
- `HousingController` receives `HousingService` and `BudgetService`
- `BudgetController` receives `BudgetService`
- `LocationController` receives `LocationService`

### Module Dependencies

- `auth` depends on `user` (creates/fetches users)
- `housing` is standalone — receives `budgetAmount?: number` as a parameter, not a direct dependency on the budget module
- `budget` is standalone
- `location` is standalone
- Cross-module wiring happens in controllers: `HousingController` calls `budgetService.amountFor(userId)` then passes the result to `housingService.summarize(option, amount)`

### Database: postgres.js

Raw SQL via tagged template literals. No ORM. Connection pool managed in `infrastructure/database.ts`. All queries use parameterized templates (SQL injection safe by design).

### Validation: Zod Schemas as Source of Truth

Zod schemas live in each module's `*.schema.ts`. The `*.model.ts` files re-export inferred types via `z.infer<typeof schema>`. Non-request types (DB row types, HousingSummary, BudgetStatus) are defined directly in `*.model.ts`.

### OpenAPI: @asteasolutions/zod-to-openapi

Registry-based approach. Schemas registered, routes defined, full OpenAPI doc generated and served via swagger-ui-express at `/swagger-ui`.

### Authentication: Bearer Token with Redis Cache

- Argon2id for password hashing
- 64-byte random tokens, SHA256-hashed before storage
- 30-day session expiry in database
- Redis read-through cache for token lookups (TTL: 15 minutes)
- On logout: delete from both DB and Redis

### Redis Caching

- **Client:** node-redis
- **Connection:** `REDIS_URL=redis://localhost:6379`
- **Session cache:** TTL 15 minutes, invalidate on logout
- **Housing list cache:** TTL 5 minutes, invalidate on create/update/delete

### Error Handling

Single `AppError` class in `shared/errors.ts` with static factory methods. Variants: BadRequest (400), Unauthorized (401), NotFound (404), Conflict (409), Internal (500). Central error-handler middleware maps to JSON `{ "error": "message" }`.

### Environment Config

```
DATABASE_URL=postgresql://...
DATABASE_MAX_CONNECTIONS=5
REDIS_URL=redis://localhost:6379
PORT=3000
HOST=127.0.0.1
```

### API Contract Parity

All endpoints match the Rust backend exactly:

- `POST /api/auth/register` — 201
- `POST /api/auth/login` — 200
- `POST /api/auth/logout` — 204 (auth required)
- `GET /api/session` — 200 (auth required)
- `GET /api/locations` — 200
- `GET /api/locations/:id` — 200
- `POST /api/locations` — 201
- `PUT /api/locations/:id` — 200
- `DELETE /api/locations/:id` — 204
- `GET /api/budget` — 200 (auth required)
- `PUT /api/budget` — 200 (auth required)
- `DELETE /api/budget` — 204 (auth required)
- `GET /api/housing-option?id=&user_id=` — 200
- `POST /api/housing-option?user_id=` — 201
- `PUT /api/housing-option?user_id=` — 200
- `DELETE /api/housing-option?id=` — 204

Request/response JSON shapes are identical to the Rust backend.

### What Is NOT Ported

- `saved_housings` table/endpoints (dead code in Rust backend, no API uses it)
- Database migrations (managed externally in Supabase)
- The `backend/` directory is untouched (read-only reference)

## Testing Decisions

### What Makes a Good Test

Tests verify **external behavior through public interfaces**, not implementation details. A test should break only when the behavior it describes changes, never because an internal was renamed or restructured.

### Two Testing Seams

1. **HTTP boundary (primary seam):** Integration and e2e tests create an Express app instance and make HTTP requests. This tests the full path: routes → controllers → services → repositories → DB. Use `supertest` against the Express app.

2. **Service/schema boundary (unit seam):** Zod schema parsing is a pure function — pass JSON, assert parsed output or error. `summarize()` is a pure function. Services can be tested with mocked repository interfaces.

### Test Structure

```
tests/
├── unit/
│   ├── housing/    — schema parsing, summarize(), housing type enum
│   ├── budget/     — schema parsing, amount rounding, max validation
│   ├── auth/       — credential validation, email normalization
│   └── location/   — schema parsing, coordinate range validation
├── integration/
│   ├── auth.test.ts
│   ├── housing.test.ts
│   ├── budget.test.ts
│   └── location.test.ts
└── e2e/
    └── api.test.ts
```

### Prior Art

The Rust backend has 5 test files covering: budget parsing/rounding, housing validation and summary calculation, location coordinate validation, session credential validation, and OpenAPI schema completeness. The TypeScript tests should cover all the same scenarios plus Redis cache behavior.

## Out of Scope

- Database migration management (handled in Supabase SQL editor)
- `saved_housings` feature (dead code, not ported)
- Frontend changes (frontend already works against the Rust API; same contract)
- Deployment/Docker configuration for the new backend
- Rate limiting, CORS configuration, or other production hardening
- WebSocket or real-time features
- File upload (images are URLs, not uploaded files)

## Further Notes

- The existing seed data (`backend/seed/tampere.sql`) works against the same database — no changes needed. The new backend reads the same tables.
- The Rust backend uses `persistent(false)` on SQLx queries for Supabase transaction pooling compatibility. The postgres.js client handles this differently — connection pooling is built-in and Supabase-compatible by default.
- Express 5's native async error handling eliminates the need for `express-async-errors`. Async handlers that throw will be caught by the error-handler middleware automatically.
- The housing repository is the most complex piece — it uses transactions for create/update with multi-table writes (housing_options, housing_images, housing_amenities, locations). This must be ported carefully with postgres.js transaction support.
