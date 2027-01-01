import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api";
import { runTestPush } from "../src/test-push";

const deps = () => ({
  getPushToken: vi.fn(async (): Promise<string | null> => "token"),
  registerDevice: vi.fn<(pushToken: string) => Promise<string>>(async () => "key"),
  sendTestPush: vi.fn<(deviceKey: string) => Promise<void>>(async () => {}),
});
const generic = "Something went wrong. Try again.";

describe("first-version", () => {
  it("AC-4: registers, sends the test push and says so", async () => {
    const d = deps();
    await expect(runTestPush(d)).resolves.toBe("Sent. The push should arrive within a minute.");
    expect(d.registerDevice).toHaveBeenCalledWith("token");
    expect(d.sendTestPush).toHaveBeenCalledWith("key");
  });

  it("AC-4: says notifications are off and sends nothing to the server", async () => {
    const d = deps();
    d.getPushToken.mockResolvedValue(null);
    await expect(runTestPush(d)).resolves.toBe(
      "Notifications are off. Turn them on in your phone's settings.",
    );
    expect(d.registerDevice).not.toHaveBeenCalled();
    expect(d.sendTestPush).not.toHaveBeenCalled();
  });

  const register = "registerDevice";
  const send = "sendTestPush";
  const slow = "Too many tries. Wait a minute, then try again.";
  const refused = "The server could not send the push. Try again.";
  const offline = "Can't reach the server. Check your connection and try again.";
  it.each([
    ["getPushToken", new Error("no Firebase"), generic],
    ["getPushToken", { code: "ERR_NOTIFICATIONS_NETWORK_ERROR" }, offline],
    [register, new ApiError(429), slow],
    [send, new ApiError(429), slow],
    [send, new ApiError(502), refused],
    [register, new ApiError(), offline],
    [send, new ApiError(), offline],
    [register, new ApiError(500), generic],
    [send, new Error("boom"), generic],
  ] as const)("AC-4: a failing %s (%s) says %s", async (step, error, message) => {
    const d = deps();
    d[step].mockRejectedValue(error);
    await expect(runTestPush(d)).resolves.toBe(message);
  });
});
