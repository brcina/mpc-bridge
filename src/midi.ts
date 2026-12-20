/** The USB MIDI port of the MPC on Linux: found by the name of its sound card, held as the lock, requests and answers. */
import { closeSync, constants, openSync, readdirSync, readFileSync, readSync, writeSync } from "node:fs";
import { FetchFailure } from "./errors.ts";

/** The most a request may hold, as sent (percent-encoded); what 039 tried. */
export const MAX_REQUEST_BYTES = 16384;

/** The two letters after the manufacturer id: a request to the script, an answer from it. */
const REQUEST = 0x71;
const ANSWER = 0x61;
/** Manufacturer id for non-commercial use. */
const MANUFACTURER = 0x7d;

/** A raw MIDI device file: what is read and written, nothing else. */
export interface Device {
  /** Reads what is there; 0 when nothing is (yet). */
  read(into: Buffer): number;
  /** Writes as much as the device takes; 0 when it takes nothing now. */
  write(data: Buffer): number;
  close(): void;
}

export interface MidiEnv {
  /** `/proc/asound`: the sound cards and who holds their ports. */
  proc: string;
  /** `/dev/snd`: the device files. */
  dev: string;
  /** This process, for the owner check. */
  pid: number;
  openDevice: (path: string) => Device;
}

/** The device file as the kernel gives it: non-blocking, so that "nothing yet" is a result and not a wait. */
export function fileDevice(path: string): Device {
  const fd = openSync(path, constants.O_RDWR | constants.O_NONBLOCK);
  const codeOf = (err: unknown) => (err as NodeJS.ErrnoException).code;
  return {
    read(into) {
      try {
        return readSync(fd, into, 0, into.length, null);
      } catch (err) {
        if (codeOf(err) === "EAGAIN") return 0;
        throw err;
      }
    },
    write(data) {
      try {
        return writeSync(fd, data, 0, data.length, null);
      } catch (err) {
        if (codeOf(err) === "EAGAIN") return 0;
        throw err;
      }
    },
    close: () => closeSync(fd),
  };
}

export const REAL_MIDI_ENV: MidiEnv = {
  proc: "/proc/asound",
  dev: "/dev/snd",
  pid: process.pid,
  openDevice: fileDevice,
};

/** What came back for a request: the text of the answer, nothing, or a part of it. */
export type Reply = { kind: "answer"; text: string } | { kind: "none" } | { kind: "cut" };

export interface Port {
  /** Sends the request and waits for the message that carries `answer <id> …`; other answers are dropped. */
  request(id: string, text: string, timeoutMs: number): Promise<Reply>;
  /** Waits for a message that was not asked for (`ready`) and that `match` accepts. */
  waitFor(match: (text: string) => boolean, timeoutMs: number): Promise<string | undefined>;
  /** Throws away what lies in the port: a message from before is not an answer to what comes next. */
  drain(): void;
  close(): void;
}

/** Opens the port; `waitMs` is how long to wait for another program that holds it. */
export type OpenPort = (waitMs: number) => Promise<Port>;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** `%`, `'`, `\`, the line breaks and every byte outside 32 to 126 as `%XX`: the script pastes the message into Lua. */
export function encodeRequest(text: string): string {
  let out = "";
  for (const b of Buffer.from(text, "utf8")) {
    const plain = b >= 32 && b <= 126 && b !== 0x25 && b !== 0x27 && b !== 0x5c;
    out += plain ? String.fromCharCode(b) : `%${b.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return out;
}

/** The whole message for a request, or a refusal that names the size. Nothing is written here. */
export function requestMessage(text: string): Buffer {
  const body = encodeRequest(text);
  if (body.length > MAX_REQUEST_BYTES)
    throw new FetchFailure({ kind: "requestTooLarge", bytes: body.length, limit: MAX_REQUEST_BYTES });
  return Buffer.concat([Buffer.from([0xf0, MANUFACTURER, REQUEST]), Buffer.from(body, "latin1"), Buffer.from([0xf7])]);
}

/** Cuts the SysEx messages (without `F0` and `F7`) out of the bytes of a port; real-time bytes are dropped. */
export class SysexReader {
  private current: number[] | undefined;
  /** A SysEx message was broken off by a status byte; the port reads this and clears it. */
  cut = false;
  push(bytes: Uint8Array): Buffer[] {
    const messages: Buffer[] = [];
    for (const b of bytes) {
      if (b >= 0xf8) continue; // clock and the like may come between any two bytes
      if (b === 0xf0) {
        if (this.current) this.cut = true; // a new message before the old one ended
        this.current = [];
      } else if (b === 0xf7) {
        if (this.current) messages.push(Buffer.from(this.current));
        this.current = undefined;
      } else if (b >= 0x80) {
        // another message starts: this one is broken
        if (this.current) this.cut = true;
        this.current = undefined;
      } else this.current?.push(b);
    }
    return messages;
  }
}

/** Puts the parts of an answer together; a part out of order or missing makes it `cut`. */
class Assembler {
  private parts: string[] = [];
  private total = 0;
  /** Something of an answer arrived that never became whole. */
  cut = false;

