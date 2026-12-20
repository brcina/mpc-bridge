import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createSpec, nextNumber, roadmapLine } from "../tools/specs/new-spec.ts";

test("next number: one above the highest, gaps stay, other names are ignored", () => {
  assert.equal(nextNumber(["001-a", "007-b", "README.md", "_template"]), "008");
  assert.equal(nextNumber([]), "001");
});

test("createSpec: skips numbers of deleted specs and of other branches", (t) => {
  const root = mkdtempSync(join(tmpdir(), "new-spec-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args],
      {
        cwd: root,
        stdio: "pipe",
      },
    );
  const spec = (name: string, text = "x") => {
    mkdirSync(join(root, "specs", name), { recursive: true });
    writeFileSync(join(root, "specs", name, "requirements.md"), text);
    if (name === "_template")
      for (const file of ["intent.md", "intent-bug.md", "decisions.md"])
        writeFileSync(join(root, "specs", name, file), `# NNN Title: ${file}\n`);
  };
  const commit = () => {
    git("add", "-A");
    git("commit", "-q", "-m", "x");
  };

  git("init", "-q", "-b", "main");
  spec("_template", "# NNN Title\n\n## Goal\n");
  spec("001-first");
  spec("002-deleted");
  commit();
  rmSync(join(root, "specs/002-deleted"), { recursive: true });
  commit();
  assert.equal(createSpec(root, "after-deleted"), "003-after-deleted");

  git("switch", "-q", "-c", "other");
  spec("005-elsewhere");
  commit();
  git("switch", "-q", "main");
  assert.equal(createSpec(root, "write-notes"), "006-write-notes");
  assert.equal(
    readFileSync(join(root, "specs/006-write-notes/requirements.md"), "utf8"),
    "# 006 Write notes\n\n## Goal\n",
  );

  assert.equal(readFileSync(join(root, "specs/006-write-notes/intent.md"), "utf8"), "# 006 Write notes: intent.md\n");

  assert.equal(createSpec(root, "fix-it", "bug"), "007-fix-it");
  assert.equal(readFileSync(join(root, "specs/007-fix-it/intent.md"), "utf8"), "# 007 Fix it: intent-bug.md\n");
  assert.throws(() => createSpec(root, "other", "idea"), /kind/);

  for (const bad of ["Write Notes", "007-write-notes", "../x", ""])
    assert.throws(() => createSpec(root, bad), /short title/);
  assert.equal(existsSync(join(root, "specs/007-write-notes")), false);
});

test("roadmap line", () => {
  assert.equal(roadmapLine("006-write-notes"), "- [ ] [006 Write notes](specs/006-write-notes/) · Phase: Idea");
});
