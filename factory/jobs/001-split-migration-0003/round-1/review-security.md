VERDICT: PASS

## Required
None.

## Optional
1. `backend/migrations/0003_user_roles_listing_lifecycle.sql:18`: `ON DELETE SET NULL` means deleting a landlord leaves their listings `published` with `owner_id` NULL. `requireListingOwner` (plan §4: `owner_id === req.user.id` or admin) fails closed on NULL, so only an admin can edit or archive them. No leak or escalation. The account-deletion job in phase 1/2 should decide whether to archive orphans.
2. `backend/migrations/0005_housing_image_metadata.sql:19`: v1 `image_url` values (full URLs, possibly user-supplied on v1 create) become `storage_key`. Plan §7 builds `MEDIA_BASE_URL + "/" + storage_key`, and a key like `../../x` or `https://evil/...` would reach file deletion paths and response URLs. The spec leaves this to phase 4, and the header says so. Phase 4 must validate or migrate legacy keys before any filesystem operation uses `storage_key`.
3. `backend/migrations/0003_user_roles_listing_lifecycle.sql:11`: the new `role` column is not read yet. When phase 1 reads it, the 15-min `session:<hash>` Redis cache (repo.md) would serve a stale role. Plan §4 line 53 requires role changes to take effect immediately. That belongs to the phase-1 job, not this one.
4. Pre-existing, spec Risks: the old untracked `0003_roles_housingoptions_housingimages.sql` in the main checkout. Applying it would rename `image_url` early and skip the backfill. A human should delete it right after merge.

Checked:
- Backfill. Existing rows become `published` only through the column default on first add (`created_at` is NOT NULL per schema.md, so `published_at` is always set). There is no `SET status` UPDATE, so a rerun cannot republish drafts.
- Defaults are fail-closed. Every existing and new user is `tenant` and nobody becomes `admin`. New listings default to `draft`.
- CHECK constraints: role, status and `deposit >= 0` are present. A FK on `owner_id` with a named index.
- Rerun safety: `IF NOT EXISTS` everywhere, and the rename is guarded by `information_schema`. Each file runs in a `BEGIN`/`COMMIT` transaction, so a partial failure rolls back.
- No leak of new columns. `backend/src` has no `SELECT *` or `RETURNING *`, so `phone`, `role` and `owner_id` don't show up in current responses.
- Diff scope: 3 SQL files and 1 text-only test. No `.env`, no secrets, no new dependencies, no `src/` or frontend changes. Nothing in the diff touches auth, uploads or XSS.
- CodeGraph: not needed, because the change touches no indexed code and has no auth or permission callers. I used grep on `backend/src` for wildcard selects.

Not done: no SQL was run, so idempotency is checked only by reading the files.

Skills: none (independent review)
