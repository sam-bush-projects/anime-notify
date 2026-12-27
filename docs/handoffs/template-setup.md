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

- `AGENTS.md` is close to its 18,000-byte cap.
- Two existing tests change target, not strength: `pr-loop.test.ts` (ruleset command) and `review-verdicts.test.ts` AC-4 (README section "Work on it").
- `docs/setup.md`: keep the rows and line starts other tests pin (`setup-check.test.ts`, `pr-title-workflow.test.ts`).
- Index row: `approved (AC-5 pending after merge)`. Add the AC-5 row to `docs/setup.md`.
- AC-5 first expected `4 ok`. With the merge queue on and auto-merge allowed, the script prints `5 ok`; Sam approved the change on 2026-12-27.

## Slices

| #   | State     | Branch                 | PR  |
| --- | --------- | ---------------------- | --- |
| 1   | merged    | template-setup-slice-1 | #4  |
| 2   | in review | bootstrap-setup        | #1  |

## Next session

Start line: `Run AC-5 of docs/specs/template-setup.md`, after PR #1 merges, from latest main.

Now: branch bootstrap-setup, `main` merged in, slice 2 built, last `pnpm check` passed, next action merge PR #1.

Read: the spec, this file, `docs/setup.md`.

Lessons: start Claude Code inside the repo. Started from a parent folder, it does not load the repo's agents. Record AC-5's result in the spec, `docs/setup.md` and the spec index, and mark the spec `implemented`.
