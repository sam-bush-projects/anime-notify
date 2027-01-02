# packages/app

The phone app: Expo, Android only. It registers the phone, keeps its device key, searches shows, follows them, shows their next episodes and sends a test push. Two tabs: "My shows" and search.

## Commands

```sh
pnpm --filter @ai-bootstrap/app test   # its tests (also run by pnpm check)
pnpm --filter @ai-bootstrap/app exec expo config --json   # app.config.ts merged over app.json
EXPO_PUBLIC_API_URL=https://api.example.test pnpm --filter @ai-bootstrap/app exec expo export --platform android --output-dir <temp dir>   # bundle only
```

Builds run on EAS, started by a human (`docs/specs/first-version.md`, Live procedures).

## Map

| Path                    | What it is                                                           |
| ----------------------- | -------------------------------------------------------------------- |
| `index.ts`              | Entry: registers `App`.                                              |
| `src/App.tsx`           | Wiring and tabs. Registers and loads on start and return.            |
| `src/Screen.tsx`        | `Screen`: what `SCREENS` share, title and credit. No hooks.          |
| `src/MyShowsScreen.tsx` | "My shows": the list, notifications off, retry. No hooks.            |
| `src/SearchScreen.tsx`  | Search field and results.                                            |
| `src/ShowRow.tsx`       | One show with its follow button, on both screens. No hooks.          |
| `src/theme.ts`          | `themeFor()`: the light and dark colours.                            |
| `src/my-shows.ts`       | `createMyShows()`: followed shows. `nextEpisodeText()`.              |
| `src/api.ts`            | One function per server call, and `ApiError`.                        |
| `src/search.ts`         | `createSearch()`: wait for typing to stop, keep the last answer.     |
| `src/push-token.ts`     | `getPushToken(ask)`: channel, permission, token. The handler.        |
| `src/device-store.ts`   | `loadDevice()`, `saveDevice()`: the key and last sent token.         |
| `src/registration.ts`   | `createRegistration()`: register, send a changed token, redo on 401. |
| `src/test-push.ts`      | `runRegistration()`, `runTestPush()`, `failureMessage()`.            |
| `app.config.ts`         | Adds the Firebase file from `GOOGLE_SERVICES_JSON` to `app.json`.    |
| `assets/`               | The icons. Each `.png` is drawn from the `.svg` beside it.           |
| `eas.json`              | The `preview` build profile.                                         |

## Specs

- `docs/specs/first-version.md`, slice 3 → `test/api.test.ts`, `test/push-token.test.ts`, `test/test-push.test.ts` (AC-4)
- `docs/specs/first-version.md`, slice 5 → `test/registration.test.ts`, `test/device-store.test.ts`, and the AC-3 tests in the other files (AC-3, AC-22)
- `docs/specs/first-version.md`, slice 7 → `test/search.test.ts`, `test/credit.test.ts`, and the AC-7 and AC-3 tests in the other files (AC-7, AC-8, AC-3)
- `docs/specs/first-version.md`, slice 8 → the AC-9 tests in `test/api.test.ts` (AC-9)
- `docs/specs/first-version.md`, slice 9 → `test/my-shows.test.ts`, and the AC-7 and AC-8 tests in `search.test.ts` and `credit.test.ts` (AC-25)
- `docs/specs/first-version.md`, slice 11 → the AC-12 tests in `test/my-shows.test.ts` (AC-12)
- `docs/specs/dark-theme.md`, slice 1 → `test/theme.test.ts` (AC-1, AC-2, AC-3)
- `docs/specs/dark-theme.md`, slice 2 → `test/launch-screen.test.ts` (AC-5)

## Gotchas

- No `.js` ending on imports here: Metro can't map it to a `.ts` file.
- Only `src/push-token.ts` imports `expo-notifications`. Logic stays out of `App.tsx`, so tests run without React Native.
- Only `src/device-store.ts` imports `expo-secure-store`. Its plugin in `app.json` keeps the key out of Android's backup.
- Only a start or a tap may ask for notification permission. A return to the front never does.
- The server sends on the Android channel `episodes`. Keep that id.
- Read `process.env.EXPO_PUBLIC_API_URL` by that literal name, or Expo does not build it into the app.
- `eas build` needs `EAS_NO_VCS=1`: EAS refuses this repo's SHA-256 commit ids.
- Hermes may lack `AbortSignal.timeout`.
- Unit tests don't prove Hermes's `Intl` time zone text. Check it on a phone.
- Every screen is built on `Screen`, and its name is in `SCREENS`. `credit.test.ts` calls it as a function, so it has no hooks.
- Android draws under its bars and the keyboard: `App.tsx` pads for them, without a safe-area library.
- In `src/`, colour values live only in `theme.ts`; a test scans `src/`, comments included. Components take a required `theme` prop. Only a phone proves the light and dark switch.
- Android draws the notification and monochrome icons from transparency alone: keep them white on transparent, or they show as a solid square.
- An icon or launch screen change needs a new app build. `app.json` repeats the two background colours of `theme.ts` for the launch screen; a test compares them.
- Unit tests don't prove the native side or the EAS build. AC-4 (live) does.
