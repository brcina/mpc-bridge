import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { assistantDocs, DOCS_PATH } from "../scripts/docs/assistant-interface.ts";
import { INSTRUCTIONS, TOOL_TEXTS } from "../src/mcp.ts";

test("024/D2: docs/assistant-interface.md is up to date (npm run docs)", async () => {
  assert.equal(readFileSync(DOCS_PATH, "utf8"), await assistantDocs(), "run npm run docs");
});

test("024/D2: the document holds the instructions and every tool with its parameters", async () => {
  const doc = await assistantDocs();
  assert.ok(doc.includes(INSTRUCTIONS.split("\n\n")[0]!.slice(0, 60)));
  for (const name of Object.keys(TOOL_TEXTS)) assert.match(doc, new RegExp(`^## ${name}$`, "m"));
  assert.match(doc, /\| `scene` +\| number or string +\| yes +\|/);
  assert.match(doc, /\| `tracks` +\| list of string or number +\| no +\|/);
  assert.match(doc, /No parameters\./);
});
