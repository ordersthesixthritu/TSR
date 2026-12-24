-- One email per event. Additive only: emails already in the queue keep a NULL key and are never sent.

ALTER TABLE email_queue ADD COLUMN IF NOT EXISTS event_key TEXT;
ALTER TABLE email_queue ADD COLUMN IF NOT EXISTS reply_to TEXT NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS email_queue_event_key ON email_queue (event_key);
