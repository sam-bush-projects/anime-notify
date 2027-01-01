import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  followShow,
  listFollows,
  registerDevice,
  searchShows,
  sendTestPush,
  unfollowShow,
  updatePushToken,
} from "../src/api";

const base = "https://api.example.test";
const answer = (status: number, body: unknown = {}) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
const calls = [
  { name: "registerDevice", run: (f: typeof fetch) => registerDevice(base, "token", f) },
  { name: "sendTestPush", run: (f: typeof fetch) => sendTestPush(base, "key", f) },
];
const expectApiError = async (call: Promise<unknown>, status?: number) => {
  const error: unknown = await call.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).status).toBe(status);
};

describe("first-version", () => {
  afterEach(() => void vi.useRealTimers());

  it.each([base, `${base}/`])("AC-4: sends both calls to %s", async (url) => {
    const register = answer(201, { deviceKey: "key" });
    await expect(registerDevice(url, "token", register)).resolves.toBe("key");
    const push = answer(202);
    await sendTestPush(url, "key", push);
    const [[to, init], [pushTo, pushInit]] = [register.mock.calls[0]!, push.mock.calls[0]!];
    expect([String(to), init?.method]).toEqual([`${base}/devices`, "POST"]);
    expect(JSON.parse(String(init?.body))).toEqual({ pushToken: "token" });
    expect([String(pushTo), pushInit?.method]).toEqual([`${base}/test-push`, "POST"]);
    expect(new Headers(pushInit?.headers).get("Authorization")).toBe("Bearer key");
  });

  const noContent = () => vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));

  it.each([base, `${base}/`])(
    "AC-3: registers with no token, then sends one by PUT, to %s",
    async (url) => {
      const register = answer(201, { deviceKey: "key" });
      await expect(registerDevice(url, null, register)).resolves.toBe("key");
      expect(JSON.parse(String(register.mock.calls[0]![1]?.body))).toEqual({ pushToken: null });
      const put = noContent();
      await updatePushToken(url, "key", "token", put);
      const [to, init] = put.mock.calls[0]!;
      expect([String(to), init?.method]).toEqual([`${base}/devices/me`, "PUT"]);
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer key");
      expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
      expect(JSON.parse(String(init?.body))).toEqual({ pushToken: "token" });
    },
  );

  it.each([200, 401, 429])("AC-3: updatePushToken rejects status %i", async (status) => {
    await expectApiError(updatePushToken(base, "key", "token", answer(status)), status);
  });

  describe.each(calls)("$name", ({ run }) => {
    it.each([200, 429, 502])("AC-4: rejects status %i", async (status) => {
      await expectApiError(run(answer(status, { deviceKey: "key" })), status);
    });

    it("AC-4: rejects a network error with no status", async () => {
      await expectApiError(run(async () => Promise.reject(new TypeError("offline"))));
    });

    it("AC-4: gives up after 15 seconds, with no status", async () => {
      vi.useFakeTimers();
      const hang: typeof fetch = (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        });
      const settled = vi.fn();
      const call = run(hang);
      void call.then(settled, settled);
      await vi.advanceTimersByTimeAsync(14_999);
      expect(settled).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(settled).toHaveBeenCalled();
      await expectApiError(call);
    });
  });

  it.each([{}, { deviceKey: 7 }])("AC-4: rejects a 201 with the body %j", async (body) => {
    await expectApiError(registerDevice(base, "token", answer(201, body)));
  });

  it.each([base, `${base}/`])(
    "AC-7: searches with the encoded query and key, at %s",
    async (url) => {
      const shows = [{ id: "a", title: "A", image: null, services: ["Crunchyroll"] }];
      const get = answer(200, { shows });
      await expect(searchShows(url, "key", "re:zero & 100%", get)).resolves.toEqual(shows);
      const [to, init] = get.mock.calls[0]!;
      expect(String(to)).toBe(`${base}/shows?q=re%3Azero%20%26%20100%25`);
      expect(init?.method ?? "GET").toBe("GET");
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer key");
    },
  );

  it.each([401, 429, 503])("AC-7: searchShows rejects status %i", async (status) => {
    await expectApiError(searchShows(base, "key", "frieren", answer(status)), status);
  });

  it("AC-7: searchShows rejects a 200 without a list of shows", async () => {
    await expectApiError(searchShows(base, "key", "frieren", answer(200)));
  });

  it.each([base, `${base}/`])("AC-9: lists, follows and unfollows at %s", async (url) => {
    const follows = [{ id: "a", title: "A", image: null }];
    const get = answer(200, { follows });
    await expect(listFollows(url, "key", get)).resolves.toEqual(follows);
    const put = noContent();
    await followShow(url, "key", "re:zero/?", put);
    const remove = noContent();
    await unfollowShow(url, "key", "re:zero/?", remove);
    const sent = [get, put, remove].map((f) => {
      const [to, init] = f.mock.calls[0]!;
      const auth = new Headers(init?.headers).get("Authorization");
      return [init?.method ?? "GET", String(to), auth];
    });
    const one = `${base}/follows/re%3Azero%2F%3F`;
    expect(sent).toEqual([
      ["GET", `${base}/follows`, "Bearer key"],
      ["PUT", one, "Bearer key"],
      ["DELETE", one, "Bearer key"],
    ]);
  });

  it.each([201, 401, 404])("AC-9: the follow calls reject status %i", async (status) => {
    await expectApiError(listFollows(base, "key", answer(status, { follows: [] })), status);
    await expectApiError(followShow(base, "key", "a", answer(status)), status);
    await expectApiError(unfollowShow(base, "key", "a", answer(status)), status);
  });

  it("AC-9: listFollows rejects a 200 without a list", async () => {
    await expectApiError(listFollows(base, "key", answer(200)));
  });
});
