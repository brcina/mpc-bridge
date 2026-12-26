/** Builds the script of mpc-mate into build/; `npm run install-script` builds and installs it. */
import { ScriptError } from "../src/script.ts";
import { buildScript } from "./script/build.ts";

try {
  const r = buildScript({ source: "src/mpc/mpcmate.lua", outDir: "build" });
  r.warnings.forEach((w) => console.error(w));
  console.log(`Built ${r.luaPath} (${r.bytes} bytes) and ${r.iniPath}\nidentifier ${r.buildId}`);
} catch (error) {
  if (!(error instanceof ScriptError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
