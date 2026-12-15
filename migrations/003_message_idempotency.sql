ALTER TABLE messages ADD COLUMN IF NOT EXISTS client_message_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS messages_circle_sender_client_id_unique
  ON messages(circle_id, sender_id, client_message_id)
  WHERE client_message_id IS NOT NULL;