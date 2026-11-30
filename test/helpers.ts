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

const noteEvent = (time: number, note: number, velocity = 0.8, length = 480) => ({
  version: 2, time, type: 3, muted: false,
  note: { note, velocity, length, probability: 100, ratchet: 1 },
});
const clip = (events: unknown[], bars: number) => ({
  name: "Clip", startPulses: 0, endPulses: 3840 * bars, loop: false, eventList: { events },
});

/** Synthetic song: "Short" (4 bars, selected) and "Long" (20 bars, two locators); a drum and a melodic track; scene 1. */
export function songData(): unknown {
  const sequence = (key: number, name: string, bars: number, locatorBars: number[]) => ({
    key,
    value: {
      name, lengthBars: bars, lengthPulses: bars * 3840,
      locators: {
        positions: Array.from({ length: 6 }, (_, i) => ({ bar: locatorBars[i] ?? -1, beat: 0, pulse: 0 })),
        names: ["Intro", "Chorus", "3", "4", "5", "6"],
        colours: [0, 0, 0, 0, 0, 0],
      },
      trackClipMaps: [[
        { key: "Kit", value: clip([noteEvent(0, 36), noteEvent(960, 38)], bars) },
        { key: "Bass", value: clip([noteEvent(0, 48), noteEvent(1920, 51)], bars) },
      ]],
    },
  });
  return {
    masterTempo: 120,
    currentSequence: 0,
    tracks: [{ name: "Kit", program: { name: "Kit", type: 0 } }, { name: "Bass", program: { name: "Bass", type: 3 } }],
    padPerformSettings: { baseNote: "C", scaleType: "Major", startOctave: 2 },
    sequences: [sequence(0, "Short", 4, []), sequence(1, "Long", 20, [0, 8])],
    sharedClipMatrixData: Array.from({ length: 8 }, (_, i) => ({
      name: i === 0 ? "Verse" : String(i + 1),
      optionalColour: 0,
      clips: [
        { key: "Kit", value: clip(i === 0 ? [noteEvent(0, 36)] : [], 2) },
        { key: "Bass", value: clip(i === 0 ? [noteEvent(0, 48)] : [], 2) },
      ],
    })),
  };
}
