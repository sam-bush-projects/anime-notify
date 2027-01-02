import type { TimetableEntry } from "./animeschedule.js";

/** Marked `delayed-air`, or dated inside its delay dates. */
export const isDelayed = ({ status, airsAt, delayedFrom, delayedUntil }: TimetableEntry) =>
  status === "delayed-air" || (airsAt >= delayedFrom && airsAt < delayedUntil);

/**
 * The subtitled listings that count: the latest one of each episode, unless it is delayed. An
 * episode is known by its show and first number. At the same time, a delayed listing is the latest.
 */
export function latestListings(entries: TimetableEntry[]): TimetableEntry[] {
  const latest = new Map<string, TimetableEntry>();
  for (const entry of entries) {
    if (entry.airType !== "sub") continue;
    const episode = JSON.stringify([entry.showId, entry.firstEpisode]);
    const other = latest.get(episode);
    const later =
      !other ||
      entry.airsAt > other.airsAt ||
      // An early alert can't be taken back.
      (entry.airsAt === other.airsAt && isDelayed(entry));
    if (later) latest.set(episode, entry);
  }
  // Delayed ones go last, so that an earlier listing can't stand in for a delayed later one.
  return [...latest.values()].filter((entry) => !isDelayed(entry));
}

/** The earliest listing after `now`, of one show's entries. */
export const nextListing = (entries: TimetableEntry[], now: number): TimetableEntry | undefined =>
  latestListings(entries)
    .filter(({ airsAt }) => airsAt > now)
    .sort((a, b) => a.airsAt - b.airsAt)[0];
