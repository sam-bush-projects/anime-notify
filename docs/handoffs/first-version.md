---
spec: docs/specs/first-version.md
---

# first-version: handoff

## Plan

Reviewed 2026-12-27 by the main session. Slices 1 to 7 (slice 3 on 2026-12-29, slices 4 and 5 on 2026-12-31, slices 6 to 11 on 2027-01-01, slices 12 to 15 on 2027-01-02); plan each later slice before building it.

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

Decisions: the search limit (30) comes with the search route in slice 6. Too large a body gives 400, which the spec's API table already has. Requests with no `CF-Connecting-IP` share one count; Cloudflare always sets it.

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

Decisions: each tap registers again, because the server replaces the row of a stored token; slice 5 adds the saved key. Imports in `packages/app` have no `.js` ending: Metro can't map it to a `.ts` file. The build is an EAS `preview` APK with the server address built in, so nobody needs a computer running Expo next to the phone. The Firebase file is an EAS file variable, because the repo is public and the file holds a Google API key. The server address is an EAS variable too.

Spec changes, proposed for Sam in the PR: the 1,024-byte limit and the 502 answer in the API table, and the `preview` build in the AC-4 commands. No criterion changes.

Size: six source files, over the "Wide context" sign, and over the line target. It stays one slice because they are one new package around one button, and no part works alone.

Risks: unit tests don't prove the native side or the EAS build; `expo export` proves that the app bundles. The Android app id is fixed once the app is in the store.

### Slices 4 and 5

Planned 2026-12-31 as one slice, built, then split by Sam's choice: it was 824 core lines. Slice 4 is files 1 to 4 below with their tests (`devices.test.ts`, `test-push.test.ts` of the server, `api.test.ts`). Slice 5 is files 5 to 10 with theirs.

AC → test, all unit tier:

- AC-3, AC-22 (app) → `packages/app/test/registration.test.ts`, with an in-memory `load`/`save` and a fake server:
  - Two `register(true)` runs, in turn and at the same time, call `registerDevice` once. A new registration object over the same store reuses the key.
  - Denied: registers with `null` and returns `denied`. Allowed later: `updatePushToken(key, token)` once, over two more runs, and the key stays. Denied after allowed keeps the stored key and token, and sends nothing.
  - A changed token is sent once and the key stays. An update that fails with anything but 401 rejects, keeps the old token stored, and is sent again on the next run.
  - A 401 on the update, and on `request()`: registers once more with the current token, saves the new key, calls `onReset` once with the exact message. `request()` then repeats the call once with the new key and returns its value. A second 401 rejects, with no third try. Two requests that get 401 together register once and notify once. If the new registration fails, the old record stays stored, so the next 401 still shows the message.
  - `request()` with nothing stored registers first, with `ask` false.
- AC-22 (server) → `devices.test.ts`: `PUT /devices/me` with a new token gives 204, the same key works, a test push goes to the new token and the seeded follows stay. The same token twice gives 204.
- AC-23 → `devices.test.ts`: registering a stored token again makes the old key 401, deletes its follows and gives the new key none; another device's follows stay. `PUT` with a token another device holds: that device's key gives 401 and its follows are gone; the caller keeps its own. A malformed token, no token, `null`, invalid JSON and a body over 1,024 bytes give 400 and change nothing.
- AC-2 → `test-push.test.ts` walks `KEYED_ROUTES`; add the `PUT /devices/me` entry check.
- Around them, named AC-3: `device-store.test.ts` (`vi.mock("expo-secure-store")`: round trip, `null` for nothing stored, for broken JSON and for a wrong shape; a rejected read rejects), `api.test.ts` (`registerDevice` with `null`; `updatePushToken`: `PUT <base>/devices/me`, bearer key, JSON `{ pushToken }`, 204, 401 rejects with its status), `push-token.test.ts` (`getPushToken(false)` never asks). `test-push.test.ts` moves to the new steps and keeps every message.

Files, in order:

1. `packages/server/migrations/0002_follows.sql`: `follows(key_hash TEXT NOT NULL REFERENCES devices(key_hash) ON DELETE CASCADE, show_id TEXT NOT NULL, PRIMARY KEY (key_hash, show_id))`.
2. `packages/server/src/devices.ts`: `replacePushToken(db, keyHash, pushToken)` with `UPDATE OR REPLACE`. One statement, so it is atomic.
3. `packages/server/src/index.ts`: `PUT /devices/me` in `KEYED_ROUTES`; `postDevices` and it share the body parsing.
4. `packages/app/src/api.ts`: `registerDevice(baseUrl, pushToken: string | null)`, `updatePushToken(baseUrl, deviceKey, pushToken)`.
5. `packages/app/src/push-token.ts`: `getPushToken(ask = true)`.
6. `packages/app/src/device-store.ts`: `type StoredDevice = { deviceKey: string; pushToken: string | null }`, `loadDevice()`, `saveDevice(device)`; the only file that imports `expo-secure-store`.
7. `packages/app/src/registration.ts`, no React: `RESET_MESSAGE`, and `createRegistration({ getPushToken(ask), registerDevice(pushToken), updatePushToken(key, pushToken), load, save, onReset(message) })`, which returns `register(ask): Promise<"allowed" | "denied">` and `request(call: (deviceKey) => Promise<T>): Promise<T>`. Everything that reads and writes the store runs one at a time.
8. `packages/app/src/test-push.ts`: `runRegistration(register)` returns `""`, the notifications-off message or a failure message. `runTestPush({ register, sendTestPush })` uses it, then sends.
9. `packages/app/src/App.tsx`: registers on start (may ask) and on each return to the front (`AppState`, never asks). One task at a time, by a ref. The reset message is its own line, so a later message doesn't hide it.
10. `packages/app/app.json`: the `expo-secure-store` plugin, which keeps the key out of Android's backup.
11. Docs: both package `AGENTS.md`, root `AGENTS.md` status, `docs/setup.md` (apply the migration, deploy, new build).

