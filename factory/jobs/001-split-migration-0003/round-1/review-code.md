VERDICT: PASS

## Commands
- `cd backend && npx vitest run` (in worktree) → 21 files, 193 passed
- `cd backend && npm run build` → exit 0
- `git diff main...HEAD --stat -- src` → empty (no src changes)
- `ls backend/migrations` → 0002, 0003_user_roles_listing_lifecycle, 0004_amenity_catalogue, 0005_housing_image_metadata (old untracked 0003 is not in the worktree)
- No SQL run anywhere.

## Acceptance criteria
- AC1 ✅ `ls backend/migrations` shows exactly the four files.
- AC2 ✅ `tests/unit/migrations/migrations.test.ts` "adds role, phone and avatar_key…", "adds the listing lifecycle columns…", "leaves amenities and images to 0004/0005"
- AC3 ✅ same file, "backfills existing listings to published only on the first run" (checks order: ADD DEFAULT 'published' < SET DEFAULT 'draft' < UPDATE; no `SET status`). Would fail if reordered.
- AC4 ✅ "adds key, category and icon to amenities only"
- AC5 ✅ "renames image_url to storage_key only while image_url exists", "adds width, height and size_bytes…"
- AC6 ✅ `expectMigrationStyle` for all three (psql line, BEGIN/COMMIT, IF NOT EXISTS, named indexes) plus "Do not apply" tests for 0004/0005.
- AC7 ✅ test file exists; vitest and build pass.

## Required
None.

## Optional
- 0003 UPDATE: a row published by the app after the first run with `published_at` NULL would get `published_at = created_at` on a rerun. Matches the spec; phase-2 code should set `published_at` on publish.
- Tests are text-only, so real idempotency stays unproven. The spec already makes the human check this at escalation (apply each file twice on a disposable copy).
- `tsconfig` excludes `tests/`, so the test file is not type-checked (known, noted in build.md).

Skills: ponytail:ponytail-review ✅
