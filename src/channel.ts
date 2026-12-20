/** Commands to the script on the MPC: one SSH call runs a shell script there, which talks to it through a file. */
import { randomUUID } from "node:crypto";
import type { Config } from "./config.ts";
import { parseSampleHeaders, sampleHeadersScript } from "./device.ts";
import { ssh, shellQuote, type SshRunner } from "./ssh.ts";
import type { WavInfo } from "./wav.ts";

/** Of the protocol between the script and this tool. */
export const PROTOCOL = 3;
/** First line of every script below, so that it can be told apart from the other calls. */
export const CHANNEL_MARK = "# mpc-mate channel";

export interface ChannelRoots {
  script: string;
  currentProject: string;
  /** The command; emptied before and after every command. */
  work: string;
  /** Where the script saves the copy, on the SSD and not in memory; emptied like `work`. */
  copy: string;
  /** Outside `work`, so that emptying it does not take the lock away. */
  lock: string;
  takeSeconds: number;
  saveSeconds: number;
  /** How long a reload may take until the new script says `ready`. */
  reloadSeconds: number;
}
export const CHANNEL_ROOTS: ChannelRoots = {
  script: "/nvme/MPC Documents/Devices/mpc-mate/mpcmate.lua",
  currentProject: "/data/Settings/MPC/CurrentProject",
  work: "/tmp/mpc-mate",
  copy: "/nvme/mpc-mate",
  lock: "/tmp/mpc-mate.lock",
  takeSeconds: 10,
  saveSeconds: 60,
  reloadSeconds: 30,
};

/** Why there is no new copy, as the source line says it. */
export type NoCopy =
  | "MPC is playing"
  | "MPC is recording"
  | "a dialog or menu is open on the MPC"
  | "script not installed"
  | "script does not answer"
  | "script is outdated"
  | "saving failed";

const REFUSED: Record<string, NoCopy> = {
  playing: "MPC is playing",
  recording: "MPC is recording",
  dialog: "a dialog or menu is open on the MPC",
  outdated: "script is outdated",
  failed: "saving failed",
};

/**
 * The whole exchange in one shell script, so that lock, deleting and checks cannot come apart. It is a function, so
 * that a script cut off on its way does nothing. `after` runs once the script has answered.
 * A lost connection sends no signal; the line written to stderr on every pause turns it into SIGPIPE, which is trapped,
 * since the shell of the MPC would otherwise die without the EXIT trap.
 */
function channelScript(
  cmd: string,
  id: string,
  roots: ChannelRoots,
  after: string,
  { fields = "", state = false } = {},
): string {
  const q = shellQuote;
  return `${CHANNEL_MARK}
main() {
  work=${q(roots.work)}
  copy=${q(roots.copy)}
  [ -f ${q(roots.script)} ] || { echo NOTINSTALLED; return 0; }
  trap 'exit 1' HUP INT TERM PIPE
  pause() { echo >&2; sleep 0.5 2>/dev/null || sleep 1; }

  # one call at a time: the lock lies outside the folders that are emptied
  exec 9>${q(roots.lock)} || return 1
  until flock -n 9; do pause; done
  trap 'rm -rf "$work" "$copy"' EXIT
  rm -rf "$work" "$copy" && mkdir "$work" "$copy" || return 1

  # the command, renamed into place so that the script never reads half of it
  before=$(stat -c %Y ${q(roots.currentProject)} 2>/dev/null)
  since=$(date +%s)
  request=${q(`return { id = "${id}", cmd = "${cmd}", protocol = ${PROTOCOL}${fields} }`)}
  printf '%s\n' "$request" > "$work/command.new" && mv "$work/command.new" "$work/command.lua" || return 1

  # the last journal line of the script about this command ($1: taken or answer)
  said() {
    journalctl -u acvs --no-pager -o cat --since "@$since" | grep -F "[mpc-mate] $1 ${id}" | tail -n 1
  }
  end=$(($(date +%s) + ${roots.takeSeconds}))
  until [ -n "$(said taken)" ] || [ -n "$(said answer)" ]; do
    if [ "$(date +%s)" -ge $end ]; then
      # give up: take the command away first, then look once more, so that it never runs after "nothing was changed"
      rm -f "$work/command.lua"
      sleep 2 # the script may have read it just before; its line reaches the journal a moment later
      [ -n "$(said taken)" ] || [ -n "$(said answer)" ] || { echo NOANSWER; return 0; }
      break
    fi
    pause
  done
  end=$(($(date +%s) + ${roots.saveSeconds}))
  line=
  until line=$(said answer); [ -n "$line" ]; do
    [ "$(date +%s)" -lt $end ] || { echo TIMEOUT; return 0; }
    pause
  done
  rm -f "$work/command.lua"
  answer=\${line#*"answer ${id} "}
${state ? stateLine(id) : ""}${after}
}
main
`;
}

