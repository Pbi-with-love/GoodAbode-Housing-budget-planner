-- Drops housing_images rows that still hold v1 full URLs (API-PLAN-02 §7).
-- publicUrl rejects them, so every read of such a listing would fail.
-- Apply after 0005_housing_image_metadata.sql, at the same deploy as the job-024 code.
-- Safe to run more than once.
-- Apply with:
--   psql "$DATABASE_URL" -f backend/migrations/0006_drop_legacy_image_urls.sql

BEGIN;

DELETE FROM housing_images WHERE storage_key NOT LIKE 'listings/%';

COMMIT;
