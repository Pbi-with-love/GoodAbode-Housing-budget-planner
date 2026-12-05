-- Apply after 0009: psql "$DATABASE_URL" -f backend/migrations/0010_social_media.sql
BEGIN;

CREATE TABLE IF NOT EXISTS activity_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (btrim(name) <> ''),
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id uuid NOT NULL REFERENCES activity_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS group_members_one_owner_idx
  ON group_members(group_id) WHERE role = 'owner';
CREATE INDEX IF NOT EXISTS group_members_user_idx ON group_members(user_id);

CREATE TABLE IF NOT EXISTS posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id uuid REFERENCES activity_groups(id) ON DELETE CASCADE,
  title text,
  body text NOT NULL CHECK (btrim(body) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS posts_group_feed_idx ON posts(group_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS posts_author_feed_idx ON posts(author_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (btrim(body) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS post_comments_post_idx ON post_comments(post_id, created_at, id);
CREATE INDEX IF NOT EXISTS post_comments_author_idx ON post_comments(author_id);

CREATE OR REPLACE FUNCTION social_create_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO group_members (group_id, user_id, role) VALUES (NEW.id, NEW.created_by, 'owner');
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER social_create_owner AFTER INSERT ON activity_groups
  FOR EACH ROW EXECUTE FUNCTION social_create_owner();

-- Check at commit so demoting an owner and promoting a successor can be atomic.
CREATE OR REPLACE FUNCTION social_require_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM activity_groups WHERE id = OLD.group_id)
     AND NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = OLD.group_id AND role = 'owner') THEN
    RAISE EXCEPTION 'A group needs an owner' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS social_require_owner ON group_members;
CREATE CONSTRAINT TRIGGER social_require_owner AFTER UPDATE OR DELETE ON group_members
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.role = 'owner')
  EXECUTE FUNCTION social_require_owner();

-- Validate at publication time. Leaving a group later preserves authored posts.
CREATE OR REPLACE FUNCTION social_require_post_membership() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM group_members WHERE group_id = NEW.group_id AND user_id = NEW.author_id FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A group post requires membership' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER social_require_post_membership BEFORE INSERT OR UPDATE OF group_id, author_id ON posts
  FOR EACH ROW WHEN (NEW.group_id IS NOT NULL) EXECUTE FUNCTION social_require_post_membership();

CREATE OR REPLACE FUNCTION social_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END $$;

DO $$
DECLARE
  target_table text;
  api_role text;
BEGIN
  FOREACH target_table IN ARRAY ARRAY['activity_groups', 'group_members', 'posts', 'post_comments'] LOOP
    EXECUTE format('CREATE OR REPLACE TRIGGER social_touch_updated_at BEFORE UPDATE ON %I
      FOR EACH ROW EXECUTE FUNCTION social_touch_updated_at()', target_table);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', target_table);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', target_table);
    FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
      EXECUTE format('REVOKE ALL ON %I FROM %I', target_table, api_role);
    END LOOP;
  END LOOP;
END $$;

COMMIT;
