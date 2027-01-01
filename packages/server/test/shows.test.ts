import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KEYED_ROUTES } from "../src/index.js";
import { setup } from "./helpers.js";

const saved = readFileSync(
  new URL("./fixtures/animeschedule/search-frieren.json", import.meta.url),
  "utf8",
);
const IMAGES = "https://img.animeschedule.net/production/assets/public/img/";
const found = () => new Response(saved);
const list = (anime: unknown[]) => () => Response.json({ page: 1, anime });

async function searching(reply: () => Response = found) {
  const context = setup(reply);
  const auth = `Bearer ${await context.register()}`;
  const get = (query: string, ip = "192.0.2.1") =>
    context.call("GET", `/shows?q=${encodeURIComponent(query)}`, { auth, ip });
  /** `count` different searches, spread over three addresses so none is over its own limit. */
  const spend = async (count: number) => {
    for (let n = 0; n < count; n += 1) await get(`q${n}`, `198.51.100.${n % 3}`);
  };
  /** The `q` of every AnimeSchedule call. */
  const asked = () => context.send.mock.calls.map(([url]) => new URL(url).searchParams.get("q"));
  return { ...context, auth, get, spend, asked };
}

const later = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);

describe("first-version", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("AC-5: gives each show's id, title, image and streaming services", async () => {
    const { get, rows } = await searching();
    const response = await get("frieren");
    expect(response.status).toBe(200);
    const { shows } = (await response.json()) as { shows: unknown[] };
    expect(shows).toHaveLength((JSON.parse(saved) as { anime: unknown[] }).anime.length);
    expect(shows).toContainEqual({
      id: "sousou-no-frieren",
      title: "Frieren: Beyond Journey's End",
      image: expect.stringContaining(IMAGES),
      services: expect.arrayContaining(["Crunchyroll"]),
    });
    expect(rows("shows")).toHaveLength(shows.length);
    expect(KEYED_ROUTES).toContainEqual({ method: "GET", path: "/shows" });
  });

  it("AC-5: uses the main title without an English one, and skips unusable entries", async () => {
    const streams = [{ platform: "netflix", url: "netflix.com/x", name: "Netflix" }];
    const english = { route: "b", title: "Main", names: { english: "English" } };
    const { get } = await searching(
      list([
        { route: "a", title: "Only main" },
        { ...english, imageVersionRoute: "anime/x.jpg", websites: { streams } },
        { title: "No route" },
        { route: "no-title" },
      ]),
    );
    expect(await (await get("main")).json()).toEqual({
      shows: [
        { id: "a", title: "Only main", image: null, services: [] },
        { id: "b", title: "English", image: `${IMAGES}anime/x.jpg`, services: ["Netflix"] },
      ],
    });
  });

  it("AC-5: stores each show, and updates its row when a later search changes it", async () => {
    const netflix = { websites: { streams: [{ name: "Netflix" }] } };
    const other = { route: "b", title: "Other" };
    let anime: unknown[] = [{ route: "a", title: "Old", imageVersionRoute: "old.jpg" }, other];
    const { get, rows } = await searching(() => Response.json({ anime }));
    const stored = () =>
      rows("shows")
        .map((row) => ({ ...row, id: String(row.id), services: JSON.parse(String(row.services)) }))
        .sort((a, b) => a.id.localeCompare(b.id));
    const kept = { id: "b", title: "Other", image: null, services: [] };
    await get("first");
    const old = { id: "a", title: "Old", image: `${IMAGES}old.jpg`, services: [] };
    expect(stored()).toEqual([old, kept]);
    anime = [{ route: "a", title: "New", imageVersionRoute: "new.jpg", ...netflix }];
    await get("second");
    const changed = { id: "a", title: "New", image: `${IMAGES}new.jpg`, services: ["Netflix"] };
    expect(stored()).toEqual([changed, kept]);
  });

  it.each(["", "?q=a", "?q=%20a%20", `?q=${"a".repeat(201)}`])(
    "AC-5: GET /shows%s gives 400 and calls nothing",
    async (search) => {
      const { call, auth, send } = await searching();
      expect((await call("GET", `/shows${search}`, { auth })).status).toBe(400);
      expect(send).not.toHaveBeenCalled();
    },
  );

  it.each(["86", "a".repeat(200)])("AC-5: searches %s", async (query) => {
    const { get, asked } = await searching(list([]));
    expect(await (await get(query)).json()).toEqual({ shows: [] });
    expect(asked()).toEqual([query]);
  });

  it("AC-5: gives an empty list, stored and unlogged, when nothing matches", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const none = "Couldn't find anime with these parameters.";
    const { get, send } = await searching(() => new Response(none, { status: 404 }));
    for (const response of [await get("zzzz"), await get("zzzz")]) {
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ shows: [] });
    }
    expect(send).toHaveBeenCalledTimes(1);
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    ["answers 500", () => new Response(saved, { status: 500 })],
    ["answers without a list", () => Response.json({})],
    [
      "times out",
      () => {
        throw new DOMException("timed out", "TimeoutError");
      },
    ],
  ])("AC-5: gives 503 when AnimeSchedule %s", async (_name, reply) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const { get, send } = await searching(reply);
    expect((await get("frieren")).status).toBe(503);
    expect(send).toHaveBeenCalledTimes(1);
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(send.mock.calls[0]?.[1].signal).toBeInstanceOf(AbortSignal);
  });

  it("AC-5: the 31st search in a minute from one address gives 429 and calls nothing", async () => {
    const { get, send } = await searching();
    for (let n = 0; n < 30; n += 1) expect((await get(`q${n}`)).status).toBe(200);
    expect((await get("one more")).status).toBe(429);
    expect(send).toHaveBeenCalledTimes(30);
  });

  it("AC-27: after 60 calls a new search gives 503, and a stored one still gives 200", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { get, spend, send } = await searching();
    await spend(60);
    later(59);
    expect((await get("new")).status).toBe(503);
    expect((await get("q0")).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(60);
    later(2);
    expect((await get("new")).status).toBe(200);
  });

  it("AC-27: failed calls count too", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { get, spend, send } = await searching(() => new Response(null, { status: 500 }));
    await spend(60);
    expect((await get("new")).status).toBe(503);
    expect(send).toHaveBeenCalledTimes(60);
  });

  it("AC-27: 61 searches at once make 60 calls", async () => {
    const { get, send } = await searching();
    const all = Array.from({ length: 61 }, (_, n) => get(`q${n}`, `198.51.100.${n % 3}`));
    const statuses = (await Promise.all(all)).map((response) => response.status);
    expect(statuses.sort()).toEqual([...Array<number>(60).fill(200), 503]);
    expect(send).toHaveBeenCalledTimes(60);
  });

  it("AC-27: reuses a search for 10 minutes, then fetches it again and drops old ones", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { get, asked, rows } = await searching();
    await get("old one");
    const first = await (await get("  Poke\u0301mon   Frieren ")).json();
    later(9 * 60);
    expect(await (await get("pok\u00e9mon frieren")).json()).toEqual(first);
    expect(asked()).toEqual(["old one", "pok\u00e9mon frieren"]);
    later(2 * 60);
    expect((await get("pok\u00e9mon frieren")).status).toBe(200);
    expect(asked()).toHaveLength(3);
    expect(rows("searches")).toMatchObject([{ query: "pok\u00e9mon frieren" }]);
  });
});
