---
status: implemented # draft | approved | implemented | superseded
phase: product
packages: [server, app]
evidence-date: 2026-12-26 # the day the sources were read
---

# first-version: follow a show and get a push when its subtitled episode is due

## Problem

People who watch subtitled anime have to check streaming sites to learn whether a new episode is out. `anime-notify` should tell them. This spec builds the smallest version that does it for real: a person finds a show, follows it, and their own phone gets a push when the subtitled episode is due.

## Scope

**In:**

- `packages/server`: a small HTTP API, a database and a job that runs every minute.
- `packages/app`: an Expo app with a search screen and a "My shows" screen.
- Subtitled episode times from the AnimeSchedule API, for every streaming service it lists.
- Request limits on the public API.
- A test push, so a person can check that alerts reach their phone.
- The credit "Powered by AnimeSchedule.net", with a link, that the API terms require.

**Out:** (each item says where it goes instead)

- Dubbed and Japanese broadcast alerts → a later spec, if people ask.
- Importing a list from AniList or MyAnimeList → a later spec.
- Choosing streaming services or quiet hours → a later spec.
- Store listings, privacy policy, protection against abuse spread over several addresses, which can use up the shared search cap, and the second phone platform → the release spec.
- Checking that an episode is really live on the streaming service → not planned. No usable public source was found.
- Any way to make money → not planned. AnimeSchedule requires written approval first.

## Behaviour

**Devices.** There are no accounts. On first use the app calls `POST /devices` and gets a random device key. It sends its push token too, if the person allows notifications. The server stores only a hash of the key. Every other request, except the health check, needs it as a bearer token.

- A person who denies notifications can still search and follow. Once they allow notifications, the app sends the token to `PUT /devices/me` on its next start or return to the front, and alerts begin.
- Registering a push token that is already stored replaces the old device and deletes its follows.
- On each start the app compares its push token with the one it last sent, and sends a changed one to `PUT /devices/me`. The follows stay. If another device holds that token, that device and its follows are deleted.
- When the server answers 401, the app drops its key, registers again and says `Your list was reset. Follow your shows again.`

**API.**

| Request                  | Returns                                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| `GET /health`            | 200 `{ ok: true }`                                                                                 |
| `POST /devices`          | 201 `{ deviceKey }`; 400 for a value that is not an Expo push token, or a body over 1,024 bytes    |
| `PUT /devices/me`        | 204, and the push token is replaced; 400 as above                                                  |
| `POST /test-push`        | 202, and one push to that device; 409 when it has no push token; 502 when Expo fails or refuses it |
| `GET /shows?q=`          | 200 `{ shows }`: id, title, image and streaming services; 400 under 2 letters or over 200          |
| `GET /follows`           | 200 `{ follows }`: each show with its title, image and next subtitled episode, or `null`           |
| `PUT /follows/<show>`    | 204; following twice changes nothing; 404 for a show the server doesn't know                       |
| `DELETE /follows/<show>` | 204; unfollowing a show that is not followed changes nothing                                       |

- A missing or unknown device key gives 401. If AnimeSchedule is down, `GET /shows` gives 503.
- The server stores the id, title, image and services of each show a search returns. Following reads that row, so it needs no AnimeSchedule call.
- Limits, each per minute and per network address (IPv6 by its /64): 10 registrations, 5 test pushes, 30 searches, 60 of anything else. Over a limit gives 429. The limits are approximate, because Cloudflare counts them per location.
- All searches together may make 60 AnimeSchedule calls a minute, counted in the database. That leaves the other half of its limit for the alert job. The result of a search is reused for 10 minutes. Over the cap, a search that isn't stored gives 503.
- The app never talks to AnimeSchedule. Its token is a server secret and is never in the app, the repo or a log line.

**Schedule.** The server keeps AnimeSchedule's subtitled timetable for last week, this week and next week, and refreshes all three every 15 minutes. Weeks are ISO weeks in UTC, Monday to Sunday, with the ISO week's year. AnimeSchedule cuts them the same way. It keeps only the fields it uses.

