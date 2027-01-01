---
spec: docs/specs/retro-collect-week.md
---

# retro-collect-week: handoff

## Plan

Reviewed 2027-01-01 by the main session. Each slice ports the template's PR for that slice, one `template-sync` issue each. The script and the tests stay the same as the template's, so later ports apply cleanly.

- **Slice 1** (AC-1 to AC-3): template PR 140, issue 35. Merge it before Monday 2027-01-04 15:00 UTC, when the next weekly retro runs.
- **Slice 2** (AC-4, AC-5): template PR 141, issue 36. It changes `reviewRounds()` in `scripts/retro-collect.mjs`, with a fixture and AC-4 tests in `retro-collect.test.ts`. Add a pending row for AC-5 to `docs/setup.md`, with this repo's own expected values from the spec.

## Slices

| #   | State       | Branch                       | PR  |
| --- | ----------- | ---------------------------- | --- |
| 1   | in review   | claude/project-thread-fvjzhi |     |
| 2   | not started |                              |     |

## Next session

Start line: `Build slice 2 of docs/specs/retro-collect-week.md`, in a new session from latest main.

Now: branch claude/project-thread-fvjzhi, uncommitted none, last `pnpm check` passed, next action port the code of template PR 141 once slice 1's PR is merged (mark slice 1 merged first).

Read: the spec, this file, `reviewRounds()` in `scripts/retro-collect.mjs`, `.claude/skills/port-template/SKILL.md`.

Lessons:

- `fetchData()` has no offline test, because the tests use `--input`. A run where `gh` is signed in covers it.
- On 2027-01-01 slice 1's collector gave PRs 10, 30, 31 and 45 for 2026-12-28 to 2026-12-31, without PR 46, as the first half of AC-5 expects. The review rounds in AC-5 need slice 2.
