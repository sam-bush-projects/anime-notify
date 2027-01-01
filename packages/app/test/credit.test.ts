import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Screen, SCREENS } from "../src/Screen";

const openURL = vi.hoisted(() => vi.fn<(url: string) => Promise<void>>(async () => {}));
vi.mock("react-native", () => ({
  Linking: { openURL },
  Pressable: "Pressable",
  StyleSheet: { create: <T>(styles: T) => styles },
  Text: "Text",
  View: "View",
}));

type Props = { children?: unknown; onPress?: () => void };
type Element = { type: unknown; props: Props };

/** Every element in the tree, with the components in it rendered. None may use hooks. */
function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (typeof node !== "object" || node === null) return [];
  const { type, props } = node as Element;
  if (typeof type === "function") return elements((type as (p: Props) => unknown)(props));
  return [node as Element, ...elements(props.children)];
}
const text = (node: unknown): string => {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(text).join("");
  const props = (node as Element | null | undefined)?.props;
  return props ? text(props.children) : "";
};

describe("first-version", () => {
  it.each(SCREENS)("AC-8: the %s screen has the credit, linked to AnimeSchedule", (name) => {
    openURL.mockClear();
    const link = elements(Screen({ name, children: null })).find(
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
