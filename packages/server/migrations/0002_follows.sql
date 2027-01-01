-- The shows a device follows. Deleting or replacing a device deletes its rows.
CREATE TABLE follows (
  key_hash TEXT NOT NULL REFERENCES devices(key_hash) ON DELETE CASCADE,
  show_id TEXT NOT NULL,
  PRIMARY KEY (key_hash, show_id)
);
