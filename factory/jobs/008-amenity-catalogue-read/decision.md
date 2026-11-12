ESCALATE

## Why
All three reviews pass and every acceptance criterion is evidenced. The diff is small, about 250 lines. The change includes a rewritten SQL migration (0004) that adds NOT NULL and UNIQUE constraints, a backfill and a trigger. Schema changes always go to a human. The migration was never executed, so its correctness rests on review alone. The `docs/database/schema.md` edit was not done.

## What the human should check
- Read `backend/migrations/0004_amenity_catalogue.sql` and apply it by hand after 0003. Before applying, run `SELECT count(*) FROM amenities WHERE key IS NOT NULL` (backfill collision edge). Confirm `amenities.created_at` exists in the live DB.
- Confirm the constraint name `amenities_key_key` matches what 0003 created.
- Add `key`, `category`, `icon` to the amenities block in `docs/database/schema.md`. The file is untracked and was not edited.
- Accept the bare-array response for `GET /api/amenities` (no pagination envelope), since changing it later would be breaking.
- Optional: add the key regex to `CatalogueAmenitySchema` in `backend/src/openapi.ts`.

Skills: none
