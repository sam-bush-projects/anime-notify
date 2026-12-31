---
spec: docs/specs/first-version.md
---

# first-version: handoff

## Plan

Reviewed 2026-12-27 by the main session. Slices 1 to 3 (slice 3 on 2026-12-29); plan each later slice before building it.

### Slice 1

AC → test, all unit tier in `packages/server/test/`:

- AC-1 → `devices.test.ts`: a valid token gives 201 and a key, and no column of any row holds the key, only its SHA-256; no token (empty body or `{}`) gives 201 and stores a null token; a malformed token or invalid JSON gives 400 and stores nothing.
- AC-2 → `test-push.test.ts`: one message to that device's token and 202; no push token gives 409 and sends nothing; a missing or unknown key gives 401 and sends nothing, with `it.each` over the exported `KEYED_ROUTES`. Also: Expo failing (throw, non-2xx or an error ticket) gives 502, and the log never holds the push token.

Files, in order:

1. Scaffold `packages/server` (`add-package`), `wrangler.jsonc` (D1 binding `DB`), root ignores for `.wrangler/`.
2. Tests, with `test/helpers.ts`: D1 faked by the real migrations on Node's `node:sqlite`, and a recording `send`.
3. `migrations/0001_devices.sql`: `devices(key_hash TEXT PRIMARY KEY, push_token TEXT UNIQUE)`.
4. `src/device-key.ts` (key, hash, token check), `src/devices.ts` (`register`, `findDevice`), `src/push.ts` (one Expo request with an array of messages, 10 s timeout), `src/index.ts` (`handle(request, env, send)`, `KEYED_ROUTES`, `GET /health`, 404).
5. Docs: package `AGENTS.md`, root `AGENTS.md`, `.github/security-paths.txt`.

Decisions: the body field is `pushToken`. Registering a token again replaces the old row (slice 4 tests it). The router checks the key once, for every keyed route. Types from `@cloudflare/workers-types` are imported by name; no `Buffer` or `process` in `src/`.

