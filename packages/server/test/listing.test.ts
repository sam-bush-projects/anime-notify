import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fetchTimetable, type TimetableEntry } from "../src/animeschedule.js";
import { isDelayed, latestListings } from "../src/listing.js";

/** Saved weeks, read as the refresh reads them. */
async function saved(...weeks: string[]): Promise<TimetableEntry[]> {
  const entries = await Promise.all(
    weeks.map(async (name) => {
      const url = new URL(`./fixtures/animeschedule/timetable-${name}.json`, import.meta.url);
      const send = async () => new Response(readFileSync(url, "utf8"));
      return (await fetchTimetable(send, "token", { year: 2026, week: 1 }))!;
    }),
  );
  return entries.flat();
}

const times = (entries: TimetableEntry[], showId: string, episode: number) =>
  latestListings(entries)
    .filter((entry) => entry.showId === showId && entry.firstEpisode === episode)
    .map((entry) => new Date(entry.airsAt).toISOString());

describe("first-version", () => {
  it.each([
    ["keroro-gunsou-2026", 13, ["2026-52", "2026-53", "2027-1"], ["2027-01-09T01:00:00.000Z"]],
    ["keroro-gunsou-2026", 13, ["2026-52", "2026-53"], []],
    ["zombie-sagashitemasu", 6, ["2026-45", "2026-46"], ["2026-11-14T15:00:00.000Z"]],
  ])("AC-28: %s episode %i over %j is listed at %j", async (show, episode, weeks, expected) => {
    const entries = await saved(...weeks);
    expect(times(entries, show, episode)).toEqual(expected);
    expect(times(entries.toReversed(), show, episode)).toEqual(expected);
  });

  it("AC-28: lets ordinary episodes, ranges and shows past their delay through", async () => {
    const entries = await saved("2026-52", "2026-53", "2027-1");
    // Every episode but Keroro's delayed one is listed once and is not delayed.
    const others = entries.filter(({ showId }) => showId !== "keroro-gunsou-2026");
    expect(latestListings(others)).toHaveLength(others.length);
    expect(latestListings(others)).toEqual(expect.arrayContaining(others));
    expect(times(entries, "xingmen", 1)).toHaveLength(1);
    expect(times(entries, "xingmen", 3)).toHaveLength(1);
    expect(times(entries, "zombie-sagashitemasu", 12)).toHaveLength(1);
  });

  const entry: TimetableEntry = {
    showId: "a",
    firstEpisode: 1,
    lastEpisode: 1,
    airsAt: 2000,
    airType: "sub",
    status: "aired",
    delayedFrom: 2000,
    delayedUntil: 3000,
  };

  it.each([
    ["before delayedFrom", false, { airsAt: 1999 }],
    ["on delayedFrom", true, { airsAt: 2000 }],
    ["on delayedUntil", false, { airsAt: 3000 }],
    ["marked delayed-air", true, { airsAt: 3000, status: "delayed-air" }],
  ])("AC-28: an entry %s is delayed: %s", (_name, delayed, change) => {
    expect(isDelayed({ ...entry, ...change })).toBe(delayed);
  });

  it("AC-28: a raw entry never counts, even as the later listing", () => {
    const sub = { ...entry, airsAt: 1000 };
    const raw = { ...entry, airsAt: 4000, airType: "raw" };
    expect(latestListings([sub, raw])).toEqual([sub]);
    expect(latestListings([raw])).toEqual([]);
  });

  it("AC-28: a delayed later listing is not replaced by an earlier one", () => {
    const earlier = { ...entry, airsAt: 1000 };
    const delayed = { ...entry, airsAt: 4000, status: "delayed-air" };
    expect(latestListings([earlier, delayed])).toEqual([]);
    expect(latestListings([delayed, earlier])).toEqual([]);
  });

  it("AC-28: of two listings at the same time, the delayed one wins", () => {
    const sub = { ...entry, airsAt: 1000 };
    const delayed = { ...sub, status: "delayed-air" };
    expect(latestListings([sub, delayed])).toEqual([]);
    expect(latestListings([delayed, sub])).toEqual([]);
  });
});
