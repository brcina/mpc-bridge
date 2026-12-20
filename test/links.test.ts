import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

// `npm run links` checks that a relative link points to something that exists. It does not notice a link that leaves the
// repository: the file exists on this machine (e.g. `../refs`), but on GitHub it is a dead link.

const ROOT = resolve(import.meta.dirname, "..");

/** Relative targets of the Markdown links in `text`, without code, web links and pure anchors. */
export function relativeTargets(text: string): string[] {
  const plain = text.replace(/^(```|~~~)[\s\S]*?^\1/gm, "").replace(/`[^`\n]*`/g, "");
  const targets = [...plain.matchAll(/!?\[[^\]]*\]\(\s*<?([^)\s>]+)/g)].map((m) => m[1] ?? "");
  return targets.filter((t) => !/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(t)).map((t) => t.split(/[#?]/)[0] ?? "");
}

/** The links of one file that lead out of the repository. */
export function leavingTheRepo(file: string, text: string, root = ROOT): string[] {
  return relativeTargets(text)
    .filter((t) => t !== "")
    .filter((t) => relative(root, resolve(dirname(file), t)).startsWith(".."));
}

test("a link that leaves the repository is found, other links are not", () => {
  const text = [
    "[sdk](../refs/mpc-sdk) and [fine](docs/a.md#x) and [web](https://example.org/x) and [anchor](#top)",
    "`[in code](../refs/x)`",
    "```",
    "[in a block](../refs/y)",
    "```",
    "![image](../../outside.png)",
  ].join("\n");
  assert.deepEqual(relativeTargets(text), ["../refs/mpc-sdk", "docs/a.md", "../../outside.png"]);
  assert.deepEqual(leavingTheRepo(`${ROOT}/ROADMAP.md`, text), ["../refs/mpc-sdk", "../../outside.png"]);
  assert.deepEqual(leavingTheRepo(`${ROOT}/docs/b.md`, "[up](../README.md) [out](../../x)"), ["../../x"]);
});

test("no Markdown file of the repository links to something outside of it", () => {
  const files = globSync("**/*.md", { cwd: ROOT, exclude: (n) => ["node_modules", ".git", "build"].includes(n) });
  assert.ok(files.length > 20, "the Markdown files were found");
  const found = files.flatMap((f) =>
    leavingTheRepo(resolve(ROOT, f), readFileSync(resolve(ROOT, f), "utf8")).map((t) => `${f}: ${t}`),
  );
  assert.deepEqual(found, []);
});
