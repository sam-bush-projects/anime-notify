---
spec: docs/specs/retro-collect-week.md
---

# retro-collect-week: handoff

## Plan

Reviewed 2027-01-01 by the main session. Each slice ports the template's PR for that slice, one `template-sync` issue each. The script and the tests stay the same as the template's, so later ports apply cleanly.

- **Slice 1** (AC-1 to AC-3): template PR 140, issue 35. Merge it before Monday 2027-01-04 15:00 UTC, when the next weekly retro runs.
- **Slice 2** (AC-4, AC-5): template PR 141, issue 36. It changes `reviewRounds()` in `scripts/retro-collect.mjs`, with a fixture and AC-4 tests in `retro-collect.test.ts`. Add a pending row for AC-5 to `docs/setup.md`, with this repo's own expected values from the spec.

## Slices

| #   | State     | Branch                       | PR  |
| --- | --------- | ---------------------------- | --- |
| 1   | merged    | claude/project-thread-fvjzhi | #67 |
| 2   | in review | claude/project-thread-dhafkg |     |

## Next session

Start line: `Record AC-5 of docs/specs/retro-collect-week.md and close the spec`, in a new session from latest main, once slice 2's PR is merged. It is the port of template PR 145, issue 37.

Now: branch claude/project-thread-dhafkg, uncommitted none, last `pnpm check` passed, next action once slice 2's PR is merged: mark slice 2 merged, run AC-5 and record it in the spec, set the spec to `implemented` there and in the index, mark the `docs/setup.md` row done, move any lessons out of this file, then delete it.

Read: the spec, this file, the AC-5 row in `docs/setup.md`, `.claude/skills/port-template/SKILL.md`.

Lessons:

- `fetchData()` has no offline test, because the tests use `--input`. A run where `gh` is signed in covers it.
- On 2027-01-01 slice 1's collector gave PRs 10, 30, 31 and 45 for 2026-12-28 to 2026-12-31, without PR 46, as the first half of AC-5 expects. Slice 2's collector gave the expected rounds for the second half too: PR 50 shows 1, PRs 55 and 57 show 2, PR 66 shows 0. Both commands still have to run from main after the merge.
- `reviewRounds()` turns a comment into a space, where the template removes it: CodeQL flags the template's form (`js/incomplete-multi-character-sanitization`). Keep the space when porting template PRs 146 and 150, which change the same function.
