import { test } from "node:test";
import assert from "node:assert/strict";
import { buildProjects, chooseByName, decodeXmlEntities, parseListing } from "../src/projects.ts";
import { listingText, local } from "./helpers.ts";

const A = "/media/disk-a/Projects";
const B = "/media/disk-b/Projects";
const mounts: [string, string][] = [
  ["/media/disk-b", ""],
  ["/media/disk-a", ""],
];

const files = [
  { path: `${A}/Berlin-35.xpj`, mtime: local(2026, 11, 28, 11, 21) },
  { path: `${A}/Berlin-35_[AutoSave]/Berlin-35.xpj`, mtime: local(2026, 11, 28, 9, 0) },
  { path: `${A}/Berlin-34.xpj`, mtime: local(2026, 11, 28, 17, 39) },
  { path: `${A}/Berlin-34_[AutoSave]/Berlin-34.xpj`, mtime: local(2026, 11, 28, 18, 11) },
  { path: `${A}/trap-template.xpj`, mtime: local(2026, 11, 28, 15, 17) },
  { path: `${A}/#1 candidates/Cand idate.xpj`, mtime: local(2026, 11, 1) },
  { path: `${B}/Berlin-35.xpj`, mtime: local(2026, 10, 2, 19, 40) },
  { path: `${B}/Only-Auto_[AutoSave]/Only-Auto.xpj`, mtime: local(2026, 9, 1) },
  { path: "/nvme/MPC Documents/Projects/Internal.xpj", mtime: local(2026, 8, 1) },
];

test("003/D15: pairs AutoSave, one project per drive and name, newest first", () => {
  const { projects } = buildProjects(parseListing(listingText("", mounts, files)));
  assert.deepEqual(
    projects.map((p) => `${p.name}@${p.drive}`),
    [
      "Berlin-34@drive 1",
      "trap-template@drive 1",
      "Berlin-35@drive 1",
      "Cand idate@drive 1",
      "Berlin-35@drive 2",
      "Only-Auto@drive 2",
      "Internal@internal",
    ],
  );
});

test("003/D11: the newer of saved and AutoSave is the state, saved wins", () => {
  const { projects } = buildProjects(parseListing(listingText("", mounts, files)));
  const by = (n: string, d: string) => projects.find((p) => p.name === n && p.drive === d)!;
  assert.equal(by("Berlin-35", "drive 1").state.kind, "saved");
  assert.equal(by("Berlin-34", "drive 1").state.kind, "autosave");
  assert.equal(by("Only-Auto", "drive 2").state.kind, "autosave");
  assert.equal(by("Only-Auto", "drive 2").saved, undefined);
});

test("003/D17: drive labels: label, internal, drive N", () => {
  const withLabel: [string, string][] = [
    ["/media/disk-a", "SSD Songs"],
    ["/media/disk-b", ""],
  ];
  const { projects } = buildProjects(parseListing(listingText("", withLabel, files)));
  const drives = new Set(projects.map((p) => p.drive));
  // 020/D7: numbered among the unlabelled drives only
  assert.deepEqual([...drives].sort(), ["SSD Songs", "drive 1", "internal"]);
});

test("003/D2: open project by saved or AutoSave path; unknown path is openNotFound", () => {
  const byAuto = buildProjects(parseListing(listingText(`${A}/Berlin-34_[AutoSave]/Berlin-34.xpj`, mounts, files)));
  assert.equal(byAuto.open?.name, "Berlin-34");
  const bySaved = buildProjects(parseListing(listingText(`${B}/Berlin-35.xpj`, mounts, files)));
  assert.equal(bySaved.open?.drive, "drive 2");
  const gone = buildProjects(parseListing(listingText("/media/gone/Projects/Old & New.xpj", mounts, files)));
  assert.equal(gone.open, undefined);
  assert.equal(gone.openNotFound, "Old & New");
  const none = buildProjects(parseListing(listingText("", mounts, files)));
  assert.equal(none.open, undefined);
  assert.equal(none.openNotFound, undefined);
});

test("003/D2: CurrentProject value is XML-decoded", () => {
  assert.equal(decodeXmlEntities("/a/Tom &amp; Jerry &#38; &#x41;&quot;"), `/a/Tom & Jerry & A"`);
  assert.equal(parseListing("CURRENT\t/m/A &amp; B.xpj\n").current, "/m/A & B.xpj");
});

test("003/D2: same name twice on one drive: the open one is kept, else the newest", () => {
  const dup = [
    { path: `${A}/x/Song.xpj`, mtime: 100 },
    { path: `${A}/y/Song.xpj`, mtime: 200 },
  ];
  const newest = buildProjects(parseListing(listingText("", mounts, dup)));
  assert.equal(newest.projects.length, 1);
  assert.equal(newest.projects[0]!.mtime, 200);
  const open = buildProjects(parseListing(listingText(`${A}/x/Song.xpj`, mounts, dup)));
  assert.equal(open.projects.length, 1);
  assert.equal(open.open?.mtime, 100);
});

test("003/D2: listing parser skips malformed lines, paths with tabs and the fragments of paths with newlines", () => {
  const text =
    "CURRENT\t\nXPJ\t1\t2\t/media/a/Projects/ok.xpj\nXPJ\t1\t2\t/media/a/Projects/ta\tb.xpj\nXPJ\tx\t2\t/m/y.xpj\nXPJ\t1\t2\t/media/a/Projects/foo\nbar.xpj\nrubbish\n";
  assert.deepEqual(
    parseListing(text).files.map((f) => f.path),
    ["/media/a/Projects/ok.xpj"],
  );
});

test("003/D14: only the exact name is chosen, case-insensitive; partial names are only suggested", () => {
  const items = [
    { name: "Berlin-35", mtime: 3 },
    { name: "Berlin-34", mtime: 2 },
    { name: "Berlin", mtime: 1 },
    { name: "Berlin-35-Test", mtime: 9 },
  ];
  assert.deepEqual(chooseByName(items, "berlin"), { kind: "found", item: items[2] });
  assert.deepEqual(chooseByName(items, "BERLIN-35"), { kind: "found", item: items[0] });
  // the case found on the device: one partial match is a suggestion, not a choice
  assert.deepEqual(chooseByName(items.slice(1), "berlin-35"), { kind: "notFound", similar: ["Berlin-35-Test"] });
  assert.deepEqual(chooseByName(items, "-3"), {
    kind: "notFound",
    similar: ["Berlin-34", "Berlin-35", "Berlin-35-Test"],
  });
  assert.deepEqual(chooseByName(items, "nope"), { kind: "notFound", similar: [] });
});

test("003/D15: same name on two drives: the newest wins", () => {
  const items = [
    { name: "Berlin-35", mtime: 3 },
    { name: "Berlin-35", mtime: 9 },
  ];
  assert.deepEqual(chooseByName(items, "berlin-35"), { kind: "found", item: items[1] });
});

test("020/D6: a character reference that is no code point stays as written", () => {
  assert.equal(decodeXmlEntities("/a/x&#99999999;y&#x110000;.xpj"), "/a/x&#99999999;y&#x110000;.xpj");
  assert.equal(decodeXmlEntities("/a/&#x1F600;"), "/a/\u{1F600}");
});
