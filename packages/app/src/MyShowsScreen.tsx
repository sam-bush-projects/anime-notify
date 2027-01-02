import type { ReactNode } from "react";
import { FlatList, Linking, StyleSheet, Text } from "react-native";
import type { Follow } from "./api";
import { type MyShowsState, nextEpisodeText } from "./my-shows";
import { Screen } from "./Screen";
import { ShowRow } from "./ShowRow";
import { NOTIFICATIONS_OFF } from "./test-push";

type Props = {
  state: MyShowsState;
  off: boolean;
  onRetry: () => void;
  onChange: (show: Follow, followed: boolean) => void;
  children: ReactNode;
};

function statusText({ status, message, shows }: MyShowsState): string {
  if (message || shows.length) return message;
  return status === "loading" ? "Loading…" : "No shows yet. Search for a show to follow it.";
}

export function MyShowsScreen({ state, off, onRetry, onChange, children }: Props) {
  return (
    <Screen name="my-shows">
      {off ? (
        <>
          <Text style={styles.text}>{NOTIFICATIONS_OFF}</Text>
          <Text
            accessibilityRole="link"
            onPress={() => void Linking.openSettings().catch(() => {})}
            style={styles.link}
          >
            Open settings
          </Text>
        </>
      ) : null}
      {/* Always rendered, so screen readers hear it change. */}
      <Text accessibilityLiveRegion="polite" style={styles.text}>
        {statusText(state)}
      </Text>
      {state.status === "error" ? (
        <Text accessibilityRole="button" onPress={onRetry} style={styles.link}>
          Retry
        </Text>
      ) : null}
      <FlatList
        data={state.shows}
        keyExtractor={(show) => show.id}
        renderItem={({ item }) => (
          <ShowRow
            show={item}
            detail={item.nextEpisode === undefined ? undefined : nextEpisodeText(item.nextEpisode)}
            follows={state}
            onChange={onChange}
          />
        )}
        style={styles.list}
      />
      {children}
    </Screen>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 16, textAlign: "center", color: "#111" },
  link: { padding: 12, fontSize: 18, textAlign: "center", color: "#1a5fb4" },
  list: { flex: 1 },
});
