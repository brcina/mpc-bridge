import { test } from "node:test";
import { existsSync, globSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import {
  type Api,
  loadApi,
  loadNotes,
  luaReference,
  type Notes,
  REFERENCE_PATH,
  staleNotes,
} from "../scripts/lua-api/reference.ts";

const api: Api = {
  firmware: "2",
  seen: "1",
  tables: {
    "mpc.a": {
      functions: {
        Save: { params: [{ name: "path", type: "string" }, { name: null }], returns: "boolean" },
        Odd: {},
        GetBPM: { property: "BPM" },
        SetBPM: { property: "BPM" },
        GetSwing: { property: "Swing", program: true },
        SetSwing: { property: "Swing", program: true },
      },
      properties: { BPM: { program: true }, Solo: { program: false } },
    },
    "mpc.b": { functions: { Go: { params: [], returns: "nothing" } }, properties: {} },
    "mpc.c": { functions: { Go: { params: [], returns: "nothing" } }, properties: {} },
  },
  unseen: { Files: { Read: { params: [{ name: "path", type: "string" }], returns: "list of integer" } } },
};
const notes: Notes = {
  "mpc.a": {
    about: "About a.",
    text: { Save: "Saves a|b.", BPM: "Tempo." },
    tests: {
      Save: [
        { call: "Save()", result: "Boom.", status: "crash", by: "me", device: "D", firmware: "2", date: "2026-01-01" },
      ],
    },
  },
};
/** The Markdown without the padding of the tables. */
const flat = async (n: Notes = notes) => (await luaReference(api, n)).replace(/ +/g, " ");

test("028/D1: docs/lua-api/reference.md is up to date (npm run lua-api)", async () => {
  assert.equal(readFileSync(REFERENCE_PATH, "utf8"), await luaReference(loadApi(), loadNotes()), "run npm run lua-api");
});

test("028/D2: an entry shows arguments, types and where they come from", async () => {
  const doc = await flat();
  assert.ok(doc.includes("| `Save(path: string, ?) → boolean` | Saves a\\|b. | seen, program, tested |"), doc);
  assert.ok(doc.includes("| `Go()` | _Not described yet._ | seen, program |"));
  assert.ok(doc.includes("💥 **Crash:** `Save()`: Boom. _(me, D, 2, 2026-01-01)_"));
});

test("028/D8: missing arguments and functions no script has seen are marked", async () => {
  const doc = await flat();
  assert.ok(doc.includes("| `Odd(…)` | _Arguments not found in the program._ _Not described yet._ | seen |"), doc);
  const [before, after] = doc.split("## In the program, not seen by a script");
  assert.ok(!before!.includes("Read("));
  assert.ok(after!.includes("| `Read(path: string) → list of integer` | _Not described yet._ | program |"));
});

test("028/D10: a property and its Get/Set functions are one entry", async () => {
  const doc = await flat();
  assert.ok(doc.includes("| `BPM` property, also `GetBPM`, `SetBPM` | Tempo. | seen, program |"), doc);
  assert.ok(
    doc.includes("| `Solo` property | | seen |") || doc.includes("| `Solo` property | _Not described yet._ | seen |"),
  );
  assert.ok(doc.includes("| `GetSwing`, `SetSwing` |"));
  assert.equal(doc.match(/SetSwing/g)!.length, 1);
});

test("028: a table equal to an earlier one refers to it", async () => {
  assert.ok((await flat()).includes("### `mpc.c`\n\nThe same functions as `mpc.b`."));
});

test("028: the contents show chapters and the tables as a tree", async () => {
  const t = { functions: {}, properties: {} };
  const names = [
    "mpc",
    "mpc.new",
    "mpc.tracks",
    "mpc.tracks.all",
    "mpc.tracks.all[i]",
    "mpc.clipMatrixAperture",
    "dev",
  ];
  const tree = { ...api, tables: Object.fromEntries(names.map((n) => [n, t])) };
  const doc = await luaReference(tree, { "mpc.tracks.all[i]": { short: "one track" } });
  const toc = doc.split("## Contents")[1]!.split("\n## ")[0]!;
  assert.deepEqual(
    toc
      .split("\n")
      .filter((l) => /^ *- /.test(l))
      .map((l) => l.replaceAll("**", "").replace(/^(- .*\)): .*/, "$1")),
    [
      "- [Your own script](#your-own-script)",
      "  - [`dev`](#dev)",
      "- [Tracks](#tracks)",
      "  - [`mpc.tracks`](#mpctracks)",
      "    - [`.all`](#mpctracksall)",
      "      - [`[i]`](#mpctracksalli): one track",
      "- [Clips](#clips)",
      "  - [`mpc.clipMatrixAperture`](#mpcclipmatrixaperture)",
      "- [Project and app](#project-and-app)",
      "  - [`mpc`](#mpc)",
      "  - [`mpc.new`](#mpcnew)",
      "- [In the program, not seen by a script](#in-the-program-not-seen-by-a-script)",
      "  - [`Files`](#files)",
    ],
  );
});

