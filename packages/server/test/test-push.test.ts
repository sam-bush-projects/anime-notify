import { inspect } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KEYED_ROUTES } from "../src/index.js";
import { setup } from "./helpers.js";

const TOKEN = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]";
const OTHER = "ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]";

describe("first-version", () => {
  afterEach(() => vi.restoreAllMocks());

  it("AC-2: sends exactly one message to that device's token and gives 202", async () => {
    const { send, call, register } = setup();
    const key = await register(TOKEN);
    await register(OTHER);
    const response = await call("POST", "/test-push", { auth: `Bearer ${key}` });
    expect(response.status).toBe(202);
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0] ?? [];
    expect(url).toBe("https://exp.host/--/api/v2/push/send");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toMatchObject([{ to: TOKEN, title: "anime-notify" }]);
    expect(JSON.parse(String(init?.body))).toHaveLength(1);
  });

  it("AC-2: a device without a push token gets 409 and nothing is sent", async () => {
    const { send, call, register } = setup();
    const key = await register();
    await register(OTHER);
    expect((await call("POST", "/test-push", { auth: `Bearer ${key}` })).status).toBe(409);
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-2: POST /test-push is listed as a keyed route", () => {
    expect(KEYED_ROUTES).toContainEqual({ method: "POST", path: "/test-push" });
  });

  it("AC-2: PUT /devices/me is listed as a keyed route", () => {
    expect(KEYED_ROUTES).toContainEqual({ method: "PUT", path: "/devices/me" });
  });

  it.each(KEYED_ROUTES)(
    "AC-2: $method $path gives 401 without a known key and sends nothing",
    async ({ method, path }) => {
      const { send, call, register } = setup();
      const key = await register(TOKEN);
      for (const auth of ["", "Bearer unknown-key", "Bearer ", key]) {
        expect((await call(method, path, { auth })).status, auth).toBe(401);
      }
      expect(send).not.toHaveBeenCalled();
    },
  );

  const message = `"${TOKEN}" is not a registered push notification recipient`;
  it.each([
    [
      "throws",
      () => {
        throw new Error(message);
      },
    ],
    ["answers non-2xx", () => new Response(message, { status: 500 })],
    ["returns an error ticket", () => Response.json({ data: [{ status: "error", message }] })],
  ])("AC-2: Expo %s: 502, and no log holds the push token", async (_name, reply) => {
    const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
    const { send, call, register } = setup(reply);
    const key = await register(TOKEN);
    expect((await call("POST", "/test-push", { auth: `Bearer ${key}` })).status).toBe(502);
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      inspect(
        logs.flatMap((spy) => spy.mock.calls),
        { depth: 9 },
      ),
    ).not.toContain(TOKEN);
  });
});