  /** The text of a whole answer, or undefined while it is not whole. */
  push(message: Buffer): string | undefined {
    if (message[0] !== MANUFACTURER || message[1] !== ANSWER || message.length < 4) return undefined;
    const k = message[2]!;
    const n = message[3]!;
    if (k < 1 || n < 1 || k > n) {
      this.cut = true;
      return undefined;
    }
    if (k === 1) {
      if (this.parts.length > 0) this.cut = true; // the one before never ended
      this.parts = [];
      this.total = n;
    } else if (k !== this.parts.length + 1 || n !== this.total) {
      this.cut = true;
      this.parts = [];
      this.total = 0;
      return undefined;
    }
    this.parts.push(message.subarray(4).toString("latin1"));
    if (this.parts.length < this.total) return undefined;
    const text = this.parts.join("");
    this.parts = [];
    this.total = 0;
    this.cut = false; // a whole answer is there: what was broken before does not matter now
    return text;
  }

  reset(): void {
    this.parts = [];
    this.total = 0;
    this.cut = false;
  }

  get incomplete(): boolean {
    return this.cut || this.parts.length > 0;
  }
}

const isAnswerTo = (text: string, id: string) => text.split("\n").some((line) => line.startsWith(`answer ${id} `));
const isAnswer = (text: string) => text.split("\n").some((line) => line.startsWith("answer "));

const noCable = () => new FetchFailure({ kind: "noCable" });

/** A device that disappears (cable pulled) fails with these. */
const GONE = new Set(["ENODEV", "EIO", "ENXIO", "EBADF", "EPIPE"]);

class MidiPort implements Port {
  private readonly reader = new SysexReader();
  private readonly assembler = new Assembler();
  private inbox: string[] = [];
  private readonly chunk = Buffer.alloc(4096);

  private readonly device: Device;
  private readonly release: () => void;

  constructor(device: Device, release: () => void) {
    this.device = device;
    this.release = release;
  }

  /** Throws away what lies in the port: it is from before this program opened it. */
  drain(): void {
    for (let i = 0; i < 100 && this.poll(); i++);
    this.inbox = [];
    this.assembler.reset();
  }

  private guard<T>(call: () => T): T {
    try {
      return call();
    } catch (err) {
      if (GONE.has((err as NodeJS.ErrnoException).code ?? "")) throw noCable();
      throw err;
    }
  }

  /** Reads what is there once; true if anything was read. */
  private poll(): boolean {
    const n = this.guard(() => this.device.read(this.chunk));
    if (n <= 0) return false;
    for (const message of this.reader.push(this.chunk.subarray(0, n))) {
      const text = this.assembler.push(message);
      if (text !== undefined) this.inbox.push(text);
    }
    if (this.reader.cut) {
      this.reader.cut = false;
      this.assembler.cut = true;
    }
    return true;
  }

  /** False when the device did not take the whole message before the deadline: a send timeout, not a missing cable. */
  private async send(message: Buffer, deadline: number): Promise<boolean> {
    let sent = 0;
    while (sent < message.length) {
      const n = this.guard(() => this.device.write(message.subarray(sent)));
      sent += n;
      if (n === 0) {
        if (Date.now() > deadline) return false;
        await sleep(1);
      }
    }
    return true;
  }

  async request(id: string, text: string, timeoutMs: number): Promise<Reply> {
    const message = requestMessage(text);
    // what is lying there is from before: another program's answer, or one that came too late
    this.drain();
    const deadline = Date.now() + timeoutMs;
    // a message that did not go out is as good as no answer; part of it may have gone, so the caller says "late"
    if (!(await this.send(message, deadline))) return { kind: "none" };
    for (;;) {
      this.poll();
      const index = this.inbox.findIndex((t) => isAnswerTo(t, id));
      const mine = index < 0 ? undefined : this.inbox[index];
      // an answer to another request is dropped; what was not asked for stays for `waitFor`
      this.inbox = this.inbox.filter((t, i) => i !== index && !isAnswer(t));
      if (mine !== undefined) return { kind: "answer", text: mine };
      if (Date.now() >= deadline) return this.assembler.incomplete ? { kind: "cut" } : { kind: "none" };
      await sleep(2);
    }
  }

  async waitFor(match: (text: string) => boolean, timeoutMs: number): Promise<string | undefined> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      this.poll();
      const index = this.inbox.findIndex((t) => !isAnswer(t) && match(t));
      if (index >= 0) return this.inbox.splice(index, 1)[0];
      if (Date.now() >= deadline) return undefined;
      await sleep(2);
    }
  }

  private closed = false;

  /** Closing twice is closing once: the number of a closed device may belong to another file by then. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.device.close();
    } catch {
      // closing a device that is gone is no problem
    } finally {
      this.release();
    }
  }
}

/** The first sound card whose first MIDI device is a MPC (all models), by name and not by number. */
export function findCard(proc: string): number | undefined {
  let names: string[];
  try {
    names = readdirSync(proc);
  } catch {
    return undefined;
  }
  const cards = names
    .map((n) => /^card(\d+)$/.exec(n)?.[1])
    .filter((n): n is string => n !== undefined)
    .map(Number)
    .sort((a, b) => a - b);
  for (const card of cards) {
    try {
      if (readFileSync(`${proc}/card${card}/midi0`, "utf8").split("\n")[0]!.startsWith("MPC")) return card;
    } catch {
      // a card without a MIDI device
    }
  }
  return undefined;
}

