import { test } from "node:test";
import { execFileSync, spawnSync } from "node:child_process";

const lua = spawnSync("lua5.4", ["-v"]).status === 0;

test("007: the script on the MPC, against a made-up MPC", { skip: !lua && "lua5.4 is not installed" }, () => {
  execFileSync("lua5.4", ["test/lua/mpcbridge_test.lua"], { cwd: new URL("..", import.meta.url), stdio: "pipe" });
});
