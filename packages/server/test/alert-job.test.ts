import { inspect } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { accepted, job, listing, LOGS, spyOnLogs, WEEK } from "./job.js";

describe("first-version", () => {
  spyOnLogs();

  it("AC-14: a moved episode is pushed once, at its new time only", async () => {
    const { weeks, down, follower, run, pushes, store } = job();
    await follower("one", "a");
    await store(listing("a", 5));
    weeks["2026-53"] = [];
    weeks["2027-1"] = [listing("a", WEEK + 5)];
    await run(7);
    expect(pushes()).toEqual([]);
    down.add("all");
    await run(8);
    expect(pushes()).toEqual([]);
    down.clear();
    await run(WEEK + 7);
    expect(pushes()).toMatchObject([{ to: "ExponentPushToken[one]", title: "T a" }]);
  });

  it.each([
    ["marks it delayed-air", "2026-53", { airingStatus: "delayed-air" }, 5, []],
    ["lists it next week while this week fails", "2027-1", {}, WEEK + 5, ["2026-53"]],
  ])(
    "AC-14: nothing is sent when the fresh timetable %s",
    async (_name, week, change, minute, failing) => {
      const { weeks, down, follower, run, pushes, store } = job();
      await follower("one", "a", "b");
      await store(listing("a", 5), listing("b", 5));
      // Show "b" stays due, so the job does push.
      weeks["2026-53"] = [listing("b", 5)];
      weeks[week] = [...(weeks[week] ?? []), listing("a", minute, change)];
      for (const each of failing) down.add(each);
      await run(7);
      expect(pushes().map(({ title }) => title)).toEqual(["T b"]);
    },
  );

  it.each([
    [30, 1],
    [60, 1],
    [61, 0],
    [90, 0],
  ])("AC-15: AnimeSchedule down, timetable %i minutes old: %i push", async (age, count) => {
    const { down, follower, run, pushes, store } = job();
    await follower("one", "a");
    await store(listing("a", age - 1));
    down.add("all");
    await run(age);
    expect(pushes()).toHaveLength(count);
    down.clear();
    await run(age + 1);
    expect(pushes()).toHaveLength(1 - count);
  });

  it.each([
    ["is 90 minutes old and fails alone", 90, false],
    ["has no stored fetch time", 2, true],
  ])("AC-15: a week that %s holds the alert until it is fetched", async (_name, age, unstamp) => {
    const { env, down, follower, run, pushes, store } = job();
    await follower("one", "a");
    await store(listing("a", age - 1));
    if (unstamp) await env.DB.prepare("DELETE FROM timetable_weeks WHERE week = '2026-52'").run();
    down.add("2026-52");
    await run(age);
    expect(pushes()).toEqual([]);
    down.clear();
    await run(age + 1);
    expect(pushes()).toHaveLength(1);
  });

  it.each([
    [{ subtractedEpisodeNumber: 1, episodeNumber: 4 }, "Episodes 1–4 are due now with subtitles"],
    [{ episodeNumber: 5 }, "Episode 5 is due now with subtitles"],
  ])("AC-16: %j is pushed with the title and body", async (episodes, body) => {
    const { follower, run, pushes, store } = job();
    await follower("one", "a");
    await store(listing("a", 1, episodes));
    await run(1);
    expect(pushes()).toMatchObject([{ to: "ExponentPushToken[one]", title: "T a", body }]);
    expect(vi.mocked(console.log).mock.calls).toEqual([["alert sent", 1]]);
  });

  it.each([
    ["in turn", false],
    ["at once", true],
  ])("AC-17: two runs %s send each follower one push", async (_name, atOnce) => {
    const { follower, run, pushes, store } = job();
    await follower("one", "a");
    await follower("two", "a");
    await store(listing("a", 1));
    if (atOnce) await Promise.all([run(1), run(1)]);
    else {
      await run(1);
      await run(2);
    }
    const tokens = pushes().map(({ to }) => to);
    expect(tokens.sort()).toEqual(["ExponentPushToken[one]", "ExponentPushToken[two]"]);
  });

  const secret = "ExponentPushToken[one] hash-one";
  const errors = (status: number) => () => Response.json({ errors: [secret] }, { status });
  const fails = (error: Error) => () => {
    throw error;
  };
  it.each([
    ["answers 400", 1, errors(400)],
    ["answers 429", 1, () => new Response(secret, { status: 429 })],
    ["answers 500 with errors", 1, errors(500)],
    ["throws", 0, fails(new Error(secret))],
    ["times out", 0, fails(new DOMException(secret, "TimeoutError"))],
    ["answers 500 without errors", 0, () => new Response(secret, { status: 500 })],
    ["answers invalid JSON", 0, () => new Response(secret)],
    ["gives an error ticket", 0, () => Response.json({ data: [{ status: "error", secret }] })],
  ])("AC-17: after Expo %s, the next run sends %i", async (_name, again, reply) => {
    const { expo, follower, run, pushes, rows, store } = job();
    await follower("one", "a");
    await store(listing("a", 1));
    let recorded = 0;
    expo.reply = () => {
      recorded = rows("alerts").length;
      return reply();
    };
    await run(1);
    expect(pushes()).toHaveLength(1);
    expect(recorded).toBe(1);
    expo.reply = accepted;
    await run(2);
    expect(pushes()).toHaveLength(again);
    const logged = inspect(
      LOGS.flatMap((level) => vi.mocked(console[level]).mock.calls),
      { depth: 9 },
    );
    expect(logged).not.toMatch(/ExponentPushToken|hash-one/);
  });

  it("AC-17: 101 followers get one push each, at most 100 in a request", async () => {
    const { follower, run, requests, store } = job();
    for (let i = 0; i < 101; i++) await follower(String(i), "a");
    await store(listing("a", 1));
    for (const minute of [1, 2, 3]) await run(minute);
    const sent = requests();
    expect(Math.max(...sent.map(({ length }) => length))).toBe(100);
    expect(sent.flat()).toHaveLength(101);
    expect(new Set(sent.flat().map(({ to }) => to)).size).toBe(101);
  });
});
