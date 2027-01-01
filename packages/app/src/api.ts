export type Show = { id: string; title: string; image: string | null; services: string[] };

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
    headers: { Authorization: `Bearer ${deviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ pushToken }),
  };
  return request(endpoint(baseUrl, "/devices/me"), init, 204, async () => {}, fetcher);
}

export function sendTestPush(
  baseUrl: string,
  deviceKey: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const init = { method: "POST", headers: { Authorization: `Bearer ${deviceKey}` } };
  return request(endpoint(baseUrl, "/test-push"), init, 202, async () => {}, fetcher);
}

export function searchShows(
  baseUrl: string,
  deviceKey: string,
  query: string,
  fetcher: typeof fetch = fetch,
): Promise<Show[]> {
  const init = { headers: { Authorization: `Bearer ${deviceKey}` } };
  const read = async (response: Response) => {
    const { shows } = (await response.json()) as { shows?: unknown };
    if (!Array.isArray(shows)) throw new ApiError();
    return shows as Show[];
  };
  const url = endpoint(baseUrl, `/shows?q=${encodeURIComponent(query)}`);
  return request(url, init, 200, read, fetcher);
}
