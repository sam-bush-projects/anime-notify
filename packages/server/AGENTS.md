# packages/server

The HTTP API: a Cloudflare Worker with a D1 database. It registers phones and sends a test push through Expo.

## Commands

```sh
pnpm --filter @ai-bootstrap/server test   # its tests (also run by pnpm check)
pnpm --filter @ai-bootstrap/server exec wrangler deploy --dry-run   # bundle only; agents don't deploy
pnpm --filter @ai-bootstrap/server exec wrangler d1 migrations apply anime-notify --local
pnpm --filter @ai-bootstrap/server exec wrangler dev   # local server; delete .wrangler/ afterwards
```

## Map

| Path                | What it is                                                              |
| ------------------- | ----------------------------------------------------------------------- |
| `src/index.ts`      | Worker entry: `handle()`, the routes, `KEYED_ROUTES` (one key check).   |
| `src/device-key.ts` | Device key, its hash, the Expo push token check.                        |
| `src/devices.ts`    | `register()`, `findDevice()`.                                           |
| `src/push.ts`       | `Send`, `sendPush()`: one Expo request for an array of messages.        |
| `migrations/`       | D1 schema, applied in name order.                                       |
| `test/helpers.ts`   | D1 faked on `node:sqlite` from the real migrations; a recording `send`. |

## Specs

- `docs/specs/first-version.md`, slice 1 → `test/devices.test.ts` (AC-1), `test/test-push.test.ts` (AC-2)

## Gotchas

- Not deployed before slice 2 merges: the routes have no request limits yet.
- A new route that needs a key goes in `KEYED_ROUTES`, which AC-2's test walks.
- Import types from `@cloudflare/workers-types` by name. No `Buffer`, `process` or `node:` in `src/`.
- Call Expo only through `sendPush()`. Never log Expo's message or a push token.
- The D1 fake does not prove D1's own limits or behaviour, and the fake `send` does not prove Expo delivers. AC-4 (live) does.
