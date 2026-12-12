/**
 * The document of what the assistant is told (024/D2): the server instructions and, per tool, its description and
 * parameters, built from the texts the server sends.
 */
import { format, resolveConfig } from "prettier";
import type * as z from "zod";
import { INSTRUCTIONS, TOOL_TEXTS } from "../../src/mcp.ts";

export const DOCS_PATH = new URL("../../docs/assistant-interface.md", import.meta.url);

/** `string`, `number`, `string or number`, `list of string or number`: the parameter type in words. */
function typeText(t: z.ZodType): string {
  const def = t.def as { type: string; innerType?: z.ZodType; options?: z.ZodType[]; element?: z.ZodType };
  if (def.type === "optional") return typeText(def.innerType!);
  if (def.type === "union") return def.options!.map(typeText).join(" or ");
  if (def.type === "array") return `list of ${typeText(def.element!)}`;
  return def.type;
}

const cell = (s: string) => s.replaceAll("|", "\\|");

/** The Markdown, formatted with the repo's Prettier config. */
export async function assistantDocs(): Promise<string> {
  const out = [
    "# Assistant interface",
    "",
    "What an assistant is told about mpc-bridge over MCP: the server instructions and, per tool, its description and " +
      "parameters. Generated from `src/mcp.ts` by `npm run docs`; do not edit by hand.",
    "",
    "## Instructions",
    "",
    INSTRUCTIONS,
  ];
  for (const [name, t] of Object.entries(TOOL_TEXTS)) {
    out.push("", `## ${name}`, "", `**${t.title}.** ${t.description}`, "");
    const params = Object.entries(t.schema.shape as Record<string, z.ZodType>);
    if (params.length === 0) {
      out.push("No parameters.");
      continue;
    }
    out.push("| Parameter | Type | Required | Description |", "| --- | --- | --- | --- |");
    for (const [p, f] of params)
      out.push(`| \`${p}\` | ${typeText(f)} | ${f.isOptional() ? "no" : "yes"} | ${cell(f.description ?? "")} |`);
  }
  const path = DOCS_PATH.pathname;
  return format(out.join("\n") + "\n", { ...(await resolveConfig(path)), filepath: path });
}
