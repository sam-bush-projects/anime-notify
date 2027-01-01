import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { registerDevice, sendTestPush } from "./api";
import { getPushToken } from "./push-token";
import { runTestPush } from "./test-push";

// Expo builds the value into the app only where it is read by this exact name.
const baseUrl = process.env.EXPO_PUBLIC_API_URL;

export function App() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(baseUrl ? "" : "This build has no server address.");

  async function onPress(url: string) {
    setBusy(true);
    setMessage("");
    setMessage(
      await runTestPush({
        getPushToken,
        registerDevice: (pushToken) => registerDevice(url, pushToken),
        sendTestPush: (deviceKey) => sendTestPush(url, deviceKey),
      }),
    );
    setBusy(false);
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
        onPress={() => baseUrl && void onPress(baseUrl)}
        style={[styles.button, disabled && styles.disabled]}
      >
        <Text style={styles.buttonText}>Send a test push</Text>
      </Pressable>
      {/* Always rendered, so a screen reader hears the message change. */}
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
