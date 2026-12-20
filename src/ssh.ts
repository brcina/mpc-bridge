/** Talking to the MPC: runs `ssh`, tells its problems apart, quotes for the shell on the MPC. */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { controlDirFor, type Config } from "./config.ts";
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

/** After `ssh` has exited, its pipes may be quiet this long before the call counts as done; a connection kept open in the background may hold them. */
const PIPE_GRACE_MS = 200;

/** `spawnSsh` with the starting of the process swapped out, so that a test can use a fake child. */
export function makeSpawnSsh(start: typeof spawn): SshRunner {
  return (args, { input, signal }) =>
    new Promise((resolve) => {
      const child = start("ssh", args, { stdio: ["pipe", "pipe", "pipe"] });
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      let finished = false;
      let grace: NodeJS.Timeout | undefined;
      let exited: number | undefined;
      const finish = (code: number, extra = "") => {
        if (finished) return;
        finished = true;
        clearTimeout(grace);
        signal?.removeEventListener("abort", abort);
        // a grandchild (the connection kept for the next call) may hold the pipes: let go of them
        child.stdout?.destroy();
        child.stderr?.destroy();
        resolve({
          stdout: Buffer.concat(out),
          stderr: Buffer.concat(err).toString("utf8") + extra,
          code,
        });
      };
      // an idle grace: every chunk that still arrives after `exit` starts the wait again
      const armGrace = () => {
        if (finished || exited === undefined) return;
        clearTimeout(grace);
        grace = setTimeout(() => finish(exited!), PIPE_GRACE_MS);
      };
      const abort = () => {
        // a call that had exited has its own result
        if (exited !== undefined) return finish(exited);
        child.kill();
        finish(255, "ssh: stopped before it was done");
      };
      child.stdout?.on("data", (c: Buffer) => {
        out.push(c);
        armGrace();
      });
      child.stderr?.on("data", (c: Buffer) => {
        err.push(c);
        armGrace();
      });
      child.on("error", (e) => finish(127, `ssh: ${e.message}`));
      child.on("close", (code) => finish(code ?? 255));
      child.on("exit", (code) => {
        exited = code ?? 255;
        armGrace();
      });
      child.stdin?.on("error", () => {});
      child.stdin?.end(input);
      if (signal?.aborted) abort();
      else signal?.addEventListener("abort", abort, { once: true });
    });
}

export const spawnSsh: SshRunner = makeSpawnSsh(spawn);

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

/** The socket of the shared connection in `dir`: the name is hex only, so ssh finds no `%` or space in the path. */
export function controlPath(dir: string, host: string): string {
  return join(dir, `mpc-mate-${createHash("sha256").update(host).digest("hex").slice(0, 10)}`);
}

/** Makes the folder of the socket if it is not there; false when it cannot be made or is not ours alone. */
function usablePrivate(dir: string): boolean {
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const st = lstatSync(dir);
    const uid = process.getuid?.();
    return st.isDirectory() && (uid === undefined || st.uid === uid) && (st.mode & 0o077) === 0;
  } catch {
    return false;
  }
}

/**
 * The options that keep one connection open for the next call (035/D7); none when it is switched off. A folder that
 * cannot be used (foreign, open to others, missing, a file) is replaced by the one under the temp folder, and if that
 * fails too the connection is not shared: sharing is a speed-up, never a reason for a call to fail.
 */
export function sharingOptions(config: Config, fallbackDir: string = controlDirFor({})): string[] {
  if (config.controlDir === undefined) return [];
  if (config.sshKeepSeconds === 0) return ["-o", "ControlPath=none"];
  const dir = [config.controlDir, fallbackDir].find(usablePrivate);
  if (dir === undefined) return ["-o", "ControlPath=none"];
  const path = controlPath(dir, config.host);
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