Decisions: the key is overwritten, not dropped first, so a failed new registration can't lose the reset message. A return to the front never asks for permission: Android's dialog itself moves the app out of the front and back, which could loop. `follows` ships now because AC-22 and AC-23 need follows to delete; its routes come in slice 7. D1 enforces foreign keys by default, and both `INSERT OR REPLACE` and `UPDATE OR REPLACE` cascade in SQLite.

Risks: more than 4 source files, but one behaviour on both sides of one API. `App.tsx` and the native store are proved only on a phone. Migration 0002 must be applied before this server version is deployed, and the server deployed before the new app build is installed.

### Slices 6 and 7

Planned 2027-01-01 as one slice, at about 690 core lines, so split: slice 6 is the server, slice 7 the app.

#### Slice 6

AC → test, in `packages/server/test/`:

- AC-5 → `shows.test.ts`: the saved response gives id, title (English, else main), image and services; no query, `a`, `a` and 201 characters give 400 and call nothing; `86` is searched; a 500, a timeout and a body without a list give 503; the 31st search in a minute gives 429 and calls nothing.
- AC-27 → `shows.test.ts`: after 60 calls (spread over addresses) a new search gives 503 and calls nothing, and a stored one still gives 200; 61 searches at once make 60 calls; a call frees its place after 60 seconds; a stored search is reused for 10 minutes, whatever its case and spacing, then fetched again and the old row deleted.
- AC-6 → `animeschedule.test.ts`, one `it.each`: success, a 500 that echoes the token, a throw whose message holds it, a 302 to another host, invalid JSON. Each time the token is only in the `Authorization` header of a call to `https://animeschedule.net`, and in no URL, response or log line. A redirect is not followed. A test push in the same context doesn't carry it.
- AC-2: `KEYED_ROUTES` is walked, so no edit.

Files, in order:

1. `test/fixtures/animeschedule/` with a `README.md`; `ANIMESCHEDULE_TOKEN` in the fake env of `test/helpers.ts`.
2. `migrations/0003_shows.sql`: `shows(id TEXT PRIMARY KEY, title TEXT NOT NULL, image TEXT, services TEXT NOT NULL)`, `searches(query TEXT PRIMARY KEY, shows TEXT NOT NULL, stored_at INTEGER NOT NULL)`, `search_calls(called_at INTEGER NOT NULL)`.
3. `src/animeschedule.ts`: `Show = { id, title, image: string | null, services: string[] }` and `searchAnime(send, token, query): Promise<Show[] | null>`, null on any failure. A 404 is an empty list: it is the answer when nothing matches (checked live 2027-01-01). Constant URL, `redirect: "manual"`, 10 s timeout. Logs a fixed text and the status only. Skips an entry with no `route` or title.
4. `src/shows.ts`: `normalizeQuery(text)` (NFC, trim, single spaces, lower case; null under 2 or over 200 characters) and `searchShows(db, send, token, query): Promise<Show[] | null>`: stored search, then reserve a call, then call, then store the shows and the search. Reserving is one statement, `INSERT INTO search_calls SELECT … WHERE (SELECT COUNT(*) …) < 60`, so it is atomic. Expired calls and searches are deleted on the way.
5. `src/index.ts`: `GET /shows` in `KEYED_ROUTES` and `keyedRoutes`. `src/limits.ts` and `wrangler.jsonc`: `LIMIT_SEARCH`, 30, `namespace_id` 1004.
6. Docs: package `AGENTS.md`, root `AGENTS.md` status, `docs/setup.md` (token, migration, deploy).

Decisions: a show's id is AnimeSchedule's `route`, the only id its timetable has too. The minute of the cap rolls, because a fixed one allows 120 calls across its edge. Failed calls count. "2 letters" means 2 characters, so `86` works. `shows` is never cleaned, because follows read it; AnimeSchedule's catalogue bounds it.

Risks: the fake D1 runs statements one at a time, so it doesn't prove D1's concurrency. Check one real search after the deploy.

#### Slice 7

AC → test, in `packages/app/test/`:

- AC-7 → `search.test.ts` (fake timers): typing quickly sends one search, for the last query; an older answer that arrives late is ignored; loading, results, empty and error are separate; under 2 characters goes back to idle and sends nothing; retry repeats the last query. `api.test.ts`: `searchShows` sends the encoded query with the key.
- AC-8 → `credit.test.ts`: `it.each` over `SCREENS`, with `vi.mock("react-native")`; `Screen` is called as a function and its elements hold the credit and the exact link. Slice 8 adds `"my-shows"` to `SCREENS`, which the same test then covers.
- AC-3 → `registration.test.ts`: `request()` registers without a token when the push token can't be fetched, and a later start sends it.

