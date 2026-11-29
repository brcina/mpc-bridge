import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { SshResult, SshRunner } from "../src/device.ts";
import type { Deps } from "../src/source.ts";

export function makeXpj(data: unknown = { masterTempo: 120, tracks: [], sequences: [] }): Buffer {
  const header = ["ACVS", "3.10.1.12", "SerialisableProjectData", "json", "Linux"].join("\n");
  return gzipSync(Buffer.from(`${header}\n${JSON.stringify({ data })}`, "utf8"));
}

/** Epoch seconds of a local time. */
export const local = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime() / 1000;

export interface Xpj {
  path: string;
  mtime: number;
  size?: number;
}

export function listingText(current: string, mounts: [string, string][], files: Xpj[]): string {
  return [
    `CURRENT\t${current}`,
    ...mounts.map(([p, l]) => `MOUNT\t${p}\t${l}`),
    ...files.map((f) => `XPJ\t${f.mtime}\t${f.size ?? 1000}\t${f.path}`),
  ].join("\n") + "\n";
}

export const ok = (stdout: string | Buffer): SshResult => ({
  stdout: Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout),
  stderr: "",
  code: 0,
});
export const fail = (code: number, stderr: string): SshResult => ({ stdout: Buffer.alloc(0), stderr, code });

export interface FakeMpc {
  run: SshRunner;
  calls: { args: string[]; input?: string }[];
}

/** Fake `ssh`: discovery (`sh -s`) returns `discovery`, `cat '<path>'` returns `files[path]`. */
export function fakeMpc(discovery: SshResult, files: Record<string, Buffer> = {}): FakeMpc {
  const calls: FakeMpc["calls"] = [];
  const run: SshRunner = async (args, options) => {
    calls.push({ args, ...(options.input !== undefined && { input: options.input }) });
    if (args.includes("sh")) return discovery;
    const cmd = args[args.length - 1]!;
    const m = /^cat '(.*)'$/.exec(cmd);
    const file = m && files[m[1]!.replaceAll("'\\''", "'")];
    return file ? ok(file) : fail(1, `cat: can't open '${m?.[1]}'`);
  };
  return { run, calls };
}

export function tempEnv(extra: Record<string, string> = {}): Deps["env"] {
  const base = mkdtempSync(join(tmpdir(), "mpc-bridge-test-"));
  return { XDG_CONFIG_HOME: join(base, "config"), XDG_CACHE_HOME: join(base, "cache"), ...extra };
}
