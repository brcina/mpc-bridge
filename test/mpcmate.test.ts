import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PROTOCOL, requestText } from "../src/channel.ts";
import { encodeRequest } from "../src/midi.ts";
import { planWrite } from "../src/write.ts";
import { execFileSync, spawnSync } from "node:child_process";

const lua = spawnSync("lua5.4", ["-v"]).status === 0;

test("007, 008: the script on the MPC, against a made-up MPC", { skip: !lua && "lua5.4 is not installed" }, () => {
  execFileSync("lua5.4", ["test/lua/mpcmate_test.lua"], { cwd: new URL("..", import.meta.url), stdio: "pipe" });
});

test("035: a request as the tool encodes it is what the script reads (a nasty name, 256 notes)", { skip: !lua && "lua5.4 is not installed" }, () => {
  // the same name is in test/lua/mpcmate_test.lua: quote, backslash, LF, CR, percent, double quote, umlaut
  const name = "a'b\\c\n\r%\"ü";
  const notes = Array.from({ length: 256 }, (_, i) => ({
    note: 36 + (i % 48),
    start: i / 16,
    length: 0.0625,
    velocity: 1 + (i % 127),
  }));
  const { fields } = planWrite({ track: name, scene: 2, beats: 16, name, notes });
  const body = encodeRequest(requestText("contract1", "write", fields));
  for (const byte of Buffer.from(body, "latin1")) {
    assert.ok(byte >= 32 && byte < 127 && ![0x27, 0x5c].includes(byte), `byte ${byte} would break the message`);
  }
  const file = join(mkdtempSync(join(tmpdir(), "mpc-mate-contract-")), "request.txt");
  writeFileSync(file, body, "latin1");
  const out = execFileSync("lua5.4", ["test/lua/mpcmate_test.lua", file], {
    cwd: new URL("..", import.meta.url),
    stdio: "pipe",
  }).toString();
  assert.match(out, /ok {2}a request from the real encoder of the tool is read/);
  assert.match(out, /ok {2}track and clip name arrive byte for byte/);
});

test("008: the protocol number of the script and of the tool are the same", () => {
  const text = readFileSync(new URL("../src/mpc/mpcmate.lua", import.meta.url), "utf8");
  assert.equal(Number(/^local VERSION = (\d+)/m.exec(text)?.[1]), PROTOCOL);
});

test("035/D1: the .ini names USB MIDI Port 1, in and out, and no DIN port", () => {
  const ini = readFileSync(new URL("../src/mpc/mpcmate.ini.in", import.meta.url), "utf8");
  assert.match(ini, /^input=USB MIDI Port 1$/m);
  assert.match(ini, /^output=USB MIDI Port 1$/m);
  assert.doesNotMatch(ini, /DIN/);
});

test("035: the script has no command file and no timer that looks for one", () => {
  const text = readFileSync(new URL("../src/mpc/mpcmate.lua", import.meta.url), "utf8");
  assert.doesNotMatch(text, /loadfile|command\.lua|\/tmp\/mpc-mate/);
  assert.doesNotMatch(text, /timer\.Start\(1000\)/);
});
