/** Installs a built Lua device script on the MPC and takes it off again. One script, in a folder of its own. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { Config } from "./config.ts";
import { CHANNEL_ROOTS, ping, sendReload, withPort, type ChannelDeps, type ReloadResult } from "./channel.ts";
import { FetchFailure } from "./errors.ts";
import type { Port } from "./midi.ts";
import { checkIni, readable, readUtf8, ScriptError } from "./script.ts";
import { shellQuote, ssh, type SshRunner } from "./ssh.ts";

/** After this long the app is taken for started again (a restart without a script to wait for). */
const SETTLE_SECONDS = 5;
const WAIT_SECONDS = 30;

export interface ScriptRoots {
  /** Holds `Devices`, where the app looks for scripts. */
  documents: string;
  /** The new files on their way; the app does not look here. */
  staging: string;
  /** Where the script saves its copy of the project; made on install. */
  copy: string;
}
const SCRIPT_ROOTS: ScriptRoots = {
  documents: "/nvme/MPC Documents",
  staging: "/tmp/mpc-mate-install",
  copy: CHANNEL_ROOTS.copy,
};

const target = (roots: ScriptRoots) => shellQuote(`${roots.documents}/Devices/mpc-mate`);
const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");

/** As a function, so that a script cut off on its way does nothing instead of half of it. */
const whole = (body: string) => `main() {\n${body}\n}\nmain\n`;

export interface BuiltScript {
  name: string;
  lua: Buffer;
  ini: Buffer;
  /** The identifier the build put into the script (037/D7); what `ready` has to say after a reload. */
  buildId: string;
}

/** The pair the build wrote. */
export function readBuiltScript(luaPath: string): BuiltScript {
  if (!luaPath.endsWith(".lua")) throw new ScriptError(`${luaPath}: must be the .lua file of a built script.`);
  const name = basename(luaPath, ".lua");
  const iniPath = join(dirname(luaPath), `${name}.ini`);
  if (!existsSync(luaPath)) throw new ScriptError(`${luaPath}: not found.`);
  if (!existsSync(iniPath)) throw new ScriptError(`${iniPath}: not found; it belongs next to the .lua file.`);
  const ini = readUtf8(iniPath);
  const { problems } = checkIni(ini, iniPath, `${name}.lua`);
  if (problems.length) throw new ScriptError(problems.join("\n"));
  const lua = readable(luaPath, () => readFileSync(luaPath));
  const buildId = /^local BUILD_ID = "([^"\n]*)"/m.exec(lua.toString("latin1"))?.[1];
  if (buildId === undefined) {
    throw new ScriptError(`${luaPath}: no line \`local BUILD_ID = "..."\`; it is not a built script.`);
  }
  return { name, lua, ini: Buffer.from(ini, "utf8"), buildId };
}

