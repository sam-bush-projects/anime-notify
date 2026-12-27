import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { D1Database } from "@cloudflare/workers-types";
import { expect, vi } from "vitest";
import { handle } from "../src/index.js";
import type { Send } from "../src/push.js";

/** D1 faked on node:sqlite, built from the real migrations. */
function fakeD1() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const name of readdirSync(dir).sort()) {
    sqlite.exec(readFileSync(new URL(name, dir), "utf8"));
  }
  const statement = (sql: string, args: SQLInputValue[]) => ({
    bind: (...next: SQLInputValue[]) => statement(sql, next),
    first: async (column?: string) => {
      const row = sqlite.prepare(sql).get(...args);
      if (!row) return null;
      return column ? row[column] : { ...row };
    },
    run: async () => {
      const { changes } = sqlite.prepare(sql).run(...args);
      return { success: true, results: [], meta: { changes: Number(changes) } };
    },
    all: async () => {
      const results = sqlite.prepare(sql).all(...args);
      return { success: true, results: results.map((row) => ({ ...row })), meta: {} };
    },
  });
  const db = { prepare: (sql: string) => statement(sql, []) } as unknown as D1Database;
  return { db, sqlite };
}

export const expoOk = () => Response.json({ data: [{ status: "ok", id: "ticket-1" }] });

export function setup(reply: () => Response = expoOk) {
  const { db, sqlite } = fakeD1();
  const send = vi.fn<Send>(async () => reply());
  const call = (method: string, path: string, init: { body?: string; auth?: string } = {}) => {
    const headers: Record<string, string> = init.auth ? { Authorization: init.auth } : {};
    const request = new Request(`https://api.test${path}`, {
      method,
      headers,
      body: init.body ?? null,
    });
    return handle(request, { DB: db }, send);
  };
  const register = async (pushToken?: string) => {
    const response = await call("POST", "/devices", { body: JSON.stringify({ pushToken }) });
    expect(response.status).toBe(201);
    return ((await response.json()) as { deviceKey: string }).deviceKey;
  };
  const devices = () => sqlite.prepare("SELECT * FROM devices").all();
  return { send, call, register, devices };
}
