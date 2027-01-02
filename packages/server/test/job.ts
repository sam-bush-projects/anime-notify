import { afterEach, beforeEach, expect, vi } from "vitest";
import worker from "../src/index.js";
import type { PushMessage } from "../src/push.js";
import { setup } from "./helpers.js";

export const NOW = Date.parse("2027-01-02T12:00:00Z"); // a quarter hour, in week 53 of 2026
export const WEEK = 7 * 24 * 60; // in minutes, as are all times below
export const LOGS = ["log", "info", "warn", "error", "debug"] as const;

export const listing = (route: string, minute: number, change: object = {}) => ({
  route,
  episodeNumber: 5,
  episodeDate: new Date(NOW + minute * 60_000).toISOString(),
  airType: "sub",
  airingStatus: "unaired",
  ...change,
});

let tickets = 0; // Ticket ids are unique across requests, as Expo's are.
export const accepted = (messages: PushMessage[]) =>
  Response.json({ data: messages.map(() => ({ status: "ok", id: `ticket-${++tickets}` })) });

const RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";

/** The job through the cron handler, with AnimeSchedule and Expo answering by host. */
export function job() {
  const weeks: Record<string, object[]> = {};
  const down = new Set<string>();
  const noReceipts: (ids: string[]) => Response = () => Response.json({ data: {} });
  const expo = { reply: accepted, receipts: noReceipts };
  const asked: string[][] = [];
  const context = setup((url) => {
    if (url === RECEIPTS_URL) {
      const { ids } = JSON.parse(String(context.send.mock.lastCall![1].body)) as { ids: string[] };
      asked.push(ids);
      return expo.receipts(ids);
    }
    if (new URL(url).host === "exp.host") {
      return expo.reply(JSON.parse(String(context.send.mock.lastCall![1].body)));
    }
    const query = new URL(url).searchParams;
    const week = `${query.get("year")}-${query.get("week")}`;
    if (down.has(week) || down.has("all")) return new Response("down", { status: 500 });
    return Response.json(weeks[week] ?? []);
  });
  vi.stubGlobal("fetch", context.send);
  const insert = (sql: string, ...values: string[]) =>
    context.env.DB.prepare(sql)
      .bind(...values)
      .run();
  /** A phone that follows these shows. Seeded directly: registration is rate limited. */
  const follower = async (name: string, ...shows: string[]) => {
    await insert("INSERT INTO devices VALUES (?, ?)", `hash-${name}`, `ExponentPushToken[${name}]`);
    for (const show of shows) {
      await insert("INSERT OR IGNORE INTO shows VALUES (?, ?, NULL, '[]')", show, `T ${show}`);
      await insert("INSERT INTO follows VALUES (?, ?)", `hash-${name}`, show);
    }
  };
  const run = (minute: number) =>
    worker.scheduled({ scheduledTime: NOW + minute * 60_000 }, context.env);
  /** The ids of each receipts request since the last call of this. */
  const receiptRequests = () => asked.splice(0);
  /** The Expo push requests since the last call of this. */
  const requests = () =>
    context.send.mock.calls
      .splice(0)
      .filter(([url]) => new URL(url).host === "exp.host" && url !== RECEIPTS_URL)
      .map(([, init]) => JSON.parse(String(init.body)) as PushMessage[]);
  const pushes = () => requests().flat();
  /** Stores these entries of this week with a refresh at minute 0, when none is due yet. */
  const store = async (...entries: object[]) => {
    weeks["2026-53"] = entries;
    await run(0);
    expect(pushes()).toEqual([]);
  };
  return { ...context, weeks, down, expo, follower, run, requests, receiptRequests, pushes, store };
}

/** Silences and records the logs, and undoes every stub after each test. */
export function spyOnLogs() {
  beforeEach(() => {
    for (const level of LOGS) vi.spyOn(console, level).mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
}
