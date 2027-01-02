import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { D1Database } from "@cloudflare/workers-types";
import ts from "typescript";
import { expect, vi } from "vitest";
import { hashKey } from "../src/device-key.js";
import { type Env, handle } from "../src/index.js";
import type { Send } from "../src/push.js";

/** D1 faked on node:sqlite, built from the real migrations. */
function fakeD1() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const name of readdirSync(dir).sort()) {
    sqlite.exec(readFileSync(new URL(name, dir), "utf8"));
  }
  const statement = (sql: string, args: SQLInputValue[]) => {
    const runNow = () => {
      const { changes } = sqlite.prepare(sql).run(...args);
      return { success: true, results: [], meta: { changes: Number(changes) } };
    };
    return {
      bind: (...next: SQLInputValue[]) => statement(sql, next),
      first: async (column?: string) => {
        const row = sqlite.prepare(sql).get(...args);
        if (!row) return null;
        return column ? row[column] : { ...row };
      },
      run: async () => runNow(),
      runNow,
      all: async () => {
        const results = sqlite.prepare(sql).all(...args);
        return { success: true, results: results.map((row) => ({ ...row })), meta: {} };
      },
    };
  };
  // One transaction, with no await inside, so no other statement can get into it.
  const batch = async (statements: { runNow: () => unknown }[]) => {
    sqlite.exec("BEGIN");
    try {
      const results = statements.map((each) => each.runNow());
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  };
  const db = { prepare: (sql: string) => statement(sql, []), batch } as unknown as D1Database;
  return { db, sqlite };
}

type RateLimitConfig = {
  name: string;
  namespace_id: string;
  simple: { limit: number; period: number };
};

/**
 * The `ratelimits` of wrangler.jsonc, faked. Counts are per `namespace_id` and key, as at
 * Cloudflare: a call passes while the count is below the limit, and a refused call doesn't count.
 */
function fakeLimiters() {
  const url = new URL("../wrangler.jsonc", import.meta.url);
  const { config, error } = ts.parseConfigFileTextToJson(url.pathname, readFileSync(url, "utf8"));
  if (error) throw new Error("wrangler.jsonc does not parse");
  const windows = new Map<string, { start: number; count: number }>();
  const { ratelimits = [] } = config as { ratelimits?: RateLimitConfig[] };
  return Object.fromEntries(
    ratelimits.map(({ name, namespace_id, simple }) => {
      const limit = async ({ key }: { key: string }) => {
        const id = JSON.stringify([namespace_id, key]);
        let window = windows.get(id);
        if (!window || Date.now() - window.start >= simple.period * 1000) {
          window = { start: Date.now(), count: 0 };
          windows.set(id, window);
        }
        const success = window.count < simple.limit;
        if (success) window.count += 1;
        return { success };
      };
      return [name, { limit }];
    }),
  );
}

export const expoOk = () => Response.json({ data: [{ status: "ok", id: "ticket-1" }] });

export const ANIME_TOKEN = "anime-token-for-tests"; // credential-scan: allow

/** A made-up name of our Expo project, as `@<account>/<slug>`. */
export const EXPERIENCE = "@owner/anime-notify";

export function setup(reply: (url: string) => Response = expoOk) {
  const { db, sqlite } = fakeD1();
  const send = vi.fn<Send>(async (url) => reply(url));
  const limiters = fakeLimiters();
  const env = {
    DB: db,
    ANIMESCHEDULE_TOKEN: ANIME_TOKEN,
    EXPO_EXPERIENCE: EXPERIENCE,
    ...limiters,
  } as unknown as Env;
  const call = (
    method: string,
    path: string,
    init: { body?: string | ReadableStream<Uint8Array>; auth?: string; ip?: string } = {},
  ) => {
    const headers: Record<string, string> = { "CF-Connecting-IP": init.ip ?? "192.0.2.1" };
    if (init.auth) headers.Authorization = init.auth;
    const request = new Request(`https://api.test${path}`, {
      method,
      headers,
      body: init.body ?? null,
      // Node needs this to send a stream.
      duplex: "half",
    } as RequestInit);
    return handle(request, env, send);
  };
  const register = async (pushToken?: string) => {
    const response = await call("POST", "/devices", { body: JSON.stringify({ pushToken }) });
    expect(response.status).toBe(201);
    return ((await response.json()) as { deviceKey: string }).deviceKey;
  };
  const devices = () => sqlite.prepare("SELECT * FROM devices").all();
  /** Seeds a follow directly, without a stored show. */
  const follow = async (key: string, showId: string) => {
    const insert = sqlite.prepare("INSERT INTO follows (key_hash, show_id) VALUES (?, ?)");
    insert.run(await hashKey(key), showId);
  };
  /** Every follow, as show ids in order. */
  const follows = () =>
    sqlite
      .prepare("SELECT show_id FROM follows ORDER BY show_id")
      .all()
      .map((row) => row.show_id);
  const rows = (table: string) => sqlite.prepare(`SELECT * FROM ${table}`).all();
  /** Rows written since the database was made. */
  const changes = () => sqlite.prepare("SELECT total_changes() AS n").get()!.n;
  return { env, send, call, register, devices, follow, follows, rows, changes };
}
