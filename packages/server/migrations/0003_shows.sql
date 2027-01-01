-- Every show a search has returned. Never cleaned: follows read it. `services` is a JSON list.
CREATE TABLE shows (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  image TEXT,
  services TEXT NOT NULL
);
-- A search's result, as JSON, for reuse. `stored_at` is in milliseconds.
CREATE TABLE searches (
  query TEXT PRIMARY KEY,
  shows TEXT NOT NULL,
  stored_at INTEGER NOT NULL
);
-- One row per AnimeSchedule search call in the last minute, in milliseconds.
CREATE TABLE search_calls (called_at INTEGER NOT NULL);
