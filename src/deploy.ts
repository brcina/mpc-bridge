/** Installs a built Lua device script on the MPC and takes it off again. One script, in a folder of its own. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { Config } from "./config.ts";
import { CHANNEL_ROOTS, ping, sendReload, type ReloadResult } from "./channel.ts";
import { checkIni, readable, readUtf8, ScriptError } from "./script.ts";
import { shellQuote, ssh, type SshRunner } from "./ssh.ts";

/** What every script of ours prints first when it loads. */
export const LOAD_MARK = "[mpc-mate]";
const WAIT_SECONDS = 30;
/** After this long the app has read its scripts and would have gone down again if it could not start. */
const SETTLE_SECONDS = 5;

export interface ScriptRoots {
  /** Holds `Devices`, where the app looks for scripts. */
  documents: string;
  /** The new files on their way; the app does not look here. */
  staging: string;
}
const SCRIPT_ROOTS: ScriptRoots = { documents: "/nvme/MPC Documents", staging: "/tmp/mpc-mate-deploy" };

const target = (roots: ScriptRoots) => shellQuote(`${roots.documents}/Devices/mpc-mate`);
const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");

/** As a function, so that a script cut off on its way does nothing instead of half of it. */
const whole = (body: string) => `main() {\n${body}\n}\nmain\n`;

export interface BuiltScript {
  name: string;
  lua: Buffer;
  ini: Buffer;
  /** The identifier `script build` put into the script (037/D7); what `ready` has to say after a reload. */
  buildId: string;
}

/** The pair `script build` wrote. */
export function readBuiltScript(luaPath: string): BuiltScript {
  if (!luaPath.endsWith(".lua")) throw new ScriptError(`${luaPath}: must be the .lua file that script build wrote.`);
  const name = basename(luaPath, ".lua");
  const iniPath = join(dirname(luaPath), `${name}.ini`);
  if (!existsSync(luaPath)) throw new ScriptError(`${luaPath}: not found.`);
  if (!existsSync(iniPath)) throw new ScriptError(`${iniPath}: not found; run script build first.`);
  const ini = readUtf8(iniPath);
  const { problems } = checkIni(ini, iniPath, `${name}.lua`);
  if (problems.length) throw new ScriptError(problems.join("\n"));
  const lua = readable(luaPath, () => readFileSync(luaPath));
  const buildId = /^local BUILD_ID = "([^"\n]*)"/m.exec(lua.toString("latin1"))?.[1];
  if (buildId === undefined) {
    throw new ScriptError(`${luaPath}: no line \`local BUILD_ID = "..."\`; it was not made by script build.`);
  }
  return { name, lua, ini: Buffer.from(ini, "utf8"), buildId };
}

export function prepareScript(roots: ScriptRoots = SCRIPT_ROOTS): string {
  return whole(String.raw`new=${shellQuote(roots.staging)}
[ -d ${shellQuote(roots.documents)} ] || { echo NOFOLDER; return 0; }
rm -rf "$new" && mkdir "$new" || return 1
echo OK`);
}

/** Nothing installed is touched before both files have arrived whole. The .ini comes last: without it nothing loads. */
export function installScript(script: BuiltScript, roots: ScriptRoots = SCRIPT_ROOTS): string {
  return whole(String.raw`new=${shellQuote(roots.staging)}
to=${target(roots)}
lua=${shellQuote(`${script.name}.lua`)}
ini=${shellQuote(`${script.name}.ini`)}
sum() { sha256sum < "$1" | cut -d ' ' -f 1; }
arrived() { [ "$(sum "$1/$lua")" = ${sha256(script.lua)} ] && [ "$(sum "$1/$ini")" = ${sha256(script.ini)} ]; }
arrived "$new" || { echo BADSUM; return 0; }
rm -rf "$to" || return 1
if mkdir -p "$to" && cp "$new/$lua" "$to/$lua" && cp "$new/$ini" "$to/$ini" && sync && arrived "$to"; then
  rm -rf "$new"
  echo OK
else
  rm -rf "$to"
  echo NOTWRITTEN
fi`);
}

export function uninstallScript(roots: ScriptRoots = SCRIPT_ROOTS): string {
  return whole(String.raw`to=${target(roots)}
[ -e "$to" ] || { echo NONE; return 0; }
name=
for f in "$to"/*.lua; do
  [ -f "$f" ] && name=$(basename "$f" .lua)
done
rm -rf "$to" && sync || return 1
echo "REMOVED $name"`);
}

