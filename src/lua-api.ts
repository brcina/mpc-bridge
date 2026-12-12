/**
 * The reference of the Lua API (028): the facts read from the program (`api.json`, written by
 * `scripts/lua-api/extract.py`) together with what is written by hand (`notes.json`).
 *
 * Both have the same shape, table name → function name. For `mpc.project` and `Save`:
 *   api.json    {"params": [{"name": "filepath", "type": "string"}], "returns": "boolean"}
 *   notes.json  "Saves the project ..."
 *   together    | `Save(filepath: string) → boolean` | Saves the project ... | seen, program, tested |
 */
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { format, resolveConfig } from "prettier";

export const REFERENCE_PATH = new URL("../docs/lua-api/reference.md", import.meta.url);

interface Func {
  /** Missing if the program gave no arguments for a function that scripts see. */
  params?: { name: string | null; type?: string }[];
  returns?: string;
  /** Set for `GetX` and `SetX`: the property they read or write. */
  property?: string;
  /** The program registers that property, the community list does not name it. */
  program?: boolean;
}

interface Table {
  functions: Record<string, Func>;
  properties: Record<string, { program: boolean }>;
  /** Names that `<button>` in the table name stands for. */
  buttons?: string[];
}

export interface Api {
  firmware: string;
  /** Firmware of the list of names that a script saw. */
  seen: string;
  tables: Record<string, Table>;
  /** Registered in the program, but in no table a script saw; by C++ class. */
  unseen: Record<string, Record<string, Func>>;
}

export interface TestNote {
  call?: string;
  result: string;
  /** `contradicts`: it behaves differently from what the program says or the name suggests. */
  status: "ok" | "contradicts" | "crash";
  by: string;
  device: string;
  firmware: string;
  date?: string;
  spec?: string;
}

export type Notes = Record<
  string,
  { about?: string; text?: Record<string, string>; tests?: Record<string, TestNote[]> }
>;

const load = (name: string) => JSON.parse(readFileSync(new URL(`../docs/lua-api/${name}`, import.meta.url), "utf8"));
export const loadApi = () => load("api.json") as Api;
export const loadNotes = () => load("notes.json") as Notes;

const COMMUNITY = "https://github.com/open-mpc/mpc-controllers";
const STATUS = { ok: "", contradicts: "⚠️ **Differs:** ", crash: "💥 **Crash:** " };

const cell = (s: string) => s.replaceAll("|", "\\|");

/** `Save(filepath: string) → boolean`, or `Save(…)` if the arguments are not known. */
function signature(name: string, f: Func): string {
  if (!f.params) return `\`${name}(…)\``;
  const params = f.params.map((p) => (p.name ?? "?") + (p.type ? `: ${p.type}` : ""));
  const returns = f.returns && f.returns !== "nothing" ? ` → ${f.returns}` : "";
  return `\`${name}(${params.join(", ")})${returns}\``;
}

/** Notes that fit nothing in the API: a renamed or removed function must not keep its old description (D3). */
export function staleNotes(api: Api, notes: Notes): string[] {
  const stale: string[] = [];
  for (const [table, note] of Object.entries(notes)) {
    const t = api.tables[table];
    const names = t ? { ...t.functions, ...t.properties } : api.unseen[table];
    if (!names) stale.push(table);
    else
      for (const name of new Set([...Object.keys(note.text ?? {}), ...Object.keys(note.tests ?? {})]))
        if (!(name in names)) stale.push(`${table}: ${name}`);
  }
  return stale;
}

/** One line per test result, e.g. "💥 Crash: `ExportSequence()`: App crashes ... (who, device, firmware, date)". */
function tests(note: Notes[string] | undefined, t: Table): string[] {
  const known = Object.entries(note?.tests ?? {}).filter(([name]) => name in t.functions || name in t.properties);
  return known.flatMap(([name, list]) =>
    list.map((t) => {
      const where = [t.by + (t.spec ? ` ${t.spec}` : ""), t.device, t.firmware, t.date].filter(Boolean).join(", ");
      return `- ${STATUS[t.status]}\`${t.call ?? name}\`: ${t.result} _(${where})_`;
    }),
  );
}

