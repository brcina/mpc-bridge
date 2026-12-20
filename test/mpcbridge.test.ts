import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PROTOCOL } from "../src/channel.ts";
import { execFileSync, spawnSync } from "node:child_process";

const lua = spawnSync("lua5.4", ["-v"]).status === 0;

test("007, 008: the script on the MPC, against a made-up MPC", { skip: !lua && "lua5.4 is not installed" }, () => {
  execFileSync("lua5.4", ["test/lua/mpcbridge_test.lua"], { cwd: new URL("..", import.meta.url), stdio: "pipe" });
});

test("008: the protocol number of the script and of the tool are the same", () => {
  const text = readFileSync(new URL("../script/mpcbridge.lua", import.meta.url), "utf8");
  assert.equal(Number(/^local VERSION = (\d+)/m.exec(text)?.[1]), PROTOCOL);
});
