# Backend Code Review

**Scope:** the Express/TypeScript backend in `backend/src`, its PostgreSQL queries, Redis caching and the existing unit tests.  
**Date:** 3 November 2026  
**Change under review:** the campus distance API and the fixes listed below.

---

## 1. Summary

The backend has a clean module layout: routes bind controllers, controllers validate and delegate, services own business rules, repositories own SQL, and `AppError` maps consistently to HTTP status codes. Authentication is real (hashed bearer tokens in PostgreSQL, cached in Redis), not a demo placeholder.

The main risks were concrete rather than architectural: a per-housing N+1 query, orphaned location rows after deleting a housing option, duplicate amenities causing a `500`, and UUID query parameters reaching PostgreSQL unvalidated. All of those are fixed in this change and covered by tests or verified against the deployed database. One issue still needs a product decision: unauthenticated housing reads can reveal another user's budget through `user_id`. The VM deploy script, which probed an authenticated endpoint and reported healthy deployments as failures, now uses the new health route.

---

## 2. Findings

| # | Severity | Finding | Location | Status |
| --- | --- | --- | --- | --- |
| 1 | High | Listing N housing options ran `1 + 2N` queries because images and amenities were loaded per option | `housing.repository.ts::fetchOptions` | **Fixed** — two batched queries with `ANY(...::uuid[])`, grouped in memory |
| 2 | High | Deleting a housing option left its `locations` row behind forever | `housing.repository.ts::delete` | **Fixed** — housing and location are deleted in one transaction |
| 3 | Medium | A payload with the same amenity twice violated the `housing_amenities` primary key and returned `500` | `housing.schema.ts` / repository inserts | **Fixed** — amenities are deduplicated in `toDraft`; the association insert is also `ON CONFLICT DO NOTHING` |
| 4 | Medium | An invalid `id`/`user_id` query parameter or location route id reached PostgreSQL and produced a `500` (`invalid input syntax for type uuid`) | `housing.controller.ts`, `location.controller.ts` | **Fixed** — shared UUID validation returns `400 { "error": … }` before SQL |
| 5 | Medium | `GET /api/housing-option?user_id=…` is public and accepts any user id, so anyone who knows a user id can infer that user's budget from `remaining`/`over_by` | `housing.controller.ts::enrichOptions` | **Open** — needs an authentication decision: use the bearer user and ignore the query parameter, or accept a public listing without budget data |
| 6 | Medium | The VM deploy health check called `/api/budget?user_id=…`, which now requires a bearer token and returned `401`; every deploy was reported as failed even when the app was healthy | `/home/student/deploy.sh` on the VM (not versioned) | **Fixed** — the script now probes `GET /api/health`; the original is backed up as `deploy.sh.bak-20261103` |
| 7 | Low | `size_m2` had no upper bound; a huge value would overflow `NUMERIC(10, 2)` and surface as `500` | `housing.schema.ts` | **Fixed** — capped at 100,000 m² |
| 8 | Low | Updating a location through `/api/locations/:id` does not invalidate `housing:list` or `housing:<id>` in Redis, so housing responses can show stale coordinates for up to five minutes | `location.service.ts` / housing cache keys | **Open** — invalidate the housing keys on location update, or stop caching embedded locations |
| 9 | Low | Starting the server exited when Redis was unavailable, even though every Redis use already falls back to PostgreSQL | `server.ts` | **Fixed** — startup logs the error and continues |
| 10 | Info | Housing mutations require a valid token but do not check ownership; any logged-in user can edit or delete any listing | `housing.routes.ts` / repository | **Open** — documented as a product decision in `docs/API_IDEAS.md` (A14) |
| 11 | Info | The database schema is not in this repository, so schema changes and deployed state can drift | — | **Open** — decide on migrations before adding columns |
| 12 | Info | The frontend stores the bearer token in `localStorage`, which is readable by any injected script | frontend `authService.ts` | **Open** — consider an httpOnly cookie or a stricter CSP |
| 13 | Info | No rate limiting on login, registration or writes | auth routes | **Open** — see `docs/API_IDEAS.md` A15 |
| 14 | Info | `HousingRepository.create` uses a non-null assertion after re-reading the created row | repository | **Open** — low risk; replace with an explicit internal error if it ever returns `undefined` |

