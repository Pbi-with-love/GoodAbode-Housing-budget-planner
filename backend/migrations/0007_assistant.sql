-- AI assistant (slice 01): pgvector, listing/knowledge chunks with embeddings and
-- full-text columns, plus chat history tables (used from slice 03).
-- Apply by hand after 0006; the factory never runs it. Safe to run more than once:
--   psql "$DATABASE_URL" -f backend/migrations/0007_assistant.sql
-- shortcut: no HNSW yet (tables are small, exact search); add HNSW + hnsw.iterative_scan past ~10k rows.

BEGIN;

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS assistant_listing_chunks (
  listing_id   uuid PRIMARY KEY REFERENCES housing_options (id) ON DELETE CASCADE,
  content      text NOT NULL,
  content_hash text NOT NULL,
  model        text NOT NULL,
  embedding    extensions.vector(1536) NOT NULL,
  tsv          tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assistant_listing_chunks_tsv_idx
  ON assistant_listing_chunks USING gin (tsv);

CREATE TABLE IF NOT EXISTS assistant_knowledge_chunks (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source       text NOT NULL,
  chunk_index  int NOT NULL,
  title        text NOT NULL,
  heading      text,
  url          text,
  content      text NOT NULL,
  content_hash text NOT NULL,
  model        text NOT NULL,
  embedding    extensions.vector(1536) NOT NULL,
  tsv          tsvector GENERATED ALWAYS AS (
                 to_tsvector('english', title || ' ' || coalesce(heading, '') || ' ' || content)
               ) STORED,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, chunk_index)
);
CREATE INDEX IF NOT EXISTS assistant_knowledge_chunks_tsv_idx
  ON assistant_knowledge_chunks USING gin (tsv);

CREATE TABLE IF NOT EXISTS assistant_conversations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title      text NOT NULL DEFAULT 'New conversation',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assistant_conversations_user_idx
  ON assistant_conversations (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS assistant_messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES assistant_conversations (id) ON DELETE CASCADE,
  role            text NOT NULL CHECK (role IN ('user', 'assistant')),
  content         text NOT NULL DEFAULT '',
  tool_calls      jsonb NOT NULL DEFAULT '[]',
  cited_sources   jsonb NOT NULL DEFAULT '[]',
  status          text NOT NULL DEFAULT 'complete'
                  CHECK (status IN ('complete', 'streaming', 'stopped', 'failed')),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assistant_messages_conversation_idx
  ON assistant_messages (conversation_id, created_at);

COMMIT;