/** Prints the state the script logged before its answer, with the time the journal stamped on it. */
const stateLine = (
  id: string,
) => `  seen=$(journalctl -u acvs --no-pager -o short-unix --since "@$since" | grep -F "[mpc-mate] state ${id} " | tail -n 1)
  [ -z "$seen" ] || printf 'STATE %s %s\\n' "\${seen%%.*}" "\${seen#*"state ${id} "}"
`;

/** What is in front of the user. A field that is missing could not be read; an empty name is an empty name. */
export interface CurrentState {
  /** Clock of the MPC when the script read it. */
  at: number;
  /** Column from 0 and row as the MPC counts them: row 0 is the arrangement, row n scene n. */
  slot?: { column: number; row: number };
  hasClip?: boolean;
  clipName?: string;
  /** Index of the selected track, from 0. */
  track?: number;
  trackName?: string;
  trackType?: string;
  preset?: string;
  mode?: string;
  popup?: string;
  playing?: boolean;
  record?: "off" | "waiting" | "running";
  tempo?: number;
  /** Clips that are started; they stay so after the Stop key, and one reading can miss one. */
  started?: { column: number; row: number; trackName?: string }[];
}

/** Why there is no state. */
export type NoState = NoCopy | "no answer in time" | "the script could not read it";

export type StateAnswer = { kind: "state"; state: CurrentState } | { kind: "none"; reason: NoState };

const RECORD = { "0": "off", "1": "waiting", "2": "running" } as const;

/** The `key=value` pairs of a state line. Unknown keys are ignored; what is double or does not decode counts as not read. */
export function parseState(at: number, line: string): CurrentState {
  const values = new Map<string, string | undefined>();
  for (const pair of line.trim().split(/\s+/)) {
    const eq = pair.indexOf("=");
    if (eq > 0) values.set(pair.slice(0, eq), values.has(pair.slice(0, eq)) ? undefined : pair.slice(eq + 1));
  }
  const text = (v: string | undefined) => {
    if (v === undefined || !/^(?:[\w.~-]|%[0-9A-F]{2})*$/.test(v)) return undefined;
    try {
      return decodeURIComponent(v);
    } catch {
      return undefined;
    }
  };
  const number = (key: string) => {
    const v = values.get(key) ?? "";
    return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : undefined;
  };
  const flag = (key: string) => ({ yes: true, no: false })[values.get(key) ?? ""];
  const slot = (v: string | undefined) => {
    const m = /^(\d+),(\d+)$/.exec(v ?? "");
    return m ? { column: Number(m[1]), row: Number(m[2]) } : undefined;
  };
  const list = values.get("started");
  const started =
    list === ""
      ? []
      : list?.split(";").map((item) => {
          const [column, row, name] = item.split(",");
          const at = slot(`${column},${row}`);
          return at && { ...at, trackName: text(name) };
        });
  return {
    at,
    slot: slot(values.get("clip")),
    hasClip: flag("hasclip"),
    clipName: text(values.get("clipname")),
    track: number("track"),
    trackName: text(values.get("trackname")),
    trackType: text(values.get("tracktype")),
    preset: text(values.get("preset")),
    mode: text(values.get("mode")),
    popup: text(values.get("popup")),
    playing: flag("playing"),
    record: RECORD[(values.get("record") ?? "") as keyof typeof RECORD],
    tempo: number("tempo"),
    started: started?.every((s) => s !== undefined) ? started : undefined,
  };
}

/** Takes the `STATE` line off the front of what the channel printed. Without one the script does not know `state`. */
function splitState(out: Buffer): { state: StateAnswer; rest: Buffer } {
  const eol = out.indexOf(10);
  const m = /^STATE (\d+) (.*)$/.exec(out.subarray(0, eol < 0 ? 0 : eol).toString("utf8"));
  if (!m) return { state: { kind: "none", reason: "script is outdated" }, rest: out };
  if (m[2] === "failed")
    return { state: { kind: "none", reason: "the script could not read it" }, rest: out.subarray(eol + 1) };
  return { state: { kind: "state", state: parseState(Number(m[1]), m[2]!) }, rest: out.subarray(eol + 1) };
}