export function prepareScript(roots: ScriptRoots = SCRIPT_ROOTS): string {
  return whole(String.raw`new=${shellQuote(roots.staging)}
[ -d ${shellQuote(roots.documents)} ] || { echo NOFOLDER; return 0; }
rm -rf "$new" && mkdir "$new" || return 1
installed=0
for f in ${target(roots)}/*.lua; do
  [ -f "$f" ] && installed=1
done
echo "OK $installed"`);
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
  # where the script saves its copy; the script cannot make the folder itself
  mkdir -p ${shellQuote(roots.copy)}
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

/**
 * Restarts the app. `script`: that is all, the new script says `ready` over MIDI. `app`: waits until the app has been up
 * for a while, for a restart without a script to wait for.
 */
export function restartScript(waitFor: "script" | "app"): string {
  if (waitFor === "script") {
    // the id of the start it caused, so that a later look can tell this start from another one
    return whole(String.raw`systemctl restart acvs || { echo DOWN; return 0; }
echo "RESTARTED $(systemctl show acvs -p InvocationID --value)"`);
  }
  return whole(String.raw`systemctl restart acvs || { echo DOWN; return 0; }
i=0
while [ $i -lt ${WAIT_SECONDS} ]; do
  sleep 1
  i=$((i + 1))
  [ $i -ge ${SETTLE_SECONDS} ] && systemctl is-active --quiet acvs && { echo UP; return 0; }
done
echo DOWN`);
}

/**
 * After `ready` and the wait of SETTLE_SECONDS (a script can also take the app down a little later, 026): says
 * `STILLUP` if the app runs and is still the start that was asked for (`id`), else `CRASHED`. The wait is done by the
 * caller, so that the SSH call itself is short.
 */
export function stillRunning(id: string): string {
  return whole(String.raw`if systemctl is-active --quiet acvs && [ "$(systemctl show acvs -p InvocationID --value)" = ${shellQuote(id)} ]; then
  echo STILLUP
else
  echo CRASHED
fi`);
}

/** After a restart that brought no `ready`: whether the app is up at all. */
export function appIsUp(): string {
  return whole(String.raw`if systemctl is-active --quiet acvs; then echo SILENT; else echo DOWN; fi`);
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
    "The MPC app runs, but the script did not say ready over USB MIDI. Check that the USB cable is plugged in, that Enable Enhancements and Unverified Controller Scripts are on in Preferences, that input= and output= of the .ini name USB MIDI Port 1, and the journal (journalctl -u acvs).",
  CRASHED: "The MPC app stopped again after the restart, probably because of the script.",
  DOWN: `The MPC app did not come back within ${WAIT_SECONDS} seconds.`,
};

const isFailure = (word: string): word is Failure => word in PROBLEMS;
const problem = (word: string) =>
  new ScriptError(isFailure(word) ? PROBLEMS[word] : `Unexpected answer from the MPC: "${word}".`);

/** Replaces whatever script of ours is installed, without telling the app; says whether there was one. */
export async function copyScript(
  run: SshRunner,
  config: Config,
  script: BuiltScript,
): Promise<{ installedBefore: boolean }> {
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
  return { installedBefore: ready.rest.trim() === "1" };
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

/** What `script install` did after the copy (037/D5). */
export type InstallOutcome =
  | { kind: "reloaded"; version: number; buildId: string; others: number }
  | { kind: "copied"; why: "no-reload" | "not-installed" | "not-running" }
  | { kind: "copied"; why: "reload"; result: Exclude<ReloadResult, { kind: "reloaded" }> };

/**
 * Copies the script and has the running one reload it. The script is pinged before the copy: no answer means nothing
 * to reload and no waiting. Whatever the reload comes to, the files stay copied.
 */
export async function installAndReload(
  deps: ChannelDeps,
  config: Config,
  script: BuiltScript,
  options: { reload?: boolean } = {},
): Promise<InstallOutcome> {
  if (!(options.reload ?? true)) {
    await copyScript(deps.run, config, script);
    return { kind: "copied", why: "no-reload" };
  }
  return withPort(deps.midi, config, async (port) => {
    const before = await ping(port, config);
    const { installedBefore } = await copyScript(deps.run, config, script);
    if (before.kind === "failed") return { kind: "copied", why: installedBefore ? "not-running" : "not-installed" };
    const result = await sendReload(port, config);
    if (result.kind !== "reloaded") return { kind: "copied", why: "reload", result };
    if (result.buildId !== script.buildId) {
      throw wrongScript(result.buildId, script.buildId);
    }
    return { ...result, others: await otherScripts(deps.run, config) };
  });
}

/** `script reload`: the same wait and the same words as `script install`, without a copy. */
export async function reloadScript(
  deps: ChannelDeps,
  config: Config,
): Promise<{ version: number; buildId: string; others: number }> {
  const result = await withPort(deps.midi, config, (port) => sendReload(port, config));
  if (result.kind !== "reloaded") throw new ScriptError(reloadProblem(result, config));
  return { version: result.version, buildId: result.buildId, others: await otherScripts(deps.run, config) };
}

/** What to do after a reload that did not happen, one text for each case of 037/D4. */
export function reloadProblem(result: Exclude<ReloadResult, { kind: "reloaded" }>, config: Config): string {
  if (result.kind === "refused") {
    if (result.reason === "script is outdated") {
      return "The script on the MPC is of an older version and does not know reload. Switch Unverified Controller Scripts off and on once in Preferences, or use mpc-mate script install <file> --restart (closes the open project). After that the script reloads by itself.";
    }
    return `Not reloaded: ${result.reason}. Run mpc-mate script reload when the MPC is quiet (the installed files are in place).`;
  }
  switch (result.reason) {
    case "script not installed":
      return "There is no script of mpc-mate on the MPC. Install it once with: mpc-mate script install <file> --restart";
    case "script does not answer":
      return "The script does not answer over USB MIDI: the app has not loaded it, or it is older than version 4. Check that the USB cable is plugged in and that Enable Enhancements and Unverified Controller Scripts are on, then switch Unverified Controller Scripts off and on once in Preferences, or use mpc-mate script install <file> --restart (closes the open project).";
    case "no ready":
      return `The script said it reloads but the new one did not report within ${config.reloadSeconds} seconds. Look at the journal (journalctl -u acvs). The setting key may have been renamed by a firmware update. Check that Enable Enhancements and Unverified Controller Scripts are on, and that input= and output= of the .ini name USB MIDI Port 1.`;
    case "reload failed":
      return "The script could not switch the setting (reload failed). If Unverified Controller Scripts is off now, switch it on in Preferences.";
  }
}

/** The name of the script taken off ("" when the folder held none); undefined when there was nothing. */
export async function removeScript(run: SshRunner, config: Config): Promise<string | undefined> {
  const { word, rest } = await ask(run, config, uninstallScript());
  if (word === "NONE") return undefined;
  if (word !== "REMOVED") throw problem(word);
  return rest;
}

/** The `ready` of the script that was built: one with another build id is from before, or from another script. */
const readyOf = (buildId: string) => (text: string) => {
  const m = /^ready \d+ (\S+)\s*$/.exec(text);
  return m !== null && m[1] === buildId;
};

const wrongScript = (running: string, copied: string) =>
  new ScriptError(
    `The script that runs (${running}) is not the one that was copied (${copied}). Look at the journal: journalctl -u acvs`,
  );

/**
 * Restarts the app, which closes the open project, and returns what the new script says about itself (`ready`). The
 * caller has opened `port` before it copied the files, so that a missing cable stops everything before anything on the
 * MPC is changed; this function closes it. If the port goes away while the app restarts, it is opened again. Only a
 * `ready` with the build id of `built` counts; others are waited through. After `ready` the app must still be the same
 * start a few seconds later (026).
 */
export async function restartWithScript(
  deps: ChannelDeps,
  config: Config,
  built: BuiltScript,
  first: Port,
): Promise<{ version: number; buildId: string }> {
  let port: Port = first;
  try {
    // what lies in the port is from before the restart
    port.drain();
    const { word, rest: startId } = await ask(deps.run, config, restartScript("script"));
    if (word !== "RESTARTED") throw restartProblem(word);
    const deadline = Date.now() + config.reloadSeconds * 1000;
    // the last `ready` of another script, for the message when the right one never comes
    let other: string | undefined;
    const mine = readyOf(built.buildId);
    const isMine = (text: string) => {
      const m = /^ready \d+ (\S+)\s*$/.exec(text);
      if (m !== null && !mine(text)) other = m[1];
      return mine(text);
    };
    while (Date.now() < deadline) {
      try {
        const message = await port.waitFor(isMine, deadline - Date.now());
        const m = message === undefined ? null : /^ready (\d+) (\S+)/.exec(message);
        if (!m) break;
        await (deps.sleep ?? sleep)(SETTLE_SECONDS * 1000);
        const after = (await ask(deps.run, config, stillRunning(startId.trim()))).word;
        if (after !== "STILLUP") throw restartProblem(after);
        return { version: Number(m[1]), buildId: m[2]! };
      } catch (err) {
        if (!(err instanceof FetchFailure && err.error.kind === "noCable")) throw err;
        // the device file went away with the restart: open it again as soon as it is back
        port.close();
        port = await reopen(deps, deadline);
      }
    }
    const up = (await ask(deps.run, config, appIsUp())).word;
    if (up !== "DOWN" && other !== undefined) throw wrongScript(other, built.buildId);
    throw restartProblem(up);
  } finally {
    port.close();
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function reopen(deps: ChannelDeps, deadline: number): Promise<Port> {
  for (;;) {
    try {
      return await deps.midi(1000);
    } catch (err) {
      const gone = err instanceof FetchFailure && err.error.kind === "noCable";
      if (!gone || Date.now() >= deadline) throw err;
      await sleep(500);
    }
  }
}

function restartProblem(word: string): ScriptError {
  const e = problem(word);
  return word === "DOWN" || word === "CRASHED"
    ? new ScriptError(`${e.message}\nTake the script off again: mpc-mate script remove --restart`)
    : e;
}

export async function restartWithoutScript(run: SshRunner, config: Config): Promise<void> {
  const { word } = await ask(run, config, restartScript("app"));
  if (word !== "UP") throw problem(word);
}
