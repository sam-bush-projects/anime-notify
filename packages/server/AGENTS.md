# packages/server

The HTTP API: a Cloudflare Worker with a D1 database. It registers phones, replaces their push tokens, searches shows on AnimeSchedule, keeps each phone's follows and their next episodes, sends a test push through Expo, limits requests per address, stores the subtitled timetable every 15 minutes, pushes due episode alerts every minute and removes phones that uninstalled the app.

## Commands

```sh
pnpm --filter @ai-bootstrap/server test   # its tests (also run by pnpm check)
pnpm --filter @ai-bootstrap/server exec wrangler deploy --dry-run   # bundle only; agents don't deploy
pnpm --filter @ai-bootstrap/server exec wrangler d1 migrations apply anime-notify --local
pnpm --filter @ai-bootstrap/server exec wrangler dev   # local server; delete .wrangler/ afterwards
```

## Map

| Path                   | What it is                                                              |
| ---------------------- | ----------------------------------------------------------------------- |
| `src/index.ts`         | Worker entry: `handle()`, routes, `KEYED_ROUTES`, the cron handler.     |
| `src/device-key.ts`    | Device key, its hash, the Expo push token check.                        |
| `src/devices.ts`       | Register, find, change, set aside and delete devices.                   |
| `src/shows.ts`         | `normalizeQuery()`, `searchShows()`: 10-minute reuse, shared call cap.  |
| `src/follows.ts`       | `follow()`, `unfollow()`, `listFollows()`: stored shows only.           |
| `src/schedule.ts`      | `isoWeeks()`, `refreshSchedule()`, the followed entries.                |
| `src/listing.ts`       | `countingListings()`, `latestListings()`, `nextListing()`: which time.  |
| `src/alert-rule.ts`    | `dueAlerts()`: which episode alerts are due.                            |
| `src/alert-job.ts`     | `runMinute()`, the cron job: refresh, record, send in batches.          |
| `src/animeschedule.ts` | `searchAnime()`, `fetchTimetable()`: the only calls to AnimeSchedule.   |
| `src/limits.ts`        | `isOverLimit()`: one limiter per request, by route and address.         |
| `src/push.ts`          | `Send`, `sendPush()`, `fetchReceipts()`: the only calls to Expo.        |
| `src/receipts.ts`      | `storeTickets()`, `readReceipts()`: Expo tickets and their receipts.    |
| `migrations/`          | D1 schema, applied in name order.                                       |
| `test/helpers.ts`      | Fake D1 (real migrations) and limiters (`wrangler.jsonc`); fake `send`. |
| `test/fixtures/`       | AnimeSchedule responses; see the README there.                          |

## Specs

- `docs/specs/first-version.md`, slice 1 → `test/devices.test.ts` (AC-1), `test/test-push.test.ts` (AC-2)
- `docs/specs/first-version.md`, slice 2 → `test/limits.test.ts` (AC-21, AC-26)
- `docs/specs/first-version.md`, slice 4 → `test/devices.test.ts` (AC-22, AC-23)
- `docs/specs/first-version.md`, slice 6 → `test/shows.test.ts` (AC-5, AC-27), `test/animeschedule.test.ts` (AC-6)
- `docs/specs/first-version.md`, slice 8 → `test/follows.test.ts` (AC-9, AC-24)
- `docs/specs/first-version.md`, slice 10 → `test/schedule.test.ts` (AC-10, AC-29)
- `docs/specs/first-version.md`, slice 11 → `test/listing.test.ts` (AC-28), the AC-11 tests in `test/follows.test.ts`
- `docs/specs/first-version.md`, slice 12 → `test/alert-rule.test.ts` (AC-13)
- `docs/specs/first-version.md`, slice 13 → `test/alert-job.test.ts` (AC-14 to AC-17)
- `docs/specs/first-version.md`, slice 14 → `test/push.test.ts` (AC-18), with the job harness in `test/job.ts`
- `docs/specs/first-version.md`, slice 15 → the AC-19 tests in `test/push.test.ts`; AC-20 is live

## Gotchas

- Every request counts against one limit, before the key check. A route with its own limit goes in `src/limits.ts`, its number in `wrangler.jsonc`. Cloudflare counts per location, approximately.
- A new route that needs a key goes in `KEYED_ROUTES`, which AC-2's test walks.
- Import types from `@cloudflare/workers-types` by name. No `Buffer`, `process` or `node:` in `src/`.
- `follows` rows cascade when a device is deleted or replaced. The follow routes never call AnimeSchedule.
- Call AnimeSchedule only through `src/animeschedule.ts`. The token (`ANIMESCHEDULE_TOKEN`, a Worker secret) goes in its header only. Log a fixed text and the status. A 404 means that nothing matched a search; for a timetable week it is a failure.
- Pick an episode's time only through `src/listing.ts`: it knows `raw`, delayed and moved entries.
- Decide what to alert only through `dueAlerts()`. A handler or job never repeats the rule.
- Take time from `Date.now()` and bind it: SQLite's clock ignores the tests' fake one.
- Call Expo only through `sendPush()` and `fetchReceipts()`. Never log Expo's message or a push token. An error `code` is logged only when it looks like a code: Expo could put a token there.
- `runMinute()` loops over the due alerts: batches of 100, at most 10 requests a run, the rest next minute.
- `EXPO_EXPERIENCE` (a Worker secret, `@<account>/anime-notify`) names our Expo project. When Expo refuses a batch because it holds another project's tokens, those get a `NULL` push token and the rest go again. Without the secret, or when Expo doesn't list our name, nothing is set aside. Never write the real account name in the repo.
- Only `DeviceNotRegistered`, in a ticket or a receipt, deletes a device, and only while it holds the token that was sent to. An error ticket keeps its alert record.
- Receipts are read on every run, after the alerts, once per ticket, 15 minutes or more after sending. A failed request keeps its tickets, up to 24 hours. They are at most 1,000 a run, in one request outside the 10 push requests.
- The alert job records before it sends, and removes the records only when Expo `refused` the request. Never log an `Alert` or a database error's text: they can hold a token or a key hash.
- One cron trigger runs every minute and refreshes on the quarter hour. Don't add a second one: both would start together and race.
- A whole Expo request fails with a 4xx or 5xx and an `errors` list. `sendPush()` gives `refused`, which is safe to send again, for a 4xx and for a 5xx with that list, and `failed` for the rest.
- AnimeSchedule's timetable gives London local times unless the call sends `tz=UTC`.
- Test the cron through `job()` in `test/job.ts`, which calls `worker.scheduled()`. `requests()` gives the pushes, `receiptRequests()` the receipt ids asked for. `follow()` in `test/helpers.ts` stores no show, so `GET /follows` leaves it out.
- Agents don't deploy on their own. Sam has approved single updates (`docs/setup.md`). For such an update from a cloud session, `wrangler deploy` works with any value in `CLOUDFLARE_API_TOKEN` (the proxy adds the real one), but wrangler's D1 commands are refused (code 7403). Apply a migration through the Cloudflare connector, with its row in `d1_migrations`, before the deploy. A deploy through the connector itself needs `keep_bindings: ["secret_text"]`, or the secrets are lost, and sets the cron in a separate call.
- The D1 fake does not prove D1's own limits or behaviour, and the fake `send` does not prove Expo delivers. AC-4 (live) does.