Files: `src/api.ts` (`searchShows`), `src/search.ts` (`createSearch({ search, onState, delayMs = 400 })` with `type`, `retry`, `stop`; no React), `src/registration.ts`, `src/Screen.tsx` (`SCREENS`, title, footer; no hooks), `src/SearchScreen.tsx`, `src/App.tsx` (the test-push button stays, above the footer), docs.

Settled before building, 2027-01-01:

- `SearchState` is `idle`, `loading`, `results` (with `shows`), `empty` or `error` (with `message`). `type()` with 2 or more characters (trimmed, counted as code points) shows `loading` at once, so old results never stand under a new query. `retry()` searches without the delay. `stop()` cancels the timer and ignores a late answer.
- Error messages come from `failureMessage()` in `src/test-push.ts`, exported, with a new case for 503: `Search is not available right now. Try again in a minute.`
- `Screen` takes `name` (one of `SCREENS`, now only `"search"`) and `children`. A tap on the credit calls `Linking.openURL("https://animeschedule.net")`.
- `request()` also falls back to no token when it registers again after a 401.
- `App.tsx`: leaving the app clears the reset message, and one that comes while a task runs registers when that task ends. Checked by reading, like the rest of `App.tsx`.
- The test reads `.tsx`, so `vitest.config.ts` may need the automatic JSX runtime.

Decisions: search works on a phone whose push token can't be fetched. The app loads show images from `img.animeschedule.net`: "never talks to AnimeSchedule" means its API, and no token is sent. Sam approved this on 2027-01-01 (the spec's Decisions).

### Slices 8 and 9

Planned 2027-01-01 as one slice, at about 740 core lines, so split: slice 8 is the server and the app's calls to it, slice 9 the app.

#### Slice 8

AC → test:

- AC-9 → `packages/server/test/follows.test.ts`: two devices each follow shows a search stored; following twice gives 204 twice and lists the show once; unfollowing twice gives 204 twice and an empty list; the other device's list stays. `KEYED_ROUTES` holds the three routes, so AC-2's test walks them.
- AC-24 → the same file: after a search, AnimeSchedule fails; `PUT` gives 204, `GET /follows` gives exactly `{ id, title, image }`, by title, and nothing more is sent. An unknown show, and an id that doesn't decode (`%zz`), give 404 and store nothing. An id with an encoded character works.
- AC-9 → `packages/app/test/api.test.ts`: `listFollows`, `followShow` and `unfollowShow` send the method, the encoded path and the key; another status rejects with it; a 200 without a list rejects.

Files, in order:

1. `packages/server/src/follows.ts`: `follow(db, keyHash, showId): Promise<boolean>` (false for an unknown show; one `INSERT … SELECT … FROM shows` statement), `unfollow(db, keyHash, showId)`, `listFollows(db, keyHash)`, ordered by title, then id.
2. `packages/server/src/index.ts`: `GET /follows`, `PUT /follows/:show` and `DELETE /follows/:show` in `KEYED_ROUTES` and `keyedRoutes`. The router maps `/follows/<one segment>` to the `:show` path before it looks up the route. An id that doesn't decode is used as it is, so it is an unknown show.
3. `packages/app/src/api.ts`: `Follow = Pick<Show, "id" | "title" | "image">`, `listFollows(baseUrl, deviceKey)`, `followShow(baseUrl, deviceKey, showId)`, `unfollowShow(baseUrl, deviceKey, showId)`. The bearer header is written once.
4. Docs: both package `AGENTS.md`, root `AGENTS.md` status, `docs/setup.md` ("Slice 8 rollout": deploy only, no migration).

Decisions: `GET /follows` has no `nextEpisode` until slice 11; a `null` now would read as "no date yet". The routes count on `LIMIT_OTHER`. No cap on follows per device: known shows bound it.

Risks: the server must be deployed before slice 9's app build.

#### Slice 9

AC → test, in `packages/app/test/`:

- AC-25 → `my-shows.test.ts`: the logic with fake `list`, `follow` and `unfollow`, and the screen called as a function (as `credit.test.ts` does; share its `elements()` and `text()`). Notifications off: it says so, and the link calls `Linking.openSettings()`. Server not reached: it says so, and Retry loads the list again. Also: an empty list, a late answer of an older load is ignored, a failed follow keeps the list and returns its message.
- AC-8 → `"my-shows"` in `SCREENS`. AC-7 → `search.test.ts`: `type()` with the same trimmed query searches nothing again.

Files: `src/my-shows.ts` (`createMyShows({ list, follow, unfollow, onState })` with `load` and `setFollowed(show, followed)`; no React), `src/ShowRow.tsx` (picture, title, follow button; used by both screens), `src/MyShowsScreen.tsx` (no hooks), `src/SearchScreen.tsx`, `src/Screen.tsx`, `src/search.ts`, `src/App.tsx`, docs.

Decisions:

- One list for both screens. A successful follow or unfollow changes it at once, then loads it again, for the server's order and, later, the next episode. A failed load keeps the shows it had, with the message and Retry. A show is busy while its request runs.
- The list loads on start, on each return to the front, and after a reset (`onReset`).
- "Off" comes from the permission `getPushToken()` reads, through its `onOff` callback, so every path that reads it updates the screen. A token that can't be fetched doesn't mean off.
- Two tabs under the screens, opening on "My shows". Both screens stay mounted, so a search survives a switch. The test-push button moves to "My shows"; the two message lines stand above the tabs. The "off" message isn't shown twice on "My shows".
- Settled while building: Retry registers again too, so an old "can't reach the server" line goes away. In a row, picture and text are one accessible group beside the button, or a screen reader can't reach the button.

