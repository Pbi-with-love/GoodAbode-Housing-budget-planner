# 01: Rewrite migration 0004 (key backfill, NOT NULL, CHECKs, v1 insert trigger)
**Blocked by:** none
**ACs:** AC5, AC6, AC7, AC8
**Files:** create or overwrite `backend/migrations/0004_amenity_catalogue.sql`
**Done when:**
- [ ] File matches the structure below; header says: apply by hand with psql after 0003, never by the factory; safe to rerun.
- [ ] No SQL is executed anywhere. Verified by rereading the file against AC5-AC8.

Note: this checkout has no 0004 file; write the whole file. Test is review-only (SQL is never run).

Structure, inside one `BEGIN; ... COMMIT;`:
1. `ALTER TABLE amenities ADD COLUMN IF NOT EXISTS key text, ADD COLUMN IF NOT EXISTS category text, ADD COLUMN IF NOT EXISTS icon text;`
2. `CREATE OR REPLACE FUNCTION amenity_key_from_name(p_name text, p_id uuid) RETURNS text` (plpgsql):
   `base := trim(both '_' from regexp_replace(lower(p_name), '[^a-z0-9]+', '_', 'g'))`. If `base = ''` or another row
   (`id <> p_id`) already has `key = base`, return `coalesce(nullif(base,''),'amenity') || '_' || left(replace(p_id::text,'-',''),8)`; else `base`.
3. Backfill with ONE `UPDATE amenities a SET key = ... FROM (...) s WHERE a.id = s.id AND a.key IS NULL`. A single UPDATE
   cannot see its own changes, so do not call the function here. Compute `base` per row and
   `row_number() OVER (PARTITION BY base ORDER BY created_at, id)`; rn = 1 and base <> '' keeps `base`, everything else gets
   `coalesce(nullif(base,''),'amenity') || '_' || left(replace(id::text,'-',''),8)`.
4. `UPDATE amenities SET category = 'basic' WHERE category IS NULL;`
5. `ALTER COLUMN key SET NOT NULL`; `ALTER COLUMN category SET DEFAULT 'basic'`, `SET NOT NULL`.
6. `DROP CONSTRAINT IF EXISTS` then `ADD CONSTRAINT` for: `amenities_key_key UNIQUE (key)`,
   `amenities_key_format CHECK (key ~ '^[a-z0-9_]+$')`,
   `amenities_category_check CHECK (category IN ('basic','kitchen','building','outdoor','safety'))`.
7. Trigger function `amenities_set_key()` (`NEW.key := amenity_key_from_name(NEW.name, NEW.id)` when `NEW.key IS NULL`),
   `DROP TRIGGER IF EXISTS amenities_set_key ON amenities;` then `CREATE TRIGGER ... BEFORE INSERT ON amenities FOR EACH ROW EXECUTE FUNCTION amenities_set_key();`.
   NOT NULL is checked after BEFORE triggers, so v1 `INSERT (id, name) ... ON CONFLICT (name)` still works.
8. Update the amenities block of `docs/database/schema.md` (add `text key UK`, `text category`, `text icon`).
