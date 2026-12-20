/** Commands to the script on the MPC: one SSH call runs a shell script there, which talks to it through a file. */
import { randomUUID } from "node:crypto";
import type { Config } from "./config.ts";
import { parseSampleHeaders, sampleHeadersScript } from "./device.ts";
import { ssh, shellQuote, type SshRunner } from "./ssh.ts";
import type { WavInfo } from "./wav.ts";

/** Of the protocol between the script and this tool. */
export const PROTOCOL = 2;
/** First line of every script below, so that it can be told apart from the other calls. */
export const CHANNEL_MARK = "# mpc-bridge channel";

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
}
export const CHANNEL_ROOTS: ChannelRoots = {
  script: "/nvme/MPC Documents/Devices/mpc-bridge/mpcbridge.lua",
  currentProject: "/data/Settings/MPC/CurrentProject",
  work: "/tmp/mpc-bridge",
  copy: "/nvme/mpc-bridge",
  lock: "/tmp/mpc-bridge.lock",
  takeSeconds: 10,
  saveSeconds: 60,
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
function channelScript(cmd: "ping" | "save", id: string, roots: ChannelRoots, after: string): string {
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
  request='return { id = "${id}", cmd = "${cmd}", protocol = ${PROTOCOL} }'
  echo "$request" > "$work/command.new" && mv "$work/command.new" "$work/command.lua" || return 1

  # the last journal line of the script about this command ($1: taken or answer)
  said() {
    journalctl -u acvs --no-pager -o cat --since "@$since" | grep -F "[mpc-bridge] $1 ${id}" | tail -n 1
  }
  end=$(($(date +%s) + ${roots.takeSeconds}))
  until [ -n "$(said taken)" ] || [ -n "$(said answer)" ]; do
    [ "$(date +%s)" -lt $end ] || { echo NOANSWER; return 0; }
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
${after}
}
main
`;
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

export type CopyResult = { kind: "copy"; copy: Copy } | { kind: "failed"; reason: NoCopy };

/** A project saved by the script, fetched with its sample headers and deleted on the MPC again. */
export async function takeCopy(run: SshRunner, config: Config, roots = CHANNEL_ROOTS): Promise<CopyResult> {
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
  );
  const out = await ssh(run, config, ["sh", "-s"], script);
  return parseCopy(out);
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
