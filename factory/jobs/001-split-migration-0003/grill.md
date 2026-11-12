# Grill: 001-split-migration-0003

CodeGraph: used (housing.repository.ts, auth.repository.ts, housing.model.ts, frontend/src/lib/housing.ts).

## Settled

1. Which columns stay in 0003? → `users.role`, `users.phone`, `users.avatar_key`; `housing_options.owner_id`, `status`, `available_from`, `deposit`, `published_at`, plus the two indexes. → feature request; API-PLAN-02 §4 (`UserSchema` has `role`, `phone`, `avatar_url` built from `avatar_key`) and §5 (`ListingSchema`).
2. The old 0003 has no `phone` / `avatar_key`. → They must be added (nullable `text`). → old file lines 1-2; §4 `phone: z.string().nullable()`, `avatar_url ... nullable()`.
3. Has any 0003 been applied to the live DB? → No. `users` has no `role`, `housing_options` has no `status`, `housing_images` still has `image_url`. → docs/database/schema.md lines 23-90 (read from live DB 2026-11-11).
4. Backfill of existing listings → `status = 'published'`, `published_at = created_at`. New listings still default to `draft`. → feature request; §5 "POST /api/listings ... Created as `draft`".
5. Role values and default → `tenant` default, CHECK in (`tenant`, `landlord`, `admin`). → §4 "Roles: tenant (default), landlord, admin".
6. Status values → CHECK in (`draft`, `published`, `rented`, `archived`). → §5 `ListingSchema.status`.
7. `owner_id` nullable, `ON DELETE SET NULL` → kept from the old file. → §5 `owner: PublicUserSchema.nullable()`.
8. Does 0003 break current code once applied? → No. Every query lists columns explicitly: housing.repository.ts:138-143, 151-156, 190-195 (SELECT), :234-235 (INSERT); auth.repository.ts:18 (SELECT). New columns are nullable or defaulted.
9. Does 0005 break current code once applied? → Yes. housing.repository.ts:93, :254, :329 read/write `housing_images.image_url`. So 0005 must stay unapplied until phase-4 code ships. → repo.md "Known mismatches", last bullet.
10. Does a NOT NULL `amenities.key` break current code? → Yes. housing.repository.ts:262 and :340 insert `amenities (id, name)` only. So 0004 keeps `key` nullable. → code.
11. Where do the amenity and image changes go? → New files `0004` (amenities) and `0005` (housing_images), unapplied. → feature request; §6, §7, §8 phases 3 and 4.
12. Style → header comment with purpose and `psql "$DATABASE_URL" -f backend/migrations/<file>`, `IF NOT EXISTS` everywhere, named indexes. → backend/migrations/0002_collections.sql.
13. Can the builder run the migrations? → No. Never run SQL against the live Supabase DB; the approver escalates new `.sql` files. → repo.md lines 15, 69-70.
14. Is there a base-schema migration or DB test harness in the repo? → No. Only `0002_collections.sql` exists in `backend/migrations/`; backend/package.json has no pg-mem/pglite/testcontainers. → Glob/Grep.

## Assumed

1. **Idempotent backfill trick.** `ADD COLUMN IF NOT EXISTS status ... DEFAULT 'published'`, then `ALTER COLUMN status SET DEFAULT 'draft'`. Existing rows read `published` only on the run that adds the column; a rerun skips the ADD and so never republishes later drafts. A plain `UPDATE ... SET status = 'published'` would republish every draft on each rerun.
2. **published_at backfill** is `UPDATE housing_options SET published_at = created_at WHERE status = 'published' AND published_at IS NULL`. On a rerun it does nothing, because every published row already has `published_at` (§5: publish sets it).
3. **One transaction per file** (`BEGIN;` … `COMMIT;`). A failed statement aborts the transaction, so the commit rolls back and nothing is half-applied. 0002 has no transaction; this adds one line at each end.
4. **Named indexes** `housing_options_status_type_rent_idx (status, housing_type, rent)` and `housing_options_owner_id_idx (owner_id)` with `IF NOT EXISTS`. The old unnamed `CREATE INDEX ON` made a duplicate index on every rerun.
5. **File names:** `0003_user_roles_listing_lifecycle.sql`, `0004_amenity_catalogue.sql`, `0005_housing_image_metadata.sql`. The old name ends in "housingimages", which would be wrong after the split.
6. **`phone`, `avatar_key`:** plain nullable `text` with no CHECK. Format validation belongs in Zod (the §4 jobs).
7. **0004 is moved as-is:** `key text UNIQUE` (nullable), `category text`, `icon text`, no CHECK and no backfill. The phase-3 job may amend 0004 before it is applied, adding a key backfill, NOT NULL and the §6 category CHECK. Reason: v1 inserts would break otherwise (Settled 10).
8. **0005 is moved as-is:** rename `image_url` → `storage_key` (guarded so it runs once), plus nullable `width`, `height`, `size_bytes`. What to do with existing rows that hold full v1 URLs in `storage_key` is left to the phase-4 job, which may amend 0005 before it is applied.
9. **Verification** is a vitest test that reads the three SQL files as text: `backend/tests/unit/migrations/migrations.test.ts`. It adds no dependency and runs in CI. Applying each file twice against a real Postgres is done by the human when the approver escalates.
10. **Old dev databases:** nobody needs to support a DB where the old 0003 was already applied. The live DB is clean (Settled 3). On such a DB the new 0003 would add `phone`/`avatar_key` but skip the backfill.
11. **Old untracked file:** the human deletes `backend/migrations/0003_roles_housingoptions_housingimages.sql` from the main checkout after merge. The builder's worktree does not contain it.

## Alternatives considered

- DO block with an `information_schema` check around the status ADD + UPDATE: same effect, about 8 more lines. The default swap is shorter.
- Plain `UPDATE ... SET status='published'`: not idempotent, because a rerun republishes drafts.
- Keep the old 0003 file name: it fails loudly on merge into the main checkout (untracked file collision), but the name would be wrong. Rejected; handled under Risks.
- Backfill `amenities.key` from `name` and add NOT NULL/CHECK in 0004 now: this is phase-3 scope, and NOT NULL breaks v1 inserts (housing.repository.ts:262).
- Delete or convert legacy `image_url` rows in 0005: this is phase-4 scope and destroys data; left to that job.
- Real-Postgres test via `@electric-sql/pglite` devDependency: it would prove idempotency for real, but adds a dependency plus a fixture for a base schema that the repo doesn't have (no 0001 file).
- CHECK `status <> 'published' OR published_at IS NOT NULL`: not requested; phase-2 service logic owns it.
- `owner_id ON DELETE CASCADE`: contradicts §5 `owner ... nullable()`.

## Open

None. Every remaining decision is low-risk, recorded under Assumed for the approver, and doesn't change the acceptance criteria of this job.
