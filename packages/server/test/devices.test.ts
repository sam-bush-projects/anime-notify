import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

const TOKEN = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]";
const OTHER = "ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]";
const NEW = "ExponentPushToken[cccccccccccccccccccccc]";

/** Valid JSON with a valid token, padded to exactly `bytes` bytes. */
function bodyOf(bytes: number, fill = "a") {
  const json = (padding: string) => JSON.stringify({ pushToken: TOKEN, padding });
  const room = bytes - Buffer.byteLength(json(""));
  const size = Buffer.byteLength(fill);
  return json(fill.repeat(Math.floor(room / size)) + "a".repeat(room % size));
}

/** Two registered devices, each with its own follows. */
async function twoDevices() {
  const server = setup();
  const mine = await server.register(TOKEN);
  const theirs = await server.register(OTHER);
  await server.follow(mine, "mine-1");
  await server.follow(mine, "mine-2");
  await server.follow(theirs, "theirs-1");
  const auth = (key: string) => ({ auth: `Bearer ${key}` });
  const putToken = (key: string, pushToken: string) =>
    server.call("PUT", "/devices/me", { ...auth(key), body: JSON.stringify({ pushToken }) });
  /** 202 while the key is known, 401 once it is not. */
  const testPush = async (key: string) =>
    (await server.call("POST", "/test-push", auth(key))).status;
  const sentTo = () =>
    (JSON.parse(String(server.send.mock.lastCall?.[1].body)) as { to: string }[]).map((m) => m.to);
  return { ...server, mine, theirs, putToken, testPush, sentTo };
}

describe("first-version", () => {
  it("AC-22: PUT /devices/me replaces the token and keeps the key and follows", async () => {
    const { mine, putToken, testPush, sentTo, follows } = await twoDevices();
    expect((await putToken(mine, NEW)).status).toBe(204);
    expect(await testPush(mine)).toBe(202);
    expect(sentTo()).toEqual([NEW]);
    expect(follows()).toEqual(["mine-1", "mine-2", "theirs-1"]);
  });

  it("AC-22: sending the same token twice gives 204 both times and changes nothing", async () => {
    const { mine, putToken, devices, follows } = await twoDevices();
    const before = devices();
    expect((await putToken(mine, TOKEN)).status).toBe(204);
    expect((await putToken(mine, TOKEN)).status).toBe(204);
    expect(devices()).toEqual(before);
    expect(follows()).toEqual(["mine-1", "mine-2", "theirs-1"]);
  });

  it("AC-23: registering a stored token again drops the old key and its follows", async () => {
    const { register, mine, theirs, testPush, follows } = await twoDevices();
    const next = await register(TOKEN);
    expect(await testPush(mine)).toBe(401);
    // Only the other device's follow is left, so the new key has none.
    expect(follows()).toEqual(["theirs-1"]);
    expect(await testPush(next)).toBe(202);
    expect(await testPush(theirs)).toBe(202);
  });

  it("AC-23: PUT with another device's token deletes that device and its follows", async () => {
    const { mine, theirs, putToken, testPush, sentTo, follows } = await twoDevices();
    expect((await putToken(mine, OTHER)).status).toBe(204);
    expect(await testPush(theirs)).toBe(401);
    expect(follows()).toEqual(["mine-1", "mine-2"]);
    expect(await testPush(mine)).toBe(202);
    expect(sentTo()).toEqual([OTHER]);
  });

  it.each([
    ["a malformed token", '{"pushToken":"not-a-token"}'],
    ["no token", "{}"],
    ["an empty body", ""],
    ["a null token", '{"pushToken":null}'],
    ["null", "null"],
    ["invalid JSON", "{"],
    ["over 1,024 bytes", bodyOf(1025)],
  ])("AC-23: PUT /devices/me with %s gives 400 and changes nothing", async (_name, body) => {
    const { call, devices, follows, register, follow } = setup();
    const key = await register(OTHER);
    await follow(key, "show");
    const before = devices();
    const response = await call("PUT", "/devices/me", { auth: `Bearer ${key}`, body });
    expect(response.status).toBe(400);
    expect(devices()).toEqual(before);
    expect(follows()).toEqual(["show"]);
  });

  it("AC-1: a valid token gives 201 and a key, and only the key's hash is stored", async () => {
    const { register, devices } = setup();
    const key = await register(TOKEN);
    expect(key).toEqual(expect.any(String));
    const [row, ...others] = devices();
    expect(others).toEqual([]);
    expect(row?.push_token).toBe(TOKEN);
    expect(Object.values(row ?? {}).join()).not.toContain(key);
    const hash = createHash("sha256").update(key);
    const encodings = (["hex", "base64", "base64url"] as const).map((e) => hash.copy().digest(e));
    expect(encodings).toContain(row?.key_hash);
  });

  it.each(["", "{}"])("AC-1: body '%s' has no token and gives 201", async (body) => {
    const { call, devices } = setup();
    const response = await call("POST", "/devices", { body });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ deviceKey: expect.any(String) });
    expect(devices()).toMatchObject([{ push_token: null }]);
  });

  it("AC-1: each registration gets its own key", async () => {
    const { register } = setup();
    expect(await register()).not.toBe(await register());
  });

  it.each([
    '{"pushToken":"not-a-token"}',
    '{"pushToken":"ExponentPushToken["}',
    '{"pushToken":123}',
    "{",
  ])("AC-1: malformed body %s gives 400 and stores nothing", async (body) => {
    const { call, devices } = setup();
    expect((await call("POST", "/devices", { body })).status).toBe(400);
    expect(devices()).toEqual([]);
  });

  it.each([
    ["of 1,025 bytes", bodyOf(1025)],
    ["of 100,000 bytes", bodyOf(100_000)],
    ["over 1,024 bytes in under 1,024 characters", bodyOf(1025, "é")],
  ])("AC-1: a valid body %s gives 400 and stores nothing", async (_name, body) => {
    const { call, devices } = setup();
    expect((await call("POST", "/devices", { body })).status).toBe(400);
    expect(devices()).toEqual([]);
  });

  it("AC-1: a streamed body is read no further than the cap", async () => {
    const { call, devices } = setup();
    const bytes = new TextEncoder().encode(bodyOf(64 * 1024));
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent >= bytes.length) return controller.close();
        controller.enqueue(bytes.slice(sent, (sent += 512)));
      },
    });
    expect((await call("POST", "/devices", { body })).status).toBe(400);
    expect(devices()).toEqual([]);
    expect(sent).toBeLessThan(4 * 1024);
  });

  it.each([
    ["a normal token", JSON.stringify({ pushToken: TOKEN })],
    ["a body of exactly 1,024 bytes", bodyOf(1024)],
  ])("AC-1: %s still gives 201 and stores the token", async (_name, body) => {
    const { call, devices } = setup();
    expect((await call("POST", "/devices", { body })).status).toBe(201);
    expect(devices()).toMatchObject([{ push_token: TOKEN }]);
  });
});