Risks: seven source files, one behaviour. Keep the tests small: the cap is close.

### Slices 10 and 11

Planned 2027-01-01 as one slice, at about 690 core lines, so split: slice 10 is the stored schedule, slice 11 the next episode on the server and in the app.

#### Slice 10

AC → test, in `packages/server/test/`:

- AC-10 → `schedule.test.ts`: three real weeks store show, episode range, time and status. A second run with a moved time, an entry moved to the other week and a removed entry leaves exactly the rows of the second response. A run with the same answers writes nothing. A week that fails (`it.each`: 500, 404, a throw, invalid JSON, not a list, a list with no readable entry) keeps its rows, and the other weeks are replaced. `200 []` empties its week. The default export's `scheduled` refreshes, and `wrangler.jsonc` holds `*/15 * * * *`.
- AC-29 → `schedule.test.ts`: the run at 2027-01-04T00:30Z asks for 2026-53, 2027-1 and 2027-2, and Sunday's 23:30 entry (2027-01-03, week 53) is still stored; week 52's rows are gone. On 1 January 2027 it asks for 2026-52, 2026-53 and 2027-1.
- AC-6 → `animeschedule.test.ts`: the five existing replies run for the timetable call too.

Files, in order:

1. `test/fixtures/animeschedule/timetable-2026-52.json`, `-2026-53.json`, `-2027-1.json`: real, cut by the main session. Done.
2. `test/helpers.ts`: `reply` gets the URL, `(url: string) => Response`. The fake D1 gets `batch()` (BEGIN, each, COMMIT, or ROLLBACK on a throw). `setup()` also returns `env` and `changes()` (`SELECT total_changes()`).
3. `schedule.test.ts`, `animeschedule.test.ts`.
4. `migrations/0004_timetable.sql`: table `timetable`, all `NOT NULL`: `week TEXT` (`2026-53`), `show_id TEXT`, `first_episode`, `last_episode`, `airs_at INTEGER`, `air_type TEXT`, `status TEXT`, `delayed_from`, `delayed_until INTEGER`. Times in ms. `PRIMARY KEY (show_id, first_episode, week)`, so a lookup by show uses it.
5. `src/animeschedule.ts`: `TimetableEntry = { showId, firstEpisode, lastEpisode, airsAt, airType, status, delayedFrom, delayedUntil }` and `fetchTimetable(send, token, { year, week }): Promise<TimetableEntry[] | null>`, null on any failure. URL `https://animeschedule.net/api/v3/timetables/sub?year=2026&week=53&tz=UTC`. It shares one private request function with `searchAnime()`; each logs its own fixed text and the status. An entry with no `route`, episode number or readable date is skipped. A list with entries but no readable one is a failure, so a format change can't empty the table.
6. `src/schedule.ts`: `isoWeeks(now)` (last, this, next) and `refreshSchedule(db, send, token, now): Promise<void>`. It fetches the three together, then writes in one `db.batch()`: remove weeks outside the three; for each fetched week delete the rows the answer lacks and upsert only changed ones, through `json_each` as `storeShows()` does.
7. `src/index.ts`, `wrangler.jsonc`: `scheduled({ scheduledTime }, env)` and `"triggers": { "crons": ["*/15 * * * *"] }`.
8. Docs: package `AGENTS.md`, root `AGENTS.md` status (no growth), `docs/setup.md` ("Slice 10 rollout": migration, deploy, then `SELECT week, COUNT(*) FROM timetable GROUP BY week` lists three weeks after the next quarter hour).

Decisions: `tz=UTC` is sent, because without it times are London local (checked live 2027-01-01). `air_type` is stored because AC-13 refuses a `raw` entry. One batch for all weeks, so a show that moves to another week is never missing. A 404 is a failure here: it is the answer for a week with no timetable. No week from 2026-38 to 2027-2 lists a first episode twice. Nothing stores a week's age yet: slice 12 adds it.

Risks: the fake doesn't prove D1's `batch()` or the cron; the rollout check does. A deploy through the Cloudflare connector must set the cron trigger and keep the secret.

#### Slice 11

AC → test:

- AC-28 → `packages/server/test/listing.test.ts`, on real weeks: `keroro-gunsou-2026` episode 13 over weeks 2026-52, 2026-53 and 2027-1 has one listing, 2027-01-09T01:00Z; with only the first two it has none. `zombie-sagashitemasu` episode 6 over 2026-45 and 2026-46 has one, 2026-11-14T15:00Z. Let through: ordinary episodes, `xingmen`'s ranges, and an entry whose show's delay dates are over. A date equal to `delayedFrom` is delayed, one equal to `delayedUntil` is not. A `raw` entry never counts.
- AC-11 → `packages/server/test/follows.test.ts`: the earliest future one; a delayed earlier one is passed over; only past, only delayed or no entries give `null`; another show's entries don't count. The existing exact results gain `nextEpisode: null`.
- AC-12 → `packages/app/test/my-shows.test.ts`: `2027-01-09T01:00:00Z` in `America/Denver` gives `Episode 13: Fri, Jan 8, 6:00 PM`; a range gives `Episodes 1–2: …`; `null` gives `No subtitled date yet`. The screen shows both. A show just followed from search shows neither until the list loads. Compare after `replace(/\s/g, " ")`: ICU may put a narrow space before `PM`.

