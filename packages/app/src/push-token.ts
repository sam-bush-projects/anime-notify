import * as Notifications from "expo-notifications";

// Without a handler, a push that arrives while the app is open may not show.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/**
 * The Expo push token, or null when the person does not allow notifications.
 * With `ask` false, it never shows the permission dialog. `onOff` hears if notifications are off.
 */
export async function getPushToken(
  ask = true,
  onOff: (off: boolean) => void = () => {},
): Promise<string | null> {
  // The server sends on this channel. Android asks for permission only once a channel exists.
  await Notifications.setNotificationChannelAsync("episodes", {
    name: "Episodes",
    importance: Notifications.AndroidImportance.HIGH,
  });
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && ask) permission = await Notifications.requestPermissionsAsync();
  onOff(!permission.granted);
  if (!permission.granted) return null;
  return (await Notifications.getExpoPushTokenAsync()).data;
}
