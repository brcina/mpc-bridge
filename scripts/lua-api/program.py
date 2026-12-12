"""The MPC program file: where its functions are and which texts they use. Reads a local copy only (028).

The file has no names for its functions, only machine code and data. Three things in it are enough to work with:

- The code section (`.text`): a row of 4-byte instructions. `_function_starts` says where each function begins.
- The read-only data (`.rodata`): among other things all fixed texts, such as "LoadTrack".
- References: ARM code cannot hold a full address in one instruction, so it builds one in two steps:

      adrp x1, 0x4f7a000      x1 = start of a 4 KiB page
      add  x1, x1, 0x3c8      x1 = 0x4f7a3c8, where the text "LoadTrack" is

  Whoever finds such a pair knows: this function uses that text.

A function is named by its start address everywhere, since there is no other name.
"""

import bisect
import struct
import subprocess

import numpy as np
from elftools.elf.elffile import ELFFile

# Kinds of pointers that the system fills in when it loads the program (numbers from the ARM ELF standard)
R_GLOB_DAT, R_JUMP_SLOT, R_ABS64, R_RELATIVE = 1025, 1026, 257, 1027

# How to recognise an instruction: (word & MASK) == VALUE. The other bits hold registers and numbers.
ADRP_MASK, ADRP = 0x9F000000, 0x90000000
ADD_MASK, ADD = 0xFFC00000, 0x91000000
JUMP_MASK, JUMP = 0x7C000000, 0x14000000  # b and bl: jump, and jump with return
PAGE = ~0xFFF  # `address & PAGE` is the start of the 4 KiB page


def signed(value, bits):
    """Reads a number of `bits` bits as signed: instructions hold distances, and those can go backwards."""
    return value - (1 << bits) if value & (1 << (bits - 1)) else value


def adrp_page(word, address):
    """The page that an `adrp` instruction at an address leads to."""
    return (address & PAGE) + (signed((((word >> 5) & 0x7FFFF) << 2) | ((word >> 29) & 3), 21) << 12)


