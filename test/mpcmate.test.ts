import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PROTOCOL } from "../src/channel.ts";
import { execFileSync, spawnSync } from "node:child_process";

const lua = spawnSync("lua5.4", ["-v"]).status === 0;

test("007, 008: the script on the MPC, against a made-up MPC", { skip: !lua && "lua5.4 is not installed" }, () => {
  execFileSync("lua5.4", ["test/lua/mpcmate_test.lua"], { cwd: new URL("..", import.meta.url), stdio: "pipe" });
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
