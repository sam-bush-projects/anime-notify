import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

const TOKEN = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]";

describe("first-version", () => {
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
});
