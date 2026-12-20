/** Creates the next spec folder from the template; without a title it only prints the next free number. */
import { fileURLToPath } from "node:url";
import { createSpec, nextNumber, roadmapLine, specNames } from "./specs/new-spec.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const [title, kind, ...rest] = process.argv.slice(2);

if (title === undefined) {
  console.log(nextNumber(specNames(root)));
} else {
  try {
    if (rest.length > 0) throw new Error("a title (words joined with hyphens) and optionally the kind: bug");
    const folder = createSpec(root, title, kind);
    console.log(
      `created specs/${folder}/ (intent.md, requirements.md, decisions.md)\n\nline for ROADMAP.md:\n${roadmapLine(folder)}`,
    );
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
