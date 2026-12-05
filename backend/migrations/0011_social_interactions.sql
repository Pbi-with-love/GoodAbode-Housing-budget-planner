-- Apply after 0010: psql "$DATABASE_URL" -f backend/migrations/0011_social_interactions.sql
BEGIN;

CREATE TABLE IF NOT EXISTS post_likes (
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS post_likes_user_idx ON post_likes(user_id);

CREATE TABLE IF NOT EXISTS comment_reactions (
  comment_id uuid NOT NULL REFERENCES post_comments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reaction text NOT NULL CHECK (reaction IN ('like', 'love', 'haha', 'wow', 'sad')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX IF NOT EXISTS comment_reactions_user_idx ON comment_reactions(user_id);

CREATE TABLE IF NOT EXISTS post_images (
  id uuid PRIMARY KEY,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  storage_key text NOT NULL UNIQUE CHECK (storage_key LIKE 'posts/%'),
  display_order int NOT NULL CHECK (display_order >= 0),
  width int NOT NULL,
  height int NOT NULL,
  size_bytes int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS post_images_post_idx ON post_images(post_id, display_order);

-- The API reaches these tables only through the backend role, as in 0010.
DO $$
DECLARE
  target_table text;
  api_role text;
BEGIN
  FOREACH target_table IN ARRAY ARRAY['post_likes', 'comment_reactions', 'post_images'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', target_table);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', target_table);
    FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
      EXECUTE format('REVOKE ALL ON %I FROM %I', target_table, api_role);
    END LOOP;
  END LOOP;
END $$;

COMMIT;
