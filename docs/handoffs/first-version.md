---
spec: docs/specs/first-version.md
---

# first-version: handoff

## Plan

Reviewed 2026-12-27 by the main session. Slices 1 and 2; plan each later slice before building it.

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

## Slices

| #   | State       | Branch                       | PR  |
| --- | ----------- | ---------------------------- | --- |
| 1   | merged      | first-version-slice-1        | #9  |
| 2   | in review   | claude/project-thread-eta3p9 |     |
| 3   | not started |                              |     |
| 4   | not started |                              |     |
| 5   | not started |                              |     |
| 6   | not started |                              |     |
| 7   | not started |                              |     |
| 8   | not started |                              |     |
| 9   | not started |                              |     |

## Next session

Start line: `Build slice 3 of docs/specs/first-version.md`, in a new session from latest main.

Now: branch claude/project-thread-eta3p9, no uncommitted files, last `pnpm check` passed, next action merge the slice 2 PR, then plan slice 3.

Read: the spec's Slices and Live procedures sections, `packages/server/AGENTS.md`.

Lessons:

- Root `AGENTS.md` is at its size and line limits: shorten something before adding a line.
- `POST /test-push` gives 502 when Expo fails. The spec's API table does not list it yet: propose it with slice 3, which shows the result.
- A new route with its own limit needs an entry in `src/limits.ts` and in `ratelimits` in `wrangler.jsonc`, with a new `namespace_id`. The search limit comes with slice 5.
- Slice 3's first deploy: check that `namespace_id` 1001 to 1003 are not used by another Worker on the account, because a shared id shares counts.
- Slice 3: name an `AC-4:` test in `packages/app/test/api.test.ts`; the app must set a notification handler, or a push that arrives while it is open shows nothing; Sam picks the Android app id; `docs/setup.md` says to deploy only after slices 1 to 3 merge.
- Slice 3: the server sends on the Android channel `episodes`, so the app must create a channel with exactly that id.
- Slice 4 needs seeded follows, because following ships in slice 6.
