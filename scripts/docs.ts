/** Writes docs/assistant-interface.md from the texts the MCP server sends (024/D2). */
import { writeFileSync } from "node:fs";
import { assistantDocs, DOCS_PATH } from "./docs/assistant-interface.ts";

writeFileSync(DOCS_PATH, await assistantDocs());
console.log(`wrote ${DOCS_PATH.pathname}`);