test("028: every link of the contents leads to a heading, every table has a few words there", () => {
  const doc = readFileSync(REFERENCE_PATH, "utf8");
  const slug = (h: string) =>
    h
      .toLowerCase()
      .replace(/[`.,<>[\]]/g, "")
      .replaceAll(" ", "-");
  const headings = [...doc.matchAll(/^##+ (.+)$/gm)].map((m) => slug(m[1]!)).filter((h) => h !== "contents");
  const links = [...doc.matchAll(/^ *- \[.+\]\(#(.+?)\)(.*)$/gm)];
  assert.equal(new Set(headings).size, headings.length, "two headings with the same anchor");
  assert.deepEqual(
    links.map((m) => m[1]),
    headings,
  );
  assert.deepEqual(
    links.filter((m) => !m[2]).map((m) => m[1]),
    [],
  );
});

test("028/D3: a note for something that does not exist is reported and left out", async () => {
  const stale: Notes = {
    "mpc.a": {
      text: { Gone: "x" },
      tests: { Lost: [{ result: "Stale result", status: "ok", by: "x", device: "x", firmware: "x" }] },
    },
    "mpc.gone": { about: "Stale table" },
    Files: { tests: { Old: [] } },
  };
  assert.deepEqual(staleNotes(api, stale), ["mpc.a: Gone", "mpc.a: Lost", "mpc.gone", "Files: Old"]);
  assert.doesNotMatch(await luaReference(api, stale), /Gone|Lost|Stale/);
});

test("028/D3: notes.json describes nothing that is gone", () => {
  assert.deepEqual(staleNotes(loadApi(), loadNotes()), []);
});

test("028/D7: every entry has a description", () => {
  assert.doesNotMatch(readFileSync(REFERENCE_PATH, "utf8"), /Not described yet/);
});

test("028/D2: the crashes of 006 are in the reference", () => {
  const exporter = loadNotes()["mpc.exporter"]!.tests!;
  assert.equal(exporter.ExportSequence![0]!.status, "crash");
  assert.equal(exporter.ExportSong![0]!.status, "crash");
});

// Needs the files that stay on the machine of whoever ran the extraction (ADR 0005), so it skips elsewhere
const cache = join(homedir(), ".cache/mpc-bridge/firmware");
const local = globSync(join(cache, "*/registrations.json"));
test("028/D5: no text of Akai and no salt in the published files", { skip: local.length === 0 }, () => {
  const files = ["README.md", "reference.md", "api.json", "notes.json"].map(
    (f) => new URL(`../docs/lua-api/${f}`, import.meta.url),
  );
  const words = (s: string) => s.toLowerCase().match(/[\w.]+/g) ?? [];
  const RUN = 7;
  const runs = (s: string) =>
    words(s)
      .map((_, i, w) => w.slice(i, i + RUN))
      .filter((r) => r.length === RUN)
      .map((r) => r.join(" "));
  const published = new Set(files.flatMap((f) => runs(readFileSync(f, "utf8"))));
  type Registered = { tables: [string, string][]; entries: { help: string }[]; texts: { help: string }[] };
  const found = local.flatMap((f) =>
    Object.values(JSON.parse(readFileSync(f, "utf8")) as Record<string, Registered>)
      .flatMap((r) => [...r.tables.map((t) => t[1]), ...[...r.entries, ...r.texts].map((e) => e.help)])
      .flatMap(runs)
      .filter((r) => published.has(r)),
  );
  assert.deepEqual(found, []);
  const salt = join(homedir(), ".config/mpc-bridge/salt");
  if (existsSync(salt)) {
    const secret = readFileSync(salt, "utf8").trim();
    assert.ok(
      files.every((f) => !readFileSync(f, "utf8").includes(secret)),
      "the salt is in a published file",
    );
  }
});