- A stored entry is identified by its week, show and first episode number. A successful fetch of a week replaces every stored entry of that week, and writes only rows that changed. A failed one changes nothing in that week.
- An entry is delayed when it is marked `delayed-air`, or when its date is on or after `delayedFrom` and before `delayedUntil`.
- An entry without a show, episode number or readable time is skipped. One whose delay dates can't be read counts as delayed until they can, so that it can't cause an early alert. Both are counted in the log. A week that lists entries, none of them fully readable, counts as a failed fetch.
- An episode can be listed in several weeks. Only its latest listing counts. Of two at the same time, a delayed one counts. One domain module picks it, for "My shows" and for alerts. Two listings in one week are stored as one, picked the same way.

**Alert rule.** One domain module decides which alerts are due. Handlers and the job call it and never repeat it. An episode is due for a device when all of these are true:

- the device follows the show and has a push token;
- the listed time has passed, by 2 hours at most;
- the entry is a subtitled one, is the episode's latest listing and is not delayed;
- that device has not been alerted for that episode.

**Every minute.** If a followed episode is due, the job first fetches all three weeks again, then applies the rule again.

- An episode that moved or was delayed is not alerted. It is alerted at its new time.
- If any of the three weeks fails, the fetch counts as failed. The job then uses the stored timetable when every week in it is at most 60 minutes old. Otherwise it waits and tries again the next minute.
- An entry that covers several episodes gives one alert that names the range.
- The job records an alert before it sends it, so a crash can lose an alert but never repeat one. When Expo refuses a request, only the records of that request are removed and the job tries again the next minute. A timeout keeps the records, because Expo may have accepted the request.
- When Expo refuses a request because some of its push tokens belong to another Expo project, the job takes those tokens off their devices and sends the rest again in the same run. Such a device keeps its follows and gets alerts again once it sends a good token. Setting a token aside needs the `EXPO_EXPERIENCE` secret; without it nothing is set aside.
- A run makes at most 10 push requests of at most 100 messages. The rest go out the next minute.
- Expo answers each push with a ticket. 15 minutes after sending, the job asks once for its receipt, for at most 1,000 tickets a run. A receipt that is missing then is not asked for again. A failed request is tried again every minute, until the ticket is 24 hours old. Only `DeviceNotRegistered` deletes a device, and only while it still has the push token that was sent to.
- The push title is the show's title. The body is `Episode 5 is due now with subtitles` or `Episodes 1–4 are due now with subtitles`.

**App.**

- "My shows" lists followed shows with the next episode in the phone's time zone. A show with no listed subtitled time says `No subtitled date yet`.
- If notifications are turned off, "My shows" says so and links to the phone's settings.
- If the server can't be reached, a screen says so and offers a retry.

## Acceptance criteria

