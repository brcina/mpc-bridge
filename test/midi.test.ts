import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FetchFailure, type FetchError } from "../src/errors.ts";
import { describeError } from "../src/messages.ts";
import {
  encodeRequest,
  fileDevice,
  findCard,
  MAX_REQUEST_BYTES,
  openPort,
  portOwners,
  SysexReader,
  type Device,
  type MidiEnv,
} from "../src/midi.ts";

const PID = 4242;

/** A made-up `/proc/asound`: the cards given (number to first line of its `midi0`), and who holds the first port. */
function fakeProc(cards: Record<number, string>, owner: number | undefined = PID) {
  const proc = mkdtempSync(join(tmpdir(), "mpc-mate-proc-"));
  const holds = (pid: number | undefined) =>
    pid === undefined
      ? "Output 0\n  Tx bytes     : 0\nInput 0\n  Rx bytes     : 0\n"
      : `Output 0\n  Tx bytes     : 0\n  Owner PID    : ${pid}\nInput 0\n  Rx bytes     : 0\n  Owner PID    : ${pid}\nOutput 1\nInput 1\n`;
  for (const [n, name] of Object.entries(cards)) {
    mkdirSync(join(proc, `card${n}`));
    writeFileSync(join(proc, `card${n}`, "midi0"), `${name}\n\n${holds(owner)}`);
  }
  const hold = (n: number, pid: number | undefined) =>
    writeFileSync(join(proc, `card${n}`, "midi0"), `${cards[n]}\n\n${holds(pid)}`);
  return { proc, hold };
}

/** A device the test drives: what is written is kept, `reply` says what comes back for it. */
class FakeDevice implements Device {
  written: Buffer[] = [];
  incoming: number[] = [];
  closed = false;
  readFails?: string;
  reply: (message: Buffer) => Buffer[] = () => [];
  read(into: Buffer): number {
    if (this.readFails) throw Object.assign(new Error("gone"), { code: this.readFails });
    const n = Math.min(into.length, this.incoming.length);
    for (let i = 0; i < n; i++) into[i] = this.incoming.shift()!;
    return n;
  }
  write(data: Buffer): number {
    this.written.push(Buffer.from(data));
    for (const piece of this.reply(Buffer.from(data))) this.incoming.push(...piece);
    return data.length;
  }
  close() {
    this.closed = true;
  }
}

/** A message of the script: `F0 7D 61 k n body F7`. */
const part = (k: number, n: number, body: string) =>
  Buffer.concat([Buffer.from([0xf0, 0x7d, 0x61, k, n]), Buffer.from(body, "latin1"), Buffer.from([0xf7])]);
/** An answer cut into parts of `size` bytes. */
function answer(text: string, size = 4000): Buffer[] {
  const n = Math.max(1, Math.ceil(text.length / size));
  return Array.from({ length: n }, (_, i) => part(i + 1, n, text.slice(i * size, (i + 1) * size)));
}
/** The id of a request message `F0 7D 71 … F7`. */
const idOf = (message: Buffer) => /id = "([\w-]+)"/.exec(message.toString("latin1"))?.[1] ?? "?";

function setup(owner: number | undefined = PID) {
  const { proc, hold } = fakeProc({ 0: "HDA Intel PCH", 3: "MPC Live III MIDI 1" }, owner);
  const device = new FakeDevice();
  const opened: string[] = [];
  const env: MidiEnv = {
    proc,
    dev: "/fake/dev/snd",
    pid: PID,
    openDevice: (path) => {
      opened.push(path);
      return device;
    },
  };
  return { env, device, opened, hold };
}

const failure = async (p: Promise<unknown>): Promise<FetchError> => {
  try {
    await p;
  } catch (err) {
    assert.ok(err instanceof FetchFailure, String(err));
    return err.error;
  }
  assert.fail("expected a failure");
};

