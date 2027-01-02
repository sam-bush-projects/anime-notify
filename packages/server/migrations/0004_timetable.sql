-- AnimeSchedule's subtitled entries for last, this and next week. `week` is the ISO year and week,
-- as in `2026-53`. Times are in milliseconds. A missing delay date is year 1, so negative.
CREATE TABLE timetable (
  week TEXT NOT NULL,
  show_id TEXT NOT NULL,
  first_episode INTEGER NOT NULL,
  last_episode INTEGER NOT NULL,
  airs_at INTEGER NOT NULL,
  air_type TEXT NOT NULL,
  status TEXT NOT NULL,
  delayed_from INTEGER NOT NULL,
  delayed_until INTEGER NOT NULL,
  PRIMARY KEY (show_id, first_episode, week)
);