- **AC-1:** Given a valid Expo push token, when `POST /devices` runs, then it returns 201 with a device key and the database holds the key's hash, not the key. No token gives 201 too. A malformed token gives 400 and stores nothing. — `packages/server/test/devices.test.ts`
- **AC-2:** Given a registered device, when `POST /test-push` runs with its key, then exactly one message goes to that device's push token and the response is 202. A device without a push token gets 409. A missing or unknown key gives 401 and sends nothing, on every route that needs a key; each later slice adds its routes to this test. — `packages/server/test/test-push.test.ts`
- **AC-3:** Given the app's registration code with a fake server, when it runs twice, then it registers once and reuses the stored key. When notification permission is denied, it registers without a push token and reports `denied`. When permission is given later, it sends the token once and keeps the key. — `packages/app/test/registration.test.ts`
- **AC-4 (live procedure):** Given the deployed server and the app on a real phone, when a human taps "Send a test push", then the push arrives within one minute. Commands under Live procedures.
- **AC-5:** Given a saved AnimeSchedule search response, when `GET /shows?q=frieren` runs, then each show has an id, a title (English, else the main title), an image and its streaming services. A one-letter query gives 400 and calls nothing. An AnimeSchedule error or timeout gives 503. The 31st search in a minute from one address gives 429 and calls nothing. — `packages/server/test/shows.test.ts`
- **AC-6:** Given any AnimeSchedule call, when it succeeds or fails, then the token is sent only to `animeschedule.net` and is in no response or log line. — `packages/server/test/animeschedule.test.ts`
- **AC-7:** Given the search screen's logic, when the person types quickly, then only the last query's results show. An empty result, a loading state and a server error each give their own state. — `packages/app/test/search.test.ts`
- **AC-8:** Given the app's screens, when the test reads the shared footer, then it shows `Powered by AnimeSchedule.net` with a link to `https://animeschedule.net`, and both screens use it. — `packages/app/test/credit.test.ts`
- **AC-9:** Given a registered device, when it follows a show twice and lists its follows, then the show is there once. After it unfollows twice, the list is empty and every response is 204. Another device's list is unchanged. — `packages/server/test/follows.test.ts`
- **AC-10:** Given saved subtitled timetables for three weeks, when the refresh runs, then each entry's show, episode range, time and status are stored. A second run with a moved time, an entry moved to the other week and a removed entry leaves exactly the rows of the second response. A failed fetch leaves the stored rows as they were. — `packages/server/test/schedule.test.ts`
- **AC-11:** Given a followed show with entries in the past and the future, when `GET /follows` runs, then `nextEpisode` is the earliest future listing that is not delayed. With none it is `null`. — `packages/server/test/follows.test.ts`
- **AC-12:** Given a next episode in UTC and a phone in `America/Denver`, when "My shows" formats it, then the day and time are Denver's. A `null` gives `No subtitled date yet`. — `packages/app/test/my-shows.test.ts`
- **AC-13:** Given the alert rule, when it gets an episode due now, one due in a minute, one 3 hours old, a `delayed-air` one, a `raw` one, one already alerted, one with a later listing, one whose follower has no push token and one nobody follows, then only the first gives an alert. — `packages/server/test/alert-rule.test.ts`
- **AC-14:** Given a due episode and a fresh timetable that moved it to next week, when the job runs, then nothing is sent. When the next minute's fetch fails, then still nothing is sent. When the job runs at the new time, then one push is sent. — `packages/server/test/alert-job.test.ts`
- **AC-15:** Given a due episode and a failing AnimeSchedule, when the stored timetable is 30 minutes old, then the push is sent. When one of its weeks is 90 minutes old, or only one week's fetch fails and that week is 90 minutes old, then nothing is sent and the next successful run within 2 hours sends it. — `packages/server/test/alert-job.test.ts`
- **AC-16:** Given an entry for episodes 1 to 4, when it is due, then a follower gets one push with the show's title and the body `Episodes 1–4 are due now with subtitles`. An entry for episode 5 alone gives `Episode 5 is due now with subtitles`. — `packages/server/test/alert-job.test.ts`
- **AC-17:** Given a due episode, when the job runs twice, then each follower gets one push. When Expo refuses the whole request on the first run, then the second run sends it once. When the first run times out, then the second run sends nothing. — `packages/server/test/alert-job.test.ts`
- **AC-18:** Given 250 followers of one due episode, when the job runs, then it sends three requests of at most 100 messages each. When Expo refuses only the second, then the next run sends only those messages again. — `packages/server/test/push.test.ts`
- **AC-19:** Given a push whose ticket or receipt says `DeviceNotRegistered`, when the job reads it, then that device and its follows are deleted. Receipts are read 15 minutes after sending. Any other error keeps the device and logs the error without the push token. — `packages/server/test/push.test.ts`
- **AC-20 (live procedure):** Given a phone that follows a show with a subtitled episode due that day, when the listed time comes, then one push arrives within 3 minutes. Commands under Live procedures.
- **AC-21:** Given one network address, when it sends 11 registrations in a minute, then the 11th gives 429 and stores nothing. Another address still gets 201. Two IPv6 addresses in one /64 share a limit; two in different /64s don't. The same holds for the 6th test push. — `packages/server/test/limits.test.ts`
- **AC-22:** Given a registered app, when its push token changed since the last start, then it sends the new one once and keeps its key and follows. When any request gives 401, then it registers again once and shows `Your list was reset. Follow your shows again.` — `packages/app/test/registration.test.ts`, `packages/server/test/devices.test.ts`
- **AC-23:** Given a device with follows, when its push token is registered again, then the old key gives 401, the old follows are gone and the new key's list is empty. When `PUT /devices/me` sends a token another device holds, then that device's key gives 401. A malformed token there gives 400 and changes nothing. — `packages/server/test/devices.test.ts`
- **AC-24:** Given a show a search returned, when a device follows it while AnimeSchedule is down, then the response is 204 and `GET /follows` has its title and image. A show the server doesn't know gives 404 and stores nothing. — `packages/server/test/follows.test.ts`
- **AC-25:** Given "My shows", when notifications are off, then it says so and links to the phone's settings. When the server can't be reached, then it says so and offers a retry that loads the list again. — `packages/app/test/my-shows.test.ts`
- **AC-26:** Given one network address, when it sends 61 requests in a minute to the other routes, with or without a valid key, then the 61st gives 429. — `packages/server/test/limits.test.ts`
- **AC-27:** Given 60 AnimeSchedule search calls in the last minute, when a new search runs, then it gives 503 and calls nothing, while a search stored in the last 10 minutes still gives 200. — `packages/server/test/shows.test.ts`
- **AC-28:** Given saved real timetables in which one episode is `delayed-air` this week and listed next week, and another is marked `aired` inside its delay dates and listed again a week later, when the domain module picks listings, then each episode has one listing, the later one. An episode whose only listing is delayed has none. — `packages/server/test/listing.test.ts`
- **AC-29:** Given an entry at 23:30 UTC on Sunday, when the refresh runs at 00:30 UTC on Monday, then it fetches that week again and the entry is still stored. On 1 January 2027 the refresh asks for weeks 52 and 53 of 2026 and week 1 of 2027. — `packages/server/test/schedule.test.ts`