class Program:
    def __init__(self, path):
        self.data = open(path, "rb").read()
        self.elf = ELFFile(open(path, "rb"))
        self.rodata = self._range(".rodata")
        self.text = self._range(".text")
        self.plt = self._range(".plt")
        self.starts = self._function_starts()
        # The file holds no finished pointers, only a list of where they go and what they will point to
        self.relative = {}  # address of a pointer -> what it points to
        self.symbols = []  # (address of a pointer, symbol name, address in the file or None)
        dynsym = self.elf.get_section_by_name(".dynsym")
        for section in self.elf.iter_sections():
            if section["sh_type"] != "SHT_RELA":
                continue
            for offset, info, addend in struct.iter_unpack("<QQq", section.data()):
                kind, index = info & 0xFFFFFFFF, info >> 32
                if kind == R_RELATIVE:
                    self.relative[offset] = addend
                elif kind in (R_GLOB_DAT, R_JUMP_SLOT, R_ABS64) and index:
                    symbol = dynsym.get_symbol(index)
                    known = symbol["st_shndx"] != "SHN_UNDEF"
                    self.symbols.append((offset, symbol.name, symbol["st_value"] + addend if known else None))

    def _range(self, name):
        s = self.elf.get_section_by_name(name)
        if s["sh_offset"] != s["sh_addr"]:
            raise SystemExit(f"{name}: file offset and address differ, not supported")
        return range(s["sh_addr"], s["sh_addr"] + s["sh_size"])

    def _function_starts(self):
        """Where every function starts.

        The program needs this list itself, to find its way back through the functions when an error is thrown. It is
        in .eh_frame_hdr: a sorted table with two 4-byte numbers per function, of which the first is the start.
        """
        s = self.elf.get_section_by_name(".eh_frame_hdr")
        offset, address = s["sh_offset"], s["sh_addr"]
        if self.data[offset : offset + 4] != b"\x01\x1b\x03\x3b":
            raise SystemExit(".eh_frame_hdr has an unknown format")
        count = struct.unpack_from("<I", self.data, offset + 8)[0]
        table = np.frombuffer(self.data, dtype="<i4", count=2 * count, offset=offset + 12).reshape(-1, 2)
        return sorted((table[:, 0].astype("int64") + address).tolist())

    def function_at(self, address):
        """The function an address is in: the last one that starts before it."""
        return self.starts[bisect.bisect_right(self.starts, address) - 1]

    def function_end(self, start):
        """Where the next function starts."""
        return self.starts[bisect.bisect_right(self.starts, start)]

    def cstring(self, address, limit=3000):
        return self.data[address : address + limit].split(b"\0")[0]

    def string_addresses(self, names):
        """Where the given names stand alone in the read-only data: address -> name.

        Texts end with a zero byte, so a zero on both sides means the whole text is the name ("Save", not "Save as").
        """
        found, area = {}, self.rodata
        for name in names:
            needle = b"\0" + name.encode() + b"\0"
            at = self.data.find(needle, area.start - 1, area.stop)
            while at >= 0:
                found[at + 1] = name
                at = self.data.find(needle, at + 1, area.stop)
        return found

    def code_references(self, pages):
        """(code address, data address) for every `adrp` + `add` that leads into one of the 4 KiB pages.

        Looks at all 17 million instructions at once with numpy, a loop in Python would take minutes.
        """
        words = np.frombuffer(self.data, dtype="<u4", count=len(self.text) // 4, offset=self.text.start)
        at = np.nonzero((words & ADRP_MASK) == ADRP)[0]
        ins = words[at].astype("int64")
        # adrp holds the distance to the page in two pieces, counted in pages from the instruction
        imm = (((ins >> 5) & 0x7FFFF) << 2) | ((ins >> 29) & 3)
        imm = np.where(imm & (1 << 20), imm - (1 << 21), imm)
        page = ((self.text.start + at * 4) & PAGE) + (imm << 12)
        chosen = np.isin(page, np.array(sorted(pages)))
        for i, p in zip(at[chosen].tolist(), page[chosen].tolist()):
            # The matching add follows soon after and uses the same register
            register = int(words[i]) & 31
            for x in words[i + 1 : i + 12].tolist():
                if x & ADD_MASK == ADD and (x >> 5) & 31 == register:
                    yield self.text.start + i * 4, p + ((x >> 10) & 0xFFF)
                    break

    def data_references(self, function):
        """Data addresses a function builds with `adrp` + `add`: the same as above for one function."""
        out, page = set(), {}  # page: register -> the page that adrp put into it
        for k, x in enumerate(struct.unpack_from(f"<{(self.function_end(function) - function) // 4}I", self.data, function)):
            if x & ADRP_MASK == ADRP:
                page[x & 31] = adrp_page(x, function + 4 * k)
            elif x & ADD_MASK == ADD and (x >> 5) & 31 in page:
                out.add(page[(x >> 5) & 31] + ((x >> 10) & 0xFFF))
        return out

    def code_pointers(self, function):
        """Functions whose address a function takes, directly or from a table of pointers it copies."""
        out = set()
        for address in self.data_references(function):
            if address in self.text:
                out.add(address)
            while (target := self.relative.get(address)) in self.text and len(out) < 20:
                out.add(target)
                address += 8
        return out

    def callees(self, function):
        """Functions that a function calls directly."""
        end = self.function_end(function)
        out = set()
        for at in range(function, end, 4):
            word = struct.unpack_from("<I", self.data, at)[0]
            if word & JUMP_MASK == JUMP:
                target = at + 4 * signed(word & 0x3FFFFFF, 26)
                if target in self.text and not function <= target < end:
                    out.add(target)
        return out

    def type_name(self, manager):
        """The C++ type of a registered function, as the compiler wrote it ("mangled"), or None.

        C++ wraps the function in a `std::function`. That comes with a small helper, the manager, which among other
        things can say what type is inside. For that it refers to a type record, whose second entry points to the
        name: manager -> record -> name. The name holds the argument types, e.g. `... bool, string const& ...`.
        """
        for reference in self.data_references(manager):
            name = self.relative.get(reference + 8)
            if name in self.rodata:
                return self.cstring(name).lstrip(b"*").decode("latin1")
        return None


def demangle(names):
    """Turns compiler names into readable ones: `_ZN3mpc4SaveEb` becomes `mpc::Save(bool)`."""
    out = subprocess.run(["c++filt", "-t"], input="\n".join(names), capture_output=True, text=True, check=True).stdout
    return dict(zip(names, out.split("\n")))
