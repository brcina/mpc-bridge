/** Writes docs/lua-api/reference.md from api.json and notes.json (028). */
import { writeFileSync } from "node:fs";
import { loadApi, loadNotes, luaReference, REFERENCE_PATH } from "../src/lua-api.ts";

writeFileSync(REFERENCE_PATH, await luaReference(loadApi(), loadNotes()));
console.log(`wrote ${REFERENCE_PATH.pathname}`);
