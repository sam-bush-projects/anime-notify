import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseFrontmatter } from "../src/markdown.js";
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

describe("template-setup", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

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
});
