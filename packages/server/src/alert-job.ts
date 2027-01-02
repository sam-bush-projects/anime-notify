import type { D1Database } from "@cloudflare/workers-types";
import { type Alert, dueAlerts } from "./alert-rule.js";
import { type Send, sendPush } from "./push.js";
import { isScheduleFresh, refreshSchedule } from "./schedule.js";

const QUARTER_MS = 15 * 60_000;
/** The most messages Expo takes in one request. The rest go out the next minute. */
const BATCH = 100;

const ROWS = `SELECT value ->> 'keyHash', value ->> 'showId', value ->> 'firstEpisode'
  FROM json_each(?)`;

/** Records the alerts, and returns those that no other run had recorded. */
async function record(db: D1Database, alerts: Alert[]): Promise<Alert[]> {
  const id = ({ keyHash, showId, firstEpisode }: Omit<Alert, "pushToken" | "title">) =>
    JSON.stringify([keyHash, showId, firstEpisode]);
  const { results } = await db
    .prepare(
      // A device can be deleted after the rule read it.
      `INSERT INTO alerts (key_hash, show_id, first_episode)
       ${ROWS} WHERE value ->> 'keyHash' IN (SELECT key_hash FROM devices)
       ON CONFLICT DO NOTHING
       RETURNING key_hash AS keyHash, show_id AS showId, first_episode AS firstEpisode`,
    )
    .bind(JSON.stringify(alerts))
    .all<Alert>();
  const recorded = new Set(results.map(id));
  return alerts.filter((alert) => recorded.has(id(alert)));
}

const message = ({ pushToken, title, firstEpisode, lastEpisode }: Alert) => ({
  to: pushToken,
  title,
  body:
    firstEpisode === lastEpisode
      ? `Episode ${lastEpisode} is due now with subtitles`
      : `Episodes ${firstEpisode}–${lastEpisode} are due now with subtitles`,
});

/**
 * One run of the cron. Refreshes the timetable on a quarter hour and before any alert, then sends
 * what is due. Never log an alert: it holds a push token and a key hash.
 */
export async function runMinute(
  db: D1Database,
  send: Send,
  token: string,
  now: number,
): Promise<void> {
  const refresh = () => refreshSchedule(db, send, token, now);
  let fetched = now % QUARTER_MS < 60_000 ? await refresh() : undefined;
  let due = await dueAlerts(db, now);
  if (due.length === 0) return;
  if (fetched === undefined) {
    fetched = await refresh();
    due = await dueAlerts(db, now);
  }
  if (due.length === 0 || (!fetched && !(await isScheduleFresh(db, now)))) return;

  // Recorded before sending: a crash can lose an alert but never repeat one.
  const alerts = await record(db, due.slice(0, BATCH));
  if (alerts.length === 0) return;
  const result = await sendPush(send, alerts.map(message));
  if (result === "ok") console.log("alert sent", alerts.length);
  if (result === "refused") {
    await db
      .prepare(`DELETE FROM alerts WHERE (key_hash, show_id, first_episode) IN (${ROWS})`)
      .bind(JSON.stringify(alerts))
      .run();
  }
}
