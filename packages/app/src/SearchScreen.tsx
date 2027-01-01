import { type ReactNode, useEffect, useState } from "react";
import { FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { Show } from "./api";
import { Screen } from "./Screen";
import { createSearch, type SearchState } from "./search";

type Props = {
  /** Null when there is no server to ask. */
  search: ((query: string) => Promise<Show[]>) | null;
  /** Shown between the results and the footer. */
  children: ReactNode;
};

function statusText(state: SearchState): string {
  if (state.status === "loading") return "Searching…";
  if (state.status === "empty") return "No shows found.";
  if (state.status === "results") return `Shows found: ${state.shows.length}`;
  return state.status === "error" ? state.message : "";
}

const renderShow = ({ item }: { item: Show }) => (
  <View accessible style={styles.show}>
    {item.image ? <Image source={{ uri: item.image }} style={styles.image} /> : null}
    <View style={styles.details}>
      <Text style={styles.showTitle}>{item.title}</Text>
      <Text style={styles.services}>{item.services.join(", ")}</Text>
    </View>
  </View>
);

export function SearchScreen({ search, children }: Props) {
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const [box] = useState(() => search && createSearch({ search, onState: setState }));
  useEffect(() => () => box?.stop(), [box]);

  return (
    <Screen name="search">
      <TextInput
        accessibilityLabel="Search for a show"
        autoCorrect={false}
        editable={box !== null}
        maxLength={200}
        onChangeText={box?.type}
        placeholder="Search for a show"
        placeholderTextColor="#555"
        returnKeyType="search"
        style={styles.input}
      />
      {/* Always rendered, so screen readers hear it change. */}
      <Text accessibilityLiveRegion="polite" style={styles.status}>
        {statusText(state)}
      </Text>
      {state.status === "error" ? (
        <Pressable accessibilityRole="button" onPress={box?.retry} style={styles.retry}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      ) : null}
      <FlatList
        data={state.status === "results" ? state.shows : []}
        keyExtractor={(show) => show.id}
        keyboardShouldPersistTaps="handled"
        renderItem={renderShow}
        style={styles.list}
      />
      {children}
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    padding: 12,
    borderWidth: 1,
    borderColor: "#555",
    borderRadius: 8,
    fontSize: 16,
    color: "#111",
  },
  status: { fontSize: 16, textAlign: "center", color: "#111" },
  retry: { padding: 12 },
  retryText: { fontSize: 18, textAlign: "center", color: "#1a5fb4" },
  list: { flex: 1 },
  show: { flexDirection: "row", gap: 12, paddingVertical: 8 },
  image: { width: 48, height: 68, borderRadius: 4 },
  details: { flex: 1 },
  showTitle: { fontSize: 16, color: "#111" },
  services: { fontSize: 14, color: "#555" },
});
