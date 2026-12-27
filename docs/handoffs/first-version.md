---
spec: docs/specs/first-version.md
---

# first-version: handoff

## Plan

Reviewed 2026-12-27 by the main session. Slice 1 only; plan each later slice before building it.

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

## Slices

| #   | State       | Branch                | PR  |
| --- | ----------- | --------------------- | --- |
| 1   | in review   | first-version-slice-1 |     |
| 2   | not started |                       |     |
| 3   | not started |                       |     |
| 4   | not started |                       |     |
| 5   | not started |                       |     |
| 6   | not started |                       |     |
| 7   | not started |                       |     |
| 8   | not started |                       |     |
| 9   | not started |                       |     |

## Next session

Start line: `Build slice 2 of docs/specs/first-version.md`, in a new session from latest main.

Now: branch first-version-slice-1, no uncommitted files, last `pnpm check` passed, next action merge the slice 1 PR, then plan slice 2.

Read: the spec's Slices section, `packages/server/AGENTS.md`.

Lessons:

- Root `AGENTS.md` is at its size and line limits: shorten something before adding a line.
- `POST /test-push` gives 502 when Expo fails. The spec's API table does not list it yet: propose it with slice 3, which shows the result.
- Slice 2: also test `GET /health` and the 404 fallback, and cap the body size of `POST /devices`. One limiter choice before the key check; IPv6 by /64; build the fake limiter from `wrangler.jsonc`, so a wrong number fails a test.
- Slice 3: name an `AC-4:` test in `packages/app/test/api.test.ts`; the app must set a notification handler, or a push that arrives while it is open shows nothing; Sam picks the Android app id; `docs/setup.md` says to deploy only after slices 1 to 3 merge.
- Slice 4 needs seeded follows, because following ships in slice 6.