/** Asks the script for the state alone. It only reads, so the MPC may play, record or show a dialog. */
export async function sendState(
  run: SshRunner,
  config: Config,
  roots = CHANNEL_ROOTS,
  signal?: AbortSignal,
): Promise<StateAnswer> {
  const script = channelScript("state", randomUUID(), roots, `  echo "ANSWER $answer"`, { state: true });
  const { state, rest } = splitState(await ssh(run, config, ["sh", "-s"], script, signal));
  const word = rest.toString("utf8").trim().split(" ")[0]!;
  if (word === "ANSWER") return state;
  // nothing is saved here, so a late answer is no failed save
  const reason = word === "TIMEOUT" ? undefined : NO_ANSWER[word];
  return { kind: "none", reason: reason ?? "script does not answer" };
}

export type PingResult = { kind: "pong"; version: number } | { kind: "failed"; reason: NoCopy };

const NO_ANSWER: Record<string, NoCopy> = {
  NOTINSTALLED: "script not installed",
  NOANSWER: "script does not answer",
  TIMEOUT: "saving failed",
  SWITCHED: "saving failed",
};

export async function ping(run: SshRunner, config: Config, roots = CHANNEL_ROOTS): Promise<PingResult> {
  const script = channelScript("ping", randomUUID(), roots, `  echo "ANSWER $answer"`);
  const out = (await ssh(run, config, ["sh", "-s"], script)).toString("utf8").trim();
  const [word = "", a, b] = out.split(" ");
  if (word === "ANSWER" && a === "pong") return { kind: "pong", version: Number(b) };
  // nothing is saved by a ping, so a late answer is no failed save
  const reason = word === "TIMEOUT" ? undefined : NO_ANSWER[word];
  return { kind: "failed", reason: reason ?? "script does not answer" };
}

export interface Copy {
  /** Clock of the MPC. */
  takenAt: number;
  currentMtime: number;
  xpj: Buffer;
  /** Null when the copy has no sample folder. */
  samples: Record<string, WavInfo | "unreadable"> | null;
}

/** `state` only when it was asked for and the script answered at all. */
export type CopyResult = ({ kind: "copy"; copy: Copy } | { kind: "failed"; reason: NoCopy }) & { state?: StateAnswer };

/** A project saved by the script, fetched with its sample headers and deleted on the MPC again. */
export async function takeCopy(
  run: SshRunner,
  config: Config,
  roots = CHANNEL_ROOTS,
  /** Also what is in front of the user, read by the same command just before it saves. */
  { state = false } = {},
): Promise<CopyResult> {
  const xpj = `${roots.copy}/copy.xpj`;
  const script = channelScript(
    "save",
    randomUUID(),
    roots,
    `  [ "$answer" = saved ] || { echo "ANSWER $answer"; return 0; }

  # a project loaded while the script saved: the copy is of another project
  after=$(stat -c %Y ${shellQuote(roots.currentProject)} 2>/dev/null)
  [ "$before" = "$after" ] || { echo SWITCHED; return 0; }

  # what follows: the first line says what comes (size of the project file), then the file, then the sample headers
  size=$(stat -c %s ${shellQuote(xpj)}) || return 1
  echo "COPY $(date +%s) \${after:-0} $size"
  cat ${shellQuote(xpj)} || return 1
  (
${sampleHeadersScript(`${roots.copy}/copy_[ProjectData]`)}
  )`,
    { state, ...(state && { fields: ", state = true" }) },
  );
  const out = await ssh(run, config, ["sh", "-s"], script);
  if (!state) return parseCopy(out);
  const { state: answer, rest } = splitState(out);
  // the script did not answer at all: that is the reason, and it says nothing about its age
  if (/^(NOTINSTALLED|NOANSWER|TIMEOUT)\b/.test(rest.subarray(0, 20).toString("utf8"))) return parseCopy(rest);
  return { ...parseCopy(rest), state: answer };
}

