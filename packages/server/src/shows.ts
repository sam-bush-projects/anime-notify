import type { D1Database } from "@cloudflare/workers-types";
import { searchAnime, type Show } from "./animeschedule.js";
import type { Send } from "./push.js";

const CALLS_PER_MINUTE = 60;
const REUSE_MS = 10 * 60_000;

/** The query as it is searched and stored, or null when its length is refused. */
export function normalizeQuery(text: string): string | null {
  const query = text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  const { length } = [...query];
  return length < 2 || length > 200 ? null : query;
}

/** Counts one AnimeSchedule call, in one statement. False when the last minute is full. */
async function reserveCall(db: D1Database, now: number): Promise<boolean> {
  await db
    .prepare("DELETE FROM search_calls WHERE called_at <= ?")
    .bind(now - 60_000)
    .run();
  const { meta } = await db
    .prepare(
      "INSERT INTO search_calls (called_at) SELECT ? WHERE (SELECT COUNT(*) FROM search_calls) < ?",
    )
    .bind(now, CALLS_PER_MINUTE)
    .run();
  return meta.changes > 0;
}

/** Writes only new and changed shows. */
async function storeShows(db: D1Database, json: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO shows (id, title, image, services)
       SELECT value ->> 'id', value ->> 'title', value ->> 'image', value -> 'services'
       FROM json_each(?) WHERE true
       ON CONFLICT (id) DO UPDATE
       SET title = excluded.title, image = excluded.image, services = excluded.services
       WHERE title IS NOT excluded.title OR image IS NOT excluded.image
         OR services IS NOT excluded.services`,
    )
    .bind(json)
    .run();
}

/** A stored search, or else a new one under the shared cap. Null when neither can be had. */
export async function searchShows(
  db: D1Database,
  send: Send,
  token: string,
  query: string,
): Promise<Show[] | null> {
  const now = Date.now();
  await db
    .prepare("DELETE FROM searches WHERE stored_at <= ?")
    .bind(now - REUSE_MS)
    .run();
  const stored = await db
    .prepare("SELECT shows FROM searches WHERE query = ?")
    .bind(query)
    .first<{ shows: string }>();
  if (stored) return JSON.parse(stored.shows) as Show[];
  if (!(await reserveCall(db, now))) return null;
  const shows = await searchAnime(send, token, query);
  if (!shows) return null;
  const json = JSON.stringify(shows);
  await storeShows(db, json);
  await db
    .prepare("INSERT OR REPLACE INTO searches (query, shows, stored_at) VALUES (?, ?, ?)")
    .bind(query, json, now)
    .run();
  return shows;
}