/** Rows of a table: properties with their accessors first, then the functions. */
function rows(t: Table, note: Notes[string] | undefined): string[] {
  const out: string[] = [];
  const row = (what: string, name: string, marks: (string | false)[], fallback = "_Not described yet._") => {
    const tested = note?.tests?.[name] && "tested";
    out.push(
      `| ${cell(what)} | ${cell(note?.text?.[name] ?? fallback)} | ${[...marks, tested].filter(Boolean).join(", ")} |`,
    );
  };
  // Property → its functions: BPM → GetBPM, SetBPM
  const accessors = new Map<string, string[]>();
  for (const [name, f] of Object.entries(t.functions))
    if (f.property) accessors.set(f.property, [...(accessors.get(f.property) ?? []), name]);
  for (const [name, p] of Object.entries(t.properties)) {
    const via = accessors.get(name);
    row(`\`${name}\` property${via ? `, also ${via.map((n) => `\`${n}\``).join(", ")}` : ""}`, name, [
      "seen",
      p.program && "program",
    ]);
  }
  for (const [name, f] of Object.entries(t.functions)) {
    if (f.property && f.property in t.properties) continue;
    if (f.property) {
      // Only the accessors are visible; they share one description, kept at the getter
      const getter = `Get${f.property}`;
      if (name !== getter && getter in t.functions) continue;
      const names = accessors.get(f.property)!.map((n) => `\`${n}\``);
      row(names.join(", "), name, ["seen", "program"]);
    } else {
      const unread = f.params ? "" : "_Arguments not found in the program._ ";
      const text = unread + (note?.text?.[name] ?? "_Not described yet._");
      out.push(
        `| ${cell(signature(name, f))} | ${cell(text)} | ` +
          `${["seen", f.params && "program", note?.tests?.[name] && "tested"].filter(Boolean).join(", ")} |`,
      );
    }
  }
  return out;
}

const HEAD = ["| Name | What it does | Known from |", "| --- | --- | --- |"];

/** The Markdown, formatted with the repo's Prettier config. */
export async function luaReference(api: Api, notes: Notes): Promise<string> {
  const out = [
    `# Lua API of the MPC, firmware ${api.firmware}`,
    "",
    "Generated by `npm run lua-api` from `api.json` (read from the program) and `notes.json` (by hand); do not edit. " +
      "How scripts are loaded, what `.value` means and the known traps: [README.md](README.md).",
    "",
    "**Everything that is not marked _tested_ is unverified.** The marks say where an entry comes from:",
    "",
    `- _seen_: a script found the name on firmware ${api.seen}. List by [open-mpc/mpc-controllers](${COMMUNITY}) ` +
      "(CC BY 4.0), from a dump by `fuzboxz`.",
    `- _program_: arguments and types were read from the program of firmware ${api.firmware}. A name may be misleading ` +
      "there as well.",
    "- _tested_: somebody called it on a device; the results are below the table. ⚠️ it behaves differently from what " +
      "its name or the program says, 💥 the app crashed.",
    "",
    "`?` is an argument without a name in the program, `(…)` means the arguments are not known. `integer` is a whole " +
      "number. A function without `→` returns nothing, or its type is not known.",
  ];
  // Some tables are the same under two names (`clipMatrix`, `masterClipMatrix`): list them once, then refer to it
  const done: [string, Table][] = [];
  for (const [name, t] of Object.entries(api.tables)) {
    const note = notes[name];
    out.push("", `## \`${name}\``, "");
    if (note?.about) out.push(note.about, "");
    if (t.buttons) out.push(`Buttons: ${t.buttons.map((b) => `\`${b}\``).join(", ")}.`, "");
    const same = done.find(([, d]) => isDeepStrictEqual([d.functions, d.properties], [t.functions, t.properties]));
    if (same && !note?.text) out.push(`The same functions as \`${same[0]}\`.`);
    else out.push(...HEAD, ...rows(t, note));
    const tested = tests(note, t);
    if (tested.length > 0) out.push("", "Tested:", "", ...tested);
    done.push([name, t]);
  }
  out.push(
    "",
    "## In the program, not seen by a script",
    "",
    "The program registers these functions, but no list of what scripts see contains them. They may belong to its " +
      "JavaScript side.",
  );
  for (const [owner, functions] of Object.entries(api.unseen)) {
    const note = notes[owner];
    out.push("", `### ${owner === "unknown" ? "Others" : `\`${owner}\``}`, "");
    if (note?.about) out.push(note.about, "");
    out.push(...HEAD);
    for (const [name, f] of Object.entries(functions))
      out.push(`| ${cell(signature(name, f))} | ${cell(note?.text?.[name] ?? "_Not described yet._")} | program |`);
  }
  const path = REFERENCE_PATH.pathname;
  return format(out.join("\n") + "\n", { ...(await resolveConfig(path)), filepath: path });
}
