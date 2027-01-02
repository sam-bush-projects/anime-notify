import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { Follow } from "./api";
import type { MyShowsState } from "./my-shows";
import type { Theme } from "./theme";

type Props = {
  theme: Theme;
  show: Follow;
  detail?: string | undefined;
  follows: MyShowsState;
  onChange: (show: Follow, followed: boolean) => void;
};

/** One show with its follow button. No hooks. */
export function ShowRow({ theme, show, detail, follows, onChange }: Props) {
  const followed = follows.shows.some(({ id }) => id === show.id);
  const busy = follows.busy.includes(show.id);
  const label = followed ? "Unfollow" : "Follow";
  return (
    <View style={styles.show}>
      {/* The button stays outside: an accessible row would hide it from a screen reader. */}
      <View accessible style={styles.about}>
        {show.image ? <Image source={{ uri: show.image }} style={styles.image} /> : null}
        <View style={styles.details}>
          <Text style={[styles.title, { color: theme.text }]}>{show.title}</Text>
          {detail === undefined ? null : (
            <Text style={[styles.detail, { color: theme.quiet }]}>{detail}</Text>
          )}
        </View>
      </View>
      <Pressable
        accessibilityLabel={`${label} ${show.title}`}
        accessibilityRole="button"
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={() => onChange(show, !followed)}
        style={{ padding: 12, opacity: busy ? 0.5 : 1 }}
      >
        <Text style={[styles.buttonText, { color: theme.link }]}>{label}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  show: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  about: { flex: 1, flexDirection: "row", gap: 12 },
  image: { width: 48, height: 68, borderRadius: 4 },
  details: { flex: 1 },
  title: { fontSize: 16 },
  detail: { fontSize: 14 },
  buttonText: { fontSize: 16 },
});
