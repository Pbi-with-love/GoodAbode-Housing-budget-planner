-- Amenity catalogue (API-PLAN-02 §6 Amenities, §8 phase 3): adds key,
-- category and icon to amenities, backfills them, then makes key and
-- category NOT NULL with a UNIQUE key and CHECKs.
-- Apply by hand with psql after 0003; the factory never runs it.
-- Safe to run more than once. Apply with:
--   psql "$DATABASE_URL" -f backend/migrations/0004_amenity_catalogue.sql

BEGIN;

ALTER TABLE amenities
  ADD COLUMN IF NOT EXISTS key text,
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS icon text;

-- Slug of the name; falls back to <base>_<8 hex of id> when empty or taken.
CREATE OR REPLACE FUNCTION amenity_key_from_name(p_name text, p_id uuid) RETURNS text AS $$
DECLARE
  base text := trim(both '_' from regexp_replace(lower(p_name), '[^a-z0-9]+', '_', 'g'));
BEGIN
  IF base = '' OR EXISTS (SELECT 1 FROM amenities WHERE id <> p_id AND key = base) THEN
    RETURN coalesce(nullif(base, ''), 'amenity') || '_' || left(replace(p_id::text, '-', ''), 8);
  END IF;
  RETURN base;
END;
$$ LANGUAGE plpgsql;

-- One UPDATE cannot see its own changes, so collisions are resolved with row_number().
UPDATE amenities a
SET key = CASE
  WHEN s.base <> '' AND s.rn = 1 THEN s.base
  ELSE coalesce(nullif(s.base, ''), 'amenity') || '_' || left(replace(s.id::text, '-', ''), 8)
END
FROM (
  SELECT id, base, row_number() OVER (PARTITION BY base ORDER BY created_at, id) AS rn
  FROM (
    SELECT id, created_at, trim(both '_' from regexp_replace(lower(name), '[^a-z0-9]+', '_', 'g')) AS base
    FROM amenities
  ) b
) s
WHERE a.id = s.id AND a.key IS NULL;

UPDATE amenities SET category = 'basic' WHERE category IS NULL;

ALTER TABLE amenities
  ALTER COLUMN key SET NOT NULL,
  ALTER COLUMN category SET DEFAULT 'basic',
  ALTER COLUMN category SET NOT NULL;

ALTER TABLE amenities DROP CONSTRAINT IF EXISTS amenities_key_key;
ALTER TABLE amenities ADD CONSTRAINT amenities_key_key UNIQUE (key);

ALTER TABLE amenities DROP CONSTRAINT IF EXISTS amenities_key_format;
ALTER TABLE amenities ADD CONSTRAINT amenities_key_format CHECK (key ~ '^[a-z0-9_]+$');

ALTER TABLE amenities DROP CONSTRAINT IF EXISTS amenities_category_check;
ALTER TABLE amenities ADD CONSTRAINT amenities_category_check CHECK (category IN ('basic', 'kitchen', 'building', 'outdoor', 'safety'));

-- v1 housing writes insert (id, name) only; NOT NULL is checked after BEFORE triggers.
CREATE OR REPLACE FUNCTION amenities_set_key() RETURNS trigger AS $$
BEGIN
  IF NEW.key IS NULL THEN
    NEW.key := amenity_key_from_name(NEW.name, NEW.id);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS amenities_set_key ON amenities;
CREATE TRIGGER amenities_set_key
  BEFORE INSERT ON amenities
  FOR EACH ROW EXECUTE FUNCTION amenities_set_key();

COMMIT;
