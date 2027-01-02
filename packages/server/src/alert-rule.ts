import type { D1Database } from "@cloudflare/workers-types";
import { latestListings } from "./listing.js";
import { allFollowedEntries } from "./schedule.js";

export type Alert = {
  keyHash: string;
  pushToken: string;
  showId: string;
  title: string;
  firstEpisode: number;
  lastEpisode: number;
};

/** An episode is not alerted more than this long after its listed time. */
const WINDOW_MS = 2 * 60 * 60_000;

/** The alerts due at `now`: one per follower with a push token who has not had the episode. */
export async function dueAlerts(db: D1Database, now: number): Promise<Alert[]> {
  const due = latestListings(await allFollowedEntries(db)).filter(
    ({ airsAt }) => airsAt <= now && airsAt >= now - WINDOW_MS,
  );
  if (due.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT devices.key_hash AS keyHash, devices.push_token AS pushToken, shows.id AS showId,
         shows.title, due.value ->> 'firstEpisode' AS firstEpisode,
         due.value ->> 'lastEpisode' AS lastEpisode
       FROM json_each(?) AS due
       JOIN follows ON follows.show_id = due.value ->> 'showId'
       JOIN devices ON devices.key_hash = follows.key_hash
       JOIN shows ON shows.id = follows.show_id
       WHERE devices.push_token IS NOT NULL AND NOT EXISTS
         (SELECT 1 FROM alerts WHERE alerts.key_hash = follows.key_hash
            AND alerts.show_id = follows.show_id
            AND alerts.first_episode = due.value ->> 'firstEpisode')
       ORDER BY due.value ->> 'airsAt', devices.key_hash`,
    )
    .bind(JSON.stringify(due))
    .all<Alert>();
  return results;
}
