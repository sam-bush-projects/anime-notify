import * as SecureStore from "expo-secure-store";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadDevice, saveDevice } from "../src/device-store";

vi.mock("expo-secure-store", () => ({ getItemAsync: vi.fn(), setItemAsync: vi.fn() }));

const mocks = vi.mocked(SecureStore);

describe("first-version", () => {
  beforeEach(() => {
    const items = new Map<string, string>();
    mocks.getItemAsync.mockReset().mockImplementation(async (key) => items.get(key) ?? null);
    mocks.setItemAsync.mockReset().mockImplementation(async (key, value) => {
      items.set(key, value);
    });
  });

  it("AC-3: gives null when nothing is stored", async () => {
    await expect(loadDevice()).resolves.toBeNull();
  });

  it.each(["token", null])("AC-3: loads what it saved, with the push token %s", async (token) => {
    await saveDevice({ deviceKey: "first", pushToken: "old" });
    await saveDevice({ deviceKey: "key", pushToken: token });
    await expect(loadDevice()).resolves.toEqual({ deviceKey: "key", pushToken: token });
  });

  it.each([
    "{",
    "null",
    '"key"',
    "[]",
    '{"pushToken":null}',
    '{"deviceKey":7,"pushToken":null}',
    '{"deviceKey":"key"}',
    '{"deviceKey":"key","pushToken":7}',
  ])("AC-3: gives null for the stored text %s", async (text) => {
    mocks.getItemAsync.mockResolvedValue(text);
    await expect(loadDevice()).resolves.toBeNull();
  });

  // Null would mean a new registration, which deletes the follows.
  it("AC-3: a failing read rejects", async () => {
    mocks.getItemAsync.mockRejectedValue(new Error("keystore"));
    await expect(loadDevice()).rejects.toThrow("keystore");
  });
});
