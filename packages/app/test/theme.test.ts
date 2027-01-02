import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { MyShowsScreen } from "../src/MyShowsScreen";
import { NO_SHOWS } from "../src/my-shows";
import { ShowRow } from "../src/ShowRow";
import { themeFor } from "../src/theme";
import { elements, text } from "./elements";

vi.mock("react-native", () => ({
  FlatList: "FlatList",
  Image: "Image",
  Linking: {},
  Pressable: "Pressable",
  StyleSheet: { create: <T>(styles: T) => styles },
  Text: "Text",
  View: "View",
}));

const LIGHT = {
  background: "#fff",
  text: "#111",
  quiet: "#555",
  link: "#1a5fb4",
  onLink: "#fff",
  statusBar: "dark-content",
};
const DARK = {
  background: "#121212",
  text: "#eee",
  quiet: "#b0b0b0",
  link: "#8ab4f8",
  onLink: "#121212",
  statusBar: "light-content",
};

/** WCAG 2 contrast ratio of two `#rgb` or `#rrggbb` colours. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const full = hex.length === 4 ? hex.replace(/[^#]/g, "$&$&") : hex;
    const [red, green, blue] = [1, 3, 5].map((at) => {
      const c = parseInt(full.slice(at, at + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

describe("dark-theme", () => {
  it.each([
    ["dark", DARK],
    ["light", LIGHT],
    [null, LIGHT],
    [undefined, LIGHT],
  ])("AC-1: the phone's setting %s chooses its colours and status bar", (scheme, expected) => {
    expect(themeFor(scheme)).toEqual(expected);
  });

  it.each(["light", "dark"])("AC-2: the %s theme's text is readable", (scheme) => {
    const theme = themeFor(scheme);
    for (const name of ["text", "quiet", "link"] as const) {
      expect(contrast(theme[name], theme.background), name).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(theme.onLink, theme.link), "button").toBeGreaterThanOrEqual(4.5);
  });

  it("AC-3: every text on My shows and a search result has a dark theme colour", () => {
    const theme = themeFor("dark");
    const show = { id: "a", title: "Followed show", image: null };
    const nextEpisode = { firstEpisode: 13, lastEpisode: 13, airsAt: "2027-01-09T01:00:00Z" };
    const state = {
      ...NO_SHOWS,
      shows: [{ ...show, nextEpisode }],
      status: "error" as const,
      message: "Can't reach the server.",
    };
    const onChange = () => {};
    const screen = elements(
      MyShowsScreen({ theme, state, off: true, onRetry: onChange, onChange, children: null }),
    );
    const list = screen.find(({ props }) => props.renderItem)!.props;
    const result = { ...show, id: "b", title: "Search result" };
    const texts = [
      ...screen,
      ...list.data!.flatMap((item) => elements(list.renderItem!({ item }))),
      ...elements(ShowRow({ theme, show: result, detail: "A service", follows: state, onChange })),
    ].filter(({ type }) => type === "Text");

    const shown = texts.map(({ props }) => text(props.children)).join("\n");
    for (const expected of [
      "My shows",
      "Notifications are off",
      "Open settings",
      state.message,
      "Retry",
      show.title,
      "Episode 13",
      "Unfollow",
      "Powered by AnimeSchedule.net",
      result.title,
      "A service",
      "\nFollow",
    ]) {
      expect(shown).toContain(expected);
    }
    for (const { props } of texts) {
      const style = Object.assign({}, ...[props.style].flat(Infinity).filter(Boolean)) as {
        color?: string;
      };
      expect([DARK.text, DARK.quiet, DARK.link], text(props.children)).toContain(style.color);
    }
  });

  it("AC-3: only theme.ts holds a colour value", () => {
    const colour =
      /#[\da-f]{3,8}\b|\b(rgb|hsl)a?\(|["'`](white|black|red|green|blue|gr[ae]y|yellow|orange|purple|pink|silver|navy)["'`]/i;
    const src = new URL("../src/", import.meta.url);
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter(
      (file) => /\.tsx?$/.test(file) && colour.test(readFileSync(new URL(file, src), "utf8")),
    );
    expect(files).toEqual(["theme.ts"]);
  });
});
