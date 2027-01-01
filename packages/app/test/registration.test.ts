import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api";
import { createRegistration } from "../src/registration";

type Stored = { deviceKey: string; pushToken: string | null };

const RESET = "Your list was reset. Follow your shows again.";
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A phone, its store and a server that knows only the keys it gave out. */
function world(stored: Stored | null = null) {
  const phone = { token: "token-1" as string | null, stored };
  const keys = new Set(stored ? [stored.deviceKey] : []);
  let issued = 0;
  /** What the server does with a keyed request. */
  const use = (key: string) => {
    if (!keys.has(key)) throw new ApiError(401);
    return `ran with ${key}`;
  };
  const deps = {
    getPushToken: vi.fn<(ask: boolean) => Promise<string | null>>(async () => phone.token),
    registerDevice: vi.fn<(pushToken: string | null) => Promise<string>>(async () => {
      await tick();
      const key = `key-${++issued}`;
      keys.add(key);
      return key;
    }),
    updatePushToken: vi.fn<(key: string, pushToken: string) => Promise<void>>(async (key) => {
      await tick();
      use(key);
    }),
    load: async () => {
      await tick();
      return phone.stored;
    },
    save: async (device: Stored) => {
      await tick();
      phone.stored = device;
    },
    onReset: vi.fn<(message: string) => void>(),
  };
  const call = vi.fn(async (key: string) => use(key));
  const forget = () => keys.clear();
  return { phone, deps, call, forget, registration: createRegistration(deps) };
}

/** A stored key the server no longer knows. */
function lost() {
  const w = world({ deviceKey: "gone", pushToken: "token-1" });
  w.forget();
  return w;
}