Files, in order:

1. Fixtures `timetable-2026-45.json` and `-2026-46.json`, fetched with `tz=UTC`, cut to `zombie-sagashitemasu` and `keroro-gunsou-2026`. Tests.
2. `packages/server/src/listing.ts`, pure: `isDelayed(entry)`, `latestListings(entries)` (subtitled only, the latest per show and first episode, then the delayed ones dropped, in that order), `nextListing(entries, now)`. The alert rule calls it in slice 12.
3. `packages/server/src/schedule.ts`: `followedEntries(db, keyHash): Promise<TimetableEntry[]>`.
4. `packages/server/src/follows.ts`, `src/index.ts`: `listFollows(db, keyHash, now)` adds `nextEpisode: { firstEpisode, lastEpisode, airsAt } | null`, `airsAt` as an ISO string in UTC.
5. `packages/app`: `Follow` gains an optional `nextEpisode` (missing means not known yet). `nextEpisodeText(next, timeZone?)` in `src/my-shows.ts`, with `Intl.DateTimeFormat("en-US", …)`. `ShowRow`'s `services` becomes one `detail` text, which both screens pass.
6. Docs: both package `AGENTS.md`, root status, `docs/setup.md` rows (server deploy, then app build).

Risks: an episode is known by its first number, so 1–2 listed again as 2 alone would count twice; not seen in real data. Time zone text on Hermes is proved only on a phone.

### Slices 12 and 13

Planned 2027-01-02 as one slice, at about 750 core lines, so split: slice 12 is the alert rule, slice 13 the job that sends. The old slice 13 is now slice 14.

#### Slice 12

AC → test, in `packages/server/test/`:

- AC-13 → `alert-rule.test.ts`: the criterion's nine cases seeded together give exactly one alert, all fields checked. The window (`it.each`): exactly now yes, 1 ms ahead no, exactly 2 hours yes, 2 hours and 1 ms no. Two followers, one already alerted: only the other. An alert for episode 4 doesn't block episode 5.
- AC-10 → `schedule.test.ts`: each fetched week stores its time; a failed week keeps its old one, `[]` updates it, weeks outside the three are deleted. An entry with no episode number or a bad `episodeDate` is skipped. One with a bad `delayedFrom` or `delayedUntil` is stored and counts as delayed, so an earlier listing of its episode gives no alert. The log holds the count and no AnimeSchedule text. A week in which every entry is one of these fails. A missing, `null` or empty delay date still means none.
- AC-28 → `listing.test.ts`: of two listings at the same time, a delayed one wins, in both orders.

Files, in order:

1. Tests. Seed rows with `env.DB.prepare(…).bind(…).run()`; `follow()` in the helpers stores no show, so seed `shows` too.
2. `migrations/0005_alerts.sql`: `timetable_weeks(week TEXT PRIMARY KEY, fetched_at INTEGER NOT NULL)`; `alerts(key_hash TEXT NOT NULL REFERENCES devices(key_hash) ON DELETE CASCADE, show_id TEXT NOT NULL, first_episode INTEGER NOT NULL, PRIMARY KEY (key_hash, show_id, first_episode))`; `CREATE INDEX follows_by_show ON follows (show_id)`.
3. `src/animeschedule.ts`: an entry with a delay date that is present but not readable gets delay dates that cover all time. `fetchTimetable()` logs `"AnimeSchedule timetable entries unreadable", count`, with the skipped ones.
4. `src/listing.ts`: on equal `airsAt`, a delayed entry replaces one that isn't.
5. `src/schedule.ts`: the same batch upserts `fetched_at` for each fetched week (`WHERE fetched_at <> excluded.fetched_at`) and deletes the other weeks' rows. `allFollowedEntries(db): Promise<TimetableEntry[]>`, which shares its columns with `followedEntries()`.
6. `src/alert-rule.ts`: `Alert = { keyHash, pushToken, showId, title, firstEpisode, lastEpisode }` and `dueAlerts(db, now): Promise<Alert[]>`. First `latestListings(await allFollowedEntries(db))` inside the 2 hours; with none, no second query. Then one query: `json_each(due)` joined to `follows`, `devices` and `shows`, with a push token and no row in `alerts`, by listed time, then `key_hash`.
7. Docs: package `AGENTS.md`, root status (no growth), `docs/setup.md` ("Slice 12 rollout": migration, then deploy).

Decisions: week times have their own table, because an empty week has no timetable rows. A week with no row has an unknown age, which counts as too old. One bad entry is skipped and logged, not a failed week: a permanently bad one would stop every alert. In a tie the delayed listing wins, because an early alert can't be taken back. `alerts` is never cleaned, because an episode can be listed again weeks later; its rows go with their device.

Risks: if a skipped entry (no number or time) is an episode's later listing, the earlier one counts and can alert early; the log shows it. Someone who follows a show within 2 hours after the listed time is alerted at once, as the spec's rule says.

#### Slice 13

AC → test, in `packages/server/test/alert-job.test.ts`, all through `worker.scheduled()` with the global `fetch` stubbed and replies by host:

