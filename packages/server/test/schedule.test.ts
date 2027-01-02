import { readFileSync } from "node:fs";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index.js";
import { isDelayed, latestListings } from "../src/listing.js";
import { allFollowedEntries } from "../src/schedule.js";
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
    context.send.mock.calls
      .splice(0)
      .filter(([url]) => url.includes("/timetables/"))
      .map(([url]) => {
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
    ["has only an unreadable delay", () => Response.json([{ ...w53[0]!, delayedFrom: "soon" }])],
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

  it("AC-10: stores when each week was last fetched", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { run, answers, rows } = refreshing();
    const fetched = () => rows("timetable_weeks");
    const at = (week: string, time: string) => ({ week, fetched_at: Date.parse(time) });
    await run();
    same(
      fetched(),
      Object.keys(WEEKS).map((week) => at(week, FRIDAY)),
    );
    // Week 52 is no longer one of the three, 53 is now empty and week 1 fails.
    const monday = "2027-01-04T00:30:00Z";
    answers["2026-53"] = [];
    answers["2027-1"] = () => new Response("down", { status: 500 });
    await run(monday);
    same(fetched(), [at("2026-53", monday), at("2027-1", FRIDAY), at("2027-2", monday)]);
  });

  it.each([
    ["no episode number", { episodeNumber: undefined }],
    ["an unreadable episodeDate", { episodeDate: "soon" }],
  ])("AC-10: an entry with %s is skipped and counted in the log", async (_name, change) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { run, stored, answers } = refreshing();
    const bad = { ...w53[0]!, route: "bad", ...change } as Entry;
    answers["2026-53"] = [...w53, bad];
    await run();
    same(stored(), expected(WEEKS));
    expect(log.mock.calls).toEqual([["AnimeSchedule timetable entries unreadable", 1]]);
  });

  it.each(["delayedFrom", "delayedUntil"])(
    "AC-10: an entry with an unreadable %s is stored as delayed and counted in the log",
    async (field) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const { run, stored, answers, register, follow, env } = refreshing();
      // A later listing of the episode that week 53 lists with an ordinary date.
      const airs = "2027-01-07T02:01:00Z";
      answers["2027-1"] = [...w1, { ...w53[0]!, episodeDate: airs, [field]: "soon" }];
      await run();
      await follow(await register(), "xingmen");
      const entries = await allFollowedEntries(env.DB);
      const later = entries.find((entry) => entry.airsAt === Date.parse(airs));
      expect(stored()).toHaveLength(7);
      expect(later && isDelayed(later)).toBe(true);
      expect(latestListings(entries).filter((entry) => entry.firstEpisode === 1)).toEqual([]);
      expect(log.mock.calls).toEqual([["AnimeSchedule timetable entries unreadable", 1]]);
    },
  );

  it("AC-10: a missing, null or empty delay date means none", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { run, stored, answers } = refreshing();
    answers["2026-53"] = [undefined, null, ""].map(
      (date, i) => ({ ...w53[0]!, route: `r${i}`, delayedFrom: date, delayedUntil: date }) as Entry,
    );
    await run();
    const none = Date.parse("0001-01-01T00:00:00Z");
    const added = stored().filter((row) => row.week === "2026-53");
    expect(added).toHaveLength(3);
    for (const row of added) {
      expect(row).toMatchObject({ delayed_from: none, delayed_until: none });
    }
    expect(log).not.toHaveBeenCalled();
  });

  const config = () => {
    const url = new URL("../wrangler.jsonc", import.meta.url);
    return ts.parseConfigFileTextToJson(url.pathname, readFileSync(url, "utf8")).config as object;
  };

  it("AC-10: the cron runs every minute", () => {
    expect(config()).toMatchObject({ triggers: { crons: ["* * * * *"] } });
  });

  it("the Worker has its workers.dev address and no preview addresses", () => {
    expect(config()).toMatchObject({ workers_dev: true, preview_urls: false });
  });

  it.each([
    ["12:14", false, 0],
    ["12:15", false, 3],
    ["12:15", true, 3],
    ["12:07", true, 3],
  ])("AC-10: at %s, with an episode due: %s, it fetches %i weeks", async (time, due, count) => {
    const { run, answers, asked, send, env, register, follow } = refreshing();
    answers["2026-53"] = [{ ...w53[0]!, episodeDate: "2027-01-01T12:01:00Z" }];
    await run();
    const show = env.DB.prepare("INSERT INTO shows VALUES ('xingmen', 'Xing Men', NULL, '[]')");
    await show.run();
    if (due) await follow(await register("ExponentPushToken[one]"), "xingmen");
    asked();
    await run(`2027-01-01T${time}:00Z`);
    const pushed = send.mock.calls.filter(([url]) => url.includes("exp.host"));
    expect(pushed).toHaveLength(due ? 1 : 0);
    expect(asked()).toHaveLength(count);
  });

  const early = { ...w53[0]!, episodeDate: "2026-12-31T02:00:00Z" };
  const late = { ...early, episodeDate: "2026-12-31T03:00:00Z" };
  const delayed = (entry: Entry) => ({ ...entry, airingStatus: "delayed-air" });
  const raw = { ...early, episodeDate: "2026-12-31T04:00:00Z", airType: "raw" };
  it.each([
    ["the later one", [early, late], late],
    ["the later one when it is delayed", [early, delayed(late)], delayed(late)],
    ["the later sub one when a raw one is later still", [early, late, raw], late],
    ["the delayed one of two at the same time", [early, delayed(early)], delayed(early)],
  ])("AC-10: of two listings in one week it stores %s", async (_name, listed, counting) => {
    for (const order of [listed, listed.toReversed()]) {
      const { run, stored, answers } = refreshing();
      Object.assign(answers, { "2026-52": [], "2026-53": order, "2027-1": [] });
      await run();
      same(stored(), expected({ "2026-53": [counting] }));
    }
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
