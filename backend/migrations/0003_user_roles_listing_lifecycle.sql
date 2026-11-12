-- User roles and listing lifecycle (API-PLAN-02 §4 Users and permissions,
-- §5 Listings). Adds role, phone and avatar_key to users, and owner, status,
-- availability, deposit and publish time to housing_options.
-- Existing listings are backfilled to published with published_at = created_at;
-- new listings default to draft. Safe to run more than once. Apply with:
--   psql "$DATABASE_URL" -f backend/migrations/0003_user_roles_listing_lifecycle.sql

BEGIN;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'tenant'
    CHECK (role IN ('tenant', 'landlord', 'admin')),
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS avatar_key text;

-- DEFAULT 'published' fills only the rows that exist when the column is first added.
ALTER TABLE housing_options
  ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES users (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'published'
    CHECK (status IN ('draft', 'published', 'rented', 'archived')),
  ADD COLUMN IF NOT EXISTS available_from date,
  ADD COLUMN IF NOT EXISTS deposit numeric CHECK (deposit >= 0),
  ADD COLUMN IF NOT EXISTS published_at timestamptz;

ALTER TABLE housing_options ALTER COLUMN status SET DEFAULT 'draft';

UPDATE housing_options SET published_at = created_at
  WHERE status = 'published' AND published_at IS NULL;

CREATE INDEX IF NOT EXISTS housing_options_status_type_rent_idx
  ON housing_options (status, housing_type, rent);

CREATE INDEX IF NOT EXISTS housing_options_owner_id_idx
  ON housing_options (owner_id);

COMMIT;
