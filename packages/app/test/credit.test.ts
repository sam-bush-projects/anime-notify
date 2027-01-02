import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Screen, SCREENS } from "../src/Screen";
import { themeFor } from "../src/theme";
import { elements, text } from "./elements";

const openURL = vi.hoisted(() => vi.fn<(url: string) => Promise<void>>(async () => {}));
vi.mock("react-native", () => ({
  Linking: { openURL },
  Pressable: "Pressable",
  StyleSheet: { create: <T>(styles: T) => styles },
  Text: "Text",
  View: "View",
}));

describe("first-version", () => {
  it('AC-8: "My shows" is one of the screens', () => {
    expect(SCREENS).toContain("my-shows");
  });

  it.each(SCREENS)("AC-8: the %s screen has the credit, linked to AnimeSchedule", (name) => {
    openURL.mockClear();
    const link = elements(Screen({ name, theme: themeFor("light"), children: null })).find(
      ({ props }) => props.onPress && text(props.children) === "Powered by AnimeSchedule.net",
    );
    expect(link).toBeDefined();
    link!.props.onPress!();
    expect(openURL.mock.calls).toEqual([["https://animeschedule.net"]]);
  });

  it.each(SCREENS)("AC-8: the %s screen is built on the shared footer", (name) => {
    const file = `${name.replace(/(^|-)(\w)/g, (_, _dash, letter: string) => letter.toUpperCase())}Screen.tsx`;
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    expect(source).toContain(`<Screen name="${name}"`);
  });
});