### Live procedures

AC-4, once per setup. A human runs these, because agents don't deploy. `wrangler` and `eas-cli` are exact-version dev dependencies of their packages:

```sh
cd packages/server
pnpm exec wrangler login
pnpm exec wrangler d1 create anime-notify # first setup only, done: the id is in wrangler.jsonc
pnpm exec wrangler d1 migrations apply anime-notify --remote
pnpm exec wrangler deploy
curl https://<worker-url>/health # expected: {"ok":true}
cd ../app
pnpm exec eas login
pnpm exec eas init # first setup only, done: the id is in app.json
pnpm exec eas env:set preview --name EXPO_PUBLIC_API_URL --value https://<worker-url> --visibility plaintext
pnpm exec eas env:set preview --name GOOGLE_SERVICES_JSON --type file --value <path to google-services.json> --visibility secret
pnpm exec eas credentials --platform android # upload the Firebase service account key for push (FCM V1)
EAS_NO_VCS=1 pnpm exec eas build --profile preview --platform android # install the build on the phone, then tap "Send a test push"
```

Expected: a push titled `anime-notify` arrives within one minute.

`EAS_NO_VCS=1` is needed because this repo uses SHA-256 commit ids: without it, EAS refuses the build with `"gitCommitHash" length must be 40 characters long`.

AC-20, after the last slice. The secret is first needed for search (slice 6):

```sh
cd packages/server
pnpm exec wrangler secret put ANIMESCHEDULE_TOKEN # paste the token at the prompt
pnpm exec wrangler secret put EXPO_EXPERIENCE # once: @<account>/anime-notify, the account as on expo.dev
pnpm exec wrangler d1 migrations apply anime-notify --remote
pnpm exec wrangler deploy
pnpm exec wrangler tail # keep it open around the listed time
```

Expected: one push with the show's title within 3 minutes of the time in "My shows", and one `alert sent` line in the log.

## Slices

