import { spawn } from "node:child_process";
import type { Config } from "./config.ts";
import { FetchFailure, type FetchError } from "./errors.ts";
import { parseListing, type Listing } from "./projects.ts";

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

/**
 * ssh's own texts when the MPC cannot be reached over the network. Only these get the offline message with the Wi-Fi
 * hint (D10); any other ssh failure (config error, key type, …) is shown as ssh printed it.
 */
const UNREACHABLE =
  /Could not resolve hostname|timed out|No route to host|Network is unreachable|Host is down|not responding|Connection closed by|Connection reset/i;

export function classify(result: SshResult, host: string): FetchError | undefined {
  if (result.code === 0) return undefined;
  if (result.code === 255) {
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
    "-o", "BatchMode=yes",
    "-o", `ConnectTimeout=${config.connectTimeoutSeconds}`,
    "-o", `ServerAliveInterval=${ALIVE_INTERVAL_SECONDS}`,
    "-o", `ServerAliveCountMax=${ALIVE_COUNT}`,
    config.host, ...remote,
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
}
const DEVICE_ROOTS: DeviceRoots = { media: "/media", nvme: "/nvme", currentProject: "/data/Settings/MPC/CurrentProject" };

/**
 * The shell script that `discover` runs on the MPC: in one SSH call it prints the open project's path, the drives
 * with their labels, and every `.xpj` with mtime and size. `list` and the name lookup are built from that. One call,
 * because every SSH command costs the MPC a little and a repeated `find` made its touchscreen lag (D18).
 *
 * BusyBox sh/find/stat/awk only. `[`/`]` in find patterns are escaped; the tab comes from printf because `stat -c`
 * does not expand `\t`. `roots` exists so that tests can run the script against a local folder tree.
 */
export function discoveryScript(extraDirs: string[], roots: DeviceRoots = DEVICE_ROOTS): string {
  const dirs = [`${roots.media}/*/Projects`, shellQuote(`${roots.nvme}/MPC Documents`), ...extraDirs.map(shellQuote)].join(" ");
  const q = shellQuote;
  return String.raw`T=$(printf '\t')
v=$(sed -n 's/.*name="lastProjectPath"[[:space:]]*val="\([^"]*\)".*/\1/p' ${q(roots.currentProject)} 2>/dev/null | head -n 1)
printf 'CURRENT\t%s\n' "$v"
for d in ${q(roots.media)}/*; do
  [ -d "$d" ] || continue
  dev=$(awk -v m="$d" '$2==m {print $1; exit}' /proc/mounts)
  label=
  for l in /dev/disk/by-label/*; do
    [ -e "$l" ] || continue
    if [ -n "$dev" ] && [ "$(readlink -f "$l")" = "$dev" ]; then label=$(basename "$l"); fi
  done
  printf 'MOUNT\t%s\t%s\n' "$d" "$label"
done
for d in ${dirs}; do
  [ -d "$d" ] || continue
  find "$d" \( -name Expansions -o -name '*_\[ProjectData\]' \) -prune -o -type f -name '*.xpj' -exec stat -c "XPJ$T%Y$T%s$T%n" {} + 2>/dev/null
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
