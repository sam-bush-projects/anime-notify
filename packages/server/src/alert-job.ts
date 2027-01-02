import type { D1Database } from "@cloudflare/workers-types";
import { type Alert, dueAlerts } from "./alert-rule.js";
import { deleteDevices, dropPushTokens } from "./devices.js";
import { type Answer, GONE, type Send, sendPush } from "./push.js";
import { readReceipts, storeTickets } from "./receipts.js";
import { isScheduleFresh, refreshSchedule } from "./schedule.js";

const QUARTER_MS = 15 * 60_000;
/** The most messages Expo takes in one request. */
const BATCH = 100;
/** Keeps a run under Cloudflare's 50 outside requests. The rest go out the next minute. */
const MAX_REQUESTS = 10;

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

/** Deletes the devices the tickets name as gone, and keeps the good tickets for their receipts. */
async function takeTickets(db: D1Database, alerts: Alert[], tickets: Answer[], now: number) {
  const sent = tickets.map(({ id, error }, i) => {
    const { keyHash, pushToken } = alerts[i]!;
    return { id, error, keyHash, pushToken };
  });
  await deleteDevices(
    db,
    sent.filter(({ error }) => error === GONE),
  );
  const good = sent.filter(({ error }) => error === null);
  await storeTickets(
    db,
    good.flatMap(({ id, keyHash, pushToken }) => (id ? [{ id, keyHash, pushToken }] : [])),
    now,
  );
  if (good.length > 0) console.log("alert sent", good.length);
}

/** Refreshes the timetable on a quarter hour and before any alert, then sends what is due. */
async function sendAlerts(
  db: D1Database,
  send: Send,
  token: string,
  now: number,
  experience?: string,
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

  let requests = 0;
  while (due.length > 0 && requests < MAX_REQUESTS) {
    // Recorded before sending: a crash can lose an alert but never repeat one.
    const alerts = await record(db, due.slice(0, BATCH));
    due = due.slice(BATCH);
    if (alerts.length === 0) continue;
    requests += 1;
    const { outcome, foreign, tickets } = await sendPush(send, alerts.map(message), experience);
    await takeTickets(db, alerts, tickets, now);
    if (outcome !== "refused") continue;
    await db
      .prepare(`DELETE FROM alerts WHERE (key_hash, show_id, first_episode) IN (${ROWS})`)
      .bind(JSON.stringify(alerts))
      .run();
    if (foreign.length === 0) continue;
    await dropPushTokens(db, foreign);
    // The others go again in this run. Every such pass removes an alert, so the loop ends.
    due = [...alerts, ...due].filter(({ pushToken }) => !foreign.includes(pushToken));
  }
}

/** One run of the cron. Never log an alert: it holds a push token and a key hash. */
export async function runMinute(
  db: D1Database,
  send: Send,
  token: string,
  now: number,
  experience?: string,
): Promise<void> {
  await sendAlerts(db, send, token, now, experience);
  await readReceipts(db, send, now);
}