test("035/D1: the port is found by the name of the sound card, not by its number", async () => {
  const { env, opened } = setup();
  assert.equal(findCard(env.proc), 3);
  await openPort(env, 100);
  assert.deepEqual(opened, ["/fake/dev/snd/midiC3D0"]);
  // another MPC model counts too; the first one found is used
  const other = fakeProc({ 1: "Keystation", 2: "MPC X MIDI 1", 5: "MPC Live III MIDI 1" });
  assert.equal(findCard(other.proc), 2);
});

test("035/D1: without the MPC among the cards the cable is missing, at once", async () => {
  const { proc } = fakeProc({ 0: "HDA Intel PCH" });
  const started = Date.now();
  const error = await failure(
    openPort({ proc, dev: "/x", pid: PID, openDevice: () => assert.fail("not opened") }, 5000),
  );
  assert.deepEqual(error, { kind: "noCable" });
  assert.ok(Date.now() - started < 500);
  assert.deepEqual(
    await failure(
      openPort({ proc: join(proc, "none"), dev: "/x", pid: PID, openDevice: () => assert.fail("no") }, 5000),
    ),
    {
      kind: "noCable",
    },
  );
});

test("035: a device file that cannot be opened: no permission names the right, a vanished file the cable", async () => {
  const { env } = setup();
  const failing = (code: string): MidiEnv => ({
    ...env,
    openDevice: () => {
      throw Object.assign(new Error(code), { code });
    },
  });
  assert.deepEqual(await failure(openPort(failing("EACCES"), 100)), { kind: "noPermission" });
  assert.deepEqual(await failure(openPort(failing("ENOENT"), 100)), { kind: "noCable" });
  await assert.rejects(openPort(failing("EINVAL"), 100), { code: "EINVAL" }, "an error nobody knows is not hidden");
});

test("035: the owner of the port is read from /proc", () => {
  assert.deepEqual(
    portOwners("MPC\n\nOutput 0\n  Owner PID    : 12\nInput 0\n  Owner PID    : 13\nOutput 1\n  Owner PID    : 99\n"),
    {
      output: 12,
      input: 13,
    },
  );
  assert.deepEqual(portOwners("MPC\n\nOutput 0\n  Tx bytes     : 0\nInput 0\n"), {});
});

test("035: a port held by another program is waited for, then named with its pid", async () => {
  const { env, device, hold } = setup(777);
  const started = Date.now();
  const error = await failure(openPort(env, 350));
  assert.deepEqual(error, { kind: "portBusy", pid: 777 });
  assert.ok(Date.now() - started >= 300, "it waited");
  assert.equal(device.closed, true, "the port taken by mistake is given back");

  // the other program lets go while we wait
  setTimeout(() => hold(3, PID), 150);
  const port = await openPort(env, 3000);
  port.close();
});

test("035: a request is one message with nothing in it that breaks Lua", async () => {
  const { env, device } = setup();
  const port = await openPort(env, 100);
  const text = `return { id = "abc-1", cmd = "state", note = 'a\\b\n\r%é' }`;
  device.reply = (m) => answer(`answer ${idOf(m)} pong 4`);
  const reply = await port.request("abc-1", text, 1000);
  assert.deepEqual(reply, { kind: "answer", text: "answer abc-1 pong 4" });
  const sent = device.written[0]!;
  assert.deepEqual([...sent.subarray(0, 3)], [0xf0, 0x7d, 0x71]);
  assert.equal(sent[sent.length - 1], 0xf7);
  for (const b of sent.subarray(3, sent.length - 1)) {
    assert.ok(b >= 32 && b <= 126 && b !== 0x27 && b !== 0x5c, `byte ${b} could break the message`);
  }
  const decoded = decodeURIComponent(sent.subarray(3, sent.length - 1).toString("latin1"));
  assert.equal(decoded, text);
  assert.equal(encodeRequest("é"), "%C3%A9");
});