- AC-14: the fetch moves the episode, no push; the next minute's fetch fails, no push; at the new time, one push. Nothing is sent when the fresh timetable marks it `delayed-air`, or lists it next week while this week's fetch fails.
- AC-15: with a failing AnimeSchedule, a timetable of 30 and 60 minutes sends, 61 and 90 doesn't. One failed week of 90 minutes holds the alert until a fetch works. A week with no stored time counts as too old.
- AC-16: episodes 1 to 4, and 5 alone; exact title and body.
- AC-17: two runs, in turn and at once (`Promise.all`), send each follower one push. What the next run sends after Expo: 400, 429 and a 500 with an `errors` list give 1; a throw, a timeout, a 500 without one, a 200 with invalid JSON and an error ticket give 0. The alert is recorded before the request. 101 followers get one push each, at most 100 in a request.
- AC-10 → `schedule.test.ts`: the cron test changes to `* * * * *`, because one trigger serves both. 12:14 with nothing due fetches nothing, 12:15 fetches three, 12:15 with one due still three, 12:07 with one due three. Two listings of one episode in one week, through the refresh, in both orders of the answer: the later one is stored, also when it is delayed or when a `raw` one is later still; at the same time, the delayed one.
- Not a criterion, named AC-17: no log line holds a push token or a device key hash, whatever Expo answers. Another test, named after no criterion, in `schedule.test.ts`: `wrangler.jsonc` sets `preview_urls` to false and `workers_dev` to true.

Files, in order:

1. Tests.
2. `src/push.ts`: `sendPush()` returns `"ok" | "refused" | "failed"`. Refused is any 4xx, or a 5xx whose JSON body has an `errors` list: nothing was accepted, safe to send again. Failed is everything else that isn't ok: something may have been accepted.
3. `src/listing.ts`: `countingListings(entries)`, one entry per show and first episode: a `sub` one before any other, then the later, then the delayed one. `latestListings()` uses it and keeps its behaviour. `replaceWeek()` stores only what it returns, because the table has one row per week and episode.
4. `src/schedule.ts`: `refreshSchedule()` returns true when all three weeks were fetched. `isScheduleFresh(db, now)`: all three weeks have a row at most 60 minutes old.
5. `src/alert-job.ts`: `runMinute(db, send, token, now)`. On a quarter hour (`now % 900_000 < 60_000`) it refreshes first. Then `dueAlerts()`; none ends the run. If it hasn't refreshed yet, it does, and applies the rule again. If the fetch failed and the schedule isn't fresh, it ends. It records the first 100 (`INSERT … SELECT … FROM json_each(?) WHERE key_hash IN (SELECT key_hash FROM devices) ON CONFLICT DO NOTHING RETURNING …`), sends only the rows it inserted, and deletes exactly those when refused. On ok it logs `alert sent` and the count.
6. `src/index.ts`: `scheduled` calls `runMinute`; `/test-push` gives 202 only for `"ok"`.
7. `wrangler.jsonc`: `"crons": ["* * * * *"]`, `"workers_dev": true`, `"preview_urls": false` (`wrangler deploy` turned preview URLs on).
8. Docs, and a rollout row: a connector deploy must set the cron to `* * * * *` in its separate call.

Decisions: one cron trigger, because two would start together each quarter hour and race. Time is `scheduledTime` throughout. Over 100 alerts, the rest stay unrecorded and go out the next minute; slice 14 replaces that with a loop that records, sends and settles each 100. An error ticket is logged and not sent again until slice 14 reads tickets and receipts.

Risks: a mixed request can be refused as a whole because of one token (see Lessons). AC-20 proves the real path.

### Slices 14 and 15

Planned 2027-01-02 as one slice, at about 700 core lines, so split: slice 14 is batches and tokens of another Expo project, slice 15 is tickets and receipts.

#### Slice 14

AC → test, in `packages/server/test/push.test.ts`, through `worker.scheduled()` like slice 13's:

- AC-18: 250 followers give requests of 100, 100 and 50. Expo answers 400 to the second only. The next run sends exactly those 100 tokens, and a third run sends nothing.
- AC-18, a foreign token: Expo answers 400 with `errors: [{ code: "PUSH_TOO_MANY_EXPERIENCE_IDS", details: { [ours]: [...], "@stranger/app": [...] } }]` while the request holds it. The same run sends the others once, without it. Its device keeps its row and follows, with a `NULL` push token, and later runs skip it. After `PUT /devices/me` with a good token it gets the alert.
- AC-18, `it.each`, nothing is set aside, later batches still go out, the next run sends again, and no token is logged: another error code, no `details`, `details` not an object, values that aren't lists of strings, our name absent, our name with none of the request's tokens, foreign tokens that aren't in the request, no `EXPO_EXPERIENCE`.
- AC-18, the cap: 1,001 followers give 10 requests, then 1 in the next run.

Files, in order:

