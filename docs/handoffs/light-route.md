---
spec: docs/specs/light-route.md
---

# light-route: handoff

## Plan

Reviewed 2027-01-02 by the main session. This is a port: slice 1 is template PR 169, slice 2 is template PR 174. Tests for AC-1 to AC-6 are unit tests in `packages/harness/test/light-route.test.ts`, several `it`s per criterion; AC-7 is live.

### Slice 1 (AC-1 to AC-4)

1. Tests: `light-route.test.ts`, and a `LIMIT_PATTERNS` entry in `guardrails.test.ts`.
2. `scripts/security-paths.mjs` gets `patternsAt()`, moved from `review-verdicts.mjs`; `scripts/slice-size.mjs` gets `--light`; `checkSpecSlices()` in `packages/harness/src/specs.ts` checks `Route`.
3. `implement-spec` gets a `## Light route` section; `resume` and the handoff template allow `No plan yet`.
4. `AGENTS.md`: the Limits row and `[--light]` in Commands. It must stay under 18000 bytes and 200 lines, so take the template's shorter lines.
5. Dated notes in the `subagents`, `refactor-step` and `skills` specs, and `packages/harness/AGENTS.md`.

### Slice 2 (AC-5 to AC-7)

1. Tests: AC-5 and AC-6 in `light-route.test.ts`; `vertical-slices.test.ts` AC-1 pins the template's Slices header, so add `Route` there, with a dated note in that spec.
2. `docs/specs/_template.md`, `docs/specs/README.md` (`### Light route` with the five conditions), `write-spec`, the `reviewer`, `open-pr` and the PR template.
3. One sentence in `AGENTS.md` Subagents, with other lines shortened for room.
4. An AC-7 row in `docs/setup.md`.

## Slices

| #   | State       | Branch                               | PR  |
| --- | ----------- | ------------------------------------ | --- |
| 1   | in review   | `claude/light-route-179890935625852` |     |
| 2   | not started |                                      |     |

## Next session

Start line: `Build slice 2 of docs/specs/light-route.md`, in a new session from latest main.

Now: branch `claude/light-route-179890935625852`, uncommitted none, last `pnpm check` passed, next action merge slice 1's PR, then build slice 2.

Read: this file, the spec and template PR 174.

Lessons:

- Mark no slice `light` until slice 2 is merged: only then does the `reviewer` check conditions 3 to 5.
- `approval-rules.test.ts` rejects "human", "approve" and "plan" close together in `implement-spec` and the handoff template.
