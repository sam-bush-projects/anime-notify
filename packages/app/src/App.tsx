import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  KeyboardAvoidingView,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { registerDevice, searchShows, sendTestPush, updatePushToken } from "./api";
import { loadDevice, saveDevice } from "./device-store";
import { getPushToken } from "./push-token";
import { createRegistration } from "./registration";
import { SearchScreen } from "./SearchScreen";
import { runRegistration, runTestPush } from "./test-push";

// Expo builds the value into the app only where it is read by this exact name.
const baseUrl = process.env.EXPO_PUBLIC_API_URL;

const connect = (url: string, onReset: (message: string) => void) =>
  createRegistration({
    getPushToken,
    registerDevice: (pushToken) => registerDevice(url, pushToken),
    updatePushToken: (key, pushToken) => updatePushToken(url, key, pushToken),
    load: loadDevice,
    save: saveDevice,
    onReset,
  });

export function App() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(baseUrl ? "" : "This build has no server address.");
  const [reset, setReset] = useState("");
  const [registration] = useState(() => (baseUrl ? connect(baseUrl, setReset) : null));
  // A ref: the AppState listener would see stale state.
  const running = useRef(false);
  // A return to the front that came while a task ran.
  const returned = useRef(false);

  /** One task at a time. A task returns the message to show. A tap's message outlives a return. */
  const run = useCallback(
    async (task: () => Promise<string>, tapped = false) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      setMessage("");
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

  useEffect(() => {
    if (!registration) return;
    const register = (ask: boolean) =>
      void run(() => runRegistration(() => registration.register(ask)));
    register(true);
    // Never asks here: Android's dialog itself leaves the front and returns, which could loop.
    const listener = AppState.addEventListener("change", (state) => {
      // Cleared on leaving, so a reset that happens in the background still shows on return.
      if (state === "background") setReset("");
      if (state !== "active") return;
      if (running.current) returned.current = true;
      else register(false);
    });
    return () => listener.remove();
  }, [registration, run]);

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
  return (
    // Android draws the app under its bars and the keyboard.
    <KeyboardAvoidingView behavior="padding" style={styles.fill}>
      <View style={styles.insets}>
        <SearchScreen search={search}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled, busy }}
            disabled={disabled}
            onPress={() => baseUrl && onPress(baseUrl)}
            style={[styles.button, disabled && styles.disabled]}
          >
            <Text style={styles.buttonText}>Send a test push</Text>
          </Pressable>
          {/* Two lines, so a message never hides the reset. Always rendered, for screen readers. */}
          <Text accessibilityLiveRegion="polite" style={styles.message}>
            {reset}
          </Text>
          <Text accessibilityLiveRegion="polite" style={styles.message}>
            {message}
          </Text>
        </SearchScreen>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "#fff" },
  // 48 is Android's tallest navigation bar, the three buttons.
  insets: { flex: 1, paddingTop: StatusBar.currentHeight ?? 0, paddingBottom: 48 },
  button: { padding: 12, borderRadius: 8, backgroundColor: "#1a5fb4" },
  disabled: { opacity: 0.5 },
  buttonText: { fontSize: 18, textAlign: "center", color: "#fff" },
  message: { fontSize: 16, textAlign: "center", color: "#111" },
});
