import type { ReactNode } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

export const SCREENS = ["my-shows", "search"] as const;

const TITLES = { "my-shows": "My shows", search: "Anime Notify" };

type Props = { name: (typeof SCREENS)[number]; children: ReactNode };

/** What every screen shares: the title and the credit the API terms require. No hooks. */
export function Screen({ name, children }: Props) {
  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>
        {TITLES[name]}
      </Text>
      {children}
      <Pressable
        accessibilityRole="link"
        onPress={() => void Linking.openURL("https://animeschedule.net").catch(() => {})}
        style={styles.credit}
      >
        <Text style={styles.creditText}>Powered by AnimeSchedule.net</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 24, paddingTop: 12, gap: 8 },
  title: { fontSize: 28, fontWeight: "bold", textAlign: "center", color: "#111" },
  credit: { padding: 12 },
  creditText: {
    fontSize: 14,
    textAlign: "center",
    textDecorationLine: "underline",
    color: "#1a5fb4",
  },
});