/** The first line says what follows; a stream that is cut off counts as a failed save. */
export function parseCopy(out: Buffer): CopyResult {
  const failed = (reason: NoCopy): CopyResult => ({ kind: "failed", reason });
  const eol = out.indexOf(10);
  const [word = "", a, b, c] = out
    .subarray(0, eol < 0 ? out.length : eol)
    .toString("utf8")
    .split(" ");
  if (word === "ANSWER") return failed(a === "refused" ? (REFUSED[b ?? ""] ?? "saving failed") : "saving failed");
  if (word !== "COPY") return failed(NO_ANSWER[word] ?? "saving failed");
  const size = Number(c);
  const start = eol + 1;
  if (!Number.isInteger(size) || out.length < start + size) return failed("saving failed");
  try {
    const samples = parseSampleHeaders(out.subarray(start + size)) ?? null;
    return {
      kind: "copy",
      copy: { takenAt: Number(a), currentMtime: Number(b), xpj: out.subarray(start, start + size), samples },
    };
  } catch {
    return failed("saving failed");
  }
}

/** What the script answered to a command that changes the MPC; the words are those of the script. */
export type CommandAnswer =
  | {
      kind: "written";
      column: number;
      row: number;
      notes: number;
      events: number;
      selection: "restored" | "moved";
      name: "set" | "failed" | "none";
      stepsBefore: number;
      stepsAfter: number;
    }
  | { kind: "takenBack"; column: number; row: number }
  /** The script did not do it: `reason` is its word (`occupied`, `playing`, …); `ours` when the slot is the one of its last write. */
  | { kind: "refused"; reason: string; ours: boolean; rolledBack?: boolean }
  /** The command did not get through; `late` when the script took it but did not answer in time (it may have run). */
  | { kind: "failed"; reason: NoCopy | "late" };

/** Why a script word stands for a state of the MPC, as the source line says it. */
export const REFUSED_STATE: Record<string, NoCopy> = REFUSED;

/** The words of a script answer as pairs `key=value`; a word without `=` is a key with an empty value. */
function pairs(words: string[]): Map<string, string> {
  return new Map(
    words.map((w) => (w.includes("=") ? [w.slice(0, w.indexOf("=")), w.slice(w.indexOf("=") + 1)] : [w, ""])),
  );
}

/** The answer line of the script, after `ANSWER `. An answer that is not understood is an outdated script. */
export function parseCommandAnswer(text: string): CommandAnswer {
  const [word = "", ...rest] = text.trim().split(/\s+/);
  const kv = pairs(rest);
  const slot = /^(\d+),(\d+)$/.exec(kv.get("slot") ?? "");
  const outdated: CommandAnswer = { kind: "failed", reason: "script is outdated" };
  if (word === "written" && slot) {
    const steps = /^(\d+)-(\d+)$/.exec(kv.get("steps") ?? "");
    const selection = kv.get("selection");
    const name = kv.get("name");
    if (!steps || (selection !== "restored" && selection !== "moved")) return outdated;
    if (name !== "set" && name !== "failed" && name !== "none") return outdated;
    return {
      kind: "written",
      column: Number(slot[1]),
      row: Number(slot[2]),
      notes: Number(kv.get("notes")),
      events: Number(kv.get("events")),
      selection,
      name,
      stepsBefore: Number(steps[1]),
      stepsAfter: Number(steps[2]),
    };
  }
  if (word === "taken-back" && slot) return { kind: "takenBack", column: Number(slot[1]), row: Number(slot[2]) };
  if (word === "refused" && rest[0]) {
    const reason = rest[0];
    if (reason === "failed") return { kind: "refused", reason, ours: false, rolledBack: rest[1] === "rolled-back" };
    return { kind: "refused", reason, ours: kv.get("ours") === "yes" };
  }
  return outdated;
}

/** Turns data into Lua text that a command file can hold: numbers, strings, lists and tables, nothing to call. */
export function luaValue(v: unknown): string {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error("not a finite number");
    return String(v);
  }
  if (typeof v === "boolean") return String(v);
  if (typeof v === "string") {
    // every byte that is not plain printable ASCII as \ddd (decimal, three digits), so no quote or line break gets through
    const bytes = Buffer.from(v, "utf8");
    let out = '"';
    for (const b of bytes) {
      if (b === 0x5c || b === 0x22) out += "\\" + String.fromCharCode(b);
      else if (b >= 0x20 && b <= 0x7e) out += String.fromCharCode(b);
      else out += "\\" + String(b).padStart(3, "0");
    }
    return out + '"';
  }
  if (Array.isArray(v)) return `{ ${v.map(luaValue).join(", ")} }`;
  if (v && typeof v === "object") {
    const parts = Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => x !== undefined)
      .map(([k, x]) => {
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) throw new Error("not a name");
        return `${k} = ${luaValue(x)}`;
      });
    return `{ ${parts.join(", ")} }`;
  }
  throw new Error("cannot be written as Lua");
}

