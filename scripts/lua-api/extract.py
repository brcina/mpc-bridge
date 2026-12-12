"""Reads names, arguments, types and help texts of the Lua API from a local copy of the MPC program (028).

    python scripts/lua-api/extract.py <program file> <firmware> <api-reference.md of open-mpc/mpc-controllers>

Writes docs/lua-api/api.json (no text of Akai) and, next to the program file, registrations.json with
the help texts, which stays local.

The way from the program to api.json, with `mpc.project.Save` as the example:

    candidates()      functions of the program that use the texts "Save", "Load" ...: one of them is 0x3014084
    registrations()   run it and listen: name "Save", parameters ["filepath"], a help text
    add_types()       the C++ type of what was registered: `bool (string const&)`
    assign()          its names are Save, Load, New ...: that is the table `mpc.project`
    describe()        {"params": [{"name": "filepath", "type": "string"}], "returns": "boolean"}

"Registering" is what the MPC does with each function at its start, so that Lua knows it. One function of the program
usually registers a whole table. Addresses such as 0x3014084 change with every firmware, so none is fixed in the code.
"""

import functools
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from emulator import Emulator
from program import Program, demangle

IDENTIFIER = re.compile(r"^[A-Za-z_]\w*$")
OUT = Path(__file__).resolve().parents[2] / "docs" / "lua-api" / "api.json"
MAX_PARAMETERS = 12
RARE = 12  # a name that at most this many functions use is worth a look on its own
STRING_SIZE = 32  # bytes of a `std::string`: the next one in a list is this much further


def runtime_list(path):
    """Tables with their functions and properties as scripts see them, from the community reference (names only)."""
    tables, table, area = {}, None, None
    for line in Path(path).read_text().split("\n"):
        if m := re.match(r"### `(.+?)`", line):
            table = tables.setdefault(m[1], {"functions": [], "properties": []})
            area = m[1].split(".")[:2]
        elif m := re.match(r"\*\*Buttons\*\* \(each has (.*?)\): (.*)", line):
            functions, buttons = (re.findall(r"`(\w+)`", part) for part in m.groups())
            tables[".".join(area) + ".<button>"] = {"functions": functions, "properties": [], "buttons": buttons}
        elif table is not None and (m := re.match(r"- \*\*(Functions|Properties):\*\* (.*)", line)):
            table[m[1].lower()] += [n for n in re.findall(r"`(\w+)`", m[2]) if n != "Help"]
    if not tables:
        raise SystemExit(f"{path}: no tables found, has the format changed?")
    return {name: t for name, t in tables.items() if t["functions"] or t["properties"]}


def candidates(program, tables):
    """Functions that refer to at least two names of the API, or to one that few functions refer to.

    Only a guess that has to be generous: a function too many gives no registration, one too few leaves a gap.
    """
    names = {n for t in tables.values() for n in t["functions"] + t["properties"]}
    # `GetBPM` and `SetBPM` are made by the MPC from a property that is registered as `BPM`
    names |= {re.sub(r"^(Get|Set)(?=[A-Z])", "", n) for n in names}
    places = program.string_addresses(names)
    hits = defaultdict(set)
    for code, data in program.code_references({a & ~0xFFF for a in places}):
        if data in places:
            hits[program.function_at(code)].add(places[data])
    spread = Counter(n for found in hits.values() for n in found)
    return sorted(f for f, found in hits.items() if len(found) >= 2 or spread[min(found, key=spread.get)] <= RARE)


def near_texts(program, texts):
    """Functions that refer to a page full of known help texts.

    Finds what `candidates` misses: a name of up to a few letters is not in the file as a text, the compiler builds it
    into the code. Its help text is there, and the help texts lie close together.
    """
    pages = Counter(a & ~0xFFF for a in program.string_addresses(texts))
    dense = {page for page, count in pages.items() if count >= 5}
    places = defaultdict(set)
    for code, data in program.code_references(dense):
        places[program.function_at(code)].add(data)
    return {f for f, found in places.items() if len(found) >= 2}


