import type { Pad, Track } from "../src/model.ts";
import type { SampleFiles } from "../src/samples.ts";
import { HEADER_BYTES, type WavInfo } from "../src/wav.ts";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { SshResult, SshRunner } from "../src/ssh.ts";
import type { Deps } from "../src/source.ts";
import { FetchFailure, type FetchError } from "../src/errors.ts";
import type { OpenPort, Port, Reply } from "../src/midi.ts";

export function makeXpj(data: unknown = { masterTempo: 120, tracks: [], sequences: [] }): Buffer {
  const header = ["ACVS", "3.10.1.12", "SerialisableProjectData", "json", "Linux"].join("\n");
  return gzipSync(Buffer.from(`${header}\n${JSON.stringify({ data })}`, "utf8"));
}

/** Epoch seconds of a local time. */
export const local = (y: number, mo: number, d: number, h = 0, mi = 0) =>
  new Date(y, mo - 1, d, h, mi).getTime() / 1000;

export interface Xpj {
  path: string;
  mtime: number;
  size?: number;
}

export function listingText(current: string, mounts: [string, string][], files: Xpj[]): string {
  return (
    [
      `CURRENT\t${current}`,
      ...mounts.map(([p, l]) => `MOUNT\t${p}\t${l}`),
      ...files.map((f) => `XPJ\t${f.mtime}\t${f.size ?? 1000}\t${f.path}`),
    ].join("\n") + "\n"
  );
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

/** The call that reads the WAV headers of a sample folder (017). */
export const isSamplesCall = (input?: string) => input?.startsWith("d='") ?? false;

/** The lines of 007 in the output of discovery: when `CurrentProject` was written, the clock, the script. */
export const stateLine = (currentMtime: number, now: number, script = true, app = "start-1") =>
  `STATE\t${currentMtime}\t${now}\t${script ? 1 : 0}\t${app}\n`;

/** The line of the script before its answer when the state was asked for (009), as the script sends it. */
export const STATE_FIELDS =
  "clip=4,3 hasclip=yes clipname=Lead%202 track=4 trackname=Lead%202 tracktype=Plugin preset=Confused%20Chord mode=Clip%20Matrix popup=No%20Popup playing=no record=0 tempo=130.5 started=2,3,Bass;4,8,Lead%202";

/** What the SSH call after `saved` prints. */
export const copyStream = (
  xpj: Buffer,
  takenAt: number,
  currentMtime: number,
  samples: Buffer = Buffer.from("NODIR\n"),
) => Buffer.concat([Buffer.from(`COPY ${takenAt} ${currentMtime} ${xpj.length}\n`), xpj, samples]);

/** A request as the tool sends it, read back: the Lua table text as data. */
export interface ScriptRequest {
  id: string;
  cmd: string;
  protocol: number;
  fields: Record<string, unknown>;
  text: string;
  timeoutMs: number;
}

/** Reads a Lua table of numbers, strings, booleans and tables, as `luaValue` writes it. */
export function parseLua(text: string): unknown {
  let i = 0;
  const ws = () => {
    while (/\s/.test(text[i] ?? "")) i++;
  };
  const value = (): unknown => {
    ws();
    const c = text[i]!;
    if (c === "{") {
      i++;
      const list: unknown[] = [];
      const map: Record<string, unknown> = {};
      for (;;) {
        ws();
        if (text[i] === "}") {
          i++;
          break;
        }
        const key = /^([A-Za-z_]\w*)\s*=(?!=)/.exec(text.slice(i));
        if (key) {
          i += key[0].length;
          map[key[1]!] = value();
        } else list.push(value());
        ws();
        if (text[i] === ",") i++;
      }
      return Object.keys(map).length > 0 ? map : list;
    }
    if (c === '"') {
      i++;
      const bytes: number[] = [];
      while (text[i] !== '"') {
        if (text[i] === "\\") {
          const digits = /^\\(\d{3})/.exec(text.slice(i));
          if (digits) {
            bytes.push(Number(digits[1]));
            i += 4;
          } else {
            bytes.push(text.charCodeAt(i + 1));
            i += 2;
          }
        } else bytes.push(text.charCodeAt(i++));
      }
      i++;
      return Buffer.from(bytes).toString("utf8");
    }
    const word = /^[^\s,}]+/.exec(text.slice(i))![0];
    i += word.length;
    if (word === "true" || word === "false") return word === "true";
    return Number(word);
  };
  return value();
}

export type ScriptReply =
  /** The words after `answer <id>`. */
  string | { words: string; state?: string } | { reply: "none" | "cut" } | { throws: FetchError };

/**
 * A made-up port with a made-up script behind it: `script` sees every request and says what comes back. Nothing
 * touches a real device. `ready` are the messages the script sends on its own (`waitFor`).
 */
