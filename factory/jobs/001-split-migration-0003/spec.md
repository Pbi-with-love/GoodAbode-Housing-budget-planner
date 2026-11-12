# Split migration 0003 into 0003 / 0004 / 0005

## Problem
`backend/migrations/0003_roles_housingoptions_housingimages.sql` exists only untracked in the main checkout. It is not on `main`. It mixes three rollout phases (API-PLAN-02 §8). Its image rename breaks current code: `housing.repository.ts:93,254,329` still use `image_url`. It also has four other problems:
- It is not idempotent: plain `ADD COLUMN`, unnamed `CREATE INDEX ON`, and a `RENAME` that fails on a rerun.
- It has no `users.phone` / `users.avatar_key` (§4).
- It doesn't backfill existing listings, so they would all become `draft`.
- It has no header.

## Proposed behaviour
Three new migration files in `backend/migrations/`, written from scratch. Style follows `0002_collections.sql`: a header comment with the purpose and the `psql "$DATABASE_URL" -f backend/migrations/<file>` line, `IF NOT EXISTS`, and named indexes. Each file is wrapped in `BEGIN;` … `COMMIT;`. Every file can be run twice with the same end state.

1. `0003_user_roles_listing_lifecycle.sql` (§4 Users and permissions, §5 Listings; phase 1/2 groundwork). It can be applied now: it breaks no current query (grill Settled 8).
   - `users`:
     - `role text NOT NULL DEFAULT 'tenant' CHECK (role IN ('tenant','landlord','admin'))`
     - `phone text`
     - `avatar_key text`
   - `housing_options`:
     - `owner_id uuid REFERENCES users (id) ON DELETE SET NULL`
     - `status text NOT NULL CHECK (status IN ('draft','published','rented','archived'))`
     - `available_from date`
     - `deposit numeric CHECK (deposit >= 0)`
     - `published_at timestamptz`
   - Backfill: rows that exist at the first run get `status = 'published'` and `published_at = created_at`. The column is added with `DEFAULT 'published'`, and then the default is switched to `'draft'`. After that, `UPDATE … SET published_at = created_at WHERE status = 'published' AND published_at IS NULL`. Rows inserted after the first run default to `draft`, and a rerun never republishes them.
   - Indexes: `housing_options_status_type_rent_idx (status, housing_type, rent)` and `housing_options_owner_id_idx (owner_id)`.
2. `0004_amenity_catalogue.sql` (§6 Amenities, §8 phase 3). Unapplied: the header says not to apply it before phase-3 code.
   - `amenities`: `key text UNIQUE`, `category text`, `icon text`, all nullable. These columns are moved from the old 0003 unchanged.
3. `0005_housing_image_metadata.sql` (§7 Images, §8 phase 4). Unapplied: the header says not to apply it before phase-4 code stops using `housing_images.image_url`.
   - Rename `image_url` → `storage_key`, inside a `DO` block that runs only while `information_schema.columns` still has `image_url`.
   - Add `width int`, `height int`, `size_bytes int` (nullable).

One vitest file checks the three SQL files as text. No database is touched.

## Out of scope
- Applying any migration. Never run SQL against the live Supabase DB (repo.md); the approver escalates.
- Deleting the old untracked file in the main checkout. That is a human step after merge.
- Any TypeScript in `src/`: roles, `owner_id` on v1 create, `budget_status` rename, image/amenity code.
- Amenity `key` backfill, NOT NULL or category CHECK. Phase 3 may amend 0004 before it is applied.
- What happens to legacy full-URL rows in `storage_key`. Phase 4 may amend 0005 before it is applied.
- Updating `docs/database/schema.md`. It describes the live DB, which doesn't change.

## Acceptance criteria
- [ ] AC1: `backend/migrations/` contains exactly `0002_collections.sql`, `0003_user_roles_listing_lifecycle.sql`, `0004_amenity_catalogue.sql`, `0005_housing_image_metadata.sql`. Check with `ls backend/migrations`.
- [ ] AC2: 0003 adds `users.role` (default `'tenant'`, CHECK tenant/landlord/admin), `users.phone`, `users.avatar_key`, and `housing_options.owner_id` (FK users, ON DELETE SET NULL), `status` (CHECK draft/published/rented/archived), `available_from`, `deposit` (CHECK ≥ 0), `published_at`. It mentions neither `amenities` nor `housing_images` outside comments.
- [ ] AC3: 0003 backfills existing rows to `published` with `published_at = created_at`. It adds `status` with `DEFAULT 'published'`, then sets `DEFAULT 'draft'`, then runs `UPDATE … WHERE status = 'published' AND published_at IS NULL`.
- [ ] AC4: 0004 adds `amenities.key` (UNIQUE), `category` and `icon`, and touches no other table.
- [ ] AC5: 0005 renames `housing_images.image_url` → `storage_key` only when `image_url` exists (guard on `information_schema.columns`), adds `width`, `height`, `size_bytes`, and touches no other table.
- [ ] AC6: In all three files:
  - every `ADD COLUMN` is `ADD COLUMN IF NOT EXISTS`
  - every `CREATE INDEX` is `CREATE INDEX IF NOT EXISTS <name> ON`
  - the code starts with `BEGIN;` and ends with `COMMIT;`
  - the header contains `psql "$DATABASE_URL" -f backend/migrations/<own file name>`
  - the 0004 and 0005 headers contain `Do not apply`
- [ ] AC7: `backend/tests/unit/migrations/migrations.test.ts` asserts AC2–AC6. `cd backend && npx vitest run` passes and `npm run build` passes.

## Risks
- The old untracked `0003_roles_housingoptions_housingimages.sql` stays in the main checkout next to the new 0003. If someone applies it, they get duplicate indexes, no backfill and a premature image rename. The human must delete it after merge.
- After 0003 is applied, v1 `POST /api/housing-option` (housing.repository.ts:233-235) creates `draft` rows with `owner_id` NULL. These become invisible once phase 2 filters on `published`. The phase-1/2 job must set status and owner on create.
- Applying 0005 before phase-4 code ships breaks every housing read (housing.repository.ts:93).
- The text test can't prove real idempotency. When the approver escalates, the human applies each file twice on a non-live copy, or on a Supabase branch, before the live DB. `ADD COLUMN IF NOT EXISTS … UNIQUE/REFERENCES` skips the constraint correctly on current Postgres versions; Supabase runs 15+.
- A DB where the old 0003 was already applied would get `phone`/`avatar_key` but no backfill. The live DB is clean (schema.md), so this is accepted.

## Test plan
- Add `backend/tests/unit/migrations/migrations.test.ts`. It reads each file with `readFileSync(new URL('../../../migrations/<file>', import.meta.url), 'utf8')`, strips `--` comments for the code checks, and asserts AC2–AC6 with regexes.
- Commands (inside `backend/`, after `npm ci`): `npx vitest run` and `npm run build`.
- Manual (human, at escalation, never on the live DB): `psql "$DATABASE_URL" -f <file>` twice per file on a disposable copy. Then confirm that pre-existing listings are `published` with `published_at = created_at`, and that a row inserted between the two runs stays `draft`.

Skills: superpowers:brainstorming ✅ · superpowers:writing-plans ✅