def registrations(program, emulator, function):
    """What the function registers: (status, tables, entries, texts).

    Every call it makes is looked at. A registration looks like this, with the strings in neighbouring registers:

        x2 -> "Save"    x3 -> ["filepath"]    x4 -> "<help text>"      name, parameters, text
        x1 -> "main"    x2 -> "<help text>"                            name and text: a table inside this one

    tables: (name, text) of tables; entries: functions with name, params, help; texts: name and text of everything
    that was registered in another way, mostly properties, so without parameters.
    """
    entries, tables, last = [], [], 0  # last: the step of the previous registration
    made, current = [], {}  # every string in the order it was made

    def collect():
        """Adds the strings written since the last call to `made`."""
        for at in dict.fromkeys(emulator.recent):
            value = emulator.string(at)
            if value and len(value) > 1 and current.get(at) != value:
                made.append(value)
                current[at] = value
        emulator.recent.clear()

    def fresh(address):
        """Whether the string was written after the previous registration.

        Memory is used again and again, so old strings lie around: without this, `Load` would get the parameters of
        the function before it.
        """
        return emulator.written.get((address + 8) & ~7, -1) > last

    def text(address):
        """The string at an address if it belongs to this registration."""
        return emulator.string(address) if address > program.rodata.stop and fresh(address) else None

    def on_call(target, x):
        nonlocal last
        collect()
        # Right after a registration its `std::function` is thrown away: its manager is called with operation 3
        # (destroy). That call tells which manager belongs to the registration, and `type_name` gets the type from it.
        if entries and x[2] == 3 and x[0] == x[1] and "manager" not in entries[-1] and target in program.text:
            entries[-1]["manager"] = target
        strings = [text(v) for v in x]
        # Not every registering function uses the same registers, so try each one as the place of the name
        for i in range(1, 7):
            name, second = strings[i], strings[i + 1]
            third = strings[i + 2] if i < 6 and x[i + 2] != x[i + 1] else None
            if not name or not IDENTIFIER.match(name) or not (second or (second == "" and third)):
                continue
            # Tables start with a small letter (`popups`), functions and properties with a capital one
            if third is None and name[0].islower() and not IDENTIFIER.match(second):
                tables.append((name, second))
            else:
                params = []
                if third is not None:
                    # The parameters are a list without a length: read on until something else begins
                    at = x[i + 1]
                    while len(params) < MAX_PARAMETERS and at not in (x[i], x[i + 2]):
                        p = text(at)
                        if p == "" and not params:
                            params.append(p)  # takes an argument that has no name in the program
                        if not p or not IDENTIFIER.match(p):
                            break
                        params.append(p)
                        at += STRING_SIZE
                entries.append({"name": name, "params": params, "help": third if third is not None else second, "via": target})
            last = emulator.steps
            return
        # No parameters: only x1 is set, name and text lie next to each other in memory
        beside = x[1] + STRING_SIZE
        if strings[1] and IDENTIFIER.match(strings[1]) and x[2] != beside and " " in (text(beside) or ""):
            entries.append({"name": strings[1], "params": [], "help": text(beside), "via": target})
            last = emulator.steps

    status = emulator.run(function, on_call)
    collect()
    # Properties, and functions registered in another way: a name directly followed by its text
    known = {e["name"] for e in entries} | {name for name, _ in tables}
    texts = []
    for name, text_ in zip(made, made[1:]):
        # A blank tells a help text from a name
        if IDENTIFIER.match(name) and " " in text_ and name not in known:
            known.add(name)
            texts.append({"name": name, "help": text_})
    # The last parameter is also followed by the text, but it is no property
    parameters = {p for e in entries for p in e["params"]}
    texts = [t for t in texts if t["name"] not in parameters]
    return status, tables, entries, texts


def scan(program, emulator, tables):
    """All registrations of the program: function -> what it registers."""
    found, status, done = {}, Counter(), set()

    def visit(functions):
        for function in sorted(set(functions) - done):
            done.add(function)
            state, names, entries, texts = registrations(program, emulator, function)
            status[state] += 1
            if entries or names or texts:
                found[function] = {"state": state, "tables": names, "entries": entries, "texts": texts}

    visit(candidates(program, tables))
    visit(near_texts(program, {e["help"] for f in found.values() for e in f["entries"] if " " in e["help"]}))
    print(f"{len(done)} functions run: " + ", ".join(f"{n} {state}" for state, n in status.most_common()))
    return found


@functools.lru_cache(None)
def type_inside(program, registrar):
    """The C++ type for a registration without a visible manager call, or "".

    Then the called function wraps the callable itself. So look for a manager in it, then in the functions it calls,
    three levels deep. If one level names several types, it is unclear which one is meant, and none is better than a
    wrong one.
    """
    level = {registrar}
    for _ in range(3):
        managers = {a for f in level for a in program.code_pointers(f)}
        names = {n for n in map(program.type_name, managers) if n and "Registrar" in n}
        if names:
            return names.pop() if len(names) == 1 else ""
        level = {c for f in level for c in program.callees(f)}
    return ""


def add_types(program, found):
    """Argument and return types, from the C++ name of the registered callable."""
    entries = [e for f in found.values() for e in f["entries"]]
    for e in entries:
        manager, via = e.pop("manager", None), e.pop("via")
        e["cpp"] = (program.type_name(manager) if manager else None) or type_inside(program, via)
    plain = demangle(sorted({e["cpp"] for e in entries}))
    for e in entries:
        e["cpp"] = plain[e["cpp"]]


