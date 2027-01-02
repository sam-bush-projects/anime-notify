import type { D1Database } from "@cloudflare/workers-types";
import { fetchTimetable, type TimetableEntry } from "./animeschedule.js";
import type { Send } from "./push.js";

const WEEK_MS = 7 * 24 * 60 * 60_000;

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

/** Makes the stored week equal to the entries. Unchanged rows are not written. */
function replaceWeek(db: D1Database, week: string, entries: TimetableEntry[]) {
  const json = JSON.stringify(entries);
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

/** The stored entries of the shows this device follows. */
export async function followedEntries(db: D1Database, keyHash: string): Promise<TimetableEntry[]> {
  const { results } = await db
    .prepare(
      `SELECT show_id AS showId, first_episode AS firstEpisode, last_episode AS lastEpisode,
         airs_at AS airsAt, air_type AS airType, status,
         delayed_from AS delayedFrom, delayed_until AS delayedUntil
       FROM timetable WHERE show_id IN (SELECT show_id FROM follows WHERE key_hash = ?)`,
    )
    .bind(keyHash)
    .all<TimetableEntry>();
  return results;
}

/** Fetches the three weeks and stores them. A week that fails keeps its rows. */
export async function refreshSchedule(
  db: D1Database,
  send: Send,
  token: string,
  now: number,
): Promise<void> {
  const weeks = await Promise.all(
    isoWeeks(now).map(async ({ year, week }) => ({
      key: `${year}-${week}`,
      entries: await fetchTimetable(send, token, { year, week }),
    })),
  );
  // One transaction, so a show that moves to another week is never missing.
  await db.batch([
    db
      .prepare("DELETE FROM timetable WHERE week NOT IN (?, ?, ?)")
      .bind(...weeks.map(({ key }) => key)),
    ...weeks.flatMap(({ key, entries }) => (entries ? replaceWeek(db, key, entries) : [])),
  ]);
}