describe("first-version", () => {
  it("AC-3: registers once over two runs and reuses the stored key", async () => {
    const { phone, deps, registration } = world();
    await expect(registration.register(true)).resolves.toBe("allowed");
    await expect(registration.register(true)).resolves.toBe("allowed");
    // A new start of the app, over the same store.
    await expect(createRegistration(deps).register(true)).resolves.toBe("allowed");
    expect(deps.registerDevice.mock.calls).toEqual([["token-1"]]);
    expect(deps.updatePushToken).not.toHaveBeenCalled();
    expect(phone.stored).toEqual({ deviceKey: "key-1", pushToken: "token-1" });
    expect(deps.getPushToken).toHaveBeenCalledWith(true);
    expect(deps.onReset).not.toHaveBeenCalled();
  });

  it("AC-3: two runs at the same time register once", async () => {
    const { deps, registration } = world();
    await Promise.all([registration.register(true), registration.register(true)]);
    expect(deps.registerDevice).toHaveBeenCalledTimes(1);
  });

  it("AC-3: denied registers without a token; allowed later sends it once", async () => {
    const { phone, deps, registration } = world();
    phone.token = null;
    await expect(registration.register(true)).resolves.toBe("denied");
    await expect(registration.register(false)).resolves.toBe("denied");
    expect(deps.getPushToken).toHaveBeenLastCalledWith(false);
    expect(deps.registerDevice.mock.calls).toEqual([[null]]);
    expect(phone.stored).toEqual({ deviceKey: "key-1", pushToken: null });

    phone.token = "token-1";
    await expect(registration.register(false)).resolves.toBe("allowed");
    await expect(registration.register(false)).resolves.toBe("allowed");
    expect(deps.updatePushToken.mock.calls).toEqual([["key-1", "token-1"]]);
    expect(deps.registerDevice).toHaveBeenCalledTimes(1);
    expect(phone.stored).toEqual({ deviceKey: "key-1", pushToken: "token-1" });
  });

  it("AC-3: denied after allowed keeps the key and token and sends nothing", async () => {
    const stored = { deviceKey: "key", pushToken: "token-1" };
    const { phone, deps, registration } = world(stored);
    phone.token = null;
    await expect(registration.register(false)).resolves.toBe("denied");
    expect(deps.registerDevice).not.toHaveBeenCalled();
    expect(deps.updatePushToken).not.toHaveBeenCalled();
    expect(phone.stored).toEqual(stored);
  });

  it("AC-22: sends a changed token once and keeps the key", async () => {
    const { phone, deps, registration } = world({ deviceKey: "key", pushToken: "token-1" });
    phone.token = "token-2";
    await registration.register(false);
    await registration.register(false);
    expect(deps.updatePushToken.mock.calls).toEqual([["key", "token-2"]]);
    expect(deps.registerDevice).not.toHaveBeenCalled();
    expect(phone.stored).toEqual({ deviceKey: "key", pushToken: "token-2" });
  });

  it.each([undefined, 429, 500])(
    "AC-22: an update failing with status %s is sent again on the next run",
    async (status) => {
      const { phone, deps, registration } = world({ deviceKey: "key", pushToken: "token-1" });
      phone.token = "token-2";
      deps.updatePushToken.mockRejectedValueOnce(new ApiError(status));
      await expect(registration.register(false)).rejects.toMatchObject({ status });
      expect(phone.stored).toEqual({ deviceKey: "key", pushToken: "token-1" });
      await registration.register(false);
      expect(deps.updatePushToken).toHaveBeenCalledTimes(2);
      expect(deps.registerDevice).not.toHaveBeenCalled();
      expect(phone.stored).toEqual({ deviceKey: "key", pushToken: "token-2" });
    },
  );

  it("AC-22: a 401 on the update registers again with the current token", async () => {
    const { phone, deps, registration } = lost();
    phone.token = "token-2";
    await expect(registration.register(false)).resolves.toBe("allowed");
    expect(deps.registerDevice.mock.calls).toEqual([["token-2"]]);
    expect(phone.stored).toEqual({ deviceKey: "key-1", pushToken: "token-2" });
    expect(deps.onReset.mock.calls).toEqual([[RESET]]);
  });

  it("AC-22: a 401 on a request registers again and repeats the request", async () => {
    const { phone, deps, call, registration } = lost();
    await expect(registration.request(call)).resolves.toBe("ran with key-1");
    expect(call.mock.calls).toEqual([["gone"], ["key-1"]]);
    expect(deps.registerDevice.mock.calls).toEqual([["token-1"]]);
    expect(phone.stored).toEqual({ deviceKey: "key-1", pushToken: "token-1" });
    expect(deps.onReset.mock.calls).toEqual([[RESET]]);
  });

  it("AC-22: a second 401 rejects, with no third try", async () => {
    const { deps, call, registration } = lost();
    call.mockRejectedValue(new ApiError(401));
    await expect(registration.request(call)).rejects.toMatchObject({ status: 401 });
    expect(call).toHaveBeenCalledTimes(2);
    expect(deps.registerDevice).toHaveBeenCalledTimes(1);
  });

  it("AC-22: any other failure of a request rejects and keeps the key", async () => {
    const { deps, call, registration } = world({ deviceKey: "key", pushToken: "token-1" });
    call.mockRejectedValue(new ApiError(502));
    await expect(registration.request(call)).rejects.toMatchObject({ status: 502 });
    expect(call).toHaveBeenCalledTimes(1);
    expect(deps.registerDevice).not.toHaveBeenCalled();
  });

  it("AC-22: two requests that get 401 together register and notify once", async () => {
    const { deps, call, registration } = lost();
    const results = await Promise.all([registration.request(call), registration.request(call)]);
    expect(results).toEqual(["ran with key-1", "ran with key-1"]);
    expect(deps.registerDevice).toHaveBeenCalledTimes(1);
    expect(deps.onReset).toHaveBeenCalledTimes(1);
  });

  it("AC-22: a 401 that arrives after the new registration does not register again", async () => {
    const { deps, call, registration } = lost();
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    const first = registration.request(call);
    const late = registration.request(async (key) => {
      await held;
      return call(key);
    });
    await expect(first).resolves.toBe("ran with key-1");
    answer();
    await expect(late).resolves.toBe("ran with key-1");
    expect(deps.registerDevice).toHaveBeenCalledTimes(1);
    expect(deps.onReset).toHaveBeenCalledTimes(1);
  });

  it("AC-22: a failed new registration keeps the old record, so the message still comes", async () => {
    const { phone, deps, call, registration } = lost();
    deps.registerDevice.mockRejectedValueOnce(new ApiError(429));
    await expect(registration.request(call)).rejects.toMatchObject({ status: 429 });
    expect(phone.stored).toEqual({ deviceKey: "gone", pushToken: "token-1" });
    expect(deps.onReset).not.toHaveBeenCalled();
    await expect(registration.request(call)).resolves.toBe("ran with key-1");
    expect(deps.onReset.mock.calls).toEqual([[RESET]]);
  });

  it("AC-3: a request with nothing stored registers first, without asking", async () => {
    const { deps, call, registration } = world();
    await expect(registration.request(call)).resolves.toBe("ran with key-1");
    expect(deps.getPushToken.mock.calls).toEqual([[false]]);
    expect(deps.registerDevice.mock.calls).toEqual([["token-1"]]);
    expect(deps.onReset).not.toHaveBeenCalled();
  });

  it.each([
    ["nothing stored", () => world()],
    ["a lost key", lost],
  ])("AC-3: with %s and no push token to fetch, a request still runs", async (_name, make) => {
    const { phone, deps, call, registration } = make();
    deps.getPushToken.mockRejectedValueOnce(new Error("no push service"));
    await expect(registration.request(call)).resolves.toBe("ran with key-1");
    expect(deps.registerDevice.mock.calls).toEqual([[null]]);
    expect(phone.stored).toEqual({ deviceKey: "key-1", pushToken: null });
    // A later start gets the token and sends it.
    await expect(registration.register(false)).resolves.toBe("allowed");
    expect(deps.updatePushToken.mock.calls).toEqual([["key-1", "token-1"]]);
  });
});