# --- from C++ types to what a script passes

SIMPLE = {"void": None, "bool": "boolean", "float": "number", "double": "number", "char": "integer", "int": "integer"}


def split(text):
    """Splits at commas outside of brackets."""
    parts, depth, start = [], 0, 0
    for i, c in enumerate(text):
        depth += (c in "<([{") - (c in ">)]}")
        if c == "," and depth == 0:
            parts.append(text[start:i].strip())
            start = i + 1
    return [p for p in [*parts, text[start:].strip()] if p]


def bracket(text, start):
    """The content of the bracket that opens at `start`."""
    depth = 0
    for i in range(start, len(text)):
        depth += (text[i] in "<(") - (text[i] in ">)")
        if depth == 0:
            return text[start + 1 : i]
    return text[start + 1 :]


def lua_type(cpp):
    """What a script passes for a C++ type: `const std::string&` is a string, `std::optional<int>` integer or nil.

    Anything unknown becomes "... object": a C++ object that a script cannot make, as far as known.
    """
    t = re.sub(r"\bconst\b|&", "", cpp).strip()
    if t in SIMPLE:
        return SIMPLE[t]
    if re.match(r"(std::(__cxx11::)?basic_string<|juce::String$|std::string$)", t):
        return "string"
    if re.fullmatch(r"(unsigned |signed )?(char|short|int|long|long long)|unsigned", t):
        return "integer"
    if m := re.match(r"std::(optional|vector)<", t):
        inner = lua_type(split(bracket(t, m.end() - 1))[0])
        return f"{inner} or nil" if m[1] == "optional" else f"list of {inner}"
    return t.split("<")[0].split("::")[-1] + " object"


def signature(cpp):
    """(class, return type, argument types) of a registered callable, or None.

    Two spellings occur; the first one names the class as well:

        ...Registrar<...>::operator()<ScriptableProject, bool, string const&>(...)
        ...std::function<bool (string const&)>...
    """
    if m := re.search(r"Registrar>?::operator\(\)<", cpp):
        parts = split(bracket(cpp, m.end() - 1))
        if len(parts) >= 2:
            return parts[0].split("::")[-1], lua_type(parts[1]), [lua_type(a) for a in parts[2:]]
    if m := re.search(r"std::function<", cpp):
        inner = bracket(cpp, m.end() - 1)
        if inner.endswith(")"):
            at = next(i for i in range(len(inner)) if inner[i] == "(" and bracket(inner, i) == inner[i + 1 : -1])
            return None, lua_type(inner[:at]), [lua_type(a) for a in split(inner[at + 1 : -1]) if a != "void"]
    return None


def describe(entry, problems):
    """What the reference says about a registered function.

    Names and types were found in two independent ways. If their numbers differ, one is wrong, so the types are left
    out and the function is reported.
    """
    out = {"params": [{"name": p or None} for p in entry["params"]]}
    found = signature(entry["cpp"])
    if found:
        _, returns, types = found
        if len(types) == len(out["params"]):
            for p, t in zip(out["params"], types):
                p["type"] = t
            out["returns"] = returns or "nothing"
        else:
            problems.append(f"{entry['name']}: {len(out['params'])} names but {len(types)} types, types left out")
    return out


# --- which registration belongs to which table


def accessor_of(name):
    """The property behind a function: `GetBPM` and `SetBPM` -> `BPM`."""
    return name[3:] if name[:3] in ("Get", "Set") and len(name) > 3 else None


