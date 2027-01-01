import { ApiError } from "./api";
import type { StoredDevice } from "./device-store";

export const RESET_MESSAGE = "Your list was reset. Follow your shows again.";

type Deps = {
  getPushToken: (ask: boolean) => Promise<string | null>;
  registerDevice: (pushToken: string | null) => Promise<string>;
  updatePushToken: (deviceKey: string, pushToken: string) => Promise<void>;
  load: () => Promise<StoredDevice | null>;
  save: (device: StoredDevice) => Promise<void>;
  onReset: (message: string) => void;
};

const isUnknownKey = (error: unknown) => error instanceof ApiError && error.status === 401;

/** Keeps this phone registered under one stored device key. */
export function createRegistration(deps: Deps) {
  let queue: Promise<unknown> = Promise.resolve();
  /** Runs what reads and writes the store one at a time. */
  function inTurn<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }

  async function registerNew(pushToken: string | null): Promise<string> {
    const deviceKey = await deps.registerDevice(pushToken);
    await deps.save({ deviceKey, pushToken });
    return deviceKey;
  }

  /** The server lost the key. The old record stays until the new one is saved. */
  async function registerAfterReset(pushToken: string | null): Promise<string> {
    const deviceKey = await registerNew(pushToken);
    deps.onReset(RESET_MESSAGE);
    return deviceKey;
  }

  /** For a request: a phone whose push token can't be fetched registers without one. */
  const tokenIfAny = () => deps.getPushToken(false).catch(() => null);

  /** Registers once, then sends the push token when it changed. */
  function register(ask: boolean): Promise<"allowed" | "denied"> {
    return inTurn(async () => {
      const pushToken = await deps.getPushToken(ask);
      const stored = await deps.load();
      if (!stored) {
        await registerNew(pushToken);
      } else if (pushToken !== null && pushToken !== stored.pushToken) {
        try {
          await deps.updatePushToken(stored.deviceKey, pushToken);
          await deps.save({ deviceKey: stored.deviceKey, pushToken });
        } catch (error) {
          if (!isUnknownKey(error)) throw error;
          await registerAfterReset(pushToken);
        }
      }
      return pushToken === null ? "denied" : "allowed";
    });
  }

  /** Runs a keyed request. On 401 it registers again and repeats the request once. */
  async function request<T>(call: (deviceKey: string) => Promise<T>): Promise<T> {
    const used = await inTurn(async () => {
      const stored = await deps.load();
      return stored ? stored.deviceKey : registerNew(await tokenIfAny());
    });
    try {
      return await call(used);
    } catch (error) {
      if (!isUnknownKey(error)) throw error;
    }
    const next = await inTurn(async () => {
      const stored = await deps.load();
      // Another request may have replaced the key already.
      if (stored && stored.deviceKey !== used) return stored.deviceKey;
      return registerAfterReset(await tokenIfAny());
    });
    return call(next);
  }

  return { register, request };
}
