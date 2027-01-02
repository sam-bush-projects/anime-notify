import type { D1Database } from "@cloudflare/workers-types";
import { runMinute } from "./alert-job.js";
import { isPushToken } from "./device-key.js";
import { type Device, findDevice, register, replacePushToken } from "./devices.js";
import { follow, listFollows, unfollow } from "./follows.js";
import { isOverLimit, type Limiters } from "./limits.js";
import { type Send, sendPush } from "./push.js";
import { normalizeQuery, searchShows } from "./shows.js";

export type Env = {
  DB: D1Database;
  ANIMESCHEDULE_TOKEN: string;
  /** Our Expo project, `@<account>/<slug>`. Without it no push token is set aside. */
  EXPO_EXPERIENCE?: string;
} & Limiters;

/** Every route that needs a device key. The router checks it before the handler runs. */
export const KEYED_ROUTES = [
  { method: "POST", path: "/test-push" },
  { method: "PUT", path: "/devices/me" },
  { method: "GET", path: "/shows" },
  { method: "GET", path: "/follows" },
  { method: "PUT", path: "/follows/:show" },
  { method: "DELETE", path: "/follows/:show" },
] as const;

type Context = { request: Request; env: Env; send: Send };
// Per entry: one template over the union would pair every method with every path.
type RouteName<R> = R extends { method: string; path: string }
  ? `${R["method"]} ${R["path"]}`
  : never;
type KeyedRoute = RouteName<(typeof KEYED_ROUTES)[number]>;

const openRoutes: Record<string, (context: Context) => Response | Promise<Response>> = {
  "GET /health": () => Response.json({ ok: true }),
  "POST /devices": postDevices,
};

const keyedRoutes: Record<KeyedRoute, (context: Context, device: Device) => Promise<Response>> = {
  "POST /test-push": postTestPush,
  "PUT /devices/me": putDevice,
  "GET /shows": getShows,
  "GET /follows": getFollows,
  "PUT /follows/:show": putFollow,
  "DELETE /follows/:show": deleteFollow,
};

const empty = (status: number) => new Response(null, { status });

const MAX_BODY_BYTES = 1024;

/** The body as text, or null when it is over the cap. Stops reading at the cap. */
async function readBody(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    bytes += chunk.value.byteLength;
    if (bytes > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
  return text + decoder.decode();
}

/** The body's `pushToken`: null when it has none, undefined when the body is refused. */
async function readPushToken(request: Request): Promise<string | null | undefined> {
  let body: unknown;
  try {
    const text = await readBody(request);
    if (text === null) return undefined;
    body = JSON.parse(text || "{}");
  } catch {
    return undefined;
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return undefined;
  const pushToken = (body as { pushToken?: unknown }).pushToken ?? null;
  return pushToken === null || isPushToken(pushToken) ? pushToken : undefined;
}

async function postDevices({ request, env }: Context): Promise<Response> {
  const pushToken = await readPushToken(request);
  if (pushToken === undefined) return empty(400);
  return Response.json({ deviceKey: await register(env.DB, pushToken) }, { status: 201 });
}

async function putDevice({ request, env }: Context, device: Device): Promise<Response> {
  const pushToken = await readPushToken(request);
  if (!pushToken) return empty(400);
  await replacePushToken(env.DB, device.keyHash, pushToken);
  return empty(204);
}

async function postTestPush({ send }: Context, device: Device): Promise<Response> {
  if (device.pushToken === null) return empty(409);
  const message = { to: device.pushToken, title: "anime-notify", body: "Test push: alerts work." };
  return empty((await sendPush(send, [message])).outcome === "ok" ? 202 : 502);
}

async function getShows({ request, env, send }: Context): Promise<Response> {
  const query = normalizeQuery(new URL(request.url).searchParams.get("q") ?? "");
  if (query === null) return empty(400);
  const shows = await searchShows(env.DB, send, env.ANIMESCHEDULE_TOKEN, query);
  return shows ? Response.json({ shows }) : empty(503);
}

/** The id in `/follows/:show`. One that doesn't decode stays as it is, so it is an unknown show. */
function showId(request: Request): string {
  const path = new URL(request.url).pathname;
  const segment = path.slice(path.lastIndexOf("/") + 1);
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

async function getFollows({ env }: Context, device: Device): Promise<Response> {
  return Response.json({ follows: await listFollows(env.DB, device.keyHash, Date.now()) });
}

async function putFollow({ request, env }: Context, device: Device): Promise<Response> {
  return empty((await follow(env.DB, device.keyHash, showId(request))) ? 204 : 404);
}

async function deleteFollow({ request, env }: Context, device: Device): Promise<Response> {
  await unfollow(env.DB, device.keyHash, showId(request));
  return empty(204);
}

export async function handle(request: Request, env: Env, send: Send): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/^\/follows\/[^/]+$/, "/follows/:show");
  const route = `${request.method} ${path}`;
  // Before the key check and the database, so a refused request costs neither.
  if (await isOverLimit(env, route, request)) return empty(429);
  const context = { request, env, send };
  if (KEYED_ROUTES.some(({ method, path }) => route === `${method} ${path}`)) {
    const key = /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
    const device = key ? await findDevice(env.DB, key) : null;
    return device ? keyedRoutes[route as KeyedRoute](context, device) : empty(401);
  }
  return Object.hasOwn(openRoutes, route) ? openRoutes[route]!(context) : empty(404);
}

const send: Send = (url, init) => fetch(url, init);

export default {
  fetch: (request: Request, env: Env) => handle(request, env, send),
  // The cron trigger in wrangler.jsonc.
  scheduled: ({ scheduledTime }: { scheduledTime: number }, env: Env) =>
    runMinute(env.DB, send, env.ANIMESCHEDULE_TOKEN, scheduledTime, env.EXPO_EXPERIENCE),
};