| #   | ACs                        | What ships                                                                                                                                                                          | Est. core lines |
| --- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 1   | AC-1, AC-2                 | Walking skeleton: the server registers a phone, stores it and sends it a test push through Expo. Server only, and not deployed yet: the phone end is slice 3.                       | 400             |
| 2   | AC-21, AC-26               | Request limits on the routes from slice 1 and on every other request, before the first public deploy.                                                                               | 150             |
| 3   | AC-4                       | A minimal app that registers the phone and has the "Send a test push" button, with a unit test of its two server calls. The first deploy, on a real phone, proves the push path.    | 350             |
| 4   | AC-23                      | The server half of registration: `PUT /devices/me`, and a replaced phone loses its follows. With the app's function that calls the new route, and the server tests of AC-22.        | 300             |
| 5   | AC-3, AC-22                | The app half: a saved key, denied permission, a changed push token, a lost key, a reinstall.                                                                                        | 400             |
| 6   | AC-5, AC-6, AC-27          | Show search on the server: `GET /shows`, from AnimeSchedule, with its own limit, the shared cap and the 10-minute reuse.                                                            | 335             |
| 7   | AC-7, AC-8                 | The app's search screen, with the credit.                                                                                                                                           | 355             |
| 8   | AC-9, AC-24                | Following on the server: follow, unfollow and list routes, from the stored shows. With the app's functions that call them.                                                          | 260             |
| 9   | AC-25                      | The app's "My shows" screen, and a follow button on each show in both screens.                                                                                                      | 400             |
| 10  | AC-10, AC-29               | The server keeps AnimeSchedule's subtitled timetable for last, this and next week, refreshed every 15 minutes.                                                                      | 380             |
| 11  | AC-11, AC-12, AC-28        | The next subtitled episode of each followed show in "My shows", from the stored schedule.                                                                                           | 330             |
| 12  | AC-13                      | The alert rule: which episode alerts are due, from the stored schedule. The server also stores when it last fetched each week, and handles unreadable entries. Nothing is sent yet. | 400             |
| 13  | AC-14, AC-15, AC-16, AC-17 | Episode alerts: the job that runs the alert rule every minute and sends the pushes.                                                                                                 | 400             |
| 14  | AC-18                      | Alerts for many people: batches of 100. A push token of another Expo project, which makes Expo refuse a whole request, is set aside, so that it can't hold up the other alerts.     | 400             |
| 15  | AC-19, AC-20               | Phones that uninstalled the app are removed: the job reads Expo's tickets, and its receipts 15 minutes later.                                                                       | 330             |

The first three slices were one. The planner estimated it at about 860 core lines, against a cap of 600. The split makes two exceptions to the usual rules:

- **Slice 1 is server only.** The push path is first proven on a real phone after slice 3.
- **Slice 1 merges its routes without request limits.** Nobody can reach them, because the server is not deployed before slice 2 has merged. Slice 3's setup steps are the first deploy.

Slice 1 has no headroom. If it goes over the target, its PR says why; over the cap, it stops and asks.

## Open questions

Each has a default answer that applies if nobody answers.

- **Where does the server run?** → default: A.

  | Option                                          | Basis    | Evidence                                                                                                                                                       | Source                                                                                                                            |
  | ----------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
  | **A. Cloudflare Workers with D1 (recommended)** | practice | A job can run every minute. The free plan has 100,000 requests a day, but only 10 ms of CPU and 50 outside requests per run, so growth may need the paid plan. | https://developers.cloudflare.com/workers/platform/limits/ https://developers.cloudflare.com/workers/configuration/cron-triggers/ |
  | B. Your own VM                                  | judgment | No platform limits, but alerts stop when the VM or its connection does, and you maintain it.                                                                   |                                                                                                                                   |

- **Which phone does the first version run on?** → default: A.

  | Option                       | Basis    | Evidence                                                                                                        | Source                                                             |
  | ---------------------------- | -------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
  | **A. Android (recommended)** | practice | Push needs a Firebase setup. The guide asks for a paid developer account only for iPhone.                       | https://docs.expo.dev/push-notifications/push-notifications-setup/ |
  | B. iPhone                    | practice | Push needs a paid Apple Developer account from the first test. The right choice if your own phone is an iPhone. | https://docs.expo.dev/push-notifications/push-notifications-setup/ |

