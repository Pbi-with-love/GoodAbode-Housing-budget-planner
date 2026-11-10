-- Collections: user-defined groups of saved housing options.
-- Favorites reuse the existing `saved_housings` table, so no migration is
-- needed for them. Apply with:
--   psql "$DATABASE_URL" -f backend/migrations/0002_collections.sql

CREATE TABLE IF NOT EXISTS collections (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS collections_user_id_idx ON collections (user_id);

CREATE TABLE IF NOT EXISTS collection_items (
  collection_id uuid NOT NULL REFERENCES collections (id) ON DELETE CASCADE,
  housing_id uuid NOT NULL REFERENCES housing_options (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, housing_id)
);

CREATE INDEX IF NOT EXISTS collection_items_housing_id_idx
  ON collection_items (housing_id);
