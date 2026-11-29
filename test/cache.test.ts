import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { listCached, lookupFresh, storeState } from "../src/cache.ts";
import { tempEnv } from "./helpers.ts";

const root = () => tempEnv().XDG_CACHE_HOME!;
const dev = (mtime: number, size = 10) => ({ path: "/media/a/Projects/S.xpj", mtime, size });

test("003/D8: the same content twice is stored once, UTC file name with kind", () => {
  const r = root();
  const a = storeState(r, "k1", "drive 1", "S", "saved", dev(1_000_000_000), Buffer.from("one"), 20);
  const b = storeState(r, "k1", "drive 1", "S", "saved", dev(1_000_000_100), Buffer.from("one"), 20);
  assert.equal(a.path, b.path);
  assert.match(a.path, /projects\/k1\/S\/20010909T014640Z_saved\.xpj$/);
  assert.equal(readdirSync(dirname(a.path)).filter((f) => f.endsWith(".xpj")).length, 1);
});

test("003/D8: unchanged mtime and size skip the transfer, a deduped state updates the observed values", () => {
  const r = root();
  assert.equal(lookupFresh(r, "d", "S", dev(5)), undefined);
  const a = storeState(r, "d", "d", "S", "saved", dev(5), Buffer.from("one"), 20);
  assert.equal(lookupFresh(r, "d", "S", dev(5))?.path, a.path);
  assert.equal(lookupFresh(r, "d", "S", dev(6)), undefined);
  assert.equal(lookupFresh(r, "d", "S", dev(5, 11)), undefined);
  storeState(r, "d", "d", "S", "saved", dev(6), Buffer.from("one"), 20);
  assert.equal(lookupFresh(r, "d", "S", dev(6))?.path, a.path);
});

test("003/D8: 21 different states leave 20, the oldest go first", () => {
  const r = root();
  let last;
  for (let i = 1; i <= 21; i++) last = storeState(r, "d", "d", "S", "saved", dev(1000 + i), Buffer.from(`v${i}`), 20);
  const files = readdirSync(dirname(last!.path)).filter((f) => f.endsWith(".xpj"));
  assert.equal(files.length, 20);
  assert.ok(!files.some((f) => f.startsWith("19700101T001641Z")));
  assert.equal(listCached(r)[0]!.mtime, 1021);
});

test("003/D15: the same name on two drives keeps separate histories", () => {
  const r = root();
  storeState(r, "k1", "drive 1", "S", "saved", dev(10), Buffer.from("x"), 20);
  storeState(r, "k2", "drive 2", "S", "autosave", dev(20), Buffer.from("y"), 20);
  const cached = listCached(r);
  assert.deepEqual(cached.map((c) => `${c.drive}:${c.kind}`), ["drive 2:autosave", "drive 1:saved"]);
});

test("003/D10: listCached gives the newest state per project, an empty or damaged cache gives none", () => {
  const r = root();
  assert.deepEqual(listCached(r), []);
  storeState(r, "d", "d", "S", "saved", dev(10), Buffer.from("a"), 20);
  const newer = storeState(r, "d", "d", "S", "autosave", dev(30), Buffer.from("b"), 20);
  const cached = listCached(r);
  assert.equal(cached.length, 1);
  assert.equal(cached[0]!.path, newer.path);
  assert.ok(existsSync(newer.path));
});

test("003/D8: a state with a smaller mtime is found again, and pruning never removes the state just stored", () => {
  const r = root();
  for (const t of [300, 200, 100]) storeState(r, "d", "d", "S", "saved", dev(t), Buffer.from(`v${t}`), 3);
  const older = storeState(r, "d", "d", "S", "saved", dev(50), Buffer.from("v50"), 3);
  assert.ok(existsSync(older.path));
  assert.equal(lookupFresh(r, "d", "S", dev(50))?.path, older.path);
  assert.equal(readdirSync(dirname(older.path)).filter((f) => f.endsWith(".xpj")).length, 3);
});

test("003/D8: lookupFresh returns the entry of the observed file, not the newest by mtime", () => {
  const r = root();
  const newer = storeState(r, "d", "d", "S", "saved", { path: "/p/x/S.xpj", mtime: 900, size: 1 }, Buffer.from("x"), 20);
  const other = storeState(r, "d", "d", "S", "saved", { path: "/p/y/S.xpj", mtime: 100, size: 1 }, Buffer.from("y"), 20);
  assert.equal(lookupFresh(r, "d", "S", { path: "/p/y/S.xpj", mtime: 100, size: 1 })?.path, other.path);
  assert.equal(lookupFresh(r, "d", "S", { path: "/p/y/S.xpj", mtime: 100, size: 1 })?.path === newer.path, false);
});

test("003/D10: a damaged index.json counts as an empty cache", () => {
  const r = root();
  const a = storeState(r, "d", "d", "S", "saved", dev(5), Buffer.from("one"), 20);
  writeFileSync(join(dirname(a.path), "index.json"), "{ not json");
  assert.deepEqual(listCached(r), []);
  assert.equal(lookupFresh(r, "d", "S", dev(5)), undefined);
  const b = storeState(r, "d", "d", "S", "saved", dev(5), Buffer.from("one"), 20);
  assert.equal(listCached(r)[0]!.path, b.path);
});
