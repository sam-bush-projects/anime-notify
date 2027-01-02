import { afterEach, describe, expect, it, vi } from "vitest";
import { KEYED_ROUTES } from "../src/index.js";
import { refreshSchedule } from "../src/schedule.js";
import { ANIME_TOKEN, setup } from "./helpers.js";

const anime = [
  { route: "a", title: "Zeta" },
  { route: "b", title: "Alpha", imageVersionRoute: "b.jpg" },
  { route: "re:zero", title: "Mid" },
];
const image = "https://img.animeschedule.net/production/assets/public/img/b.jpg";
const zeta = { id: "a", title: "Zeta", image: null, nextEpisode: null };
const alpha = { id: "b", title: "Alpha", image, nextEpisode: null };

const NOW = "2027-01-01T12:00:00Z";

/** One timetable line, some days from now. */
const airs = (route: string, episodeNumber: number, days: number, airingStatus = "unaired") => ({
  route,
  episodeNumber,
  episodeDate: new Date(Date.parse(NOW) + days * 86_400_000).toISOString(),
  airType: "sub",
  airingStatus,
});

/** Shows stored by one search, after which AnimeSchedule is down. */
async function following() {
  let down = false;
  let timetable: object[] = [];
  const context = setup((url) => {
    // The whole timetable is in this week; last week and next week are empty.
    if (url.includes("/timetables/")) {
      return Response.json(url.includes("week=53&") ? timetable : []);
    }
    if (down) throw new Error("down");
    return Response.json({ anime });
  });
  const device = async () => {
    const auth = `Bearer ${await context.register()}`;
    const change = async (method: "PUT" | "DELETE", id: string) =>
      (await context.call(method, `/follows/${id}`, { auth })).status;
    const list = async () => {
      const response = await context.call("GET", "/follows", { auth });
      expect(response.status).toBe(200);
      return response.json();
    };
    return { auth, change, list };
  };
  const first = await device();
  expect((await context.call("GET", "/shows?q=test", { auth: first.auth })).status).toBe(200);
  down = true;
  const refresh = async (entries: object[]) => {
    timetable = entries;
    await refreshSchedule(context.env.DB, context.send, ANIME_TOKEN, Date.now());
  };
  return { ...context, first, device, refresh };
}

describe("first-version", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("AC-9: follows and unfollows twice, and leaves another device's list alone", async () => {
    const { first, device } = await following();
    const other = await device();
    expect([await other.change("PUT", "a"), await other.change("PUT", "b")]).toEqual([204, 204]);
    expect([await first.change("PUT", "a"), await first.change("PUT", "a")]).toEqual([204, 204]);
    expect(await first.list()).toEqual({ follows: [zeta] });
    expect(await first.change("DELETE", "a")).toBe(204);
    expect(await first.change("DELETE", "a")).toBe(204);
    expect(await first.list()).toEqual({ follows: [] });
    expect(await other.list()).toEqual({ follows: [alpha, zeta] });
  });

  it("AC-9: the three follow routes need a device key", () => {
    expect(KEYED_ROUTES).toEqual(
      expect.arrayContaining([
        { method: "GET", path: "/follows" },
        { method: "PUT", path: "/follows/:show" },
        { method: "DELETE", path: "/follows/:show" },
      ]),
    );
  });

  it("AC-24: follows and lists stored shows while AnimeSchedule is down", async () => {
    const { first, send } = await following();
    for (const id of ["a", "b", "re%3Azero"]) expect(await first.change("PUT", id)).toBe(204);
    const mid = { id: "re:zero", title: "Mid", image: null, nextEpisode: null };
    expect(await first.list()).toEqual({ follows: [alpha, mid, zeta] });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("AC-24: an unknown show gives 404 and stores nothing", async () => {
    const { first, follows } = await following();
    expect(await first.change("PUT", "a")).toBe(204);
    expect(await first.change("PUT", "unknown")).toBe(404);
    expect(await first.change("PUT", "%zz")).toBe(404);
    expect(follows()).toEqual(["a"]);
  });

  it.each([
    ["the earliest future listing", [airs("a", 1, -7), airs("a", 3, 8), airs("a", 2, 1)], 2, 1],
    ["past a delayed one", [airs("a", 2, 1, "delayed-air"), airs("a", 3, 8)], 3, 8],
    ["nothing for past listings", [airs("a", 1, -1)], null, 0],
    ["nothing for delayed listings", [airs("a", 2, 1, "delayed-air")], null, 0],
    ["nothing without listings", [], null, 0],
    ["nothing from another show", [airs("b", 1, 1)], null, 0],
  ])("AC-11: nextEpisode is %s", async (_name, entries, episode, days) => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
    const { first, refresh } = await following();
    await refresh(entries);
    expect(await first.change("PUT", "a")).toBe(204);
    const airsAt = new Date(Date.parse(NOW) + days * 86_400_000).toISOString();
    const nextEpisode = episode && { firstEpisode: episode, lastEpisode: episode, airsAt };
    expect(await first.list()).toEqual({ follows: [{ ...zeta, nextEpisode }] });
  });
});
