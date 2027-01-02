import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import app from "../app.json";
import { themeFor } from "../src/theme";

type Splash = { backgroundColor?: string; image?: string; dark?: { backgroundColor?: string } };

describe("dark-theme", () => {
  it("AC-5: the launch screen has the app's background in light and dark, and its icon", () => {
    const plugin = app.expo.plugins.find(
      (entry) => Array.isArray(entry) && entry[0] === "expo-splash-screen",
    );
    expect(plugin).toBeDefined();
    const splash = plugin![1] as Splash;
    expect(splash.backgroundColor).toBe(themeFor("light").background);
    expect(splash.dark?.backgroundColor).toBe(themeFor("dark").background);
    expect(splash.image).toBe(app.expo.icon);
    expect(existsSync(new URL(`../${splash.image}`, import.meta.url))).toBe(true);
  });
});
