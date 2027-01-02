import type { D1Database } from "@cloudflare/workers-types";
import { fetchTimetable, type TimetableEntry } from "./animeschedule.js";
import { countingListings } from "./listing.js";
import type { Send } from "./push.js";

const WEEK_MS = 7 * 24 * 60 * 60_000;
/** The oldest a stored week may be for an alert, when it can't be fetched again. */
const FRESH_MS = 60 * 60_000;

/** The ISO week in UTC, with the ISO week's year: both are those of the week's Thursday. */
function isoWeek(time: number) {
  const date = new Date(time);
  date.setUTCDate(date.getUTCDate() + 3 - ((date.getUTCDay() + 6) % 7));
  const year = date.getUTCFullYear();
  return { year, week: Math.floor((date.getTime() - Date.UTC(year, 0, 1)) / WEEK_MS) + 1 };
}

/** Last week, this week and next week. */
export const isoWeeks = (now: number) =>
  [-1, 0, 1].map((offset) => isoWeek(now + offset * WEEK_MS));

const weekKey = ({ year, week }: { year: number; week: number }) => `${year}-${week}`;

/** Makes the stored week equal to the entries. Unchanged rows are not written. */
function replaceWeek(db: D1Database, week: string, entries: TimetableEntry[]) {
  // The table has one row per week and episode.
  const json = JSON.stringify(countingListings(entries));
  return [
    db
      .prepare(
        `DELETE FROM timetable WHERE week = ? AND (show_id, first_episode) NOT IN
         (SELECT value ->> 'showId', value ->> 'firstEpisode' FROM json_each(?))`,
      )
      .bind(week, json),
    db
      .prepare(
        `INSERT INTO timetable (week, show_id, first_episode, last_episode, airs_at, air_type,
           status, delayed_from, delayed_until)
         SELECT ?, value ->> 'showId', value ->> 'firstEpisode', value ->> 'lastEpisode',
           value ->> 'airsAt', value ->> 'airType', value ->> 'status',
           value ->> 'delayedFrom', value ->> 'delayedUntil'
         FROM json_each(?) WHERE true
         ON CONFLICT (show_id, first_episode, week) DO UPDATE
         SET last_episode = excluded.last_episode, airs_at = excluded.airs_at,
           air_type = excluded.air_type, status = excluded.status,
           delayed_from = excluded.delayed_from, delayed_until = excluded.delayed_until
         WHERE (last_episode, airs_at, air_type, status, delayed_from, delayed_until)
           IS NOT (excluded.last_episode, excluded.airs_at, excluded.air_type, excluded.status,
             excluded.delayed_from, excluded.delayed_until)`,
      )
      .bind(week, json),
  ];
}

const ENTRIES = `SELECT show_id AS showId, first_episode AS firstEpisode,
    last_episode AS lastEpisode, airs_at AS airsAt, air_type AS airType, status,
    delayed_from AS delayedFrom, delayed_until AS delayedUntil
  FROM timetable`;

/** The stored entries of the shows this device follows. */
export async function followedEntries(db: D1Database, keyHash: string): Promise<TimetableEntry[]> {
  const { results } = await db
    .prepare(`${ENTRIES} WHERE show_id IN (SELECT show_id FROM follows WHERE key_hash = ?)`)
    .bind(keyHash)
    .all<TimetableEntry>();
  return results;
}

/** The stored entries of every followed show. */
export async function allFollowedEntries(db: D1Database): Promise<TimetableEntry[]> {
  const { results } = await db
    .prepare(`${ENTRIES} WHERE show_id IN (SELECT show_id FROM follows)`)
    .all<TimetableEntry>();
  return results;
}

/** Notes when the week was fetched. */
const stampWeek = (db: D1Database, week: string, now: number) =>
  db
    .prepare(
      `INSERT INTO timetable_weeks (week, fetched_at) VALUES (?, ?)
       ON CONFLICT (week) DO UPDATE SET fetched_at = excluded.fetched_at
       WHERE fetched_at <> excluded.fetched_at`,
    )
    .bind(week, now);

/** True when each of the three weeks was fetched at most 60 minutes ago. */
export async function isScheduleFresh(db: D1Database, now: number): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT count(*) AS fresh FROM timetable_weeks
       WHERE week IN (?, ?, ?) AND fetched_at >= ?`,
    )
    .bind(...isoWeeks(now).map(weekKey), now - FRESH_MS)
    .first<{ fresh: number }>();
  return row?.fresh === 3;
}

/**
 * Fetches the three weeks and stores them. A week that fails keeps its rows and fetch time. True
 * when all three were fetched.
 */
export async function refreshSchedule(
  db: D1Database,
  send: Send,
  token: string,
  now: number,
): Promise<boolean> {
  const weeks = await Promise.all(
    isoWeeks(now).map(async ({ year, week }) => ({
      key: weekKey({ year, week }),
      entries: await fetchTimetable(send, token, { year, week }),
    })),
  );
  const keys = weeks.map(({ key }) => key);
  // One transaction, so a show that moves to another week is never missing.
  await db.batch([
    ...["timetable", "timetable_weeks"].map((table) =>
      db.prepare(`DELETE FROM ${table} WHERE week NOT IN (?, ?, ?)`).bind(...keys),
    ),
    ...weeks.flatMap(({ key, entries }) =>
      entries ? [...replaceWeek(db, key, entries), stampWeek(db, key, now)] : [],
    ),
  ]);
  return weeks.every(({ entries }) => entries !== null);
}
