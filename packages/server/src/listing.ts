import type { TimetableEntry } from "./animeschedule.js";

/** Marked `delayed-air`, or dated inside its delay dates. */
export const isDelayed = ({ status, airsAt, delayedFrom, delayedUntil }: TimetableEntry) =>
  status === "delayed-air" || (airsAt >= delayedFrom && airsAt < delayedUntil);

/**
 * One listing of each episode, which is known by its show and first number: a subtitled one before
 * any other, then the latest. At the same time, a delayed listing is the latest.
 */
export function countingListings(entries: TimetableEntry[]): TimetableEntry[] {
  const counting = new Map<string, TimetableEntry>();
  for (const entry of entries) {
    const episode = JSON.stringify([entry.showId, entry.firstEpisode]);
    const other = counting.get(episode);
    const sub = entry.airType === "sub";
    const wins =
      !other ||
      (sub !== (other.airType === "sub")
        ? sub
        : entry.airsAt > other.airsAt ||
          // An early alert can't be taken back.
          (entry.airsAt === other.airsAt && isDelayed(entry)));
    if (wins) counting.set(episode, entry);
  }
  return [...counting.values()];
}

/** The subtitled listings that count: each episode's counting one, unless it is delayed. */
export const latestListings = (entries: TimetableEntry[]): TimetableEntry[] =>
  // Delayed ones go last, so that an earlier listing can't stand in for a delayed later one.
  countingListings(entries).filter((entry) => entry.airType === "sub" && !isDelayed(entry));

/** The earliest listing after `now`, of one show's entries. */
export const nextListing = (entries: TimetableEntry[], now: number): TimetableEntry | undefined =>
  latestListings(entries)
    .filter(({ airsAt }) => airsAt > now)
    .sort((a, b) => a.airsAt - b.airsAt)[0];