/**
 * Sends a command that changes the MPC and waits for the answer. `fields` are added to the command table. Nothing is
 * repeated here: a command that was taken may have run, whatever the answer.
 */
export async function sendCommand(
  run: SshRunner,
  config: Config,
  cmd: "write" | "takeback",
  fields: Record<string, unknown>,
  roots = CHANNEL_ROOTS,
): Promise<CommandAnswer> {
  const extra = Object.entries(fields)
    .filter(([, x]) => x !== undefined)
    .map(([k, x]) => `, ${k} = ${luaValue(x)}`)
    .join("");
  const script = channelScript(cmd, randomUUID(), roots, `  echo "ANSWER $answer"`, { fields: extra });
  const out = (await ssh(run, config, ["sh", "-s"], script)).toString("utf8").trim();
  const eol = out.indexOf(" ");
  const word = eol < 0 ? out : out.slice(0, eol);
  if (word === "ANSWER") return parseCommandAnswer(out.slice(eol + 1));
  if (word === "TIMEOUT") return { kind: "failed", reason: "late" };
  return { kind: "failed", reason: NO_ANSWER[word] ?? "script does not answer" };
}

/** What a `reload` came to (037/D4). `refused` is a state of the MPC or an old script, as the source line says it. */
export type ReloadResult =
  | { kind: "reloaded"; version: number; buildId: string }
  | { kind: "refused"; reason: NoCopy }
  | { kind: "failed"; reason: "script not installed" | "script does not answer" | "no ready" | "reload failed" };

/**
 * The shell part after the answer `reloading`: waits for the line of the new script. Only a line after the answer line
 * counts, so a `ready` of the script that was there before does not (037/D7).
 */
function waitForReady(id: string, roots: ChannelRoots): string {
  return `  case "$answer" in
    reloading) ;;
    *) echo "ANSWER $answer"; return 0 ;;
  esac
  end=$(($(date +%s) + ${roots.reloadSeconds}))
  while :; do
    found=$(journalctl -u acvs --no-pager -o cat --since "@$since" | awk '
      index($0, "[mpc-mate] answer ${id} reloading") { seen = 1; next }
      seen && match($0, /\\[mpc-mate\\] script [0-9]+ ready [^ ]+/) { print "READY " substr($0, RSTART, RLENGTH); exit }
      seen && match($0, /\\[mpc-mate\\] reload failed [a-z]+/) { print "RELOADFAILED " substr($0, RSTART, RLENGTH); exit }')
    [ -n "$found" ] && { echo "$found"; return 0; }
    [ "$(date +%s)" -lt $end ] || { echo NOREADY; return 0; }
    pause
  done`;
}

/** Makes the script switch the enhancement off and on and waits for the new script. Changes what runs on the MPC. */
export async function sendReload(run: SshRunner, config: Config, roots = CHANNEL_ROOTS): Promise<ReloadResult> {
  const id = randomUUID();
  const out = (await ssh(run, config, ["sh", "-s"], channelScript("reload", id, roots, waitForReady(id, roots))))
    .toString("utf8")
    .trim();
  const [word = "", ...rest] = out.split(/\s+/);
  if (word === "READY") {
    const m = /^\[mpc-mate\] script (\d+) ready (\S+)$/.exec(rest.join(" "));
    if (m) return { kind: "reloaded", version: Number(m[1]), buildId: m[2] ?? "" };
  }
  if (word === "NOREADY") return { kind: "failed", reason: "no ready" };
  if (word === "RELOADFAILED") return { kind: "failed", reason: "reload failed" };
  if (word === "ANSWER" && rest[0] === "refused" && rest[1]) {
    return { kind: "refused", reason: REFUSED[rest[1]] ?? "script is outdated" };
  }
  if (word === "NOTINSTALLED") return { kind: "failed", reason: "script not installed" };
  if (word === "TIMEOUT" || (word === "ANSWER" && rest[0] === "refused"))
    return { kind: "failed", reason: "reload failed" };
  return { kind: "failed", reason: "script does not answer" };
}
