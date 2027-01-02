import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import {
  type Follow,
  followShow,
  listFollows,
  registerDevice,
  searchShows,
  sendTestPush,
  unfollowShow,
  updatePushToken,
} from "./api";
import { loadDevice, saveDevice } from "./device-store";
import { createMyShows, type MyShowsState, NO_SHOWS } from "./my-shows";
import { MyShowsScreen } from "./MyShowsScreen";
import { getPushToken } from "./push-token";
import { createRegistration } from "./registration";
import { SCREENS } from "./Screen";
import { SearchScreen } from "./SearchScreen";
import { NOTIFICATIONS_OFF, runRegistration, runTestPush } from "./test-push";
import { themeFor } from "./theme";

// Expo builds the value into the app only where it is read by this exact name.
const baseUrl = process.env.EXPO_PUBLIC_API_URL;

const TABS = { "my-shows": "My shows", search: "Search" };

function connect(
  url: string,
  onReset: (message: string) => void,
  onOff: (off: boolean) => void,
  onShows: (state: MyShowsState) => void,
) {
  const registration = createRegistration({
    getPushToken: (ask) => getPushToken(ask, onOff),
    registerDevice: (pushToken) => registerDevice(url, pushToken),
    updatePushToken: (key, pushToken) => updatePushToken(url, key, pushToken),
    load: loadDevice,
    save: saveDevice,
    onReset: (message) => {
      onReset(message);
      void myShows.load();
    },
  });
  const myShows = createMyShows({
    list: () => registration.request((key) => listFollows(url, key)),
    follow: (id) => registration.request((key) => followShow(url, key, id)),
    unfollow: (id) => registration.request((key) => unfollowShow(url, key, id)),
    onState: onShows,
  });
  return { registration, myShows };
}

export function App() {
  // Renders again when the phone's setting changes. Nothing remounts, so a search stays.
  const theme = themeFor(useColorScheme());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(baseUrl ? "" : "This build has no server address.");
  const [reset, setReset] = useState("");
  const [off, setOff] = useState(false);
  const [follows, setFollows] = useState(NO_SHOWS);
  const [tab, setTab] = useState<(typeof SCREENS)[number]>("my-shows");
  const [api] = useState(() => (baseUrl ? connect(baseUrl, setReset, setOff, setFollows) : null));
  const registration = api?.registration;
  const [followProblem, setFollowProblem] = useState("");
  // A ref: the AppState listener would see stale state.
  const running = useRef(false);
  // A return to the front, or a Retry, that came while a task ran.
  const returned = useRef(false);

  /** One task at a time. A task returns the message to show. A tap's message outlives a return. */
  const run = useCallback(
    async (task: () => Promise<string>, tapped = false) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      setMessage("");
      setFollowProblem("");
      let text = await task();
      while (registration && returned.current) {
        returned.current = false;
        const problem = await runRegistration(() => registration.register(false));
        text = problem || (tapped ? text : "");
      }
      setMessage(text);
      running.current = false;
      setBusy(false);
    },
    [registration],
  );

  /** Registers and loads the list, in that order, so the permission question comes first. */
  const refresh = useCallback(
    (ask: boolean) => {
      if (!api) return;
      if (running.current) returned.current = true;
      else void run(() => runRegistration(() => api.registration.register(ask)));
      void api.myShows.load();
    },
    [api, run],
  );

  useEffect(() => {
    refresh(true);
    // Never asks here: Android's dialog itself leaves the front and returns, which could loop.
    const listener = AppState.addEventListener("change", (state) => {
      // Cleared on leaving, so a reset that happens in the background still shows on return.
      if (state === "background") setReset("");
      if (state === "active") refresh(false);
    });
    return () => listener.remove();
  }, [refresh]);

  const onChange = (show: Follow, followed: boolean) =>
    void api?.myShows.setFollowed(show, followed).then(setFollowProblem);

  function onPress(url: string) {
    if (!registration) return;
    void run(
      () =>
        runTestPush({
          register: () => registration.register(true),
          sendTestPush: () => registration.request((key) => sendTestPush(url, key)),
        }),
      true,
    );
  }

  const search =
    registration && baseUrl
      ? (query: string) => registration.request((key) => searchShows(baseUrl, key, query))
      : null;
  const disabled = busy || !baseUrl;
  // Both screens stay mounted, so a search survives a switch.
  const hidden = (name: (typeof SCREENS)[number]) => [styles.fill, tab !== name && styles.hidden];
  return (
    // Android draws the app under its bars and the keyboard.
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.fill, { backgroundColor: theme.background }]}
    >
      <StatusBar barStyle={theme.statusBar} />
      <View style={styles.insets}>
        <View style={hidden("my-shows")}>
          <MyShowsScreen
            theme={theme}
            state={follows}
            off={off}
            onRetry={() => refresh(false)}
            onChange={onChange}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled, busy }}
              disabled={disabled}
              onPress={() => baseUrl && onPress(baseUrl)}
              style={[styles.button, { backgroundColor: theme.link }, disabled && styles.disabled]}
            >
              <Text style={[styles.buttonText, { color: theme.onLink }]}>Send a test push</Text>
            </Pressable>
          </MyShowsScreen>
        </View>
        <View style={hidden("search")}>
          <SearchScreen theme={theme} search={search} follows={follows} onChange={onChange} />
        </View>
        {/* Two lines, so a message never hides the reset. Always rendered, for screen readers. */}
        <Text accessibilityLiveRegion="polite" style={[styles.message, { color: theme.text }]}>
          {reset}
        </Text>
        <Text accessibilityLiveRegion="polite" style={[styles.message, { color: theme.text }]}>
          {followProblem || (tab === "my-shows" && message === NOTIFICATIONS_OFF ? "" : message)}
        </Text>
        <View accessibilityRole="tablist" style={styles.tabs}>
          {SCREENS.map((name) => (
            <Pressable
              key={name}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === name }}
              onPress={() => {
                Keyboard.dismiss();
                setTab(name);
              }}
              style={styles.tab}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: theme.quiet },
                  tab === name && [styles.selected, { color: theme.link }],
                ]}
              >
                {TABS[name]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // 48 is Android's tallest navigation bar, the three buttons.
  insets: { flex: 1, paddingTop: StatusBar.currentHeight ?? 0, paddingBottom: 48 },
  hidden: { display: "none" },
  button: { padding: 12, borderRadius: 8 },
  disabled: { opacity: 0.5 },
  buttonText: { fontSize: 18, textAlign: "center" },
  message: { paddingHorizontal: 24, fontSize: 16, textAlign: "center" },
  tabs: { flexDirection: "row" },
  tab: { flex: 1, padding: 12 },
  tabText: { fontSize: 16, textAlign: "center" },
  selected: { fontWeight: "bold" },
});
