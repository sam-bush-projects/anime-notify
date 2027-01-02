import { readFileSync } from "node:fs";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index.js";
import { setup } from "./helpers.js";

type Entry = Record<string, string | number>;
const saved = (week: string): Entry[] => {
  const url = new URL(`./fixtures/animeschedule/timetable-${week}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as Entry[];
};
const [w52, w53, w1] = [saved("2026-52"), saved("2026-53"), saved("2027-1")];
const WEEKS = { "2026-52": w52, "2026-53": w53, "2027-1": w1 };
const FRIDAY = "2027-01-01T12:00:00Z";

/** The rows that the answers should leave, one per entry. */
const expected = (weeks: Record<string, Entry[]>) =>
  Object.entries(weeks).flatMap(([week, entries]) =>
    entries.map((entry) => ({
      week,
      show_id: entry.route,
      first_episode: entry.subtractedEpisodeNumber ?? entry.episodeNumber,
      last_episode: entry.episodeNumber,
      airs_at: Date.parse(String(entry.episodeDate)),
      air_type: entry.airType,
      status: entry.airingStatus,
      delayed_from: Date.parse(String(entry.delayedFrom)),
      delayed_until: Date.parse(String(entry.delayedUntil)),
    })),
  );

/** A refresh through the cron handler. A week without an answer is empty. */
function refreshing() {
  const answers: Record<string, Entry[] | (() => Response)> = { ...WEEKS };
  const context = setup((url) => {
    const query = new URL(url).searchParams;
    const answer = answers[`${query.get("year")}-${query.get("week")}`] ?? [];
    return typeof answer === "function" ? answer() : Response.json(answer);
  });
  vi.stubGlobal("fetch", context.send);
  const run = (now = FRIDAY) => worker.scheduled({ scheduledTime: Date.parse(now) }, context.env);
  const stored = () => context.rows("timetable");
  /** The weeks asked for since the last call of this. */
  const asked = () =>
    context.send.mock.calls.splice(0).map(([url]) => {
      const query = new URL(url).searchParams;
      expect(query.get("tz")).toBe("UTC");
      return `${query.get("year")}-${query.get("week")}`;
    });
  return { ...context, answers, run, stored, asked };
}

/** Compares rows in any order. */
const same = (actual: object[], rows: object[]) => {
  expect(actual).toHaveLength(rows.length);
  expect(actual).toEqual(expect.arrayContaining(rows));
};

describe("first-version", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("AC-10: stores each entry of three weeks", async () => {
    const { run, stored } = refreshing();
    await run();
    same(stored(), expected(WEEKS));
  });

  it("AC-10: a second run leaves exactly the rows of the second response", async () => {
    const { run, stored, answers } = refreshing();
    await run();
    // Zombie moves to the next week, Xing Men gets a new time and Keroro is removed.
    const next = {
      "2026-52": [w52[0]!],
      "2026-53": [{ ...w53[0]!, episodeDate: "2026-12-31T05:00:00Z" }, w52[1]!],
      "2027-1": w1,
    };
    Object.assign(answers, next);
    await run();
    same(stored(), expected(next));
  });

  it("AC-10: a run with the same answers writes nothing", async () => {
    const { run, changes, stored } = refreshing();
    await run();
    const before = changes();
    await run();
    expect(stored()).toHaveLength(6);
    expect(changes()).toBe(before);
  });

  it.each([
    ["answers 500", () => Response.json(w53, { status: 500 })],
    ["answers 404", () => new Response("no such week", { status: 404 })],
    [
      "throws",
      () => {
        throw new Error("network");
      },
    ],
    ["answers invalid JSON", () => new Response("<html>")],
    ["answers something else than a list", () => Response.json({})],
    ["has no readable entry", () => Response.json([{ title: "New format" }])],
  ])("AC-10: a week that %s keeps its rows, and the others are replaced", async (_name, reply) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { run, stored, answers } = refreshing();
    await run();
    const others = { "2026-52": [w52[1]!], "2027-1": [w1[0]!] };
    Object.assign(answers, others, { "2026-53": reply });
    await run();
    same(stored(), expected({ ...others, "2026-53": w53 }));
  });

  it("AC-10: an empty list empties its week", async () => {
    const { run, stored, answers } = refreshing();
    await run();
    answers["2026-53"] = [];
    await run();
    same(stored(), expected({ "2026-52": w52, "2027-1": w1 }));
  });

  it("AC-10: the cron runs every 15 minutes", () => {
    const url = new URL("../wrangler.jsonc", import.meta.url);
    const { config } = ts.parseConfigFileTextToJson(url.pathname, readFileSync(url, "utf8"));
    expect(config).toMatchObject({ triggers: { crons: ["*/15 * * * *"] } });
  });

  it("AC-29: on Monday it fetches last week again and keeps its late Sunday entry", async () => {
    const { run, stored, answers, asked } = refreshing();
    const sunday = { ...w53[0]!, route: "late", episodeDate: "2027-01-03T23:30:00Z" };
    answers["2026-53"] = [...w53, sunday];
    await run("2027-01-03T23:45:00Z");
    asked();
    await run("2027-01-04T00:30:00Z");
    expect(asked().sort()).toEqual(["2026-53", "2027-1", "2027-2"]);
    same(stored(), expected({ "2026-53": [...w53, sunday], "2027-1": w1 }));
  });

  it("AC-29: on 1 January 2027 it asks for weeks 52 and 53 of 2026 and week 1", async () => {
    const { run, asked } = refreshing();
    await run("2027-01-01T00:00:00Z");
    expect(asked().sort()).toEqual(["2026-52", "2026-53", "2027-1"]);
  });
});
