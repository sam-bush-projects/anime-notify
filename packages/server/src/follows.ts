import type { D1Database } from "@cloudflare/workers-types";
import type { Show } from "./animeschedule.js";
import { nextListing } from "./listing.js";
import { followedEntries } from "./schedule.js";

type StoredShow = Pick<Show, "id" | "title" | "image">;
export type Follow = StoredShow & {
  /** `airsAt` is an ISO time in UTC. Null when no subtitled date is listed. */
  nextEpisode: { firstEpisode: number; lastEpisode: number; airsAt: string } | null;
};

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

/** The device's shows, by title, each with its next episode after `now`. */
export async function listFollows(db: D1Database, keyHash: string, now: number): Promise<Follow[]> {
  const { results } = await db
    .prepare(
      `SELECT shows.id, shows.title, shows.image
       FROM follows JOIN shows ON shows.id = follows.show_id
       WHERE follows.key_hash = ? ORDER BY shows.title, shows.id`,
    )
    .bind(keyHash)
    .all<StoredShow>();
  const entries = await followedEntries(db, keyHash);
  return results.map((show) => {
    const next = nextListing(
      entries.filter(({ showId }) => showId === show.id),
      now,
    );
    const nextEpisode = next
      ? {
          firstEpisode: next.firstEpisode,
          lastEpisode: next.lastEpisode,
          airsAt: new Date(next.airsAt).toISOString(),
        }
      : null;
    return { ...show, nextEpisode };
  });
}
