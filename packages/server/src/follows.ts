import type { D1Database } from "@cloudflare/workers-types";
import type { Show } from "./animeschedule.js";

export type Follow = Pick<Show, "id" | "title" | "image">;

/** Follows a stored show, in one statement. False when no show has this id. */
export async function follow(db: D1Database, keyHash: string, showId: string): Promise<boolean> {
  // The update changes nothing. It makes a second follow count as a change too.
  const { meta } = await db
    .prepare(
      `INSERT INTO follows (key_hash, show_id) SELECT ?, id FROM shows WHERE id = ?
       ON CONFLICT (key_hash, show_id) DO UPDATE SET show_id = excluded.show_id`,
    )
    .bind(keyHash, showId)
    .run();
  return meta.changes > 0;
}

export async function unfollow(db: D1Database, keyHash: string, showId: string): Promise<void> {
  await db
    .prepare("DELETE FROM follows WHERE key_hash = ? AND show_id = ?")
    .bind(keyHash, showId)
    .run();
}

/** The device's shows, by title. */
export async function listFollows(db: D1Database, keyHash: string): Promise<Follow[]> {
  const { results } = await db
    .prepare(
      `SELECT shows.id, shows.title, shows.image
       FROM follows JOIN shows ON shows.id = follows.show_id
       WHERE follows.key_hash = ? ORDER BY shows.title, shows.id`,
    )
    .bind(keyHash)
    .all<Follow>();
  return results;
}
