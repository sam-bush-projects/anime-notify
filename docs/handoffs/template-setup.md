---
spec: docs/specs/template-setup.md
---

# template-setup: handoff

## Plan

Reviewed 2026-12-26 by the main session.

All tests go in `packages/harness/test/template-setup.test.ts`, `describe("template-setup")`, unit tier. AC-5 is a live procedure after merge.

- Slice 1 (AC-1): write the test, with a failure case for a leftover file or mention. Delete `packages/harness/src/agent-setup.ts` and `packages/harness/test/agent-setup.test.ts`. In `packages/harness/AGENTS.md`, drop the Map row and point the Specs line at this spec. Mark `docs/specs/agent-setup.md` and its index row `superseded`, with a link to `template-setup.md` under the H1. Leave `bootstrap.md`, `README.md` and `LEGACY_NO_EVIDENCE` alone: the old spec still needs its exemption.
- Slice 2 (AC-2, AC-3, AC-4, AC-5): already drafted in PR #1 (`bootstrap-setup`). Merge `main` into it, add the AC-2 to AC-4 tests, and check the points below.

Points for slice 2:

- `AGENTS.md` is 27 bytes under its 18,000-byte cap.
- Two existing tests change target, not strength: `pr-loop.test.ts` (ruleset command) and `review-verdicts.test.ts` AC-4 (README section "Work on it").
- `docs/setup.md`: keep the rows and line starts other tests pin (`setup-check.test.ts`, `pr-title-workflow.test.ts`).
- Index row: `approved (AC-5 pending after merge)`. Add the AC-5 row to `docs/setup.md`.
- AC-5 expects `4 ok`. With the merge queue on and auto-merge allowed, the script may print `5 ok`: check this before the live run.

## Slices

| #   | State       | Branch                 | PR  |
| --- | ----------- | ---------------------- | --- |
| 1   | in review   | template-setup-slice-1 |     |
| 2   | not started | bootstrap-setup        | #1  |

## Next session

Start line: `Build slice 2 of docs/specs/template-setup.md`, in a new session from latest main.

Now: branch template-setup-slice-1, uncommitted none once the slice commit is in, last `pnpm check` passed, next action merge slice 1, then merge `main` into `bootstrap-setup`.

Read: the spec, this file, PR #1.

Lessons: start Claude Code inside the repo. Started from a parent folder, it does not load the repo's agents.
