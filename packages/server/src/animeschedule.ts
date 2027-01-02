import type { Send } from "./push.js";

export type Show = { id: string; title: string; image: string | null; services: string[] };

/** One line of the subtitled timetable. Times are in milliseconds. */
export type TimetableEntry = {
  showId: string;
  firstEpisode: number;
  lastEpisode: number;
  airsAt: number;
  airType: string;
  status: string;
  delayedFrom: number;
  delayedUntil: number;
};

const SEARCH_URL = "https://animeschedule.net/api/v3/anime";
const TIMETABLE_URL = "https://animeschedule.net/api/v3/timetables/sub";
// What AnimeSchedule sends for a date that isn't set.
const NO_DATE = Date.parse("0001-01-01T00:00:00Z");
// The last date there is. Stands in for a delay date that can't be read.
const FAR_FUTURE = 8.64e15;
const IMAGE_URL = "https://img.animeschedule.net/production/assets/public/img/";

// The response is not ours: a wrong type reads as missing.
const text = (value: unknown) => (typeof value === "string" ? value : "");
const object = (value: unknown) =>
  (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;

/** The entry as a show, or nothing when it has no `route` or title. */
function toShow(entry: unknown): Show[] {
  const { route, title, names, imageVersionRoute, websites } = object(entry);
  const id = text(route);
  const name = text(object(names).english) || text(title);
  if (!id || !name) return [];
  const { streams } = object(websites);
  const services = (Array.isArray(streams) ? streams : [])
    .map((stream) => text(object(stream).name) || text(object(stream).platform))
    .filter(Boolean);
  const path = text(imageVersionRoute);
  const image = path ? IMAGE_URL + path : null;
  return [{ id, title: name, image, services: [...new Set(services)] }];
}

/** A delay date, `NO_DATE` when there is none, or NaN when it can't be read. */
const delayDate = (value: unknown) =>
  value === undefined || value === null || value === "" ? NO_DATE : Date.parse(text(value));

/**
 * The entry, or nothing when it has no `route`, episode number or readable date. One with an
 * unreadable delay date counts as delayed: dropping it could let an earlier listing alert.
 */
function toTimetableEntry(entry: unknown): TimetableEntry[] {
  const raw = object(entry);
  const showId = text(raw.route);
  const lastEpisode = raw.episodeNumber;
  const airsAt = Date.parse(text(raw.episodeDate));
  const delayedFrom = delayDate(raw.delayedFrom);
  const delayedUntil = delayDate(raw.delayedUntil);
  const unreadable = Number.isNaN(delayedFrom) || Number.isNaN(delayedUntil);
  if (!showId || typeof lastEpisode !== "number" || Number.isNaN(airsAt)) return [];
  // Only an entry that covers several episodes names its first one.
  const first = raw.subtractedEpisodeNumber;
  return [
    {
      showId,
      firstEpisode: typeof first === "number" ? first : lastEpisode,
      lastEpisode,
      airsAt,
      airType: text(raw.airType),
      status: text(raw.airingStatus),
      delayedFrom: unreadable ? NO_DATE : delayedFrom,
      delayedUntil: unreadable ? FAR_FUTURE : delayedUntil,
    },
  ];
}

/**
 * One call. `body` is the JSON of a 2xx answer, else undefined. Never log the token or
 * AnimeSchedule's text.
 */
async function request(send: Send, token: string, url: string) {
  let status: number | undefined;
  let body: unknown;
  try {
    const response = await send(url, {
      headers: { Authorization: `Bearer ${token}` },
      // A redirect could take the token to another host.
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    status = response.status;
    if (response.ok) body = await response.json();
  } catch {
    // The caller logs, without the error: its message could hold the token.
  }
  return { status, body };
}

/** One search call. Null on any failure. */
export async function searchAnime(
  send: Send,
  token: string,
  query: string,
): Promise<Show[] | null> {
  const url = `${SEARCH_URL}?q=${encodeURIComponent(query)}`;
  const { status, body } = await request(send, token, url);
  // Its answer to a search that matches nothing.
  if (status === 404) return [];
  const { anime } = object(body);
  if (Array.isArray(anime)) return anime.flatMap(toShow);
  console.error("AnimeSchedule search failed", status);
  return null;
}

/** One week of the subtitled timetable, in UTC. Null on any failure. */
export async function fetchTimetable(
  send: Send,
  token: string,
  { year, week }: { year: number; week: number },
): Promise<TimetableEntry[] | null> {
  const url = `${TIMETABLE_URL}?year=${year}&week=${week}&tz=UTC`;
  const { status, body } = await request(send, token, url);
  if (Array.isArray(body)) {
    const entries = body.flatMap(toTimetableEntry);
    const readable = entries.filter(({ delayedUntil }) => delayedUntil !== FAR_FUTURE).length;
    // Entries but none readable means the format changed: keep the stored week.
    if (readable > 0 || body.length === 0) {
      const unreadable = body.length - readable;
      if (unreadable > 0) console.error("AnimeSchedule timetable entries unreadable", unreadable);
      return entries;
    }
  }
  console.error("AnimeSchedule timetable failed", status);
  return null;
}
