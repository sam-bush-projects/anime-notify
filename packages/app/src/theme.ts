/** The only file that holds colour values. No React Native import, so tests run without it. */
export type Theme = {
  background: string;
  text: string;
  /** Quiet text, and the search field's border. */
  quiet: string;
  /** Links, the selected tab and the button. */
  link: string;
  /** Text on the button. */
  onLink: string;
  statusBar: "light-content" | "dark-content";
};

const LIGHT: Theme = {
  background: "#fff",
  text: "#111",
  quiet: "#555",
  link: "#1a5fb4",
  onLink: "#fff",
  statusBar: "dark-content",
};

const DARK: Theme = {
  background: "#121212",
  text: "#eee",
  quiet: "#b0b0b0",
  link: "#8ab4f8",
  onLink: "#121212",
  statusBar: "light-content",
};

/** The theme for the phone's setting. Anything but dark is light, also no setting. */
export function themeFor(scheme: string | null | undefined): Theme {
  return scheme === "dark" ? DARK : LIGHT;
}
