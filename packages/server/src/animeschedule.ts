import type { Send } from "./push.js";

export type Show = { id: string; title: string; image: string | null; services: string[] };

const SEARCH_URL = "https://animeschedule.net/api/v3/anime";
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

/** One search call. Null on any failure. Never log the token or AnimeSchedule's text. */
export async function searchAnime(
  send: Send,
  token: string,
  query: string,
): Promise<Show[] | null> {
  let status: number | undefined;
  try {
    const response = await send(`${SEARCH_URL}?q=${encodeURIComponent(query)}`, {
      headers: { Authorization: `Bearer ${token}` },
      // A redirect could take the token to another host.
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    status = response.status;
    // Its answer to a search that matches nothing.
    if (status === 404) return [];
    if (response.ok) {
      const { anime } = object(await response.json());
      if (Array.isArray(anime)) return anime.flatMap(toShow);
    }
  } catch {
    // Logged below, without the error: its message could hold the token.
  }
  console.error("AnimeSchedule search failed", status);
  return null;
}
