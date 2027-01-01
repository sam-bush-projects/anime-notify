# packages/app

The phone app: Expo, Android only. It registers the phone and sends a test push.

## Commands

```sh
pnpm --filter @ai-bootstrap/app test   # its tests (also run by pnpm check)
pnpm --filter @ai-bootstrap/app exec expo config --json   # app.config.ts merged over app.json
EXPO_PUBLIC_API_URL=https://api.example.test pnpm --filter @ai-bootstrap/app exec expo export --platform android --output-dir <temp dir>   # bundle only
```

Builds run on EAS, started by a human (`docs/specs/first-version.md`, Live procedures).

## Map

| Path                | What it is                                                             |
| ------------------- | ---------------------------------------------------------------------- |
| `index.ts`          | Entry: registers `App`.                                                |
| `src/App.tsx`       | The one screen. Reads `EXPO_PUBLIC_API_URL`.                           |
| `src/api.ts`        | `registerDevice()`, `updatePushToken()`, `sendTestPush()`, `ApiError`. |
| `src/push-token.ts` | `getPushToken()`: channel, permission, token. The handler.             |
| `src/test-push.ts`  | `runTestPush()`: the two calls, and the message to show.               |
| `app.config.ts`     | Adds the Firebase file from `GOOGLE_SERVICES_JSON` to `app.json`.      |
| `eas.json`          | The `preview` build profile.                                           |

## Specs

- `docs/specs/first-version.md`, slice 3 → `test/api.test.ts`, `test/push-token.test.ts`, `test/test-push.test.ts` (AC-4)

## Gotchas

- No `.js` ending on imports here: Metro can't map it to a `.ts` file.
- Only `src/push-token.ts` imports `expo-notifications`. Logic stays out of `App.tsx`, so tests run without React Native.
- The server sends on the Android channel `episodes`. Keep that id.
- Read `process.env.EXPO_PUBLIC_API_URL` by that literal name, or Expo does not build it into the app.
- `eas build` needs `EAS_NO_VCS=1`: EAS refuses this repo's SHA-256 commit ids.
- Hermes may lack `AbortSignal.timeout`.
- Unit tests don't prove the native side or the EAS build. AC-4 (live) does.
