-- Apply after 0011: psql "$DATABASE_URL" -f backend/migrations/0012_post_reactions.sql
-- Posts get the comment reactions; existing likes become 'like' reactions and post_likes is dropped.
BEGIN;

CREATE TABLE IF NOT EXISTS post_reactions (
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reaction text NOT NULL CHECK (reaction IN ('like', 'love', 'haha', 'wow', 'sad')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS post_reactions_user_idx ON post_reactions(user_id);

DO $$
BEGIN
  IF to_regclass('post_likes') IS NOT NULL THEN
    -- A like committed between the copy and the drop would be lost.
    LOCK TABLE post_likes IN ACCESS EXCLUSIVE MODE;
    INSERT INTO post_reactions (post_id, user_id, reaction, created_at)
      SELECT post_id, user_id, 'like', created_at FROM post_likes
      ON CONFLICT DO NOTHING;
    DROP TABLE post_likes;
  END IF;
END $$;

-- The API reaches this table only through the backend role, as in 0011.
DO $$
DECLARE
  api_role text;
BEGIN
  ALTER TABLE post_reactions ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON post_reactions FROM PUBLIC;
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON post_reactions FROM %I', api_role);
  END LOOP;
END $$;

COMMIT;