- **What is the app built with?** → default: A.

  | Option                                         | Basis    | Evidence                                                                                                         | Source                                                          |
  | ---------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
  | **A. Expo and its push service (recommended)** | practice | One TypeScript codebase and one push API for both platforms. Remote push needs a development build, not Expo Go. | https://docs.expo.dev/push-notifications/sending-notifications/ |
  | B. Separate Android and iPhone apps            | judgment | Two codebases and two push services to build and keep in step.                                                   |                                                                 |

- **Do people need an account?** → default: A.

  | Option                                     | Basis    | Evidence                                                                                                      | Source |
  | ------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------- | ------ |
  | **A. No, one key per phone (recommended)** | judgment | Less to build and no personal data beyond a push token. A new phone or a reinstall starts with an empty list. |        |
  | B. Email or social sign-in                 | judgment | The list follows the person to a new phone, but it adds sign-in screens and personal data to protect.         |        |

- **When is the alert sent?** → default: A.

  | Option                                  | Basis    | Evidence                                                                                            | Source |
  | --------------------------------------- | -------- | --------------------------------------------------------------------------------------------------- | ------ |
  | **A. At the listed time (recommended)** | judgment | Fastest. How often episodes appear late is not measured, so the push says `due now`, not `out now`. |        |
  | B. 10 minutes after the listed time     | judgment | Fewer alerts before the episode is up, but every alert is later.                                    |        |

## Decisions

Product-owner decisions, dated.

- 2026-12-26: the app is for public release, is free and makes no money.
- 2026-12-26: "out" means the subtitled episode is due on streaming. Alerts are phone pushes. People pick shows in the app.
- 2026-12-26: the first draft was approved with every default: Cloudflare Workers with D1, Expo and its push service, no accounts, and alerts at the listed time. Android is the first phone. Its review then added request limits, recovery of a phone's registration, and seven slices instead of five; Sam approved those changes the same day.
- 2026-12-26: approved a change before slice 1: delay dates and the latest listing decide what is due, three weeks are stored, people without notifications can search and follow, and all searches share a cap of 60 calls a minute.
- 2026-12-27: split slice 1 into three (server, request limits, app), with the two exceptions under Slices. No criterion changes. Proposed by the agent; Sam accepts it by merging the PR that records it.
- 2026-12-29: proposed with slice 3: the API table lists the 1,024-byte body limit and the 502 answer the server already has, and AC-4 uses a `preview` build with the server address built in, so no computer has to run Expo. No criterion changes. Proposed by the agent; Sam accepts it by merging the PR that records it.
- 2026-12-31: Sam chose to split slice 4 into a server slice (4) and an app slice (5), because together they were 824 core lines against a cap of 600, tests included. Later slices move up by one. No criterion changes.
- 2027-01-01: proposed: split slice 6 into a server slice (6) and an app slice (7), because together they are about 690 core lines against a cap of 600. Later slices move up by one. The API table says that a search over 200 characters, AnimeSchedule's own maximum, gives 400. No criterion changes. Proposed by the agent; Sam accepts it by merging the PR that records it.
- 2027-01-01: Sam chose to let the app load show pictures straight from `img.animeschedule.net`, with no token or device key. "The app never talks to AnimeSchedule" means its API. No criterion changes.
- 2027-01-01: proposed: split slice 8 into a server slice (8) and an app slice (9), because together they are about 740 core lines against a cap of 600. Later slices move up by one. No criterion changes. Proposed by the agent; Sam accepts it by merging the PR that records it.
- 2027-01-01: proposed: split slice 10 into the stored schedule (10) and the next episode (11), because together they are about 690 core lines against a cap of 600. Later slices move up by one. No criterion changes. Proposed by the agent; Sam accepts it by merging the PR that records it.
- 2027-01-02: proposed: split slice 12 into the alert rule (12) and the job that sends the alerts (13), because together they are about 750 core lines against a cap of 600. Batches move to slice 14. Also proposed, under Schedule: what an unreadable entry does, and which of two listings at the same time counts. Slice 12 builds them, because the alert rule depends on them. No criterion changes. Proposed by the agent; Sam accepts it by merging the PR that records it.
- 2027-01-02: proposed with slice 13, under Schedule: a week with no fully readable entry counts as a failed fetch, and two listings of one episode in one week are stored as the one that counts. Also, under Slices: slice 14 sets aside a push token that makes Expo refuse a whole request. No criterion changes. Proposed by the agent; Sam accepts it by merging the PR that records it.
- 2027-01-02: proposed: split slice 14 into batches (14) and the removal of phones that uninstalled the app (15), because together they are about 700 core lines against a cap of 600. Also proposed, under Every minute: what happens to a push token of another Expo project, and at most 10 push requests a run. The name of our own Expo project is a Worker secret, because it holds the account name and the repo is public. No criterion changes. Proposed by the agent; Sam accepts it by merging the PR that records it.
- 2027-01-02: proposed with slice 15, under Every minute: how long receipts are asked for, and that setting a token aside needs the `EXPO_EXPERIENCE` secret. No criterion changes. Proposed by the agent; Sam accepts it by merging the PR that records it.