def assign(tables, found):
    """Table -> registering functions, those with the most names in common first.

    A function counts only for the tables it fits best, and only if at least half of what it registers is in them.
    Otherwise a name like `Move` or `Colour` would be taken from some other table. Example: 0x15e9004 registers Hold,
    Move and Release. All three are in `controlSurface.touchStrip` (3 of 3), only one is in `force.crossfader` (1 of
    3). So the touch strip gets it, and `crossfader.Move` stays without arguments instead of getting wrong ones.

    The result is a list of lists: functions in one inner list fit equally well and must agree on the arguments.
    """
    # has: function -> names it registers; need: table -> names it should have; last: `mpc.ui.popups` -> `popups`
    has = {f: {e["name"] for e in v["entries"] + v["texts"]} for f, v in found.items()}
    need = {table: set(m["functions"]) | set(m["properties"]) for table, m in tables.items()}
    last = {table: table.split(".")[-1] for table in tables}

    def fit(f, table):
        """Share of the names of a function that are in the table, then, for a single name, how small the table is.

        The share is 0 if the function names another table.
        """
        named = {name for name, _ in found[f]["tables"]} & set(last.values())
        if not has[f] or (named and last[table] not in named):
            return 0, 0
        wanted = need[table]
        share = sum(n in wanted or "Get" + n in wanted or "Set" + n in wanted for n in has[f]) / len(has[f])
        return share, -len(wanted) if len(has[f]) == 1 else 0

    best_fit = {f: max(fit(f, table) for table in tables) for f in has}
    result = {}
    for table in tables:
        cover = {
            f: {n for n in need[table] if n in names or accessor_of(n) in names}
            for f, names in has.items()
            if fit(f, table)[0] >= 0.5 and fit(f, table) == best_fit[f]
        }
        # Take the function that covers most, then the one that covers most of the rest, until nothing is added
        chosen, open_ = [], set(need[table])
        while score := {f: len(names & open_) for f, names in cover.items() if names & open_}:
            best = max(score.values())
            chosen.append([f for f, v in score.items() if v == best])
            open_ -= set().union(*(cover[f] for f in chosen[-1]))
        # Names that say enough on their own: several words, and only one place registers them
        for name in sorted(n for n in open_ if accessor_of(n) not in tables[table]["properties"]):
            places = [f for f, names in has.items() if name in names]
            if len(places) == 1 and re.search(r"[a-z][A-Z]", name):
                chosen.append(places)
        result[table] = chosen
    return result


def build(tables, found, firmware, seen):
    """The content of api.json, and a list of what is missing or does not fit.

    For each name of the community list: the arguments if all registrations agree, else the property it belongs to,
    else nothing, which the reference then shows as a gap. What was registered but is in no table goes to `unseen`.
    """
    api, problems, used = {}, [], set()
    for table, chosen in assign(tables, found).items():
        members = tables[table]
        functions = {}
        for name in members["functions"]:
            versions, accessor = [], False
            for same in chosen:
                versions = [e for f in same for e in found[f]["entries"] if e["name"] == name]
                used.update((f, name) for f in same)
                if versions:
                    break
                prop = accessor_of(name)
                if prop and any(e["name"] == prop for f in same for e in found[f]["entries"] + found[f]["texts"]):
                    accessor = True
                    used.update((f, prop) for f in same)
                    break
            described = [describe(e, problems) for e in versions]
            if described and all(d == described[0] for d in described):
                functions[name] = described[0]
            elif described:
                problems.append(f"{table}.{name}: {len(described)} registrations that differ, arguments left out")
                functions[name] = {}
            elif accessor and accessor_of(name) not in members["properties"]:
                # The community list names only the functions, the program registers the property behind them
                functions[name] = {"property": accessor_of(name), "program": True}
            elif accessor_of(name) in members["properties"]:
                functions[name] = {"property": name[3:]}
            else:
                problems.append(f"{table}.{name}: no registration found")
                functions[name] = {}
        registered = {n for same in chosen for f in same for e in found[f]["entries"] + found[f]["texts"] for n in [e["name"]]}
        api[table] = {"functions": functions, "properties": {p: {"program": p in registered} for p in members["properties"]}}
        if "buttons" in members:
            api[table]["buttons"] = members["buttons"]
    unseen = {}
    known = {name for _, name in used}
    for f, v in found.items():
        if {e["name"] for e in v["entries"]} <= known:
            continue  # a second registration of a table above
        for e in v["entries"]:
            if (f, e["name"]) in used or " " not in e["help"]:
                continue
            owner = (signature(e["cpp"]) or [None])[0]
            owner = owner or (v["tables"][0][0] if v["tables"] else None) or "unknown"
            unseen.setdefault(owner, {})[e["name"]] = describe(e, problems)
    return {"firmware": firmware, "seen": seen, "tables": api, "unseen": unseen}, problems


def main():
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    program_file, firmware, community = sys.argv[1:]
    program = Program(program_file)
    tables = runtime_list(community)
    found = scan(program, Emulator(program), tables)
    add_types(program, found)
    local = Path(program_file).parent / "registrations.json"
    local.write_text(json.dumps({hex(k): v for k, v in found.items()}, indent=1))
    seen = re.search(r"MPC (\d+\.\d+\.\d+\.\d+)", Path(community).read_text())
    api, problems = build(tables, found, firmware, seen[1] if seen else "unknown")
    OUT.write_text(json.dumps(api, indent=1) + "\n")
    functions = [f for t in api["tables"].values() for f in t["functions"].values()]
    print(f"{len(functions)} functions in {len(api['tables'])} tables: {sum('params' in f for f in functions)} with arguments, "
          f"{sum('returns' in f for f in functions)} with types, {sum('property' in f for f in functions)} belong to a property")
    print("\n".join(sorted(set(problems))))
    print(f"wrote {OUT}; help texts (local only): {local}")


if __name__ == "__main__":
    main()
