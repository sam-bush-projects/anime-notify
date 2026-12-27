import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { headings, parseFrontmatter, sectionText, tableUnder } from "../src/markdown.js";
import { repoRoot } from "../src/repo.js";

const REMOVED = [
  "packages/harness/src/agent-setup.ts",
  "packages/harness/test/agent-setup.test.ts",
];
const MAP = "packages/harness/AGENTS.md";

/** What is left of the bootstrap.md checker under `root`: its files, and mentions of them. */
function leftovers(root: string): string[] {
  const map = existsSync(join(root, MAP)) ? readFileSync(join(root, MAP), "utf8") : "";
  return [
    ...REMOVED.filter((path) => existsSync(join(root, path))).map((path) => `${path} exists`),
    ...["agent-setup.ts", "agent-setup.test.ts"]
      .filter((name) => map.includes(name))
      .map((name) => `${MAP} names ${name}`),
  ];
}

const read = (root: string, path: string) =>
  existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : "";

/** What still makes README.md and AGENTS.md under `root` describe the template, not the app. */
function templateDocs(root: string): string[] {
  const readme = read(root, "README.md");
  const agents = read(root, "AGENTS.md");
  const problems: string[] = [];
  if (headings(readme, 1)[0] !== "anime-notify") problems.push("README.md: H1 is not anime-notify");
  if (!sectionText(agents, "Product").trim().startsWith("`anime-notify`")) {
    problems.push("AGENTS.md: Product does not start with `anime-notify`");
  }
  for (const [path, text] of [
    ["README.md", readme],
    ["AGENTS.md", agents],
  ] as const) {
    for (const banned of ["template repository", "bootstrap.md"]) {
      if (text.toLowerCase().includes(banned)) problems.push(`${path} contains ${banned}`);
    }
  }
  if (existsSync(join(root, "bootstrap.md"))) problems.push("bootstrap.md exists");
  if (!sectionText(readme, "Work on it").includes(".github/security-paths.txt")) {
    problems.push('README.md: "Work on it" does not name .github/security-paths.txt');
  }
  return problems;
}

const OWN_REPOS = ["sam-bush-projects/anime-notify", "{owner}/{repo}", "<owner>/<repo>"];

/** Rows of the Repository settings table that act on another repo or make this one a template. */
function settingsProblems(setup: string): string[] {
  const rows = tableUnder(setup, "Repository settings");
  if (rows.length === 0) return ["no Repository settings table"];
  return rows.flatMap((row) => {
    const step = row.Step ?? "";
    const text = Object.values(row).join(" ");
    const others = [...text.matchAll(/repos\/([\w.{}<>-]+\/[\w.{}<>-]+)/g)]
      .map((match) => match[1] ?? "")
      .filter((repo) => !OWN_REPOS.includes(repo));
    const problems = [...new Set(others)].map((repo) => `${step}: names repos/${repo}`);
    if (/is_template|as a template/i.test(text)) {
      problems.push(`${step}: marks the repo as a template`);
    }
    return problems;
  });
}

const SETUP_CHECK_DOCS = ["AGENTS.md", "docs/setup.md", ".claude/skills/retro/SKILL.md"];

/** Files under `root` that do not give `pnpm setup:check` with `--no-template`. */
function withoutNoTemplate(root: string): string[] {
  return SETUP_CHECK_DOCS.filter(
    (path) => !read(root, path).includes("pnpm setup:check --no-template"),
  );
}

