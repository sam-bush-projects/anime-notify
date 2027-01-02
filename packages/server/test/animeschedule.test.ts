import { inspect } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index.js";
import { ANIME_TOKEN, setup } from "./helpers.js";

const PUSH = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]";
const leak = `bad token ${ANIME_TOKEN}`;

describe("first-version", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    [
      "succeeds",
      200,
      (url: string) => Response.json(url.includes("/timetables/") ? [] : { anime: [] }),
    ],
    ["answers 500 and echoes the token", 503, () => new Response(leak, { status: 500 })],
    [
      "throws with the token in the message",
      503,
      () => {
        throw new Error(leak);
      },
    ],
    [
      "redirects to another host",
      503,
      () => new Response(leak, { status: 302, headers: { Location: "https://other.test/" } }),
    ],
    ["answers invalid JSON", 503, () => new Response(leak)],
  ])("AC-6: when the call %s, the token goes only to it", async (_name, status, reply) => {
    const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
    const { env, call, register, send, rows } = setup(reply);
    const auth = `Bearer ${await register(PUSH)}`;
    const response = await call("GET", "/shows?q=frieren", { auth });
    expect(response.status).toBe(status);
    expect(inspect([...response.headers]) + (await response.text())).not.toContain(ANIME_TOKEN);

    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0]!;
    expect(url).not.toContain(ANIME_TOKEN);
    expect(new URL(url).origin).toBe("https://animeschedule.net");
    expect(new URL(url).pathname).toBe("/api/v3/anime");
    expect(new Headers(init.headers as Record<string, string>).get("Authorization")).toBe(
      `Bearer ${ANIME_TOKEN}`,
    );
    expect(init.redirect).toBe("manual");

    await call("POST", "/test-push", { auth });
    expect(send).toHaveBeenCalledTimes(2);
    expect(inspect(send.mock.calls[1], { depth: 9 })).not.toContain(ANIME_TOKEN);
    // The timetable refresh gets the same answers.
    vi.stubGlobal("fetch", send);
    await worker.scheduled({ scheduledTime: Date.parse("2027-01-01T12:00:00Z") }, env);
    const refresh = send.mock.calls.slice(2);
    expect(refresh).toHaveLength(3);
    for (const [to, options] of refresh) {
      expect(to).toMatch(/^https:\/\/animeschedule\.net\/api\/v3\/timetables\/sub\?/);
      expect(to).not.toContain(ANIME_TOKEN);
      expect(new Headers(options.headers as Record<string, string>).get("Authorization")).toBe(
        `Bearer ${ANIME_TOKEN}`,
      );
      expect(options.redirect).toBe("manual");
    }
    expect(inspect(rows("timetable"), { depth: 9 })).not.toContain(ANIME_TOKEN);
    const logged = logs.flatMap((spy) => spy.mock.calls);
    expect(inspect(logged, { depth: 9 })).not.toContain(ANIME_TOKEN);
  });
});
