# Grill: 011 amenity admin CRUD

CodeGraph: indexed checkout is stale (no `modules/amenities`, no `requireRole`); amenities, middleware and tests were
read from the worktree at `.claude/worktrees/factory-010-account-phone-avatar/backend/` (branched from main after 008/009).

## Settled
- Which endpoints? → `POST /api/amenities`, `PATCH /api/amenities/{id}` (`key` immutable), `DELETE /api/amenities/{id}`, all admin → API-PLAN-02 §6 table.
- Auth chain? → `authenticate` then `requireRole('admin')`: no token 401, non-admin 403 `forbidden` → `src/middleware/authenticate.ts:23-40`, §1 status codes.
- Error body? → `{ error, code }` via `AppError` + `errorHandler` → §1, `src/shared/errors.ts`.
- Body shape? → `AmenityInputSchema = AmenitySchema.omit({ id })`: `key` `^[a-z0-9_]+$`, `name`, `category` in `basic|kitchen|building|outdoor|safety`, `icon` nullable → §6; `AMENITY_CATEGORIES` in `amenities.model.ts:1`.
- Duplicate `key` → 409 → §6. DB has `UNIQUE (key)` named `amenities_key_key` → `migrations/0004_amenity_catalogue.sql:49-50`.
- `name` is also UNIQUE in the DB → `docs/database/schema.md` (amenities `text name UK`); v1 housing relies on it (`ON CONFLICT (name)`, `housing.repository.ts:308,386`). An unmapped 23505 would be a 500, so name clashes must be 409 too.
- DELETE of a used amenity → 409 → §6. **The FK cascades** (`schema.md`: deleting an amenity deletes its links), so the DB will not refuse it; the check must be in our code and race-safe.
- Race-safe delete → one transaction: `SELECT id FROM amenities WHERE id = $1 FOR UPDATE`; none → 404; `EXISTS housing_amenities` → 409; else `DELETE`. The row lock blocks concurrent FK inserts (they need KEY SHARE), and each READ COMMITTED statement sees committed links → same pattern as `HousingRepository.delete` (`sql.begin` + `FOR UPDATE`).
- 23505 detection → duplicate a 3-line `isPostgresError`-style guard inside the amenities module; the existing one is private in `auth.service.ts:141` and the auth module is off-limits (job 010 in parallel).
- Wiring → `createAmenitiesRouter(controller, authenticate)`; `app.ts:79` passes the existing `authenticate`. No auth/user module edits.

## Assumed
- Responses: POST `201` + amenity, PATCH `200` + amenity, DELETE `204` empty (codebase pattern: `auth.controller.ts` register 201, logout 204).
- Error codes: `amenity_not_found` (404), `amenity_key_taken` (409, constraint `amenities_key_key`), `amenity_name_taken` (409, any other 23505), `amenity_in_use` (409), `key_immutable` (400), validation errors `bad_request` (400, first Zod message).
- PATCH with a `key` field present (any value, even unchanged) → 400 `key_immutable`. Other unknown fields are ignored, like every other schema here.
- PATCH with none of `name`, `category`, `icon` → 400 `Nothing to update.`
- PATCH `icon: null` clears the icon; omitted `icon` keeps it.
- POST `icon` optional, defaults to `null`; `category` required (plan's schema has no default).
- Limits: `key` 1–50 chars, `name` trimmed 1–100, `icon` trimmed 1–100 or null.
- Path `id` not a UUID → 404 `amenity_not_found` without touching the DB (else Postgres 22P02 → 500).
- PATCH = read current row, merge, write all three columns + `updated_at = NOW()`, `RETURNING id, key, name, category, icon`. Admin-only, lost-update race accepted.
- Name clashes are case-sensitive, as the DB constraint is.

## Alternatives considered
- Migration to make the FK `ON DELETE RESTRICT` and map 23503 → 409: cleaner, but a schema change forces escalation and touches v1 housing deletes. Not now.
- Single `DELETE ... WHERE NOT EXISTS (...)`: under READ COMMITTED the recheck after a lock wait can still cascade a just-committed link. Rejected for the locked transaction.
- Pre-check `SELECT` for duplicate key/name before insert: racy; catching 23505 is atomic and shorter.
- `.strict()` Zod schema for PATCH: rejects every unknown field with a generic message; inconsistent with the rest of the API. Rejected.
- Silently ignoring `key` on PATCH: admin thinks the key changed. Rejected.
- Dynamic `sql(object)` update: harder to unit-test with the mocked `sql` and to clear `icon`. Rejected for read-merge-write.
- Moving `isPostgresError` to `src/shared/`: would need an auth-module edit to dedupe. Deferred.
- Soft delete / archive: not in the plan.

## Open
None. Every remaining decision is an Assumed default the approver can overturn without changing the shape of the work.
