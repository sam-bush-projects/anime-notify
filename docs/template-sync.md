# Template sync

Upstream: sam-bush-projects/ai-bootstrap
Since: 2026-12-26

This repo was copied from template commit `d076a066c61b4b1ccd293b01f4119f656d9ad4bcdf590045d5cb85ddd3b2da79` (template PR #117). The rows below cover the PRs merged that day, up to that commit.

| Template PR | Status  | Port | Notes                                                                                                                                                                  |
| ----------- | ------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #99         | ported  |      | In the template copy.                                                                                                                                                  |
| #100        | ported  |      | In the template copy.                                                                                                                                                  |
| #101        | ported  |      | In the template copy.                                                                                                                                                  |
| #102        | ported  |      | In the template copy.                                                                                                                                                  |
| #103        | ported  |      | In the template copy.                                                                                                                                                  |
| #104        | ported  |      | In the template copy.                                                                                                                                                  |
| #105        | ported  |      | In the template copy.                                                                                                                                                  |
| #106        | ported  |      | In the template copy.                                                                                                                                                  |
| #107        | ported  |      | In the template copy.                                                                                                                                                  |
| #108        | ported  |      | In the template copy.                                                                                                                                                  |
| #109        | ported  |      | In the template copy.                                                                                                                                                  |
| #110        | ported  |      | In the template copy.                                                                                                                                                  |
| #111        | ported  |      | In the template copy.                                                                                                                                                  |
| #112        | ported  |      | In the template copy.                                                                                                                                                  |
| #113        | ported  |      | In the template copy.                                                                                                                                                  |
| #114        | ported  |      | In the template copy.                                                                                                                                                  |
| #115        | ported  |      | In the template copy.                                                                                                                                                  |
| #116        | ported  |      | In the template copy.                                                                                                                                                  |
| #117        | ported  |      | In the template copy.                                                                                                                                                  |
| #118        | adapted | #52  | Without the template's list of repos to port to.                                                                                                                       |
| #119        | adapted | #58  | Without the port notes for other repos; #53 closed #118's gap.                                                                                                         |
| #120        | adapted | #53  | Name search from #130, which CodeQL accepts. Closes #118's gap.                                                                                                        |
| #121        | adapted | #59  | Also deletes this repo's own stale handoff, `template-setup.md`.                                                                                                       |
| #123        | adapted | #60  | AC-7 passed in the template; not repeated here, as the files are equal.                                                                                                |
| #124        | adapted | #61  | Also deletes this repo's copy of the `evidence-based` handoff.                                                                                                         |
| #125        | adapted | #62  | AC-6 passed in the template; not repeated here, as the files are equal.                                                                                                |
| #126        | adapted | #63  | Only the spec's dated note is reworded for this repo.                                                                                                                  |
| #127        | adapted | #47  | `app` and `server` keep Vitest's defaults: their tests start no process.                                                                                               |
| #128        | ported  | #64  | Applies as is.                                                                                                                                                         |
| #129        | adapted | #48  | Also moves `node` in `packages/app/eas.json`, which phone builds use.                                                                                                  |
| #130        | adapted | #55  | Name search already in #53. Two patterns as in #133, for CodeQL.                                                                                                       |
| #131        | skipped |      | `harness-eval` is the template's own experiment, not for copies.                                                                                                       |
| #132        | skipped |      | `harness-eval`, as #131.                                                                                                                                               |
| #133        | adapted | #56  | Two patterns and the string block ends already in #55.                                                                                                                 |
| #134        | skipped |      | `harness-eval`, as #131.                                                                                                                                               |
| #135        | ported  | #57  | The script equals the template's at #135. Closes #133's gap.                                                                                                           |
| #136        | skipped |      | `harness-eval`, as #131.                                                                                                                                               |
| #138        | adapted | #65  | Node command uses `nvm.sh --no-use`, as template #147. Without the template's retro, log rows, README steps and prompt; the `retro-collect-week` spec comes with #140. |
| #140        | adapted | #67  | Spec in its own PR (#66). AC-5 checks this repo's own PRs.                                                                                                             |
| #141        | adapted | #68  | `reviewRounds()` turns a comment into a space, not nothing: CodeQL flags the template's form. AC-5 row has this repo's own values.                                     |
| #144        | skipped |      | The lockfile already has `minimatch` 11.0.31 and `brace-expansion` 5.1.6, from #33.                                                                                    |
| #145        | adapted | #69  | This repo's own AC-5 results, not the template's. Without the Portfolio port note.                                                                                     |
| #146        | adapted | #70  | `reviewRounds()` still turns a comment into a space, as in #141. The round pattern is #150's, with its case 614: #146 misread `slice 1 round 2`.                       |
| #147        | adapted | #72  | The Node command came with #138. The handoff names issue 40 for its last follow-up.                                                                                    |
| #148        | adapted | #73  | The decision has this repo's date and run numbers. The `jq` row's state is this repo's own.                                                                            |
| #149        | adapted | #74  | Without the bootstrap prompt's `open-pr` summary. The decision is reworded for this repo.                                                                              |
| #150        | adapted | #71  | The round pattern and case 614 came with #146, so only cases 615 to 617 are new. The script keeps the space from #141.                                                 |
| #151        | ported  | #76  | The two test files only.                                                                                                                                               |
| #152        | adapted | #75  | README step 3 is this repo's own. Of the bootstrap prompt, only the two skill bullets its test reads.                                                                  |
| #153        | skipped |      | `harness-eval`, as #131.                                                                                                                                               |
| #154        | skipped |      | `harness-eval`, as #131.                                                                                                                                               |
| #155        | skipped |      | `harness-eval`, as #131.                                                                                                                                               |
| #156        | skipped |      | `harness-eval`, as #131.                                                                                                                                               |
| #157        | adapted | #86  | Also moves `pnpm` in `packages/app/eas.json`, which phone builds use. Keeps this repo's `overrides` and its four extra build-script entries.                           |
| #158        | skipped |      | `harness-eval-on-request`, part of `harness-eval`, as #131.                                                                                                            |
| #159        | skipped |      | `harness-eval-on-request`, as #158.                                                                                                                                    |
| #160        | adapted | #89  | The code and tests are the template's. The dated notes in `fast-feedback.md` name the template PR, and its Slices table says the one PR was the template's.            |
| #161        | skipped |      | `harness-eval-on-request`, as #158.                                                                                                                                    |
| #162        | skipped |      | `harness-eval-on-request`, as #158.                                                                                                                                    |
| #163        | skipped |      | `harness-eval-on-request`, as #158.                                                                                                                                    |
| #164        | adapted | #102 | The spec only, with a handoff for its two slices. Links and eval notes point to the template.                                                                          |
| #166        | skipped |      | `harness-eval-on-request`, as #158.                                                                                                                                    |
| #169        | adapted |      | The code, skills and tests are the template's. `AGENTS.md` is shortened in this repo's own lines; `skills.md` has no `diagnose-bug` note.                              |
| #171        | skipped |      | `harness-eval` test fixture, as #131.                                                                                                                                  |
