-- Amenity catalogue (API-PLAN-02 §6 Amenities, §8 phase 3): adds key,
-- category and icon to amenities.
-- Do not apply before the phase-3 amenity code ships; that job may still
-- amend this file (key backfill, NOT NULL, category CHECK).
-- Safe to run more than once. Apply with:
--   psql "$DATABASE_URL" -f backend/migrations/0004_amenity_catalogue.sql

BEGIN;

ALTER TABLE amenities
  ADD COLUMN IF NOT EXISTS key text UNIQUE,
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS icon text;

COMMIT;
