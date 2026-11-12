VERDICT: PASS

CodeGraph: unavailable (used Grep/Read). No SQL was run against any database.

## Required
None.

## Optional
1. `backend/migrations/0004_amenity_catalogue.sql` trigger: two concurrent v1 inserts of different names with the same slug (for example "Wi-Fi" and "wi fi") can both pass the EXISTS check and one fails on the UNIQUE key. Rare and fails closed; a retry or a lock would fix it. Not worth doing now.
2. The backfill `UPDATE` only touches `key IS NULL` rows. If someone had hand-set keys before the run, a slug could collide with one of them and the whole transaction would roll back. Nothing is lost, the run just errors. Unlikely, because the earlier 0004 was never applied.
3. If `name` were nullable, the trigger would return a NULL key and NOT NULL would reject the insert. `schema.md` shows `name` as UK and v1 always supplies it, so this does not apply in practice.

## Checked
- Migration data safety: it runs in one BEGIN/COMMIT, so any failure rolls everything back. It only adds columns and backfills; no data is dropped.
- Backfill key collisions: `row_number()` over the slug base gives rn=1 the bare slug and everyone else `<base>_<8 hex of id>`. Empty slugs become `amenity_<hex>`. Every key matches `^[a-z0-9_]+$`, so the format CHECK cannot fail.
- Rerun safety: columns use IF NOT EXISTS, functions use CREATE OR REPLACE, constraints are dropped then re-added, the trigger is dropped then re-created, and the backfill is guarded by IS NULL.
- v1 inserts: `housing.repository.ts:262` and `:340` run `INSERT INTO amenities (id, name) ... ON CONFLICT (name) DO UPDATE`. The BEFORE trigger fills the key before the NOT NULL check. category gets the default 'basic'. On a name conflict the proposed row is discarded and only `name` is updated, so the key never reaches the UNIQUE index and the insert cannot fail.
- Trigger function: not SECURITY DEFINER, and it uses no dynamic SQL.
- Route: `GET /api/amenities` is public and takes no input, so there is nothing to validate and no `req.user` use. The query is a static tagged template, so there is no injection risk. It selects only `id, key, name, category, icon`. There is no user data, no other table, and no drafts. The `Cache-Control: max-age=3600` header is acceptable for public catalogue data. Errors go through the existing error handler.
- No new dependencies, secrets or frontend changes. OpenAPI matches the response.

Skills: none (independent review)