test("035: a request over 16 KB is not sent, and the size is named", async () => {
  const { env, device } = setup();
  const port = await openPort(env, 100);
  const text = `return { id = "big", notes = "${"x".repeat(MAX_REQUEST_BYTES)}" }`;
  const error = await failure(port.request("big", text, 1000));
  assert.equal(error.kind, "requestTooLarge");
  assert.ok(error.kind === "requestTooLarge" && error.bytes > MAX_REQUEST_BYTES && error.limit === MAX_REQUEST_BYTES);
  assert.deepEqual(device.written, []);
  // exactly 16 KB of the encoded body is allowed
  const fits = `${"x".repeat(MAX_REQUEST_BYTES - 40)}`;
  device.reply = (m) => answer(`answer ${idOf(m)} ok`);
  assert.equal((await port.request("fits", `id = "fits"${fits}`, 1000)).kind, "answer");
});

test("035: an answer of several parts is put together, also over 4096 bytes", async () => {
  const { env, device } = setup();
  const port = await openPort(env, 100);
  const long = Array.from({ length: 900 }, (_, i) => `name${i}=%C3%A9`).join(" ");
  const text = `state abc ${long}\nanswer abc state`;
  device.reply = () => answer(text);
  const reply = await port.request("abc", `id = "abc"`, 1000);
  assert.deepEqual(reply, { kind: "answer", text });
  assert.ok(text.length > 8000);
});

test("035: only the answer with the id of the request counts; real-time bytes are dropped", async () => {
  const { env, device } = setup();
  const port = await openPort(env, 100);
  device.reply = (m) => {
    const other = answer("answer someone-else pong 4")[0]!;
    const mine = answer(`answer ${idOf(m)} pong 4`)[0]!;
    // a clock byte inside the message, and one before it
    return [Buffer.from([0xf8]), other, Buffer.concat([mine.subarray(0, 6), Buffer.from([0xfe]), mine.subarray(6)])];
  };
  const reply = await port.request("mine", `id = "mine"`, 1000);
  assert.deepEqual(reply, { kind: "answer", text: "answer mine pong 4" });
  // an answer to another id alone is no answer
  device.reply = () => answer("answer other pong 4");
  assert.deepEqual(await port.request("mine2", `id = "mine2"`, 150), { kind: "none" });
});

test("035: no answer in time is `none`, an answer with a part missing is `cut`, and nothing of it is used", async () => {
  const { env, device } = setup();
  const port = await openPort(env, 100);
  const started = Date.now();
  assert.deepEqual(await port.request("a", `id = "a"`, 120), { kind: "none" });
  assert.ok(Date.now() - started >= 100);
  // part 1 and 3 of 3
  device.reply = (m) => {
    const parts = answer(`answer ${idOf(m)} ${"x".repeat(9000)}`);
    return [parts[0]!, parts[2]!];
  };
  assert.deepEqual(await port.request("b", `id = "b"`, 150), { kind: "cut" });
  // the last part is missing
  device.reply = (m) => answer(`answer ${idOf(m)} ${"x".repeat(9000)}`).slice(0, 2);
  assert.deepEqual(await port.request("c", `id = "c"`, 150), { kind: "cut" });
  // and the port still works after that
  device.reply = (m) => answer(`answer ${idOf(m)} pong 4`);
  assert.equal((await port.request("d", `id = "d"`, 500)).kind, "answer");
});

test("035: what is lying in the port from before is not taken for an answer", async () => {
  const { env, device } = setup();
  const port = await openPort(env, 100);
  device.incoming.push(...answer("answer old pong 4")[0]!, ...answer("ready 4 old")[0]!);
  device.reply = (m) => answer(`answer ${idOf(m)} pong 4`);
  assert.equal((await port.request("new", `id = "new"`, 500)).kind, "answer");
  assert.equal(await port.waitFor((t) => t.startsWith("ready"), 100), undefined);
});

test("035: what lay in the port before it was opened is not taken for a `ready`", async () => {
  const { env, device } = setup();
  device.incoming.push(...answer("ready 4 old")[0]!);
  const port = await openPort(env, 100);
  assert.equal(await port.waitFor((t) => t.startsWith("ready"), 100), undefined);
});

