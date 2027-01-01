import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { registerDevice, sendTestPush, updatePushToken } from "./api";
import { loadDevice, saveDevice } from "./device-store";
import { getPushToken } from "./push-token";
import { createRegistration } from "./registration";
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

  /** One task at a time. A task returns the message to show. */
  const run = useCallback(async (task: () => Promise<string>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage("");
    setMessage(await task());
    running.current = false;
    setBusy(false);
  }, []);

  useEffect(() => {
    if (!registration) return;
    const register = (ask: boolean) =>
      void run(() => runRegistration(() => registration.register(ask)));
    register(true);
    // Never asks here: Android's dialog itself leaves the front and returns, which could loop.
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") register(false);
    });
    return () => listener.remove();
  }, [registration, run]);

  function onPress(url: string) {
    if (!registration) return;
    void run(() =>
      runTestPush({
        register: () => registration.register(true),
        sendTestPush: () => registration.request((key) => sendTestPush(url, key)),
      }),
    );
  }

  const disabled = busy || !baseUrl;
  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>
        Anime Notify
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, busy }}
        disabled={disabled}
        onPress={() => baseUrl && onPress(baseUrl)}
        style={[styles.button, disabled && styles.disabled]}
      >
        <Text style={styles.buttonText}>Send a test push</Text>
      </Pressable>
      {/* Always rendered, so a screen reader hears a message change. */}
      {/* Its own line, so a later message doesn't hide it. */}
      <Text accessibilityLiveRegion="polite" style={styles.message}>
        {reset}
      </Text>
      <Text accessibilityLiveRegion="polite" style={styles.message}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "center", padding: 24, gap: 24, backgroundColor: "#fff" },
  title: { fontSize: 28, fontWeight: "bold", textAlign: "center", color: "#111" },
  button: { padding: 16, borderRadius: 8, backgroundColor: "#1a5fb4" },
  disabled: { opacity: 0.5 },
  buttonText: { fontSize: 18, textAlign: "center", color: "#fff" },
  message: { fontSize: 16, textAlign: "center", color: "#111" },
});
