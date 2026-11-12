# Amenity catalogue: admin write side
## Problem
The catalogue (`GET /api/amenities`, job 008) is read-only. Admins have no way to add, rename, recategorise or remove
amenities. `requireRole` (job 009) now exists, so the admin endpoints from API-PLAN-02 §6 can be built.

## Proposed behaviour
API-PLAN-02 §6 Amenities (write side), §1 conventions, §4 "Manage amenity catalogue: admin only".
All three routes run `authenticate` then `requireRole('admin')`: no/invalid token → 401, non-admin → 403 `forbidden`.

- `POST /api/amenities`, body `{ key, name, category, icon? }` → `201` + `{ id, key, name, category, icon }`.
  - `key`: 1–50 chars matching `^[a-z0-9_]+$`; `name`: trimmed 1–100; `category`: one of `AMENITY_CATEGORIES`;
    `icon`: trimmed 1–100 or `null`, default `null`.
  - Invalid body → 400 `bad_request` (first Zod message).
  - Postgres 23505 on constraint `amenities_key_key` → 409 `amenity_key_taken`; any other 23505 (the `name` UNIQUE)
    → 409 `amenity_name_taken`.
- `PATCH /api/amenities/{id}`, body any of `{ name, category, icon }` → `200` + amenity.
  - Body has a `key` property → 400 `key_immutable`. None of the three fields → 400 `Nothing to update.`
  - `icon: null` clears it; omitted fields keep their value. Service reads the row, merges, writes
    `name, category, icon, updated_at = NOW()`.
  - Unknown or non-UUID id → 404 `amenity_not_found`. Name clash → 409 `amenity_name_taken`.
- `DELETE /api/amenities/{id}` → `204`.
  - One transaction: lock the row `FOR UPDATE`; missing → 404 `amenity_not_found`; any `housing_amenities` row with
    that `amenity_id` → 409 `amenity_in_use`; else delete. Needed because the FK cascades (`docs/database/schema.md`).
  - Non-UUID id → 404 without a query.
- `openapi.ts` documents the three operations with `bearer_auth` security and their status codes.
- Changes stay in `backend/src/modules/amenities/`, one line in `backend/src/app.ts`, `backend/src/openapi.ts`, and tests.

## Out of scope
- `amenity_ids` on listings, `400 unknown_amenity`, all-of filter (rest of phase 3).
- Any edit under `backend/src/modules/auth/`, `backend/src/modules/user/`, `backend/src/modules/housing/`, `backend/src/middleware/`.
- Migrations or schema changes (incl. changing the FK to RESTRICT); `docs/database/schema.md`.
- Invalidating the GET `Cache-Control: max-age=3600`, the housing Redis cache or the session Redis cache.
- Frontend admin UI.

## Acceptance criteria
- [ ] AC1: POST/PATCH/DELETE without `Authorization` → 401; with a non-admin user → 403 `{ code: 'forbidden' }`; the controller is not called (routes test with supertest).
- [ ] AC2: POST with a valid body as admin → 201 and the created amenity; `icon` omitted → `icon: null` passed to the repository.
- [ ] AC3: POST/PATCH with an invalid field (bad key regex, empty name, unknown category, 101-char name) → 400 `bad_request`; repository not called.
- [ ] AC4: POST where the repository throws `{ code: '23505', constraint_name: 'amenities_key_key' }` → 409 `amenity_key_taken`; other 23505 → 409 `amenity_name_taken`; any other error is rethrown unchanged.
- [ ] AC5: PATCH merges: `{ icon: null }` on `{ name: 'Sauna', category: 'building', icon: 'sauna' }` writes `name 'Sauna', category 'building', icon null` and returns 200 with the updated row.
- [ ] AC6: PATCH with a `key` property → 400 `key_immutable`; PATCH `{}` → 400; neither touches the repository.
- [ ] AC7: PATCH/DELETE with a non-UUID id or an id with no row → 404 `amenity_not_found`; for non-UUID ids the repository is not called.
- [ ] AC8: DELETE of an amenity linked in `housing_amenities` → 409 `amenity_in_use` and no `DELETE` statement runs; an unlinked one → 204. The repository runs inside `sql.begin`, selects the row `FOR UPDATE` before checking links (asserted on the SQL text in the mocked `tx`).
- [ ] AC9: `GET /api/amenities` still needs no auth and still returns `Cache-Control: max-age=3600` (existing tests stay green).
- [ ] AC10: `openApiDocument.paths['/api/amenities'].post`, `['/api/amenities/{id}'].patch` and `.delete` exist and each has a `security` entry.
- [ ] AC11: `git diff --name-only main` lists no file under `backend/src/modules/auth/`, `backend/src/modules/user/`, `backend/src/modules/housing/`, `backend/src/middleware/` or `backend/migrations/`.
- [ ] AC12: `npm run build` and `npx vitest run` pass in `backend/`.

## Risks
- The FK cascades on delete. If a future change bypasses this repository method, links vanish silently. Changing the FK
  to RESTRICT is a later migration (escalation).
- A concurrent v1 housing write that links the amenity while it is being deleted waits on the row lock, then fails its
  FK check and returns 500. Acceptable for an admin-only, rare action.
- Stale reads after admin writes: browsers may cache `GET /api/amenities` for up to 1 h; housing responses cached in Redis
  show old amenity names for up to 5 min; a demoted admin keeps access until the 15-min session cache expires (auth module, not this job).
- Renaming an amenity breaks v1 name matching: a later v1 housing write with the old name creates a new amenity row (trigger gives it a suffixed key).
- The name constraint name is not verified against the live DB; the code treats every non-key 23505 as a name clash, so a wrong name only changes the code string, not the status.
- Parallel job 010 edits `openapi.ts` (User schema) and possibly `app.ts`; this job edits the Amenity section and one router line, so conflicts should be trivial.

## Test plan
Add or extend in `backend/tests/unit/amenities/` (vitest, `sql` mocked as in `amenities.repository.test.ts`):
- `amenities.schema.test.ts` (new): create/update schemas, limits, `key` regex.
- `amenities.repository.test.ts`: `get`, `create`, `update`, `delete` SQL text and return values; `delete` uses `sql.begin` and `FOR UPDATE`.
- `amenities.service.test.ts`: validation, 23505 mapping, PATCH merge, `key_immutable`, empty PATCH, 404s, delete outcomes.
- `amenities.controller.test.ts`: status codes and bodies for create/update/remove.
- `amenities.routes.test.ts` (new): supertest on a small express app with the real router, real `requireRole`, a stub `authenticate` and `errorHandler`: 401/403/admin pass-through, GET stays public.
- `amenities.openapi.test.ts`: the three operations and their `security`.
Commands (inside `backend/`): `npm ci` (fresh worktree), `npm run build`, `npx vitest run`.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅ · ponytail:ponytail ✅ (via agent context, not Skill tool)
