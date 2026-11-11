-- Image storage keys and metadata (API-PLAN-02 §7 Images, §8 phase 4):
-- renames housing_images.image_url to storage_key and adds width, height
-- and size_bytes.
-- Do not apply before phase-4 code stops reading housing_images.image_url
-- (housing.repository.ts); existing rows keep their v1 URLs in storage_key
-- until that job handles them.
-- Safe to run more than once: the rename only runs while image_url exists.
-- Apply with:
--   psql "$DATABASE_URL" -f backend/migrations/0005_housing_image_metadata.sql

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'housing_images' AND column_name = 'image_url'
  ) THEN
    ALTER TABLE housing_images RENAME COLUMN image_url TO storage_key;
  END IF;
END $$;

ALTER TABLE housing_images
  ADD COLUMN IF NOT EXISTS width int,
  ADD COLUMN IF NOT EXISTS height int,
  ADD COLUMN IF NOT EXISTS size_bytes int;

COMMIT;
