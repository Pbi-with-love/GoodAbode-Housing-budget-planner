# Amenity catalogue: read side
## Problem
Amenities are free-text rows (`id`, `name`) created as a side effect of v1 housing writes. Phase 3 of API-PLAN-02 needs a
stable catalogue (`key`, `category`, `icon`) and a public way to read it. Migration 0004 is unapplied and loose
(`key`/`category` nullable, no CHECK, no backfill).

## Proposed behaviour
API-PLAN-02 §6 Amenities, read side only.
- Migration `backend/migrations/0004_amenity_catalogue.sql` is rewritten, rerun-safe: adds `key`, `category`, `icon` if
  missing; backfills `key` (slug of name, collision-safe) and `category` (`'basic'`); then `key NOT NULL UNIQUE` with
  a regex CHECK and `category NOT NULL DEFAULT 'basic'` with a CHECK on `basic|kitchen|building|outdoor|safety`.
  A `BEFORE INSERT` trigger fills `key` from `name` when missing, so v1 `INSERT INTO amenities (id, name)` keeps working.
- New module `backend/src/modules/amenities/` (routes -> controller -> service -> repository, model, index), wired in
  `src/app.ts`, documented in `src/openapi.ts`.
- `GET /api/amenities`: no auth, `200`, `Cache-Control: max-age=3600`, body is a JSON array of
  `{ id, key, name, category, icon }` ordered by `category, name`.

## Out of scope
- Admin POST/PATCH/DELETE (need `requireRole`, P1-3), `amenity_ids` on listings, all-of filter, `unknown_amenity` validation.
- Any change to the v1 housing module, auth or user modules; Redis caching; frontend.
- Running the migration against any database.

## Acceptance criteria
- [ ] AC1: `GET /api/amenities` without an Authorization header returns 200 and a JSON array; each item has exactly `id`, `key`, `name`, `category`, `icon`.
- [ ] AC2: The response has header `Cache-Control: max-age=3600`.
- [ ] AC3: Items are ordered by `category`, then `name` (SQL `ORDER BY category, name`; a repository test asserts the query is issued once and rows are passed through).
- [ ] AC4: A database failure reaches the error handler (500 via `errorHandler`); the controller has no try/catch.
- [ ] AC5: 0004 leaves `key` and `category` NOT NULL, has `UNIQUE` on `key`, CHECK `key ~ '^[a-z0-9_]+$'`, and CHECK on category with exactly `basic, kitchen, building, outdoor, safety`.
- [ ] AC6: 0004 backfills every existing row before the NOT NULL is set; two names with the same slug get distinct keys; an empty slug gets `amenity_<8 hex of id>`; every existing row gets category `basic`.
- [ ] AC7: 0004 installs a `BEFORE INSERT` trigger on `amenities` that sets `key` when null, using the same slug function and id-suffix fallback, so v1 inserts still succeed (checked by reading the SQL; never executed).
- [ ] AC8: 0004 is rerun-safe: `ADD COLUMN IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, `DROP TRIGGER IF EXISTS` before create, `DROP CONSTRAINT IF EXISTS` before each `ADD CONSTRAINT`, all inside `BEGIN; ... COMMIT;`, and the stale "do not apply" header is replaced by a note on how to apply.
- [ ] AC9: `openapi.ts` documents `GET /api/amenities` (200 array of `CatalogueAmenity`, header `Cache-Control`) and `/api/amenities` appears in `openApiDocument.paths`.
- [ ] AC10: `grep -rnw "requireRole" backend/src/modules/amenities` prints nothing, and `git diff --name-only` shows no file under `backend/src/modules/auth/`, `backend/src/modules/user/` or `backend/src/modules/housing/`.
- [ ] AC11: `npm run build` and `npx vitest run` pass in `backend/`.

## Risks
- Migration SQL is never executed by the factory; correctness rests on review. The approver must escalate it for a human to apply.
- 0003 (untracked) already adds the same three columns; if 0003 was applied first, 0004's `ADD ... IF NOT EXISTS` no-ops and its constraints still apply. The checkout has no 0004 file today, so the builder writes it whole.
- Non-ASCII amenity names slug poorly (letters dropped, suffix added); keys are ugly until an admin edits them (admin edit is a later job).
- Parallel job 007 edits `openapi.ts` (User schema); this job only appends a schema and a path, so merge conflicts should be trivial.

## Test plan
Add (vitest, mocked sql, `backend/tests/unit/amenities/`): repository, service, controller (header, status, rejection
propagates), and an openapi test that `/api/amenities` is in `openApiDocument.paths`.
Commands (inside `backend/`): `npm run build` and `npx vitest run`.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅ · ponytail:ponytail ✅ (via agent context, not Skill tool)
