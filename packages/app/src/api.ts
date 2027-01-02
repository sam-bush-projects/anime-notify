export type Show = { id: string; title: string; image: string | null; services: string[] };
/** `airsAt` is an ISO time in UTC. */
export type NextEpisode = { firstEpisode: number; lastEpisode: number; airsAt: string };
/** `nextEpisode` is missing until the server has said, null when no date is listed. */
export type Follow = Pick<Show, "id" | "title" | "image"> & { nextEpisode?: NextEpisode | null };

/** A failed server call. `status` is missing when no usable answer came. */
export class ApiError extends Error {
  readonly status: number | undefined;

  constructor(status?: number) {
    super(`Server call failed${status === undefined ? "" : ` with status ${status}`}`);
    this.status = status;
  }
}

const TIMEOUT_MS = 15_000;

/** One request. Resolves with what `read` takes from a response of the expected status. */
async function request<T>(
  url: string,
  init: RequestInit,
  expected: number,
  read: (response: Response) => Promise<T>,
  fetcher: typeof fetch,
): Promise<T> {
  // Hermes may lack AbortSignal.timeout.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetcher(url, { ...init, signal: controller.signal });
    if (response.status !== expected) throw new ApiError(response.status);
    return await read(response);
  } catch (error) {
    throw error instanceof ApiError ? error : new ApiError();
  } finally {
    clearTimeout(timer);
  }
}

const endpoint = (baseUrl: string, path: string) => `${baseUrl.replace(/\/+$/, "")}${path}`;
const bearer = (deviceKey: string) => ({ Authorization: `Bearer ${deviceKey}` });

export function registerDevice(
  baseUrl: string,
  pushToken: string | null,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pushToken }),
  };
  const read = async (response: Response) => {
    const { deviceKey } = (await response.json()) as { deviceKey?: unknown };
    if (typeof deviceKey !== "string") throw new ApiError();
    return deviceKey;
  };
  return request(endpoint(baseUrl, "/devices"), init, 201, read, fetcher);
}

export function updatePushToken(
  baseUrl: string,
  deviceKey: string,
  pushToken: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const init = {
    method: "PUT",
    headers: { ...bearer(deviceKey), "Content-Type": "application/json" },
    body: JSON.stringify({ pushToken }),
  };
  return request(endpoint(baseUrl, "/devices/me"), init, 204, async () => {}, fetcher);
}

export function sendTestPush(
  baseUrl: string,
  deviceKey: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const init = { method: "POST", headers: bearer(deviceKey) };
  return request(endpoint(baseUrl, "/test-push"), init, 202, async () => {}, fetcher);
}

/** A GET with the device key, for the array in the answer's `field`. */
function getList<T>(
  url: string,
  deviceKey: string,
  field: string,
  fetcher: typeof fetch,
): Promise<T[]> {
  const read = async (response: Response) => {
    const list = ((await response.json()) as Record<string, unknown>)[field];
    if (!Array.isArray(list)) throw new ApiError();
    return list as T[];
  };
  return request(url, { headers: bearer(deviceKey) }, 200, read, fetcher);
}

export function searchShows(
  baseUrl: string,
  deviceKey: string,
  query: string,
  fetcher: typeof fetch = fetch,
): Promise<Show[]> {
  const url = endpoint(baseUrl, `/shows?q=${encodeURIComponent(query)}`);
  return getList(url, deviceKey, "shows", fetcher);
}

export function listFollows(
  baseUrl: string,
  deviceKey: string,
  fetcher: typeof fetch = fetch,
): Promise<Follow[]> {
  return getList(endpoint(baseUrl, "/follows"), deviceKey, "follows", fetcher);
}

function changeFollow(
  method: "PUT" | "DELETE",
  baseUrl: string,
  deviceKey: string,
  showId: string,
  fetcher: typeof fetch,
): Promise<void> {
  const init = { method, headers: bearer(deviceKey) };
  const url = endpoint(baseUrl, `/follows/${encodeURIComponent(showId)}`);
  return request(url, init, 204, async () => {}, fetcher);
}

export function followShow(
  baseUrl: string,
  deviceKey: string,
  showId: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  return changeFollow("PUT", baseUrl, deviceKey, showId, fetcher);
}

export function unfollowShow(
  baseUrl: string,
  deviceKey: string,
  showId: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  return changeFollow("DELETE", baseUrl, deviceKey, showId, fetcher);
}
