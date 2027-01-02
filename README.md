# anime-notify

A phone app that tells you when a new anime episode is out. You pick shows in the app, and it sends a push notification when the subtitled episode is due on streaming.

Status: the first version works: search, follow, next episodes and episode alerts, on Android. It is not released in a store. The development harness is copied from [ai-bootstrap](https://github.com/sam-bush-projects/ai-bootstrap). The first version is specified in [`docs/specs/first-version.md`](docs/specs/first-version.md).

- Start here: [`AGENTS.md`](AGENTS.md)
- Specs: [`docs/specs/`](docs/specs/README.md)
- Human setup and its state: [`docs/setup.md`](docs/setup.md)
- How the harness was built: [`docs/harness-plan.md`](docs/harness-plan.md)
- Lessons so far: [`docs/retros/`](docs/retros/README.md)

## Work on it

1. Install and check: `pnpm install`, then `pnpm check`.
2. Do the human setup in [`docs/setup.md`](docs/setup.md) **before** the first feature. Verify each row and set its state.
3. Start your first feature by describing it. A new idea starts with the `grill-me` interview, unless you say skip, and `write-spec` then drafts the spec from the agreed brief.
4. When a feature adds a sensitive folder, such as one that fetches other sites, add its path to `.github/security-paths.txt`. A change to a listed path needs a security review before the push.

## Keep it improving

Every Monday `retro.yml` opens a `Retro: week of <date>` issue. Run the `retro` skill on it. Lessons that apply to any repo go into [`docs/harness-bootstrap-prompt.md`](docs/harness-bootstrap-prompt.md) as well as this repo's rules.
