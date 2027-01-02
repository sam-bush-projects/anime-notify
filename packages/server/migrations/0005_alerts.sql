-- When each stored week was last fetched. An empty week has no timetable rows.
CREATE TABLE timetable_weeks (week TEXT PRIMARY KEY, fetched_at INTEGER NOT NULL);

-- The episodes each device has been alerted for. Never cleaned: an episode can be listed again.
CREATE TABLE alerts (
  key_hash TEXT NOT NULL REFERENCES devices(key_hash) ON DELETE CASCADE,
  show_id TEXT NOT NULL,
  first_episode INTEGER NOT NULL,
  PRIMARY KEY (key_hash, show_id, first_episode)
);

CREATE INDEX follows_by_show ON follows (show_id);