/** Who holds the first port in and out, as `/proc/asound/card<N>/midi0` lists it; undefined for a port nobody holds. */
export function portOwners(text: string): { output?: number; input?: number } {
  const owners: { output?: number; input?: number } = {};
  let section: "output" | "input" | undefined;
  for (const line of text.split("\n")) {
    const head = /^(Output|Input) (\d+)\s*$/.exec(line);
    if (head) {
      section = head[2] === "0" ? (head[1] === "Output" ? "output" : "input") : undefined;
      continue;
    }
    const owner = /^\s*Owner PID\s*:\s*(\d+)/.exec(line);
    if (owner && section) owners[section] = Number(owner[1]);
  }
  return owners;
}

const openFailure = (err: unknown): FetchFailure | "busy" | undefined => {
  switch ((err as NodeJS.ErrnoException).code) {
    case "EACCES":
    case "EPERM":
      return new FetchFailure({ kind: "noPermission" });
    case "ENOENT":
    case "ENODEV":
    case "ENXIO":
      return noCable();
    case "EBUSY":
      return "busy";
    default:
      return undefined;
  }
};

/** Commands of this one program take turns: the owner check below cannot tell two of them apart. */
const turns = new WeakMap<MidiEnv, Promise<void>>();

/** Waits for the turn; the returned function gives it up. Undefined when it did not come within `waitMs`. */
async function takeTurn(env: MidiEnv, waitMs: number): Promise<(() => void) | undefined> {
  const before = turns.get(env) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((resolve) => (release = resolve));
  turns.set(
    env,
    before.then(() => mine),
  );
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<false>((resolve) => (timer = setTimeout(() => resolve(false), waitMs)));
  const got = await Promise.race([before.then(() => true as const), late]);
  clearTimeout(timer);
  if (got) return release;
  release();
  return undefined;
}

/**
 * Opens the first port of the MPC. The kernel hands out the first free of the three ports, and the script listens on
 * the first: the port is ours when the first one is held by this process; else it is closed and tried again every
 * 100 ms. That is also the lock between programs, for `waitMs`; inside this program the commands take turns.
 */
export async function openPort(env: MidiEnv, waitMs: number): Promise<Port> {
  const card = findCard(env.proc);
  if (card === undefined) throw noCable();
  const started = Date.now();
  const release = await takeTurn(env, waitMs);
  if (!release) throw new FetchFailure({ kind: "portBusy" });
  try {
    return await openFirst(env, card, started + waitMs, release);
  } catch (err) {
    release();
    throw err;
  }
}

async function openFirst(env: MidiEnv, card: number, deadline: number, release: () => void): Promise<Port> {
  const path = `${env.dev}/midiC${card}D0`;
  const procFile = `${env.proc}/card${card}/midi0`;
  let holder: number | undefined;
  for (;;) {
    let device: Device | undefined;
    try {
      // this open must stay synchronous: ALSA stores the id of the calling thread as the owner, and the check below
      // compares it with the process id (an `await` between open and check could move us to another thread)
      device = env.openDevice(path);
    } catch (err) {
      const failure = openFailure(err);
      if (failure === undefined) throw err;
      if (failure !== "busy") throw failure;
    }
    let owners: { output?: number; input?: number } = {};
    try {
      owners = portOwners(readFileSync(procFile, "utf8"));
    } catch (err) {
      // without this file nobody can tell whose the port is: fail now, with the reason, not after the whole wait
      device?.close();
      throw procFailure(err, procFile);
    }
    if (device && owners.output === env.pid && owners.input === env.pid) {
      const port = new MidiPort(device, release);
      try {
        port.drain();
      } catch (err) {
        // the device would stay open for as long as this process runs
        try {
          device.close();
        } catch {
          // already gone
        }
        throw err;
      }
      return port;
    }
    device?.close();
    holder = [owners.output, owners.input].find((p) => p !== undefined && p !== env.pid) ?? holder;
    if (Date.now() >= deadline)
      throw new FetchFailure({ kind: "portBusy", ...(holder !== undefined && { pid: holder }) });
    await sleep(100);
  }
}

/** A `/proc/asound` file that cannot be read: gone with the card is a missing cable, else its own cause. */
function procFailure(err: unknown, path: string): FetchFailure {
  const code = (err as NodeJS.ErrnoException).code ?? "";
  if (code === "ENOENT" || code === "ENODEV" || code === "ENXIO") return noCable();
  return new FetchFailure({ kind: "portUnreadable", path, problem: code || (err as Error).message });
}
