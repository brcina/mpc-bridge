/** Talking to the MPC: runs `ssh`, tells its problems apart, quotes for the shell on the MPC. */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Config } from "./config.ts";
import { FetchFailure, type FetchError } from "./errors.ts";

export interface SshResult {
  stdout: Buffer;
  stderr: string;
  code: number;
}
export type SshRunner = (
  args: string[],
  options: { input?: string | Buffer; signal?: AbortSignal },
) => Promise<SshResult>;

export const spawnSsh: SshRunner = (args, { input, signal }) =>
  new Promise((resolve) => {
    const child = spawn("ssh", args, { stdio: ["pipe", "pipe", "pipe"], signal });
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

/** A socket path may have 104 bytes on some systems, and ssh adds a suffix of 17 while it sets the socket up. */
const MAX_CONTROL_PATH = 80;

/** The socket of the shared connection: in the cache folder when that is short enough, else in /tmp. */
export function controlPath(dir: string, host: string): string {
  const name = `s-${createHash("sha256").update(host).digest("hex").slice(0, 10)}`;
  const inCache = join(dir, name);
  if (Buffer.byteLength(inCache) <= MAX_CONTROL_PATH) return inCache;
  return `/tmp/mpc-mate-${process.getuid?.() ?? 0}-${name}`;
}

/** The options that keep one connection open for the next call (035/D7); none when it is switched off. */
export function sharingOptions(config: Config): string[] {
  if (config.controlDir === undefined) return [];
  if (config.sshKeepSeconds === 0) return ["-o", "ControlPath=none"];
  const path = controlPath(config.controlDir, config.host);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  return ["-o", "ControlMaster=auto", "-o", `ControlPersist=${config.sshKeepSeconds}`, "-o", `ControlPath=${path}`];
}

export async function ssh(
  run: SshRunner,
  config: Config,
  remote: string[],
  input?: string | Buffer,
  /** Ends the call early; on the MPC it looks like a lost connection. */
  signal?: AbortSignal,
): Promise<Buffer> {
  const args = [
    "-o",
    "BatchMode=yes",
    "-o",
    `ConnectTimeout=${config.connectTimeoutSeconds}`,
    "-o",
    `ServerAliveInterval=${ALIVE_INTERVAL_SECONDS}`,
    "-o",
    `ServerAliveCountMax=${ALIVE_COUNT}`,
    ...sharingOptions(config),
    config.host,
    ...remote,
  ];
  // the call as a whole has a limit, not only its connect (035): a longer one is ended like a broken connection
  const limit = AbortSignal.timeout(config.sshSeconds * 1000);
  const result = await run(args, {
    ...(input !== undefined && { input }),
    signal: signal ? AbortSignal.any([signal, limit]) : limit,
  });
  if (limit.aborted && !signal?.aborted) throw new FetchFailure({ kind: "offline", host: config.host });
  const error = classify(result, config.host);
  if (error) throw new FetchFailure(error);
  return result.stdout;
}

/** Single-quote for the remote `sh`. */
export function shellQuote(s: string): string {
  return `'${s.replaceAll("'", `'\\''`)}'`;
}