test("035: a message that was not asked for (`ready`) is found by waitFor, also when it came with the answer", async () => {
  const { env, device } = setup();
  const port = await openPort(env, 100);
  device.reply = (m) => [...answer(`answer ${idOf(m)} reloading`), ...answer("ready 4 abc123")];
  const reply = await port.request("r", `id = "r"`, 500);
  assert.deepEqual(reply, { kind: "answer", text: "answer r reloading" });
  assert.equal(await port.waitFor((t) => t.startsWith("ready 4 "), 500), "ready 4 abc123");
  // nothing more comes
  assert.equal(await port.waitFor((t) => t.startsWith("ready"), 100), undefined);
  // and one that comes later
  setTimeout(() => device.incoming.push(...answer("reload failed first")[0]!), 50);
  assert.equal(await port.waitFor((t) => t.startsWith("reload failed"), 1000), "reload failed first");
});

test("035: a cable pulled during a request is a missing cable", async () => {
  const { env, device } = setup();
  const port = await openPort(env, 100);
  device.readFails = "ENODEV";
  assert.deepEqual(await failure(port.request("x", `id = "x"`, 500)), { kind: "noCable" });
  assert.deepEqual(await failure(port.waitFor(() => true, 500)), { kind: "noCable" });
});

test("035: closing gives the device back", async () => {
  const { env, device } = setup();
  const port = await openPort(env, 100);
  port.close();
  assert.equal(device.closed, true);
});

test("035: the reader cuts SysEx out of a stream and drops what is broken", () => {
  const r = new SysexReader();
  assert.deepEqual(r.push(Buffer.from([0x90, 60, 100, 0xf0, 1, 2])), []);
  assert.deepEqual(
    r.push(Buffer.from([3, 0xf7, 0xf0, 9, 0x90, 5, 0xf7, 0xf0, 7, 0xf7])).map((m) => [...m]),
    [[1, 2, 3], [7]],
    "a status byte inside a message ends it without a result",
  );
});

test("035: the device file of the real default reads and writes without blocking (a plain file stands in)", () => {
  const dir = mkdtempSync(join(tmpdir(), "mpc-mate-dev-"));
  const file = join(dir, "midiC9D0");
  writeFileSync(file, "");
  const device = fileDevice(file);
  const buffer = Buffer.alloc(16);
  assert.equal(device.read(buffer), 0, "nothing yet is 0, not a wait");
  assert.equal(device.write(Buffer.from([1, 2, 3])), 3);
  device.close();
  assert.deepEqual([...readFileSync(file)], [1, 2, 3]);
  assert.throws(() => fileDevice(join(dir, "missing")), { code: "ENOENT" });
});

test("035: commands of one program take turns, though the owner check cannot tell them apart", async () => {
  const { env, device } = setup();
  const first = await openPort(env, 100);
  const second = openPort(env, 3000);
  let got = false;
  void second.then(() => (got = true));
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(got, false, "the second waits while the first holds the port");
  first.close();
  const port = await second;
  assert.equal(got, true);
  port.close();
  assert.equal(device.closed, true);
  // one that waits too long is told that the port is busy
  const holder = await openPort(env, 100);
  assert.deepEqual(await failure(openPort(env, 150)), { kind: "portBusy" });
  holder.close();
  const after = await openPort(env, 100);
  after.close();
});

test("035: a device that does not take the request until the deadline is a send timeout, not a missing cable", async () => {
  const { env, device } = setup();
  const port = await openPort(env, 100);
  device.write = () => 0; // the buffer of the device stays full
  const started = Date.now();
  assert.deepEqual(await port.request("x", `id = "x"`, 80), { kind: "none" });
  assert.ok(Date.now() - started >= 70);
  // only the codes of a device that went are a missing cable
  device.write = () => {
    throw Object.assign(new Error("gone"), { code: "ENODEV" });
  };
  assert.deepEqual(await failure(port.request("y", `id = "y"`, 80)), { kind: "noCable" });
});

