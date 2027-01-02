import type { D1Database } from "@cloudflare/workers-types";
import { deleteDevices } from "./devices.js";
import { fetchReceipts, GONE, type Send } from "./push.js";

const MINUTE_MS = 60_000;
/** Expo's advice for how long a receipt takes. */
const READY_MS = 15 * MINUTE_MS;
/** Expo drops a receipt after a day. */
const KEPT_MS = 24 * 60 * MINUTE_MS;
/** The most ids Expo takes in one request. */
const MOST_IDS = 1000;

export type Ticket = { id: string; keyHash: string; pushToken: string };

/** Keeps the tickets of devices that still exist. */
export async function storeTickets(db: D1Database, tickets: Ticket[], now: number): Promise<void> {
  if (tickets.length === 0) return;
  await db
    .prepare(
      `INSERT INTO push_tickets (id, key_hash, push_token, sent_at)
       SELECT value ->> 'id', value ->> 'keyHash', value ->> 'pushToken', ? FROM json_each(?)
       WHERE value ->> 'keyHash' IN (SELECT key_hash FROM devices)
       ON CONFLICT DO NOTHING`,
    )
    .bind(now, JSON.stringify(tickets))
    .run();
}

/**
 * Asks Expo once for the receipts that are ready, and deletes the devices that uninstalled the app.
 * A failed request keeps its tickets for the next run. Never log a ticket: it holds a push token.
 */
export async function readReceipts(db: D1Database, send: Send, now: number): Promise<void> {
  await db
    .prepare("DELETE FROM push_tickets WHERE sent_at < ?")
    .bind(now - KEPT_MS)
    .run();
  const { results: tickets } = await db
    .prepare(
      `SELECT id, key_hash AS keyHash, push_token AS pushToken FROM push_tickets
       WHERE sent_at <= ? ORDER BY sent_at LIMIT ?`,
    )
    .bind(now - READY_MS, MOST_IDS)
    .all<Ticket>();
  if (tickets.length === 0) return;
  const ids = tickets.map(({ id }) => id);
  const receipts = await fetchReceipts(send, ids);
  if (!receipts) return;

  const gone: Ticket[] = [];
  let missing = 0;
  for (const ticket of tickets) {
    const receipt = receipts.get(ticket.id);
    if (!receipt) missing += 1;
    else if (receipt.error === GONE) gone.push(ticket);
    else if (receipt.error !== null) console.error("Expo push receipt failed", receipt.error);
  }
  if (missing > 0) console.log("Expo receipts missing", missing);
  await deleteDevices(db, gone);
  await db
    .prepare("DELETE FROM push_tickets WHERE id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(ids))
    .run();
}