/** Looks only at the journal of the start it caused, so a line from before does not count. */
export function restartScript(waitFor: "script" | "app"): string {
  const done =
    waitFor === "script"
      ? String.raw`id=$(systemctl show acvs -p InvocationID --value)
  # another start than the one asked for: the app has stopped, whether or not the script got to print
  [ "$id" = "$first" ] || { echo CRASHED; return 0; }
  line=
  [ -n "$id" ] && line=$(journalctl --no-pager -o cat "_SYSTEMD_INVOCATION_ID=$id" | grep -m 1 -F ${shellQuote(LOAD_MARK)})
  if [ -n "$line" ]; then
    # a script can also take the app down: the same start must still run a little later
    sleep ${SETTLE_SECONDS}
    if systemctl is-active --quiet acvs && [ "$(systemctl show acvs -p InvocationID --value)" = "$id" ]; then
      echo "LOADED $line"
    else
      echo CRASHED
    fi
    return 0
  fi`
      : String.raw`[ $i -ge ${SETTLE_SECONDS} ] && systemctl is-active --quiet acvs && { echo UP; return 0; }`;
  return whole(String.raw`systemctl restart acvs || { echo DOWN; return 0; }
first=$(systemctl show acvs -p InvocationID --value)
i=0
while [ $i -lt ${WAIT_SECONDS} ]; do
  sleep 1
  i=$((i + 1))
  ${done}
done
if systemctl is-active --quiet acvs; then echo SILENT; else echo DOWN; fi`);
}

/** Runs a script on the MPC and returns its answer, the last line, as word and rest. */
async function ask(run: SshRunner, config: Config, script: string): Promise<{ word: string; rest: string }> {
  const out = (await ssh(run, config, ["sh", "-s"], script)).toString("utf8").trimEnd();
  const [, word = "", rest = ""] = /^(\S*) ?(.*)$/.exec(out.slice(out.lastIndexOf("\n") + 1)) ?? [];
  return { word, rest };
}

/** Answer words of the scripts above that mean a failure. */
type Failure = "NOFOLDER" | "BADSUM" | "NOTWRITTEN" | "SILENT" | "CRASHED" | "DOWN";

export const PROBLEMS: Record<Failure, string> = {
  NOFOLDER: `No "MPC Documents" folder on the internal drive of the MPC.`,
  BADSUM: "The copy on the MPC is damaged, nothing was changed. Try again.",
  NOTWRITTEN: "The script could not be written to the drive of the MPC. No script is installed now.",
  SILENT:
    "The MPC app runs, but the script did not print its first line. Check that Enable Enhancements and Unverified Controller Scripts are on in Preferences, that input= and output= of the .ini name MIDI ports of your MPC, and the journal (journalctl -u acvs).",
  CRASHED: "The MPC app stopped again after the restart, probably because of the script.",
  DOWN: `The MPC app did not come back within ${WAIT_SECONDS} seconds.`,
};

const isFailure = (word: string): word is Failure => word in PROBLEMS;
const problem = (word: string) =>
  new ScriptError(isFailure(word) ? PROBLEMS[word] : `Unexpected answer from the MPC: "${word}".`);

/** Replaces whatever script of ours is installed, without telling the app. */
export async function copyScript(run: SshRunner, config: Config, script: BuiltScript): Promise<void> {
  const ready = await ask(run, config, prepareScript());
  if (ready.word !== "OK") throw problem(ready.word);
  for (const [file, data] of [
    [`${script.name}.lua`, script.lua],
    [`${script.name}.ini`, script.ini],
  ] as const) {
    await ssh(run, config, [`cat > ${shellQuote(`${SCRIPT_ROOTS.staging}/${file}`)}`], data);
  }
  const done = await ask(run, config, installScript(script));
  if (done.word !== "OK") throw problem(done.word);
}

/** How many other folders in `Devices`: their unsigned scripts are reloaded with ours (037/D3). */
export async function otherScripts(run: SshRunner, config: Config): Promise<number> {
  const { word, rest } = await ask(
    run,
    config,
    whole(String.raw`n=0
for d in ${shellQuote(`${SCRIPT_ROOTS.documents}/Devices`)}/*/; do
  [ -d "$d" ] && [ "$(basename "$d")" != mpc-mate ] && n=$((n + 1))
done
echo "OTHERS $n"`),
  );
  return word === "OTHERS" ? Number(rest) || 0 : 0;
}

