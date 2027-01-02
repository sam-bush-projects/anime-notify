import { useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput } from "react-native";
import type { Follow, Show } from "./api";
import type { MyShowsState } from "./my-shows";
import { Screen } from "./Screen";
import { createSearch, type SearchState } from "./search";
import { ShowRow } from "./ShowRow";

type Props = {
  /** Null when there is no server to ask. */
  search: ((query: string) => Promise<Show[]>) | null;
  follows: MyShowsState;
  onChange: (show: Follow, followed: boolean) => void;
};

function statusText(state: SearchState): string {
  if (state.status === "loading") return "Searching…";
  if (state.status === "empty") return "No shows found.";
  if (state.status === "results") return `Shows found: ${state.shows.length}`;
  return state.status === "error" ? state.message : "";
}

export function SearchScreen({ search, follows, onChange }: Props) {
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
        renderItem={({ item }) => (
          <ShowRow
            show={item}
            detail={item.services.join(", ")}
            follows={follows}
            onChange={onChange}
          />
        )}
        style={styles.list}
      />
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
});