## Dependencies

- `template-setup` slices 1 and 2 merge before slice 1 starts, because both change `AGENTS.md`.
- AnimeSchedule's API and terms: <https://animeschedule.net/api/v3/documentation>, <https://animeschedule.net/api-terms-of-use>. Limit: 120 requests a minute per app.
- Human step for slice 6: an AnimeSchedule API token, saved with the `wrangler secret put` command below AC-20. Slice 6 adds it to `docs/setup.md`.
- Human steps before slice 3's live procedure: a Cloudflare account, an Expo account, and a Firebase project whose key is added to Expo. Slice 3 adds them to `docs/setup.md`.
- Unit tests run the real migrations and queries on an in-process SQLite database, because D1 is SQLite. The planner picks the library.
- What the fall 2026 timetable (weeks 39 to 53, read from the API on 2026-12-26) showed: subtitled entries exist for 82 of 160 airing shows, 13 shows had a delay marked from early November on, and 4 premieres covered several episodes in one entry.
- The same timetable listed 9 episodes as `delayed-air` with a later date, and 8 more as `aired` inside their delay dates; every one of those 8 was listed again after the delay. Another 7 were listed in two weeks with no delay marked. Such a late change can still cause an early alert.

## Live procedure results

- AC-4, 2026-12-31: pass. Sam installed the `preview` build on an Android phone and tapped "Send a test push". The app said it was sent, and the push `anime-notify`, `Test push: alerts work.` arrived at once, with the app open (Sam's screenshot). The server was deployed on 2026-12-30 by the agent, through the Cloudflare connector, after Sam approved that one deploy. The first build failed on the SHA-256 commit id; the next one, with `EAS_NO_VCS=1`, worked.
- AC-4 again, 2027-01-01: pass, with slice 5's `preview` build, the first on Node 26. Sam confirmed that the push arrives, also after the app is reopened, and that turning notifications off and on in the phone's settings works. Node 26 is inferred: the build has slice 5's behaviour, and every main with slice 5 pins it in `eas.json`.
- AC-20, 2027-01-02: pass. Sam's Android phone followed Holo Graffiti, listed for 09:01 UTC. One push, `Holo Graffiti`, `Episode 399 is due now with subtitles`, was on the phone at 09:03 UTC, marked 1 minute old (Sam's screenshot), and `alerts` holds its one row. The server ran `ffad495` (slices 12 to 14). The `alert sent` log line was not watched. Slice 15 went live a few minutes later: its first real alert, Huo Wang episode 5, listed for 10:01 UTC the same day, arrived too (`docs/setup.md`, "First alert after slice 15").
