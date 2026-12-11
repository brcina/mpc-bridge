import { spawn } from "node:child_process";
import type { Config } from "./config.ts";
import { FetchFailure, type FetchError } from "./errors.ts";
import { parseListing, type Listing } from "./projects.ts";
import { parseWavHeader, type WavInfo } from "./wav.ts";

export interface SshResult {
  stdout: Buffer;
  stderr: string;
  code: number;
}
export type SshRunner = (args: string[], options: { input?: string }) => Promise<SshResult>;

export const spawnSsh: SshRunner = (args, { input }) =>
  new Promise((resolve) => {
    const child = spawn("ssh", args, { stdio: ["pipe", "pipe", "pipe"] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (c: Buffer) => out.push(c));
    child.stderr.on("data", (c: Buffer) => err.push(c));
    child.on("error", (e) => resolve({ stdout: Buffer.alloc(0), stderr: `ssh: ${e.message}`, code: 127 }));
    child.on("close", (code) =>
      resolve({ stdout: Buffer.concat(out), stderr: Buffer.concat(err).toString("utf8"), code: code ?? 255 }),
    );
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });

/** ssh's texts for an unreachable MPC; other ssh failures are shown as printed. */
const UNREACHABLE =
  /Could not resolve hostname|timed out|No route to host|Network is unreachable|Host is down|not responding|Connection closed by|Connection reset/i;

export function classify(result: SshResult, host: string): FetchError | undefined {
  if (result.code === 0) return undefined;
  if (result.code === 255) {
    // ssh prints "Host key verification failed" for a changed key too, so this comes first
    if (result.stderr.includes("REMOTE HOST IDENTIFICATION HAS CHANGED")) return { kind: "hostKeyChanged", host };
    if (result.stderr.includes("Host key verification failed")) return { kind: "hostKey", host };
    if (result.stderr.includes("Permission denied")) return { kind: "loginRefused", host };
    if (result.stderr.includes("Connection refused")) return { kind: "connectionRefused", host };
    if (UNREACHABLE.test(result.stderr)) return { kind: "offline", host };
  }
  return { kind: "device", stderr: result.stderr.trim() };
}

/** A connection that goes quiet (MPC asleep, Wi-Fi gone) ends after about this many seconds instead of hanging. */
const ALIVE_INTERVAL_SECONDS = 3;
const ALIVE_COUNT = 2;

async function ssh(run: SshRunner, config: Config, remote: string[], input?: string): Promise<Buffer> {
  const args = [
    "-o",
    "BatchMode=yes",
    "-o",
    `ConnectTimeout=${config.connectTimeoutSeconds}`,
    "-o",
    `ServerAliveInterval=${ALIVE_INTERVAL_SECONDS}`,
    "-o",
    `ServerAliveCountMax=${ALIVE_COUNT}`,
    config.host,
    ...remote,
  ];
  const result = await run(args, input === undefined ? {} : { input });
  const error = classify(result, config.host);
  if (error) throw new FetchFailure(error);
  return result.stdout;
}

/** Single-quote for the remote `sh`. */
export function shellQuote(s: string): string {
  return `'${s.replaceAll("'", `'\\''`)}'`;
}

export interface DeviceRoots {
  media: string;
  nvme: string;
  currentProject: string;
  /** Mount table, read to tell mount points from plain folders and to find a drive's device. */
  mounts: string;
  /** Links from drive labels to devices. */
  byLabel: string;
}
const DEVICE_ROOTS: DeviceRoots = {
  media: "/media",
  nvme: "/nvme",
  currentProject: "/data/Settings/MPC/CurrentProject",
  mounts: "/proc/mounts",
  byLabel: "/dev/disk/by-label",
};

/** Script that runs on the MPC in one SSH call, so the MPC is not loaded more than needed. */
export function discoveryScript(extraDirs: string[], roots: DeviceRoots = DEVICE_ROOTS): string {
  const dirs = [shellQuote(`${roots.nvme}/MPC Documents`), ...extraDirs.map(shellQuote)].join(" ");
  const q = shellQuote;
  return String.raw`T=$(printf '\t')
xpj() {
  [ -d "$1" ] || return 0
  find "$1" \( -name Expansions -o -name '*_\[ProjectData\]' \) -prune -o -type f -name '*.xpj' -exec stat -c "XPJ$T%Y$T%s$T%n" {} + 2>/dev/null
}
v=$(sed -n 's/.*name="lastProjectPath"[[:space:]]*val="\([^"]*\)".*/\1/p' ${q(roots.currentProject)} 2>/dev/null | head -n 1)
printf 'CURRENT\t%s\n' "$v"
for d in ${q(roots.media)}/*; do
  [ -d "$d" ] || continue
  # only mount points are drives, and only their projects are listed: a plain folder under /media is no drive;
  # the mount table writes space, tab, newline, backslash as octal escapes
  # the path goes in through the environment: awk -v would read a backslash in it as an escape
  dev=$(m="$d" awk '{ p=$2; gsub(/\\040/," ",p); gsub(/\\011/,"\t",p); gsub(/\\012/,"\n",p); gsub(/\\134/,"\\",p) } p==ENVIRON["m"] {print $1; exit}' ${q(roots.mounts)})
  [ -n "$dev" ] || continue
  label=
  for l in ${q(roots.byLabel)}/*; do
    [ -e "$l" ] || continue
    if [ "$(readlink -f "$l")" = "$dev" ]; then label=$(basename "$l"); fi
  done
  printf 'MOUNT\t%s\t%s\n' "$d" "$label"
  xpj "$d/Projects"
done
for d in ${dirs}; do
  xpj "$d"
done
exit 0
`;
}

export async function discover(run: SshRunner, config: Config): Promise<Listing> {
  const out = await ssh(run, config, ["sh", "-s"], discoveryScript(config.extraProjectDirs));
  return parseListing(out.toString("utf8"));
}

export async function transfer(run: SshRunner, config: Config, path: string): Promise<Buffer> {
  return ssh(run, config, [`cat ${shellQuote(path)}`]);
}

/** How many bytes of every WAV file are read: the header chunks of an MPC file end well before this. */
const HEADER_BYTES = 4096;

/**
 * Script that prints `NODIR`, or for every WAV in the folder `WAV<TAB><size><TAB><name>` and the first
 * `min(size, 4096)` raw bytes, and a final `END` line. BusyBox on the MPC has no `head -c` and no `base64`, but `dd`.
 */
export function sampleHeadersScript(dir: string): string {
  return String.raw`d=${shellQuote(dir)}
[ -d "$d" ] || { echo NODIR; exit 0; }
for f in "$d"/*.wav "$d"/*.WAV; do
  [ -f "$f" ] || continue
  size=$(stat -c %s "$f")
  printf 'WAV\t%s\t%s\n' "$size" "$(basename "$f")"
  dd if="$f" bs=${HEADER_BYTES} count=1 2>/dev/null
done
echo END
exit 0
`;
}

/**
 * Splits the output of `sampleHeadersScript` by the announced lengths; undefined when the folder is not there.
 * Throws when a header line does not parse or `END` is missing (a cut-off stream), so nothing wrong is kept.
 * Only a short body of the last file, with `END` present, is `unreadable`.
 */
export function parseSampleHeaders(out: Buffer): Record<string, WavInfo | "unreadable"> | undefined {
  if (out.subarray(0, 6).toString("latin1") === "NODIR\n") return undefined;
  const tail = Buffer.from("END\n");
  if (out.length < tail.length || !out.subarray(out.length - tail.length).equals(tail))
    throw new Error("sample header stream is cut off");
  const data = out.subarray(0, out.length - tail.length);
  const files: Record<string, WavInfo | "unreadable"> = {};
  let pos = 0;
  while (pos < data.length) {
    const eol = data.indexOf(10, pos);
    const m = eol < 0 ? null : /^WAV\t(\d+)\t(.*)$/s.exec(data.subarray(pos, eol).toString("utf8"));
    if (!m) throw new Error("sample header stream is not understood");
    const n = Math.min(Number(m[1]), HEADER_BYTES);
    const bytes = data.subarray(eol + 1, eol + 1 + n);
    files[m[2]!] = bytes.length === n ? (parseWavHeader(bytes) ?? "unreadable") : "unreadable";
    pos = eol + 1 + n;
  }
  return files;
}

/** The headers of every WAV in a sample folder on the MPC, in one SSH call; undefined when there is no such folder. */
export async function readSampleHeaders(
  run: SshRunner,
  config: Config,
  dir: string,
): Promise<Record<string, WavInfo | "unreadable"> | undefined> {
  return parseSampleHeaders(await ssh(run, config, ["sh", "-s"], sampleHeadersScript(dir)));
}
