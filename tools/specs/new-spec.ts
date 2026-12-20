import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Folder names below `specs/`, now and in the history of all branches: a deleted spec keeps its number. */
export function specNames(root: string): string[] {
  const history = execFileSync("git", ["log", "--all", "--no-renames", "--format=", "--name-only", "--", "specs"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const committed = history.split("\n").map((path) => path.split("/")[1] ?? "");
  return [...readdirSync(join(root, "specs")), ...committed];
}

/** One above the highest number, so a gap is never filled. */
export function nextNumber(names: string[]): string {
  const numbers = names.map((name) => Number(/^(\d{3})-/.exec(name)?.[1] ?? 0));
  return String(Math.max(0, ...numbers) + 1).padStart(3, "0");
}

/** Creates `specs/NNN-title/` with `intent.md`, `requirements.md` and `decisions.md` from the template and returns the folder name. */
export function createSpec(root: string, title: string, kind = "feature"): string {
  if (kind !== "feature" && kind !== "bug") throw new Error(`"${kind}": the kind is feature (default) or bug`);
  if (!/^[a-z0-9.]+(-[a-z0-9.]+)*$/.test(title) || /^\d{3}-/.test(title))
    throw new Error(`"${title}": use a short title like write-notes, lower case with hyphens, without the number`);
  const number = nextNumber(specNames(root));
  const folder = `${number}-${title}`;
  mkdirSync(join(root, "specs", folder));
  for (const file of ["intent.md", "requirements.md", "decisions.md"]) {
    const from = file === "intent.md" && kind === "bug" ? "intent-bug.md" : file;
    const template = readFileSync(join(root, "specs/_template", from), "utf8");
    writeFileSync(join(root, "specs", folder, file), template.replace("# NNN Title", `# ${number} ${heading(title)}`));
  }
  return folder;
}

/** The line for ROADMAP.md; where it belongs there is a decision, so it is only printed. */
export function roadmapLine(folder: string): string {
  return `- [ ] [${folder.slice(0, 3)} ${heading(folder.slice(4))}](specs/${folder}/) · Phase: Idea`;
}

function heading(title: string): string {
  const words = title.replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