/** What `deploy` did after the copy (037/D5). */
export type DeployOutcome =
  | { kind: "reloaded"; version: number; buildId: string; others: number }
  | { kind: "copied"; why: "no-reload" | "not-installed" | "not-running" }
  | { kind: "copied"; why: "reload"; result: Exclude<ReloadResult, { kind: "reloaded" }> };

/**
 * Copies the script and has the running one reload it. The script is pinged before the copy: none installed means
 * nothing to reload and no waiting. Whatever the reload comes to, the files stay copied.
 */
export async function deployScript(
  run: SshRunner,
  config: Config,
  script: BuiltScript,
  options: { reload?: boolean } = {},
): Promise<DeployOutcome> {
  const reload = options.reload ?? true;
  const before = reload ? await ping(run, config) : undefined;
  await copyScript(run, config, script);
  if (!before) return { kind: "copied", why: "no-reload" };
  if (before.kind === "failed") {
    return { kind: "copied", why: before.reason === "script not installed" ? "not-installed" : "not-running" };
  }
  const result = await sendReload(run, config);
  if (result.kind !== "reloaded") return { kind: "copied", why: "reload", result };
  if (result.buildId !== script.buildId) {
    throw new ScriptError(
      `The script that runs (${result.buildId}) is not the one that was copied (${script.buildId}). Look at the journal: journalctl -u acvs`,
    );
  }
  return { ...result, others: await otherScripts(run, config) };
}

/** `script reload`: the same wait and the same words as `deploy`, without a copy. */
export async function reloadScript(
  run: SshRunner,
  config: Config,
): Promise<{ version: number; buildId: string; others: number }> {
  const result = await sendReload(run, config);
  if (result.kind !== "reloaded") throw new ScriptError(reloadProblem(result));
  return { version: result.version, buildId: result.buildId, others: await otherScripts(run, config) };
}

/** What to do after a reload that did not happen, one text for each case of 037/D4. */
export function reloadProblem(result: Exclude<ReloadResult, { kind: "reloaded" }>): string {
  if (result.kind === "refused") {
    if (result.reason === "script is outdated") {
      return "The script on the MPC is of an older version and does not know reload. Switch Unverified Controller Scripts off and on once in Preferences, or use --restart. After that the script reloads by itself.";
    }
    return `Not reloaded: ${result.reason}. Run mpc-mate script reload when the MPC is quiet (the files of a deploy are in place).`;
  }
  switch (result.reason) {
    case "script not installed":
      return "There is no script of mpc-mate on the MPC. Install it once with: mpc-mate script deploy <file> --restart";
    case "script does not answer":
      return "The script does not answer: the app has not loaded it. Check that Enable Enhancements and Unverified Controller Scripts are on, then switch Unverified Controller Scripts off and on once in Preferences, or use --restart.";
    case "no ready":
      return `The script said it reloads but the new one did not report within ${CHANNEL_ROOTS.reloadSeconds} seconds. Look at the journal (journalctl -u acvs). The setting key may have been renamed by a firmware update. Check that Enable Enhancements and Unverified Controller Scripts are on, and that input= and output= of the .ini name your MIDI ports.`;
    case "reload failed":
      return "The script could not switch the setting (journal: reload failed). If Unverified Controller Scripts is off now, switch it on in Preferences.";
  }
}

/** The name of the script taken off ("" when the folder held none); undefined when there was nothing. */
export async function removeScript(run: SshRunner, config: Config): Promise<string | undefined> {
  const { word, rest } = await ask(run, config, uninstallScript());
  if (word === "NONE") return undefined;
  if (word !== "REMOVED") throw problem(word);
  return rest;
}

/** Restarts the app, which closes the open project, and returns the first line of the script. */
export async function restartWithScript(run: SshRunner, config: Config): Promise<string> {
  const { word, rest } = await ask(run, config, restartScript("script"));
  if (word === "LOADED") return rest;
  const e = problem(word);
  throw word === "DOWN" || word === "CRASHED"
    ? new ScriptError(`${e.message}\nTake the script off again: mpc-mate script remove --restart`)
    : e;
}

export async function restartWithoutScript(run: SshRunner, config: Config): Promise<void> {
  const { word } = await ask(run, config, restartScript("app"));
  if (word !== "UP") throw problem(word);
}
