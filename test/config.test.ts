import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { configFile, loadConfig, DEFAULT_CONFIG } from "../src/config.ts";
import { FetchFailure } from "../src/errors.ts";
import { tempEnv } from "./helpers.ts";

function withConfig(content: string, extra: Record<string, string> = {}) {
  const env = tempEnv(extra, null);
  mkdirSync(dirname(configFile(env)), { recursive: true });
  writeFileSync(configFile(env), content);
  return env;
}

const problem = (env: ReturnType<typeof tempEnv>) => {
  try {
    loadConfig(env);
  } catch (err) {
    assert.ok(err instanceof FetchFailure);
    assert.equal(err.error.kind, "config");
    return err.error.kind === "config" ? err.error : undefined;
  }
  assert.fail("expected a config error");
};

test("003/D13: no config file means defaults", () => {
  assert.deepEqual(loadConfig(tempEnv({}, null)), DEFAULT_CONFIG);
});

test("003/D13: keys are read, the rest keeps defaults", () => {
  const c = loadConfig(withConfig(JSON.stringify({ host: "mpc", extraProjectDirs: ["/x/y"] })));
  assert.deepEqual(c, {
    host: "mpc",
    extraProjectDirs: ["/x/y"],
    connectTimeoutSeconds: 5,
    copyMaxAgeSeconds: 30,
    readOnly: false,
  });
});

test("003/D5: MPC_HOST overrides the config file", () => {
  assert.equal(loadConfig(withConfig(`{"host":"a"}`, { MPC_HOST: "root@b" })).host, "root@b");
  assert.equal(loadConfig(tempEnv({ MPC_HOST: "root@b" }, null)).host, "root@b");
});

test("003/D13: invalid config names the file and the problem", () => {
  const env = withConfig("{nope");
  assert.equal(problem(env)?.file, configFile(env));
  assert.match(problem(env)!.problem, /invalid JSON/);
  assert.match(problem(withConfig(`{"connectTimeoutSeconds":0}`))!.problem, /connectTimeoutSeconds/);
  assert.match(problem(withConfig(`{"cacheVersions":20}`))!.problem, /unknown key "cacheVersions"/);
  assert.match(problem(withConfig(`{"connectTimeoutSeconds":"5"}`))!.problem, /connectTimeoutSeconds/);
  assert.match(problem(withConfig(`{"extraProjectDirs":["rel"]}`))!.problem, /extraProjectDirs/);
  assert.match(problem(withConfig(`{"host":""}`))!.problem, /host/);
  assert.match(problem(withConfig(`{"hots":"x"}`))!.problem, /unknown key "hots"/);
  assert.match(problem(withConfig(`{"constructor":1}`))!.problem, /unknown key "constructor"/);
  assert.match(problem(withConfig(`[]`))!.problem, /JSON object/);
  assert.match(problem(withConfig(`{"copyMaxAgeSeconds":-1}`))!.problem, /copyMaxAgeSeconds/);
  assert.equal(loadConfig(withConfig(`{"copyMaxAgeSeconds":0}`)).copyMaxAgeSeconds, 0, "007/D5");
});

test("007/D14: readOnly is true or false, nothing else", () => {
  assert.equal(loadConfig(withConfig('{ "readOnly": true }')).readOnly, true);
  assert.equal(loadConfig(withConfig('{ "readOnly": false }')).readOnly, false);
  for (const bad of ['"yes"', "1", "null"])
    assert.throws(
      () => loadConfig(withConfig(`{ "readOnly": ${bad} }`)),
      (e: unknown) =>
        e instanceof FetchFailure &&
        e.error.kind === "config" &&
        /"readOnly" must be true or false/.test(e.error.problem),
    );
});