1. `test/job.ts`: `job()`, `listing()`, `accepted()` and the log spies, moved unchanged out of `alert-job.test.ts`, which imports them. The fake env in `test/helpers.ts` gets `EXPO_EXPERIENCE`, a made-up name.
2. `test/push.test.ts`.
3. `src/push.ts`: `sendPush(send, messages, experience?)` returns `{ outcome, foreign }`; `outcome` keeps slice 13's three values and rules. `foreign` is the request's tokens that `details` lists under other names and not under ours, and is empty unless the code is `PUSH_TOO_MANY_EXPERIENCE_IDS` and `details` lists a token of this request under our name. It logs Expo's error code only when it matches `/^[A-Za-z_]{1,40}$/`, else `unknown`, for a ticket error too.
4. `src/devices.ts`: `dropPushTokens(db, tokens)` sets `push_token = NULL` by token, in one `json_each` statement.
5. `src/alert-job.ts`: a loop over the due alerts, at most 10 requests a run: take 100, record, send, settle. On `refused`, delete exactly those records; with `foreign` tokens, also drop them, put the batch's other alerts back in front and leave those tokens out of every alert still waiting. Each such pass removes an alert, so it ends. A batch of which nothing was recorded costs no request.
6. `src/index.ts`: `Env.EXPO_EXPERIENCE?: string`, passed to `runMinute()`; `/test-push` reads `outcome`.
7. Docs, and a rollout row: `wrangler secret put EXPO_EXPERIENCE`, then deploy.

Decisions:

- Setting aside clears the push token and doesn't delete the device: `dueAlerts()` already skips it, and the follows stay.
- The name of our Expo project, `@<account>/anime-notify`, is a Worker secret, not a constant: it holds Sam's account name, and the repo is public. Never write the real one in the repo or a PR. Without it nothing is set aside, and everything else works.
- Nothing is set aside unless our own name is in the answer, because a wrong name would take the token off every phone. Never pick the biggest group instead: a stranger could outnumber real users.
- Resending in the same run, or a stranger who registers a token a minute could hold up a batch for 2 hours.
- 10 requests a run keeps under Cloudflare's 50 outside requests. D1's free limit is 1,000 queries a run (docs read 2027-01-02).

Risks: the shape of Expo's refusal comes from its docs, not from a real one. A refusal without usable details holds up its own batch of 100 for up to 2 hours.

#### Slice 15

AC → test, in `packages/server/test/push.test.ts`:

- AC-19, tickets: one `DeviceNotRegistered` among good ones deletes only that device and its follows, by position. A ticket list shorter than the request deletes nobody.
- AC-19, receipts: none asked for at 14 minutes, the right ids once at 15, and `DeviceNotRegistered` deletes the device and its follows. A device whose token was replaced survives, and so does one that registered the same token under a new key.
- AC-19, `it.each` over the other documented codes and a made-up text that holds a token: the device stays, the code is logged, no token or key hash is.
- AC-19, bounds: a missing receipt is dropped and counted in the log; a failed receipts request is tried again the next minute, and its tickets are gone after 24 hours; 1,001 tickets give a request of 1,000, then one of 1.
- AC-18, follow-up from slice 14's review: a refusal whose `errors` list has the project error second, after another error, still sets the foreign token aside.
- AC-20: live, after the rollout.

Files, in order:

1. Tests. `test/job.ts` answers `/push/getReceipts`, and `requests()` leaves those calls out.
2. `migrations/0006_push_tickets.sql`: `push_tickets(id TEXT PRIMARY KEY, key_hash TEXT NOT NULL REFERENCES devices(key_hash) ON DELETE CASCADE, push_token TEXT NOT NULL, sent_at INTEGER NOT NULL)`, with indexes on `sent_at` and `key_hash`.
3. `src/push.ts`: `sendPush()` also returns `tickets`, in message order, or `[]` and `failed` when their number differs. `fetchReceipts(send, ids)` returns null on any failure. `foreignTokens()` gets the first error in the list with the project code, not just the first error.
4. `src/devices.ts`: `deleteDevices(db, [{ keyHash, pushToken }])` deletes a row only when both still match.
5. `src/receipts.ts`: `storeTickets()`, for devices that still exist, `ON CONFLICT DO NOTHING`; `readReceipts(db, send, now)`: delete tickets over 24 hours old, ask for the 1,000 oldest that are at least 15 minutes old, delete the unregistered devices, log the other codes, then delete the tickets it asked about.
6. `src/alert-job.ts`: after each batch, delete the devices its tickets name and store the good ones. `alert sent` counts the good tickets. Receipts are read after the alerts, on every run, also when nothing is due or the schedule isn't fresh.
7. Docs: the spec's "Every minute" says that setting a token aside needs the `EXPO_EXPERIENCE` secret. Rows in `docs/setup.md`: the rollout (migration, then deploy) and AC-20. Sam merges the PR, because it has a migration.

Decisions: an error ticket keeps its alert record, so it isn't sent again. A receipt is asked for once: a dead token shows up again at the next alert. Tickets are stored after sending, so a crash loses a receipt and never repeats an alert.

## Slices

| #   | State     | Branch                                  | PR  |
| --- | --------- | --------------------------------------- | --- |
| 1   | merged    | first-version-slice-1                   | #9  |
| 2   | merged    | claude/project-thread-eta3p9            | #10 |
| 3   | merged    | claude/project-thread-pimvy7            | #30 |
| 4   | merged    | claude/project-thread-vy7xzy            | #50 |
| 5   | merged    | claude/registration-app-179876812429919 | #54 |
| 6   | merged    | claude/project-thread-f4636y            | #78 |
| 7   | merged    | claude/project-thread-us822v            | #79 |
| 8   | merged    | claude/project-thread-ds6oyt            | #85 |
| 9   | merged    | claude/project-thread-7bag63            | #87 |
| 10  | merged    | claude/project-thread-tj1dfl            | #88 |
| 11  | merged    | claude/project-thread-q2qhe0            | #92 |
| 12  | merged    | claude/project-thread-qq6497            | #93 |
| 13  | merged    | claude/project-thread-434bvl            | #94 |
| 14  | merged    | claude/project-thread-gkje1w            | #95 |
| 15  | in review | claude/project-thread-4510er            |     |

