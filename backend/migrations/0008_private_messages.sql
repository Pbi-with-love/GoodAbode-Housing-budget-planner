BEGIN;

CREATE TABLE IF NOT EXISTS message_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_one uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  participant_two uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  context_key text NOT NULL,
  listing_id uuid REFERENCES housing_options(id) ON DELETE SET NULL,
  listing_name text,
  one_read_at timestamptz,
  two_read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (participant_one < participant_two),
  UNIQUE (participant_one, participant_two, context_key)
);
CREATE INDEX IF NOT EXISTS message_conversations_one_idx ON message_conversations(participant_one, updated_at DESC);
CREATE INDEX IF NOT EXISTS message_conversations_two_idx ON message_conversations(participant_two, updated_at DESC);

CREATE TABLE IF NOT EXISTS private_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES message_conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  content text NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, sender_id, client_id)
);
CREATE INDEX IF NOT EXISTS private_messages_conversation_idx ON private_messages(conversation_id, created_at DESC, id DESC);

-- Access goes through the authenticated backend, never the public REST roles.
ALTER TABLE message_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE private_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE message_conversations, private_messages FROM PUBLIC;
DO $$
DECLARE public_role text;
BEGIN
  FOR public_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON TABLE message_conversations, private_messages FROM %I', public_role);
  END LOOP;
END $$;

COMMIT;
