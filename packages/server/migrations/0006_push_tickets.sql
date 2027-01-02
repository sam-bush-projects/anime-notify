-- Tickets of accepted pushes, until their receipts are read. The token is the one that was sent to.
CREATE TABLE push_tickets (
  id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL REFERENCES devices(key_hash) ON DELETE CASCADE,
  push_token TEXT NOT NULL,
  sent_at INTEGER NOT NULL
);

CREATE INDEX push_tickets_by_sent_at ON push_tickets (sent_at);
CREATE INDEX push_tickets_by_device ON push_tickets (key_hash);