describe("template-setup", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  /** A temporary root holding `files`, removed after the test. */
  function tempRoot(files: Record<string, string>): string {
    const root = mkdtempSync(join(tmpdir(), "template-setup-"));
    dirs.push(root);
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    return root;
  }

  it("AC-1: the bootstrap.md checker and its tests are gone, and packages/harness/AGENTS.md names neither", () => {
    expect(existsSync(join(repoRoot, MAP)), `${MAP} exists`).toBe(true);
    expect(leftovers(repoRoot)).toEqual([]);
  });

  it("AC-1: a leftover file or mention fails naming it", () => {
    const root = mkdtempSync(join(tmpdir(), "template-setup-"));
    dirs.push(root);
    const put = (path: string, text: string) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    expect(leftovers(root)).toEqual([]);
    for (const path of REMOVED) put(path, "");
    put(MAP, "`src/agent-setup.ts`, `test/agent-setup.test.ts`\n");
    expect(leftovers(root)).toEqual([
      `${REMOVED[0]} exists`,
      `${REMOVED[1]} exists`,
      `${MAP} names agent-setup.ts`,
      `${MAP} names agent-setup.test.ts`,
    ]);
  });

  it("AC-1: docs/specs/agent-setup.md is superseded and links template-setup.md", () => {
    const spec = readFileSync(join(repoRoot, "docs/specs/agent-setup.md"), "utf8");
    const { data, body } = parseFrontmatter(spec);
    expect(data.status).toBe("superseded");
    expect(body, "a Markdown link to template-setup.md").toMatch(
      /\[[^\]]+\]\((?:\.\/)?template-setup\.md\)/,
    );
  });

  it("AC-2: README.md and AGENTS.md describe anime-notify, and bootstrap.md is gone", () => {
    expect(templateDocs(repoRoot)).toEqual([]);
  });

  it("AC-2: template wording, a leftover bootstrap.md or a missing path fails naming it", () => {
    const readme = "# anime-notify\n\n## Work on it\n\nAdd it to `.github/security-paths.txt`.\n";
    const agents = "# AGENTS.md\n\n## Product\n\n`anime-notify`: a phone app.\n";
    const good = tempRoot({
      "README.md": `${readme}\nSee \`docs/harness-bootstrap-prompt.md\`.\n`,
      "AGENTS.md": agents,
    });
    expect(templateDocs(good)).toEqual([]);

    const bad = tempRoot({
      "README.md": "# ai-bootstrap\n\nA template repository. See `bootstrap.md`.\n",
      "AGENTS.md":
        "## Product\n\n`ai-bootstrap` is a **template repository**.\n\n## Map\n\n`bootstrap.md`\n",
      "bootstrap.md": "",
    });
    expect(templateDocs(bad)).toEqual([
      "README.md: H1 is not anime-notify",
      "AGENTS.md: Product does not start with `anime-notify`",
      "README.md contains template repository",
      "README.md contains bootstrap.md",
      "AGENTS.md contains template repository",
      "AGENTS.md contains bootstrap.md",
      "bootstrap.md exists",
      'README.md: "Work on it" does not name .github/security-paths.txt',
    ]);
  });

  it("AC-3: the Repository settings table in docs/setup.md acts on this repo only", () => {
    expect(settingsProblems(read(repoRoot, "docs/setup.md"))).toEqual([]);
  });

  it("AC-3: another repo's name, or a template row, fails naming the row", () => {
    const table = (...rows: string[]) =>
      ["## Repository settings", "", "| Step | Command |", "| --- | --- |", ...rows, ""].join("\n");
    const own = "| Ruleset | `gh api repos/sam-bush-projects/anime-notify/rulesets/<id>` |";
    const curly = "| Queue | `gh api repos/{owner}/{repo}/rulesets` |";
    const angle = "| Label | `gh api repos/<owner>/<repo>/labels` |";
    expect(settingsProblems(table(own, curly, angle))).toEqual([]);
    expect(
      settingsProblems(
        table(
          own,
          "| Secret scanning | `gh api -X PATCH repos/sam-bush-projects/ai-bootstrap` |",
          "| Old owner | `gh api repos/sbush92/anime-notify/rulesets` |",
          "| Mark the repo as a template | `gh api repos/{owner}/{repo} -F is_template=true` |",
        ),
      ),
    ).toEqual([
      "Secret scanning: names repos/sam-bush-projects/ai-bootstrap",
      "Old owner: names repos/sbush92/anime-notify",
      "Mark the repo as a template: marks the repo as a template",
    ]);
    expect(settingsProblems("## Repository settings\n")).toEqual(["no Repository settings table"]);
  });

  it("AC-4: AGENTS.md, docs/setup.md and the retro skill give pnpm setup:check --no-template", () => {
    expect(withoutNoTemplate(repoRoot)).toEqual([]);
  });

  it("AC-4: a file giving pnpm setup:check without --no-template fails naming it", () => {
    const [agents = "", setup = "", retro = ""] = SETUP_CHECK_DOCS;
    const root = tempRoot({
      [agents]: "`pnpm setup:check --no-template`\n",
      [setup]: "`pnpm setup:check` checks the settings.\n",
      [retro]: "Then run `pnpm setup:check`.\n",
    });
    expect(withoutNoTemplate(root)).toEqual([setup, retro]);
  });
});
