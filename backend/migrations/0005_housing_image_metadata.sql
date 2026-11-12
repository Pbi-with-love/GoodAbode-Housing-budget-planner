-- Image storage keys and metadata (API-PLAN-02 §7 Images, §8 phase 4):
-- renames housing_images.image_url to storage_key and adds width, height
-- and size_bytes.
-- Apply at the same deploy as the job-024 code (it reads storage_key), then apply
-- 0006_drop_legacy_image_urls.sql to remove rows that still hold v1 URLs.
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
