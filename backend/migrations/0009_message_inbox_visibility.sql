BEGIN;

-- Inbox visibility is private to each participant; message history stays shared.
ALTER TABLE message_conversations
  ADD COLUMN IF NOT EXISTS one_hidden boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS two_hidden boolean NOT NULL DEFAULT false;

COMMIT;
