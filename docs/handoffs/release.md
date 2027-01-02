---
spec: none
---

# release: handoff

The first version works on Sam's phone. These follow-ups from `docs/specs/first-version.md` wait for the release spec, which nobody has written yet.

## Next session

Start line: `Write the release spec`, in a new session from latest main, when Sam asks for it. Follow `grill-me` or `write-spec`.

Now: branch none, uncommitted files none, last `pnpm check` passed, next action: Sam decides when to start the release spec.

Read: the spec's Scope (**Out**, the release line), `packages/app/AGENTS.md`, `packages/server/AGENTS.md`.

Lessons:

- The app has an icon since PR 97. Nobody has checked that the status bar shows its white outline, not a solid square (`docs/setup.md`, "App icon build").
- The launch screen is still white when the phone is in dark mode, so the app flashes white as it opens. `docs/specs/dark-theme.md` left it out. A fix changes the launch screen settings in `app.json`.
- Nobody has checked the dark theme with Android's three navigation buttons: they may keep their old colour until a restart after a live switch.
- Expo's template asks for `SYSTEM_ALERT_WINDOW` and storage permissions the app doesn't use. Block them in `app.json`.
- `dueAlerts()` runs every minute, and each time it scans the whole `follows` table and reads the timetable entries of every followed show. If D1's daily row reads become a limit, narrow both, for example by starting from the entries whose time is near. Keep every listing of an episode in it, or an earlier one could alert.
- The cloud environment calls AnimeSchedule with its own saved token, so real responses can be fetched with `curl`.
- In a cloud session the default Node is 22: `nvm install`, then put its `bin` first in `PATH` in every shell, in the agents' too.
- `pnpm slice:size` counts tests. Plan them inside the cap: in the first version they were about half of a slice.
