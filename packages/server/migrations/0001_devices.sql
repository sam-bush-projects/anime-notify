-- One row per phone. Only the SHA-256 of its device key is stored.
CREATE TABLE devices (
  key_hash TEXT PRIMARY KEY,
  push_token TEXT UNIQUE
);