test("035: a status byte inside a SysEx marks the reader as cut; a request starts clean and a whole answer after a cut one counts", async () => {
  const r = new SysexReader();
  assert.equal(r.cut, false);
  r.push(Buffer.from([0xf0, 1, 2, 0x90, 60, 100, 0xf7]));
  assert.equal(r.cut, true, "a note on in the middle of a SysEx");
  r.cut = false;
  r.push(Buffer.from([0x90, 60, 100, 0xf8, 0xf0, 1, 0xf7]));
  assert.equal(r.cut, false, "a status byte outside a SysEx and real-time bytes cut nothing");
  r.push(Buffer.from([0xf0, 1, 0xf0, 2, 0xf7]));
  assert.equal(r.cut, true, "a new message before the old one ended");

  const { env, device } = setup();
  const port = await openPort(env, 100);
  // the answer is broken off by a status byte, and never arrives whole: `cut`, not `none`
  device.reply = (m) => [
    Buffer.from([0xf0, 0x7d, 0x61, 1, 1, ...Buffer.from(`answer ${idOf(m)} pong`), 0x90, 1, 2, 0xf7]),
  ];
  assert.deepEqual(await port.request("a", `id = "a"`, 100), { kind: "cut" });
  // the next one is whole: it counts, and the broken one is forgotten
  device.reply = (m) => answer(`answer ${idOf(m)} pong 4`);
  assert.equal((await port.request("b", `id = "b"`, 500)).kind, "answer");
  device.reply = () => [];
  assert.deepEqual(await port.request("c", `id = "c"`, 80), { kind: "none" });
});

test("035: a cut answer followed by another whole message in the same request is still `cut`", async () => {
  const { env, device } = setup();
  const port = await openPort(env, 100);
  device.reply = (m) => {
    // the whole message, for another request, comes a little later: in a read of its own
    setTimeout(() => device.incoming.push(...answer("answer other pong 4")[0]!), 30);
    return [Buffer.from([0xf0, 0x7d, 0x61, 1, 1, ...Buffer.from(`answer ${idOf(m)} pong`), 0x90, 1, 2, 0xf7])];
  };
  assert.deepEqual(await port.request("a", `id = "a"`, 100), { kind: "cut" });
});

test("035: the message of a busy port also names our own earlier command", () => {
  for (const target of ["cli", "mcp"] as const) {
    assert.equal(
      describeError({ kind: "portBusy", pid: 777 }, target).message,
      "Another program, or another command of mpc-mate, is still using the USB MIDI port of the MPC (pid 777).",
    );
  }
  assert.match(
    describeError({ kind: "portBusy" }, "cli").message,
    /^Another program, or another command of mpc-mate, is still using the USB MIDI port of the MPC\.$/,
  );
});

test("035: closing twice closes the device once", async () => {
  const { env, device } = setup();
  let closes = 0;
  device.close = () => void closes++;
  const port = await openPort(env, 100);
  port.close();
  port.close();
  assert.equal(closes, 1, "the number of a closed device may be another file's by the second time");
});

test("035: if the first drain fails the device is closed again and the failure is passed on", async () => {
  const { env, device } = setup();
  device.readFails = "EIO";
  assert.deepEqual(await failure(openPort(env, 100)), { kind: "noCable" });
  assert.equal(device.closed, true);
  // the turn is given back: the next open is not left waiting
  device.readFails = undefined;
  device.closed = false;
  (await openPort(env, 100)).close();
});

test("035: a /proc file that cannot be read fails at once with its own cause, and the device is closed", async () => {
  const { env, device } = setup();
  const file = join(env.proc, "card3", "midi0");
  const open = env.openDevice;
  env.openDevice = (path) => {
    rmSync(file);
    mkdirSync(file); // reading a folder: EISDIR
    return open(path);
  };
  const started = Date.now();
  assert.deepEqual(await failure(openPort(env, 5000)), { kind: "portUnreadable", path: file, problem: "EISDIR" });
  assert.ok(Date.now() - started < 1000, "not after the whole wait");
  assert.equal(device.closed, true);
  assert.match(
    describeError({ kind: "portUnreadable", path: file, problem: "EISDIR" }, "cli").message,
    /Cannot read .*EISDIR/,
  );
});
