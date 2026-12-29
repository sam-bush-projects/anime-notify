import { afterEach, describe, expect, it, vi } from "vitest";
import { setup } from "./helpers.js";

const TOKEN = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]";

/** Two addresses that share a limit or don't, and how. */
const SAME_64 = [
  ["one address", "198.51.100.7", "198.51.100.7"],
  ["two IPv6 addresses in one /64", "2001:db8::1", "2001:0db8:0000:0000:ffff:ffff:ffff:ffff"],
  ["two spellings of a /64", "2001:db8:0:1::2", "2001:0db8:0000:0001:0000:0000:0000:0003"],
] as const;

const OTHER_ADDRESS = [
  ["another IPv4 address", "198.51.100.7", "198.51.100.8"],
  ["an IPv6 address in another /64", "2001:db8:0:1::1", "2001:db8:0:2::1"],
  ["a full IPv6 address in another /64", "2001:db8::1", "2001:0db8:0000:0001:0000:0000:0000:0001"],
] as const;

/** Calls `request` `times` times, one after another, and returns the statuses. */
async function statuses(times: number, request: (n: number) => Promise<Response>) {
  const all: number[] = [];
  for (let n = 0; n < times; n += 1) all.push((await request(n)).status);
  return all;
}

const times = (count: number, status: number) => Array<number>(count).fill(status);

const registering = () => {
  const context = setup();
  const post = (ip: string) =>
    context.call("POST", "/devices", { body: JSON.stringify({ pushToken: null }), ip });
  return { ...context, post };
};

const pushing = async () => {
  const context = setup();
  const auth = `Bearer ${await context.register(TOKEN)}`;
  const post = (ip: string) => context.call("POST", "/test-push", { auth, ip });
  return { ...context, post };
};

/** Requests to everything that is neither a registration nor a test push. */
const OTHERS = [
  { method: "GET", path: "/health", status: 200 },
  { method: "GET", path: "/nothing-here", status: 404 },
  { method: "GET", path: "/devices", status: 404 },
  { method: "GET", path: "/test-push", status: 404 },
  { method: "POST", path: "/health", status: 404 },
];
const other = (n: number) => OTHERS[n % OTHERS.length]!;

describe("first-version", () => {
  afterEach(() => vi.useRealTimers());

  it.each(SAME_64)(
    "AC-21: from %s, the 11th registration gives 429 and stores nothing",
    async (_name, first, second) => {
      const { post, devices } = registering();
      expect(await statuses(10, (n) => post(n % 2 ? second : first))).toEqual(times(10, 201));
      expect((await post(first)).status).toBe(429);
      expect((await post(second)).status).toBe(429);
      expect(devices()).toHaveLength(10);
    },
  );

  it.each(OTHER_ADDRESS)(
    "AC-21: %s still gets 201 after one has used its registrations",
    async (_name, first, second) => {
      const { post, devices } = registering();
      expect(await statuses(11, () => post(first))).toEqual([...times(10, 201), 429]);
      expect((await post(second)).status).toBe(201);
      expect(devices()).toHaveLength(11);
    },
  );

  it.each(SAME_64)(
    "AC-21: from %s, the 6th test push gives 429 and sends nothing",
    async (_name, first, second) => {
      const { post, send } = await pushing();
      expect(await statuses(5, (n) => post(n % 2 ? second : first))).toEqual(times(5, 202));
      expect((await post(first)).status).toBe(429);
      expect((await post(second)).status).toBe(429);
      expect(send).toHaveBeenCalledTimes(5);
    },
  );

  it.each(OTHER_ADDRESS)(
    "AC-21: %s still gets 202 after one has used its test pushes",
    async (_name, first, second) => {
      const { post, send } = await pushing();
      expect(await statuses(6, () => post(first))).toEqual([...times(5, 202), 429]);
      expect((await post(second)).status).toBe(202);
      expect(send).toHaveBeenCalledTimes(6);
    },
  );

  it("AC-21: a minute later the address can register and send a test push again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { call, register } = setup();
    const post = () => call("POST", "/devices", { body: "{}" });
    const auth = `Bearer ${await register(TOKEN)}`;
    const push = () => call("POST", "/test-push", { auth });
    expect(await statuses(10, post)).toEqual([...times(9, 201), 429]);
    expect(await statuses(6, push)).toEqual([...times(5, 202), 429]);
    vi.setSystemTime(Date.now() + 60_000);
    expect((await post()).status).toBe(201);
    expect((await push()).status).toBe(202);
  });

  it.each(["without a key", "with a valid key"])(
    "AC-26: %s, 60 other requests get their usual answer and the 61st gives 429",
    async (name) => {
      const { call, register, send } = setup();
      const auth = name === "with a valid key" ? `Bearer ${await register(TOKEN)}` : "";
      const request = (n: number) => call(other(n).method, other(n).path, { auth });
      expect(await statuses(60, request)).toEqual(
        Array.from({ length: 60 }, (_, n) => other(n).status),
      );
      for (const [n] of OTHERS.entries()) expect((await request(n)).status).toBe(429);
      expect(send).not.toHaveBeenCalled();
    },
  );

  it("AC-26: each limit counts on its own, and another address is not affected", async () => {
    const { call, register } = setup();
    const health = (ip?: string) => call("GET", "/health", ip ? { ip } : {});
    expect(await statuses(61, () => health())).toEqual([...times(60, 200), 429]);
    expect((await health("198.51.100.8")).status).toBe(200);
    const auth = `Bearer ${await register(TOKEN)}`;
    expect((await call("POST", "/test-push", { auth })).status).toBe(202);
  });

  it("AC-26: registrations and test pushes do not use up each other's limit", async () => {
    const { call, register } = setup();
    const auth = `Bearer ${await register(TOKEN)}`;
    const post = () => call("POST", "/devices", { body: "{}" });
    expect(await statuses(10, post)).toEqual([...times(9, 201), 429]);
    expect((await call("POST", "/test-push", { auth })).status).toBe(202);
    expect((await call("GET", "/health")).status).toBe(200);
  });

  it("AC-26: a test push without a valid key gives 401 five times, then 429", async () => {
    const { call, send } = setup();
    const push = () => call("POST", "/test-push", { auth: "Bearer unknown-key" });
    expect(await statuses(6, push)).toEqual([...times(5, 401), 429]);
    expect(send).not.toHaveBeenCalled();
  });

  it("AC-26: GET /health gives 200 and { ok: true }", async () => {
    const response = await setup().call("GET", "/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("AC-26: an unknown path gives 404", async () => {
    expect((await setup().call("GET", "/nothing-here")).status).toBe(404);
  });
});
