import { describe, expect, it } from "vitest";
import { dueAlerts } from "../src/alert-rule.js";
import { hashKey } from "../src/device-key.js";
import { setup } from "./helpers.js";

const NOW = Date.parse("2027-01-02T12:00:00Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TOKEN = "ExponentPushToken[one]";

/** A database to seed. By default an entry is episode 1, subtitled and listed a minute ago. */
function seeding() {
  const context = setup();
  const insert = (sql: string, ...values: (string | number)[]) =>
    context.env.DB.prepare(sql)
      .bind(...values)
      .run();
  const entry = async (showId: string, change = {}) => {
    const listed = { week: "2026-53", first: 1, last: 1, airsAt: NOW - MINUTE };
    const e = { ...listed, airType: "sub", status: "aired", ...change };
    await insert("INSERT OR IGNORE INTO shows VALUES (?, ?, NULL, '[]')", showId, `T ${showId}`);
    await insert(
      "INSERT INTO timetable VALUES (?, ?, ?, ?, ?, ?, ?, -1, -1)",
      ...[e.week, showId, e.first, e.last, e.airsAt, e.airType, e.status],
    );
  };
  /** A registered phone that follows these shows. Returns its key hash. */
  const device = async (pushToken: string | undefined, ...shows: string[]) => {
    const key = await context.register(pushToken);
    for (const showId of shows) await context.follow(key, showId);
    return hashKey(key);
  };
  const alerted = (keyHash: string, showId: string, episode = 1) =>
    insert("INSERT INTO alerts VALUES (?, ?, ?)", keyHash, showId, episode);
  const due = () => dueAlerts(context.env.DB, NOW);
  return { entry, device, alerted, due };
}

describe("first-version", () => {
  it("AC-13: of the nine cases only the due episode gives an alert", async () => {
    const { entry, device, alerted, due } = seeding();
    await entry("due", { first: 3, last: 4 });
    await entry("soon", { airsAt: NOW + MINUTE });
    await entry("old", { airsAt: NOW - 3 * HOUR });
    await entry("delayed", { status: "delayed-air" });
    await entry("raw", { airType: "raw" });
    await entry("alerted");
    await entry("moved");
    await entry("moved", { week: "2027-1", airsAt: NOW + 7 * 24 * HOUR });
    await entry("no-token");
    await entry("unfollowed");
    const followed = ["due", "soon", "old", "delayed", "raw", "alerted", "moved"];
    const keyHash = await device(TOKEN, ...followed);
    await device(undefined, "no-token");
    await alerted(keyHash, "alerted");
    expect(await due()).toEqual([
      { keyHash, pushToken: TOKEN, showId: "due", title: "T due", firstEpisode: 3, lastEpisode: 4 },
    ]);
  });

  it.each([
    ["exactly now", 0, 1],
    ["1 ms from now", 1, 0],
    ["exactly 2 hours ago", -2 * HOUR, 1],
    ["2 hours and 1 ms ago", -2 * HOUR - 1, 0],
  ])("AC-13: an episode listed %s", async (_name, offset, count) => {
    const { entry, device, due } = seeding();
    await entry("a", { airsAt: NOW + offset });
    await device(TOKEN, "a");
    expect(await due()).toHaveLength(count);
  });

  it("AC-13: alerts each follower who has not had this episode", async () => {
    const { entry, device, alerted, due } = seeding();
    await entry("a");
    const first = await device(TOKEN, "a");
    const second = await device("ExponentPushToken[two]", "a");
    expect((await due()).map(({ keyHash }) => keyHash).sort()).toEqual([first, second].sort());
    await alerted(first, "a");
    expect(await due()).toMatchObject([{ keyHash: second }]);
  });

  it("AC-13: an alert for episode 4 does not block episode 5", async () => {
    const { entry, device, alerted, due } = seeding();
    await entry("a", { first: 5, last: 5 });
    await alerted(await device(TOKEN, "a"), "a", 4);
    expect(await due()).toMatchObject([{ firstEpisode: 5 }]);
  });
});
