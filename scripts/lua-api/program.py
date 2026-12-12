"""The MPC program file: sections, functions, references from code to data. Reads a local copy only (028)."""

import bisect
import struct
import subprocess

import numpy as np
from elftools.elf.elffile import ELFFile

R_GLOB_DAT, R_JUMP_SLOT, R_ABS64, R_RELATIVE = 1025, 1026, 257, 1027


def signed(value, bits):
    return value - (1 << bits) if value & (1 << (bits - 1)) else value


class Program:
    def __init__(self, path):
        self.data = open(path, "rb").read()
        self.elf = ELFFile(open(path, "rb"))
        self.rodata = self._range(".rodata")
        self.text = self._range(".text")
        self.plt = self._range(".plt")
        self.starts = self._function_starts()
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
        """Function starts from the sorted table in .eh_frame_hdr (version 1, 4-byte entries relative to the section)."""
        s = self.elf.get_section_by_name(".eh_frame_hdr")
        offset, address = s["sh_offset"], s["sh_addr"]
        if self.data[offset : offset + 4] != b"\x01\x1b\x03\x3b":
            raise SystemExit(".eh_frame_hdr has an unknown format")
        count = struct.unpack_from("<I", self.data, offset + 8)[0]
        table = np.frombuffer(self.data, dtype="<i4", count=2 * count, offset=offset + 12).reshape(-1, 2)
        return sorted((table[:, 0].astype("int64") + address).tolist())

    def function_at(self, address):
        return self.starts[bisect.bisect_right(self.starts, address) - 1]

    def function_end(self, start):
        return self.starts[bisect.bisect_right(self.starts, start)]

    def cstring(self, address, limit=3000):
        return self.data[address : address + limit].split(b"\0")[0]

    def string_addresses(self, names):
        """Where the given names stand alone in the read-only data: address -> name."""
        found, area = {}, self.rodata
        for name in names:
            needle = b"\0" + name.encode() + b"\0"
            at = self.data.find(needle, area.start - 1, area.stop)
            while at >= 0:
                found[at + 1] = name
                at = self.data.find(needle, at + 1, area.stop)
        return found

    def code_references(self, pages):
        """(code address, data address) for every `adrp` + `add` that leads into one of the 4 KiB pages."""
        words = np.frombuffer(self.data, dtype="<u4", count=len(self.text) // 4, offset=self.text.start)
        at = np.nonzero((words & 0x9F000000) == 0x90000000)[0]
        ins = words[at].astype("int64")
        imm = (((ins >> 5) & 0x7FFFF) << 2) | ((ins >> 29) & 3)
        imm = np.where(imm & (1 << 20), imm - (1 << 21), imm)
        page = ((self.text.start + at * 4) & ~0xFFF) + (imm << 12)
        chosen = np.isin(page, np.array(sorted(pages)))
        for i, p in zip(at[chosen].tolist(), page[chosen].tolist()):
            register = int(words[i]) & 31
            for x in words[i + 1 : i + 12].tolist():
                if x & 0xFFC00000 == 0x91000000 and (x >> 5) & 31 == register:
                    yield self.text.start + i * 4, p + ((x >> 10) & 0xFFF)
                    break

    def data_references(self, function):
        """Data addresses a function builds with `adrp` + `add`."""
        out, page = set(), {}
        for k, x in enumerate(struct.unpack_from(f"<{(self.function_end(function) - function) // 4}I", self.data, function)):
            if x & 0x9F000000 == 0x90000000:
                imm = signed((((x >> 5) & 0x7FFFF) << 2) | ((x >> 29) & 3), 21)
                page[x & 31] = ((function + 4 * k) & ~0xFFF) + (imm << 12)
            elif x & 0xFFC00000 == 0x91000000 and (x >> 5) & 31 in page:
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
        end = self.function_end(function)
        out = set()
        for at in range(function, end, 4):
            word = struct.unpack_from("<I", self.data, at)[0]
            if word & 0x7C000000 == 0x14000000:
                target = at + 4 * signed(word & 0x3FFFFFF, 26)
                if target in self.text and not function <= target < end:
                    out.add(target)
        return out

    def type_name(self, manager):
        """Mangled C++ name of the callable a `std::function` manager belongs to: its type info holds a name pointer."""
        for reference in self.data_references(manager):
            name = self.relative.get(reference + 8)
            if name in self.rodata:
                return self.cstring(name).lstrip(b"*").decode("latin1")
        return None


def demangle(names):
    out = subprocess.run(["c++filt", "-t"], input="\n".join(names), capture_output=True, text=True, check=True).stdout
    return dict(zip(names, out.split("\n")))
