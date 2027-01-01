import * as Notifications from "expo-notifications";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getPushToken } from "../src/push-token";

vi.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 6 },
  setNotificationHandler: vi.fn(),
  setNotificationChannelAsync: vi.fn(),
  getPermissionsAsync: vi.fn(),
  requestPermissionsAsync: vi.fn(),
  getExpoPushTokenAsync: vi.fn(async () => ({ data: "token" })),
}));

const mocks = vi.mocked(Notifications);
const permission = (granted: boolean) =>
  ({
    granted,
    status: granted ? "granted" : "denied",
  }) as Notifications.NotificationPermissionsStatus;
// Read now: the handler is set on import, before any mock is cleared.
const handler = mocks.setNotificationHandler.mock.calls[0]?.[0];

describe("first-version", () => {
  beforeEach(() => void vi.clearAllMocks());

  it.each([
    { name: "already granted", now: true, asked: true, asks: 0, token: "token" },
    { name: "granted when asked", now: false, asked: true, asks: 1, token: "token" },
    { name: "denied", now: false, asked: false, asks: 1, token: null },
  ])("AC-4: permission $name", async ({ now, asked, asks, token }) => {
    mocks.getPermissionsAsync.mockResolvedValue(permission(now));
    mocks.requestPermissionsAsync.mockResolvedValue(permission(asked));
    await expect(getPushToken()).resolves.toBe(token);
    expect(mocks.requestPermissionsAsync).toHaveBeenCalledTimes(asks);
    expect(mocks.getExpoPushTokenAsync).toHaveBeenCalledTimes(token ? 1 : 0);
    expect(mocks.setNotificationChannelAsync).toHaveBeenCalledWith(
      "episodes",
      expect.objectContaining({ importance: Notifications.AndroidImportance.HIGH }),
    );
    const channel = mocks.setNotificationChannelAsync.mock.invocationCallOrder[0]!;
    const { getPermissionsAsync, requestPermissionsAsync, getExpoPushTokenAsync } = mocks;
    const later = [getPermissionsAsync, requestPermissionsAsync, getExpoPushTokenAsync];
    expect(Math.min(...later.flatMap((f) => f.mock.invocationCallOrder))).toBeGreaterThan(channel);
  });

  it("AC-3: getPushToken(false) never asks for permission", async () => {
    mocks.getPermissionsAsync.mockResolvedValue(permission(false));
    await expect(getPushToken(false)).resolves.toBeNull();
    expect(mocks.getExpoPushTokenAsync).not.toHaveBeenCalled();
    mocks.getPermissionsAsync.mockResolvedValue(permission(true));
    await expect(getPushToken(false)).resolves.toBe("token");
    expect(mocks.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("AC-25: reports if notifications are off, also when no token can be fetched", async () => {
    const onOff = vi.fn();
    mocks.getPermissionsAsync.mockResolvedValue(permission(false));
    await getPushToken(false, onOff);
    mocks.getPermissionsAsync.mockResolvedValue(permission(true));
    await getPushToken(false, onOff);
    mocks.getExpoPushTokenAsync.mockRejectedValueOnce(new Error("no token"));
    await expect(getPushToken(false, onOff)).rejects.toThrow("no token");
    expect(onOff.mock.calls).toEqual([[true], [false], [false]]);
  });

  it("AC-4: shows the banner for a push that arrives while the app is open", async () => {
    const behaviour = await handler?.handleNotification({} as Notifications.Notification);
    expect(behaviour).toMatchObject({ shouldShowBanner: true });
  });
});
