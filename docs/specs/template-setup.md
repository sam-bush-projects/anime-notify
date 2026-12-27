---
status: implemented # draft | approved | implemented | superseded
phase: harness # harness | product
packages: [root, harness]
evidence-date: 2026-12-26 # the day the sources were read
---

# template-setup: turn the ai-bootstrap copy into anime-notify's repo

## Problem

`anime-notify` starts as an exact copy of `sam-bush-projects/ai-bootstrap`. Its docs call it a template, its setup commands target the template repo, and its setup ledger shows steps as done that were done elsewhere. An agent or a human who follows them would act on the wrong repo or trust the wrong state.

## Scope

**In:**

- Remove `bootstrap.md`, its checker and the checker's tests. They serve only the template.
- `AGENTS.md` and `README.md` describe the app and say what exists.
- `docs/setup.md` targets this repo and shows only states verified here.
- `pnpm setup:check` is documented with `--no-template`.
- Template-only wording goes from `.claude/rules/pr.md`, `.github/CODEOWNERS`, `docs/harness-plan.md` and the `retro` skill.

**Out:** (each item says where it goes instead)

- Any app feature, and the choice of app framework, server or source of episode times → product specs.
- The words "the README copy steps" in `docs/specs/review-verdicts.md` AC-4 → its own small fix PR.
- The template sync ledger (`docs/template-sync.md`) → its own small PR.
- Renaming the root package and the `@ai-bootstrap/` scope → not planned. The same names make template changes easier to port.

## Behaviour

- A reader of `README.md` or `AGENTS.md` learns that this is `anime-notify`: a publicly released phone app where people pick anime shows and get a push notification when the subtitled episode is due on streaming.
- A human who copies a command from Repository settings in `docs/setup.md` acts on this repo.
- `docs/specs/agent-setup.md` stays as history, marked `superseded`, with a link to this spec.
- `@sbush92` stays the owner in `.github/CODEOWNERS`.
- Links and credits to the template stay where they are deliberate: history in `docs/`, and the line that says where the harness came from.

## Acceptance criteria

- **AC-1:** Given the repo, when the test looks for `packages/harness/src/agent-setup.ts` and `packages/harness/test/agent-setup.test.ts`, then neither exists, `packages/harness/AGENTS.md` names neither, and `docs/specs/agent-setup.md` has `status: superseded` and links `template-setup.md`. A leftover fails naming it. — `packages/harness/test/template-setup.test.ts`
- **AC-2:** Given `README.md` and `AGENTS.md`, when the test reads them, then the README's H1 is `anime-notify`, the Product section of `AGENTS.md` starts with `anime-notify` in backticks, neither file contains `template repository` or `bootstrap.md`, `bootstrap.md` does not exist, and the README section "Work on it" names `.github/security-paths.txt`. — `template-setup.test.ts`
- **AC-3:** Given the Repository settings table in `docs/setup.md`, when the test reads every `repos/<owner>/<name>` in it, then each is `sam-bush-projects/anime-notify` or a placeholder, and no row marks the repo as a template. Another repo's name fails naming the row. — `template-setup.test.ts`
- **AC-4:** Given `AGENTS.md`, `docs/setup.md` and `.claude/skills/retro/SKILL.md`, when the test reads them, then each names `--no-template` with `pnpm setup:check`. — `template-setup.test.ts`
- **AC-5 (live procedure):** Given the ruleset, secret scanning, push protection and `retro` label are set, the merge queue is on and auto-merge is allowed, when a human runs `pnpm setup:check --no-template` where `gh` is signed in, after merge, then the last line starts `setup-check: 5 ok, 0 fail` and it exits 0. Results recorded below.

## Slices

| #   | ACs                    | What ships                                                                     | Est. core lines |
| --- | ---------------------- | ------------------------------------------------------------------------------ | --------------- |
| 1   | AC-1                   | Walking skeleton: the `bootstrap.md` checker is gone and its spec is retired.  | 360             |
| 2   | AC-2, AC-3, AC-4, AC-5 | The docs and the setup ledger describe `anime-notify`; `bootstrap.md` is gone. | 250             |

Slice 1 goes first because the checker's tests need the README text that slice 2 replaces. Most of slice 1 is deleted lines.

## Open questions

None open.

## Decisions

- 2026-12-26: a new public repo in `sam-bush-projects`, with TypeScript, Node and pnpm.
- 2026-12-26: agent sessions run in claude.ai project threads and on the `claude` VM.
- 2026-12-26: write this spec before the setup change goes in.
- 2026-12-26: Sam approved this spec, to reach `main` in three PRs: this spec, slice 1, then PR #1 as slice 2. Once slice 1 merges and PR #1 merges `main`, only slice 2 is left in PR #1. Putting everything in PR #1 was the other option; it needed exceptions to the 600-line cap and to the one-slice and one-spec rules.
- 2026-12-26: this repo gets an issue for each new template change, like `travel-map`. The ledger goes in its own PR, and Sam creates the `template-sync` label.
- 2026-12-27: Sam approved changing AC-5 from `4 ok` to `5 ok`. The merge queue is on, so the script also checks that auto-merge is allowed.
- 2026-12-27: coding sessions run in claude.ai project threads. This replaces the 2026-12-26 decision to also use the `claude` VM: VM work stalled on permission prompts and sign-outs.
- 2026-12-27: Sam chose to have the agent run AC-5 after PR #1 merged, on the decision card that asked to queue it. The command only reads, and its output doesn't depend on who runs it.

## Dependencies

None.

## Live procedure results

- AC-5, 2026-12-27: pass. In a cloud project thread with `gh` signed in, after [#1](https://github.com/sam-bush-projects/anime-notify/pull/1) merged (main at `437b355`), `pnpm setup:check --no-template` ended with `setup-check: 5 ok, 0 fail, 11 info` and exit 0. The agent ran it, as Sam chose (Decisions).
