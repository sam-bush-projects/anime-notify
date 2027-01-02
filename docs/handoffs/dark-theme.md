---
spec: docs/specs/dark-theme.md
---

# dark-theme: handoff

## Plan

Reviewed 2027-01-02 by the main session.

AC → test, all unit tier in `packages/app/test/theme.test.ts`, in `describe("dark-theme")`:

- AC-1: `it.each` over `dark`, `light`, `null`, `undefined`: the exact hex values of the spec, written as literals, and the status bar style.
- AC-2: a WCAG contrast function in the test; four pairs per theme: text, quiet and link on the background, `onLink` on `link`.
- AC-3: `MyShowsScreen` (a show with `nextEpisode`, `off`, an error with a message) and `ShowRow` with a `detail`, in the dark theme: the flattened `style` of every `Text` ends in a dark colour, and no colour fails. The expected texts are found, so an empty tree can't pass. A scan of `src/` for hex, `rgb(`, `hsl(` and named colours finds only `theme.ts`.
- AC-4 is live.

Files, in order:

1. Tests: `style?: unknown` in `test/elements.ts`; `theme.test.ts`; `theme: themeFor("light")` at the three calls in `credit.test.ts` and `my-shows.test.ts`, no assertion changed.
2. `src/theme.ts`, no React Native import: `type Theme = { background; text; quiet; link; onLink; statusBar: "light-content" | "dark-content" }`, `themeFor(scheme: string | null | undefined): Theme`. Only `"dark"` gives dark.
3. `Screen`, `ShowRow`, `MyShowsScreen`, `SearchScreen`: a required `theme` prop. Layout stays in `StyleSheet`; colours go inline, `style={[styles.text, { color: theme.text }]}`.
4. `App.tsx`: `themeFor(useColorScheme())` once. Status bar, root and tab backgrounds, button, messages, tabs; the selected tab's colour comes last. No theme-based `key`: it would remount the screens and lose the search.
5. Docs: package `AGENTS.md`, spec index, `docs/setup.md`.

Decisions: a required prop, not a hook or context, because tests call the components as functions (no hooks) and typecheck catches a forgotten one. `SearchScreen` and `App` use hooks, so no unit test draws them; the source scan, the review and AC-4 cover them. No `app.json` change: Expo's Android template has `uiMode` in `configChanges`, so a switch does not restart the app.

Risks: Android's three navigation buttons may keep their old colour until a restart after a live switch. Look during AC-4.

## Slices

| #   | State     | Branch                         | PR  |
| --- | --------- | ------------------------------ | --- |
| 1   | in review | `claude/project-thread-ef24m3` |     |

## Next session

Start line: `Close docs/specs/dark-theme.md after AC-4`, in a new session from latest main.

Now: branch `claude/project-thread-ef24m3`, uncommitted files none once this PR is open, last `pnpm check` result quoted in the PR, next action: after the merge, Sam builds the app and checks AC-4 on a phone; then record the result, set the spec to `implemented` and delete this handoff.

Read: the spec's AC-4 and the dark theme row in `docs/setup.md`.

Lessons: the launch screen still flashes white in dark mode. It is out of this spec's scope; the app icon work changes the same settings.
