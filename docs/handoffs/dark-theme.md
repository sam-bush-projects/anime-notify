---
spec: docs/specs/dark-theme.md
---

# dark-theme: handoff

## Plan

Reviewed 2027-01-02 by the main session.

Slice 2: AC-5 → `packages/app/test/launch-screen.test.ts`, which compares `app.json` with `themeFor()`. Files: `packages/app/app.json` (the `expo-splash-screen` plugin), `package.json`, docs. Without the plugin, Expo's template draws a white launch screen in both modes. AC-6 is live.

## Slices

| #   | State     | Branch                                    | PR  |
| --- | --------- | ----------------------------------------- | --- |
| 1   | merged    | `claude/project-thread-ef24m3`            | 99  |
| 2   | in review | `claude/close-dark-theme-179890812328181` | 101 |

## Next session

Start line: `Close docs/specs/dark-theme.md after AC-6`, in a new session from latest main.

Now: branch `claude/close-dark-theme-179890812328181`, uncommitted files none once PR 101 has this commit, last `pnpm check` result quoted in the PR, next action: after the merge, build the app and have Sam check AC-6; then record the result, set the spec to `implemented` and delete this handoff.

Read: the spec's AC-6 and the "Launch screen app build" row in `docs/setup.md`.

Lessons: none that is not in `packages/app/AGENTS.md`.