---

## 3. What was checked and how

- Read every module under `backend/src`: app wiring, config, database/Redis infrastructure, auth, budget, housing, location, middleware and OpenAPI generation.
- Checked that SQL is parameterised, multi-step writes run in transactions, and money is rounded to cents in one place.
- Checked every route's validation and status codes, including malformed UUIDs and non-numeric query values.
- Checked the Redis cache paths and their failure handling.
- Checked that the new destination/distance routes do not touch the database for coordinate origins and do not require a token.
- Checked the generated OpenAPI document includes the new paths.

### Automated checks (local)

```
cd backend
npx tsc --noEmit
npm test -- --run
npm run build
```

All passed: 140 tests in 15 files, plus a clean TypeScript build.

### Verification against the deployed database

The branch was built into a separate Docker image on the course VM and run on port 8081 against the same PostgreSQL and Redis services, without touching the live `app` stack. Results:

| Check | Result |
| --- | --- |
| `GET /api/health` | `200 { "status": "ok", "database": "ok" }` |
| `GET /api/destinations` | Four destinations, correct coordinates and IDs |
| Coordinate distance to `tamk-main` | `1.96 km`, 25 / 8 / 11 minutes |
| Invalid distance request / unknown destination | `400` / `404` with JSON errors |
| `GET /api/housing-option` with the Redis housing keys cleared (real SQL path) | Six options with images and amenities, no N+1 errors |
| `GET /api/distance?housing_id=…` | Uses the stored location (`1.11 km` to `tamk-main`) |
| Create → update → delete a temporary housing option | `201` / `200` / `204`; duplicate amenity stored once |
| Location row after delete | Removed from `/api/locations` |
| Temporary test user | Deleted; no test data left behind |

The first VM run exposed a real bug in the new batching query: `ANY($1)` was inferred as `text[]`, so PostgreSQL rejected `uuid = text`. It was corrected to `ANY($1::uuid[])` and the full round was re-run successfully. This is why the database path is verified against a real instance rather than only with unit tests.

After the isolated check, the branch was merged to `main` and the VM deploy timer rolled it out. The live checks at `http://localhost:8080` then returned:

| Check | Result |
| --- | --- |
| `GET /api/health` | `200 { "status": "ok", "database": "ok" }` |
| `GET /api/destinations` | All four IDs |
| Coordinate distance to `tamk-main` | `1.96 km`, 25 / 8 / 11 minutes |
| Housing list with Redis cleared | Six options with images and amenities |
| Distance by housing id | Stored location and `1.11 km` |
| Frontend | `200` |
| Deploy log | `HEALTH OK b2006324` |

### Not verified

- The frontend was not changed or visually checked; the new endpoints are backend-only.
- No load or concurrency testing was performed.
- The database schema is managed outside the repository, so no migration path was exercised (this change needs no schema change).

---

## 4. Recommendations, in order

1. **Close the public budget leak in housing reads.** Either authenticate the read and derive the user from the token, or stop accepting `user_id` from anonymous callers. This changes the frontend contract, so do it deliberately.
2. **Decide listing ownership.** Shared listings are defensible for a course demo, but then say so in the API documentation and do not present edits as private.
3. **Invalidate housing cache keys when a location changes**, or stop caching location data inside housing responses.
4. **Add PostgreSQL-backed tests** (`tests/integration`) for the create/delete transaction and batched loads. The current unit tests protect validation and business rules, not SQL.
5. **Add rate limiting** to authentication and write endpoints before exposing the app outside the course.
6. **Keep the OpenAPI document current**; it is the easiest way for the team and the lecturer to see the contract without reading TypeScript.

---

## 5. Positive observations

- Authentication is implemented with Argon2id and hashed session tokens; the budget owner comes from the token, not from the client.
- Validation is consistently Zod-based, with readable field-level messages.
- Redis caching is best-effort: reads and writes degrade to PostgreSQL instead of failing.
- Error responses are uniform and never include stack traces or SQL.
- The housing summary calculation lives in one pure function and is well tested.
- The new distance module is pure, dependency-free and does not add an external API key to the critical path.