export function fakeMidi(
  script: (request: ScriptRequest) => ScriptReply = () => ({ reply: "none" }),
  options: { ready?: string[]; openError?: FetchError; onDrain?: () => void } = {},
) {
  const requests: ScriptRequest[] = [];
  const state = {
    opened: [] as number[],
    closed: 0,
    drained: 0,
    ready: [...(options.ready ?? [])],
    waited: [] as number[],
  };
  let closed = false;
  const port: Port = {
    async request(id, text, timeoutMs): Promise<Reply> {
      const fields = parseLua(text.replace(/^return /, "")) as Record<string, unknown>;
      const request: ScriptRequest = {
        id,
        cmd: String(fields.cmd),
        protocol: Number(fields.protocol),
        fields,
        text,
        timeoutMs,
      };
      requests.push(request);
      const reply = script(request);
      if (typeof reply === "object" && "throws" in reply) throw new FetchFailure(reply.throws);
      if (typeof reply === "object" && "reply" in reply) return { kind: reply.reply };
      const { words, state: line } = typeof reply === "string" ? { words: reply, state: undefined } : reply;
      return { kind: "answer", text: `${line === undefined ? "" : `state ${id} ${line}\n`}answer ${id} ${words}` };
    },
    async waitFor(match, timeoutMs) {
      state.waited.push(timeoutMs);
      const index = state.ready.findIndex(match);
      return index < 0 ? undefined : state.ready.splice(index, 1)[0];
    },
    drain() {
      state.drained++;
      options.onDrain?.();
    },
    close() {
      // like the real port: closing twice is one close
      if (!closed) state.closed++;
      closed = true;
    },
  };
  const midi: OpenPort = async (waitMs) => {
    if (options.openError) throw new FetchFailure(options.openError);
    state.opened.push(waitMs);
    return port;
  };
  return { midi, requests, state };
}

/** For tests that must not reach the MPC over USB MIDI at all. */
export const noMidi: OpenPort = async () => {
  throw new Error("this test must not open the USB MIDI port");
};

/** Fake `ssh`: discovery (`sh -s`) returns `discovery`, `cat '<path>'` returns `files[path]`, the sample header script returns `samples` (default: no folder). */
export function fakeMpc(
  discovery: SshResult,
  files: Record<string, Buffer> = {},
  samples: SshResult = ok("NODIR\n"),
): FakeMpc {
  const calls: FakeMpc["calls"] = [];
  const run: SshRunner = async (args, options) => {
    const input = options.input?.toString();
    calls.push({ args, ...(input !== undefined && { input }) });
    if (isSamplesCall(input)) return samples;
    if (args.includes("sh")) return discovery;
    const cmd = args[args.length - 1]!;
    const m = /^cat '(.*)'$/.exec(cmd);
    const file = m && files[m[1]!.replaceAll("'\\''", "'")];
    return file ? ok(file) : fail(1, `cat: can't open '${m?.[1]}'`);
  };
  return { run, calls };
}

/**
 * Environment with its own config and cache folders. Without `config` the open project is read from its saved file
 * (`readOnly`, 007/D14), as most tests of the views want; `null` writes no config at all (the strict default).
 */
export function tempEnv(extra: Record<string, string> = {}, config: object | null = { readOnly: true }): Deps["env"] {
  const base = mkdtempSync(join(tmpdir(), "mpc-mate-test-"));
  const env = {
    XDG_CONFIG_HOME: join(base, "config"),
    XDG_CACHE_HOME: join(base, "cache"),
    // the socket of the shared SSH connection is made here, not in the real /tmp
    XDG_RUNTIME_DIR: join(base, "run"),
    ...extra,
  };
  if (config) {
    mkdirSync(join(env.XDG_CONFIG_HOME, "mpc-mate"), { recursive: true });
    writeFileSync(join(env.XDG_CONFIG_HOME, "mpc-mate", "config.json"), JSON.stringify(config));
  }
  return env;
}

const noteEvent = (time: number, note: number, velocity = 0.8, length = 480) => ({
  version: 2,
  time,
  type: 3,
  muted: false,
  note: { note, velocity, length, probability: 100, ratchet: 1 },
});
const clip = (events: unknown[], bars: number) => ({
  name: "Clip",
  startPulses: 0,
  endPulses: 3840 * bars,
  loop: false,
  eventList: { events },
});