## Next session

Start line: `Run AC-20 and close docs/specs/first-version.md`, in a new session from latest main, once slice 15 has merged.

Now: slice 15, the last one, is on `claude/project-thread-4510er`, last `pnpm check` passed, next action its PR merges (Sam merges it: it has a migration). Then the "Slice 12 rollout" to "Slice 15 rollout" rows in `docs/setup.md`, in order, each only with Sam's approval, and the "AC-20 live check" row. The "Slice 11 app build" and "Status bar app build" rows are open too. Then close the spec: mark slice 15 merged, record AC-20, set the spec to `implemented`, move the lessons below and delete this file (`docs/specs/README.md` step 6).

Read: the spec's Slices and Live procedures sections, `packages/app/AGENTS.md`, `packages/server/AGENTS.md`.

Lessons:

- Root `AGENTS.md` is at its size limit: shorten something before adding a line.
- `pnpm slice:size` counts tests. Slices 4 and 5 were planned as one at 300 lines: the source fitted, but the tests took it past 800. Plan the tests inside the cap.
- A PR with a migration is never queued by an agent: Sam merges it.
- A new route with its own limit needs an entry in `src/limits.ts` and in `ratelimits` in `wrangler.jsonc`, with a new `namespace_id`.
- A new keyed route goes in `KEYED_ROUTES` and `keyedRoutes`. The app calls it through `registration.request()`, which handles a 401.
- `database_id` and the Expo project id are real and committed. The deploys recorded `0001_devices.sql`, `0002_follows.sql` and `0003_shows.sql` in `d1_migrations`, so `wrangler d1 migrations apply` skips them.
- AnimeSchedule answers 404 to a search that matches nothing. `searchAnime()` reads that as an empty list. The cloud environment calls AnimeSchedule with its own saved token, so real responses can be fetched with `curl`. The Worker's `ANIMESCHEDULE_TOKEN` works: the slice 6 rollout was done on 2027-01-01, and a real search gave shows. A deploy must keep it, as `wrangler deploy` does.
- `GET /follows` gives `{ id, title, image, nextEpisode }` by title. Tests seed a follow with no stored show with `follow()` in `packages/server/test/helpers.ts`; `GET /follows` leaves it out.
- A new app screen: add its name to `SCREENS` in `src/Screen.tsx` and build it as `src/<Name>Screen.tsx` on `Screen`. `credit.test.ts` then covers it.
- The app's space for the system bars is a fixed padding in `App.tsx`, checked only on a phone.
- ESLint reports unused `_name` parameters: type a mock with `vi.fn<(a: string) => …>` instead.
- Before the release: Expo's template asks for `SYSTEM_ALERT_WINDOW` and storage permissions the app doesn't use. Block them in `app.json`.
- AnimeSchedule's timetable gives London local times unless the call sends `tz=UTC`.
- Test the cron through the default export: `worker.scheduled({ scheduledTime }, env)`, with the global `fetch` stubbed by `send`, as `schedule.test.ts` does.
- `src/listing.ts` picks the listing that counts. The alert rule calls `latestListings()` and never repeats it. `followedEntries()` in `src/schedule.ts` reads one device's entries; the alert job needs those of every followed show.
- Expo (docs read 2027-01-02): a whole request fails with a 4xx or 5xx and an `errors` list, and 429 and 5xx may be retried. So `sendPush()` gives `refused`, which is safe to send again, for a 4xx and for a 5xx whose body has an `errors` list, and `failed` for the rest. One token of another Expo project fails the whole request (`PUSH_TOO_MANY_EXPERIENCE_IDS`, with the tokens under `details`), and registration takes any well-formed token. Slice 14 sets such tokens aside, when the Worker secret `EXPO_EXPERIENCE` holds our project's name. Never write that name in the repo or a PR: it holds the account name.
- `dueAlerts()` in `src/alert-rule.ts` returns what is due, oldest listing first, and writes nothing: `runMinute()` in `src/alert-job.ts` records in `alerts`, sends, and removes the records when Expo refused. `timetable_weeks` holds when each stored week was last fetched; a week with no row counts as too old.
- `runMinute()` sends batches of 100, at most 10 requests a run. `alert sent` counts the good tickets of a batch, so a batch with one error ticket still logs the others. `readReceipts()` in `src/receipts.ts` runs after the alerts on every run.
- `dueAlerts()` runs every minute, and each time it scans the whole `follows` table and reads the timetable entries of every followed show. If D1's daily row reads become a limit, narrow both, for example by starting from the entries whose time is near. Keep every listing of an episode in it, or an earlier one could alert.
- In a cloud session the default Node is 22: `nvm install`, then put its `bin` first in `PATH` in every shell, in the agents' too.
- A deploy through the Cloudflare connector sets the cron trigger in a separate call (`PUT …/workers/scripts/anime-notify/schedules`), and `keep_bindings: ["secret_text"]` keeps the AnimeSchedule token. Once `EXPO_EXPERIENCE` is set, the same setting keeps it.
- Tests of the alert job use `job()` in `packages/server/test/job.ts`: `expo.reply` gets a request's messages, `requests()` gives the push requests since its last call, `expo.receipts` answers a receipts request and `receiptRequests()` gives the ids asked for.