Risks: the fakes don't prove D1's own limits or that Expo delivers; AC-4 does. Slice 1 has no request limits (see the spec's Slices), so nobody deploys before slice 2 merges.

### Slice 2

AC → test, all unit tier in `packages/server/test/limits.test.ts`:

- AC-21: from one address, 10 registrations give 201 and the 11th gives 429 and stores nothing; another address still gets 201. Two IPv6 addresses in one /64, in compressed and full spelling, share a limit; two in different /64s don't. The same three checks for the 6th test push, which sends nothing. A minute later the address is let through again.
- AC-26: from one address, 60 requests mixed over `GET /health`, an unknown path and a wrong method on a known path get their usual answer, and the 61st gives 429, with a valid key and without one. A test push without a valid key gives 401 five times, then 429: the limit comes before the key check.
- Not tied to one criterion: `GET /health` gives 200 `{ ok: true }`; an unknown path gives 404. Name them AC-26, as what the limit lets through.
- Body cap (named AC-1, in `devices.test.ts`): a body over 1,024 bytes gives 400 and stores nothing, also when it is valid JSON with a valid token and has no `Content-Length`. A normal token still gives 201.

Files, in order:

1. `test/helpers.ts`: fake limiters built from the `ratelimits` in `wrangler.jsonc` (parse it with `typescript`'s JSONC reader), so a wrong number or a missing binding fails a test. Counters are per `namespace_id` and key, so a shared id fails too. Like Cloudflare: allowed while the count is below the limit, and a refused call doesn't count. `call` takes an `ip`, sent as `CF-Connecting-IP`, with a default.
2. `wrangler.jsonc`: `ratelimits` `LIMIT_REGISTER` (10), `LIMIT_TEST_PUSH` (5), `LIMIT_OTHER` (60), each `period: 60` with its own `namespace_id`.
3. `src/limits.ts`: `isOverLimit(env, route, request)`. It picks one limiter by route, `LIMIT_OTHER` for everything not named, and keys it by address, IPv6 by its /64.
4. `src/index.ts`: one check at the top of `handle()`, before the key check and the database. The body cap in `postDevices` counts bytes while it reads and stops at the cap.
5. Docs: package `AGENTS.md` and the status line of the root `AGENTS.md`.

Decisions: the search limit (30) comes with the search route in slice 5. Too large a body gives 400, which the spec's API table already has. Requests with no `CF-Connecting-IP` share one count; Cloudflare always sets it.

Risks: Cloudflare counts per location and approximately, so a burst can pass a limit; the spec accepts that. The fake doesn't prove the real binding.

### Slice 3

AC-4 is live. Its parts are proved by unit tests in `packages/app/test/`, named AC-4:

- `api.test.ts`, with an injected `fetch`: `registerDevice` sends `POST <base>/devices` with JSON `{ pushToken }` and returns the `deviceKey` of a 201; `sendTestPush` sends `POST <base>/test-push` with `Authorization: Bearer <key>` and resolves on 202. Any other status rejects with an `ApiError` that has the `status`. A network error, a timeout (15 s, fake timers) and a 201 without a string `deviceKey` reject with an `ApiError` with no status. A base URL with a trailing slash works.
- `push-token.test.ts`, with `vi.mock("expo-notifications")`: `getPushToken()` creates the channel `episodes`, with high importance, before it asks for permission or a token; returns the token when permission is granted, without asking again if it already is; returns `null` and asks for no token when it is denied. Importing the module sets a notification handler that shows the banner while the app is open.
- `test-push.test.ts`: `runTestPush({ getPushToken, registerDevice, sendTestPush })` returns the message to show: sent; notifications are off (nothing is sent to the server); 429; 502; server not reached, which includes Expo's own network error for the token; any other failure, a failing `getPushToken` included.

Files, in order:

1. Scaffold `packages/app` (done by the main session): `package.json`, `app.json`, `app.config.ts`, `eas.json`, `index.ts`, configs.
2. Tests.
3. `src/api.ts`: `ApiError`, `registerDevice(baseUrl, pushToken, fetch?)`, `sendTestPush(baseUrl, deviceKey, fetch?)`. Timeout by `AbortController` and `setTimeout`: Hermes may lack `AbortSignal.timeout`.
4. `src/push-token.ts`: the only file that imports `expo-notifications`.
5. `src/test-push.ts`: `runTestPush(deps)`, returns text. No React.
6. `src/App.tsx`: title, the button (disabled while it runs) and the message. Reads `process.env.EXPO_PUBLIC_API_URL` by that literal name, or Expo doesn't inline it; without it, the screen says the app has no server address.
7. Docs: package `AGENTS.md`, root `AGENTS.md`, `docs/setup.md` rows, `.github/security-paths.txt` (`packages/app/src/**`, `packages/app/app.config.ts`, `packages/app/eas.json`), the spec (below).

Messages, exact: `Sent. The push should arrive within a minute.`, `Notifications are off. Turn them on in your phone's settings.`, `Too many tries. Wait a minute, then try again.`, `The server could not send the push. Try again.`, `Can't reach the server. Check your connection and try again.`, `Something went wrong. Try again.`

Decisions: each tap registers again, because the server replaces the row of a stored token; slice 4 adds the saved key. Imports in `packages/app` have no `.js` ending: Metro can't map it to a `.ts` file. The build is an EAS `preview` APK with the server address built in, so nobody needs a computer running Expo next to the phone. The Firebase file is an EAS file variable, because the repo is public and the file holds a Google API key. The server address is an EAS variable too.

Spec changes, proposed for Sam in the PR: the 1,024-byte limit and the 502 answer in the API table, and the `preview` build in the AC-4 commands. No criterion changes.

Size: six source files, over the "Wide context" sign, and over the line target. It stays one slice because they are one new package around one button, and no part works alone.

Risks: unit tests don't prove the native side or the EAS build; `expo export` proves that the app bundles. The Android app id is fixed once the app is in the store.

## Slices

| #   | State       | Branch                       | PR  |
| --- | ----------- | ---------------------------- | --- |
| 1   | merged      | first-version-slice-1        | #9  |
| 2   | merged      | claude/project-thread-eta3p9 | #10 |
| 3   | merged      | claude/project-thread-pimvy7 | #30 |
| 4   | not started |                              |     |
| 5   | not started |                              |     |
| 6   | not started |                              |     |
| 7   | not started |                              |     |
| 8   | not started |                              |     |
| 9   | not started |                              |     |

## Next session

Start line: `Build slice 4 of docs/specs/first-version.md`, in a new session from latest main.

Now: slice 3 is merged, no uncommitted files, last `pnpm check` passed, the server is deployed and `/health` answers, next action finish AC-4's live procedure (the app build and the test push) and record it, then plan slice 4.

Read: the spec's Slices and Live procedures sections, `packages/app/AGENTS.md`, `packages/server/AGENTS.md`.

Lessons:

- Root `AGENTS.md` is at its size limit: shorten something before adding a line.
- A new route with its own limit needs an entry in `src/limits.ts` and in `ratelimits` in `wrangler.jsonc`, with a new `namespace_id`. The search limit comes with slice 5.
- `database_id` and the Expo project id are real and committed. The first deploy recorded `0001_devices.sql` in `d1_migrations`, so `wrangler d1 migrations apply` skips it.
- Slice 4 stores the key with `expo-secure-store`, which has native code, so the phone needs a new EAS build.
- Slice 4: `runTestPush` registers on every tap today. The saved key replaces that; without it, taps also use up the registration limit.
- Slice 4 needs seeded follows, because following ships in slice 6.
- ESLint reports unused `_name` parameters: type a mock with `vi.fn<(a: string) => …>` instead.
- Before the release: Expo's template asks for `SYSTEM_ALERT_WINDOW` and storage permissions the app doesn't use. Block them in `app.json`.
