ESCALATE

## Why
All three round-1 reviews (security, code, api) are PASS, and build.md and review-code.md give evidence for every acceptance criterion from AC1 to AC7. The diff is small: 176 lines in 4 files, with no `src/` changes and no new dependency. It still adds three new SQL migrations that change the schema. One of them, 0003, adds `users.role`, which is the basis for the API-PLAN-02 Phase 1 roles and permissions work. Both of these always need a human. The grill.md `## Assumed` items that change behaviour were never confirmed by a human: A1/A2 (the first-run-only backfill to `published`), A3 (one transaction per file), A7/A8 (0004 and 0005 moved as-is) and A10 (no support for DBs where the old 0003 was already applied). No SQL was run, so idempotency has been checked only by reading the files and by text tests.

## What the human should check
- Confirm the Assumed decisions in grill.md, mainly the backfill. Existing listings become `published` with `published_at = created_at` only on the run that adds the column. New rows default to `draft`.
- Before touching the live DB, apply each of 0003, 0004 and 0005 twice on a disposable copy or a Supabase branch. Confirm the end state is the same after both runs. Confirm that pre-existing listings are `published` with `published_at = created_at`, and that a row inserted between the two runs stays `draft`.
- Apply only 0003 for now. 0004 and 0005 say "Do not apply" in their headers. Applying 0005 early breaks every housing read, because `housing.repository.ts:93,254,329` still use `image_url`.
- After merge, delete the old untracked `backend/migrations/0003_roles_housingoptions_housingimages.sql` from the main checkout. If someone applies it, it renames `image_url` too early, skips the backfill and creates duplicate indexes.
- Know the risk after 0003 is applied: v1 `POST /api/housing-option` creates `draft` rows with `owner_id` NULL. The phase-1/2 job must set status and owner on create, and must handle the 15-min `session:<hash>` role cache.
- Phase 4 must validate or migrate legacy full-URL values in `storage_key` (security review, optional item 2).

Skills: none