/** Synthetic song: "Short" (4 bars, selected) and "Long" (20 bars, two locators); a drum and a melodic track; scene 1. */
export function songData(): unknown {
  const sequence = (key: number, name: string, bars: number, locatorBars: number[]) => ({
    key,
    value: {
      name,
      lengthBars: bars,
      lengthPulses: bars * 3840,
      locators: {
        positions: Array.from({ length: 6 }, (_, i) => ({ bar: locatorBars[i] ?? -1, beat: 0, pulse: 0 })),
        names: ["Intro", "Chorus", "3", "4", "5", "6"],
        colours: [0, 0, 0, 0, 0, 0],
      },
      trackClipMaps: [
        [
          { key: "Kit", value: clip([noteEvent(0, 36), noteEvent(960, 38)], bars) },
          { key: "Bass", value: clip([noteEvent(0, 48), noteEvent(1920, 51)], bars) },
        ],
      ],
    },
  });
  return {
    masterTempo: 120,
    currentSequence: 0,
    tracks: [
      { name: "Kit", program: { name: "Kit", type: 0 } },
      { name: "Bass", program: { name: "Bass", type: 3 } },
    ],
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

/** A made-up WAV header: `chunks` before `data`, then a data chunk header (no sample bytes). */
export function wavHeader(o: {
  rate: number;
  frames: number;
  format?: number;
  bits?: number;
  channels?: number;
  extra?: string[];
  withData?: boolean;
  /** Chop slices `[start, end]` in an `atem` chunk as the MPC writes it; `atemPad` pads its JSON to that many bytes. */
  slices?: [number, number][];
  atemPad?: number;
}): Buffer {
  const channels = o.channels ?? 2;
  const bits = o.bits ?? 16;
  const blockAlign = (channels * bits) / 8;
  const fmt = Buffer.alloc(24);
  fmt.write("fmt ", 0, "latin1");
  fmt.writeUInt32LE(16, 4);
  fmt.writeUInt16LE(o.format ?? 1, 8);
  fmt.writeUInt16LE(channels, 10);
  fmt.writeUInt32LE(o.rate, 12);
  fmt.writeUInt32LE(o.rate * blockAlign, 16);
  fmt.writeUInt16LE(blockAlign, 20);
  fmt.writeUInt16LE(bits, 22);
  const extra = (o.extra ?? []).map((id) => {
    const b = Buffer.alloc(8 + 100);
    b.write(id, 0, "latin1");
    b.writeUInt32LE(100, 4);
    return b;
  });
  if (o.slices) {
    const value0: Record<string, unknown> = {
      defaultSlice: { Start: 0, End: o.frames, LoopStart: 0, LoopMode: 1 },
      numBars: 2,
      "Num slices": o.slices.length,
    };
    o.slices.forEach(([s, e], i) => (value0[`Slice ${i}`] = { Start: s, End: e, LoopStart: s, LoopMode: 0 }));
    let json = JSON.stringify({ version: 1, value0 }, null, 4);
    if (o.atemPad) json = json.padEnd(o.atemPad, " ");
    const body = Buffer.from(json + "\0", "utf8");
    const b = Buffer.alloc(8 + body.length + (body.length % 2));
    b.write("atem", 0, "latin1");
    b.writeUInt32LE(body.length, 4);
    body.copy(b, 8);
    extra.unshift(b);
  }
  const data = Buffer.alloc(8);
  data.write("data", 0, "latin1");
  data.writeUInt32LE(o.frames * blockAlign, 4);
  const head = Buffer.alloc(12);
  head.write("RIFF", 0, "latin1");
  head.writeUInt32LE(4 + 24 + extra.reduce((s, b) => s + b.length, 0) + 8 + o.frames * blockAlign, 4);
  head.write("WAVE", 8, "latin1");
  return Buffer.concat([head, fmt, ...extra, ...(o.withData === false ? [] : [data])]);
}

/** A pad with the settings of an untouched one (one shot, poly, no groups, no warp) and one layer per sample name. */
export function makePad(index: number, note: number, sampleNames: string[], over: Partial<Pad> = {}): Pad {
  return {
    index,
    label: `${String.fromCharCode(65 + Math.floor(index / 16))}${String((index % 16) + 1).padStart(2, "0")}`,
    note,
    sampleNames,
    triggerMode: 0,
    monophonic: false,
    polyphony: 0,
    muteGroup: 0,
    muteTargets: [],
    simultTargets: [],
    warp: false,
    bpmSync: true,
    tempo: 0,
    tune: 0,
    layers: sampleNames.map((sampleName) => ({
      sampleName,
      sampleFile: `${sampleName}.wav`,
      sliceIndex: 129,
      start: 0,
      end: 0,
      sampleTrim: false,
      loopMode: 0,
      loopRepeats: 0,
      tune: 0,
    })),
    ...over,
  };
}

/** A drum kit track around `pads`. */
export function makeKit(pads: Pad[], samples: Track["samples"] = []): Track {
  return {
    index: 0,
    name: "Kit",
    kind: "drum",
    programType: 0,
    programName: "Kit",
    mute: false,
    volume: 1,
    pan: 0.5,
    transposition: 0,
    keygroupTranspose: 0,
    velocityScale: 1,
    pads,
    samples,
  };
}

/** `SampleFiles` from a table by file name; a name not in it is missing. */
export function sampleFilesOf(table: Record<string, WavInfo | "unreadable">, unavailable?: string): SampleFiles {
  return { get: (file) => table[file] ?? "missing", ...(unavailable && { unavailable }) };
}

/** What `sampleHeadersScript` prints on the MPC for these files: size, name and at most `HEADER_BYTES` bytes each. */
export function sampleStream(files: { name: string; bytes: Buffer }[]): Buffer {
  return Buffer.concat(
    files
      .flatMap((f) => [Buffer.from(`WAV\t${f.bytes.length}\t${f.name}\n`), f.bytes.subarray(0, HEADER_BYTES)])
      .concat(Buffer.from("END\n")),
  );
}
