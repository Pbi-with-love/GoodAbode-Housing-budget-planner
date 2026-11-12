# Build — 001-split-migration-0003

## Round 1
- Summary: I wrote three new migrations from scratch in `backend/migrations/`. 0003 adds user roles and the listing lifecycle, with a first-run-only backfill to `published`. 0004 adds the amenity catalogue and 0005 adds image metadata; both headers say "Do not apply". All three are wrapped in `BEGIN;`/`COMMIT;` and use `IF NOT EXISTS` with named indexes. 0005's rename runs only while `information_schema.columns` still has `image_url`. One vitest file checks the SQL as text. No file under `backend/src/` changed.
- Tickets: 01 ✅ · 02 ✅
- TDD: AC2/AC3/AC6 (0003): RED, all 5 tests in `0003_user_roles_listing_lifecycle.sql > …` failed with "ENOENT: no such file or directory, open …/0003_user_roles_listing_lifecycle.sql" → GREEN · AC4/AC5/AC6 (0004, 0005): RED, the 7 new tests failed, 3 with "ENOENT … 0004_amenity_catalogue.sql" and 4 with "ENOENT … 0005_housing_image_metadata.sql", while the 5 tests for 0003 still passed → GREEN · AC1: `ls migrations` → `0002_collections.sql 0003_user_roles_listing_lifecycle.sql 0004_amenity_catalogue.sql 0005_housing_image_metadata.sql` · AC7: the test file exists and the commands below pass.
- Verification (verification-before-completion): `cd backend && npx vitest run` → `Tests  193 passed (193)` (exit 0) · `npm run build` → exit 0 · `git diff --stat main -- backend/src` → empty.
- Commits: `fafe2dd feat: add idempotent migration 0003 for user roles and listing lifecycle` · `ffb03ad feat: add unapplied migrations 0004 (amenity catalogue) and 0005 (image metadata)`
- Skipped / risks:
  - No SQL was run anywhere, so real idempotency is unproven. At escalation the human must apply each file twice on a disposable copy (spec test plan).
  - `tsconfig.json` excludes `tests/`, so `npm run build` does not type-check the test file. Vitest runs it without type-checking.
  - The old untracked `backend/migrations/0003_roles_housingoptions_housingimages.sql` in the main checkout is untouched. A human must delete it after merge.
  - Nothing was left out for ponytail. The test file is the ticket's code as written.
- Review items (later rounds): none (round 1).

Skills: superpowers:test-driven-development ✅ · ponytail:ponytail ✅ · superpowers:verification-before-completion ✅ · superpowers:systematic-debugging not needed (no unexpected failures) · CodeGraph: not used (the job touches only SQL and a new test file, which codegraph doesn't index)
