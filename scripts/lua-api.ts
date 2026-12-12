/** Writes docs/lua-api/reference.md from api.json and notes.json (028). */
import { writeFileSync } from "node:fs";
import { loadApi, loadNotes, luaReference, REFERENCE_PATH, staleNotes } from "./lua-api/reference.ts";

const api = loadApi();
const notes = loadNotes();
writeFileSync(REFERENCE_PATH, await luaReference(api, notes));
console.log(`wrote ${REFERENCE_PATH.pathname}`);

const stale = staleNotes(api, notes);
if (stale.length > 0)
  console.warn(`skipped, in notes.json but not in this firmware (remove or rename):\n  ${stale.join("\n  ")}`);
