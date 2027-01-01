import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api";
import { runRegistration, runTestPush } from "../src/test-push";

const deps = () => ({
  register: vi.fn<() => Promise<"allowed" | "denied">>(async () => "allowed"),
  sendTestPush: vi.fn<() => Promise<void>>(async () => {}),
});
const off = "Notifications are off. Turn them on in your phone's settings.";
const generic = "Something went wrong. Try again.";
const slow = "Too many tries. Wait a minute, then try again.";
const refused = "The server could not send the push. Try again.";
const offline = "Can't reach the server. Check your connection and try again.";
const failures = [
  [new Error("no Firebase"), generic],
  [{ code: "ERR_NOTIFICATIONS_NETWORK_ERROR" }, offline],
  [new ApiError(429), slow],
  [new ApiError(502), refused],
  [new ApiError(), offline],
  [new ApiError(500), generic],
] as const;

describe("first-version", () => {
  it("AC-4: registers, then sends the test push and says so", async () => {
    const d = deps();
    await expect(runTestPush(d)).resolves.toBe("Sent. The push should arrive within a minute.");
    expect(d.register).toHaveBeenCalledTimes(1);
    expect(d.sendTestPush).toHaveBeenCalledTimes(1);
    expect(d.register.mock.invocationCallOrder[0]).toBeLessThan(
      d.sendTestPush.mock.invocationCallOrder[0]!,
    );
  });

  it("AC-4: says notifications are off and sends no test push", async () => {
    const d = deps();
    d.register.mockResolvedValue("denied");
    await expect(runTestPush(d)).resolves.toBe(off);
    expect(d.sendTestPush).not.toHaveBeenCalled();
  });

  it.each(failures)("AC-4: a failing registration (%s) says %s", async (error, message) => {
    const d = deps();
    d.register.mockRejectedValue(error);
    await expect(runTestPush(d)).resolves.toBe(message);
    expect(d.sendTestPush).not.toHaveBeenCalled();
  });

  it.each(failures)("AC-4: a failing send (%s) says %s", async (error, message) => {
    const d = deps();
    d.sendTestPush.mockRejectedValue(error);
    await expect(runTestPush(d)).resolves.toBe(message);
  });

  it.each([
    ["allowed", ""],
    ["denied", off],
  ] as const)("AC-3: registration that is %s shows '%s'", async (result, message) => {
    await expect(runRegistration(async () => result)).resolves.toBe(message);
  });

  it.each(failures)("AC-3: registration failing with %s shows %s", async (error, message) => {
    await expect(runRegistration(() => Promise.reject(error))).resolves.toBe(message);
  });

  it("AC-7: a 503 says that search is not available", async () => {
    await expect(runRegistration(() => Promise.reject(new ApiError(503)))).resolves.toBe(
      "Search is not available right now. Try again in a minute.",
    );
  });
});
