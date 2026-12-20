"""Runs one function of the program in an emulator and reports every call it makes (028).

The emulator (Unicorn) is a processor in software: it has registers and memory and runs the machine code of the MPC one
instruction at a time. There is no MPC around it, no screen, no project, no operating system. So this file has to
pretend the rest, as little as possible:

- Calls out of the function are not run. `on_call` sees what would have been passed (the registers x0 to x7 hold the
  arguments), then the function goes on as if the call had returned.
- Small helpers that only build a string are run, otherwise there would be no strings to look at.
- Functions of the C and C++ library that matter for strings (`malloc`, `memcpy`, `strlen` ...) are done in Python.
- Objects that do not exist are replaced by a placeholder. Every field of it points to the placeholder itself, so code
  that follows pointers, however far, never falls into nothing.

The result is not what the function would do on the MPC. It only has to get far enough to pass its names and texts on.
"""

import functools
import struct

from unicorn import UC_ARCH_ARM64, UC_HOOK_CODE, UC_HOOK_MEM_UNMAPPED, UC_HOOK_MEM_WRITE, UC_MEM_FETCH_UNMAPPED
from unicorn import UC_MODE_ARM, Uc, UcError
from unicorn.arm64_const import UC_ARM64_REG_PC as PC
from unicorn.arm64_const import UC_ARM64_REG_SP as SP
from unicorn.arm64_const import UC_ARM64_REG_X0, UC_ARM64_REG_X30

from program import adrp_page, signed

# The memory map. The addresses are arbitrary, they only must not overlap with each other or the program.
# EXTERNAL: one address per library function, so a jump there tells which one was meant
# ARGUMENT: what the arguments of the function point to; RETURN: where it "returns" to when it is done
EXTERNAL, ARGUMENT, PLACEHOLDER = 0x400000000000, 0x500000000000, 0x510000000000
HEAP, HEAP_SIZE = 0x600000000000, 0x8000000
STACK, STACK_TOP = 0x700000000000, 0x700000600000
RETURN = 0x1234000000
MB = 0x100000
MAX_CALLS, MAX_STEPS = 4000, 400_000  # a function that waits for something would otherwise run forever


class Emulator:
    def __init__(self, program):
        self.program = program
        self.uc = uc = Uc(UC_ARCH_ARM64, UC_MODE_ARM)
        # Load the program like the system does: copy its segments, then fill in the pointers
        writable = None
        for segment in program.elf.iter_segments():
            if segment["p_type"] != "PT_LOAD":
                continue
            start = segment["p_vaddr"] & ~0xFFFF
            end = (segment["p_vaddr"] + segment["p_memsz"] + 0xFFFF) & ~0xFFFF
            uc.mem_map(start, end - start)
            uc.mem_write(segment["p_vaddr"], segment.data())
            if segment["p_flags"] & 2:
                writable = (start, end)
        for offset, target in program.relative.items():
            uc.mem_write(offset, struct.pack("<Q", target))
        external = {}
        for offset, name, address in program.symbols:
            if address is None:
                address = external.setdefault(name, EXTERNAL + 16 * len(external))
            uc.mem_write(offset, struct.pack("<Q", address))
        self.external = {address: name for name, address in external.items()}
        uc.mem_map(EXTERNAL, MB)
        uc.mem_map(ARGUMENT, MB)
        uc.mem_map(HEAP, HEAP_SIZE)
        uc.mem_map(STACK, 8 * MB)
        uc.mem_map(PLACEHOLDER, 0x10000)
        self.filler = struct.pack("<Q", PLACEHOLDER) * 0x2000
        uc.mem_write(PLACEHOLDER, self.filler)
        uc.mem_write(0, self.filler[:0x300])  # the file header: a null pointer leads to the placeholder too
        # A clean copy of the changeable memory, put back before each run so that runs do not affect each other
        self.writable = (writable[0], bytes(uc.mem_read(writable[0], writable[1] - writable[0])))
        self.heap = HEAP
        # From here on the emulator calls these methods: before each instruction, on each write, on each bad access
        uc.hook_add(UC_HOOK_CODE, self._step)
        uc.hook_add(UC_HOOK_MEM_WRITE, self._write)
        uc.hook_add(UC_HOOK_MEM_UNMAPPED, self._unmapped)

    # --- reading

    def x(self, i):
        """Register x0 to x30: x0 to x7 hold the arguments of a call, x0 its result, x30 where to return to."""
        return self.uc.reg_read(UC_ARM64_REG_X0 + i if i < 29 else UC_ARM64_REG_X30)

    def pointer(self, address):
        return struct.unpack("<Q", self.uc.mem_read(address, 8))[0]

    def string(self, address):
        """The `std::string` at an address, or None if there is none.

        Such an object takes 32 bytes: pointer to the text, length, and 16 bytes that hold the text itself if it is
        short. Any address can be asked, so everything is checked: does the pointer lead to a sensible place, does the
        text end where the length says, is it plain ASCII?
        """
        try:
            data, length = struct.unpack("<QQ", self.uc.mem_read(address, 16))
            inline = data == address + 16
            if length > (15 if inline else 3000) or not (inline or HEAP <= data < self.heap):
                return None
            text = bytes(self.uc.mem_read(data, length + 1))
        except UcError:
            return None
        if text[length] != 0 or any(c not in (9, 10) and not 32 <= c <= 126 for c in text[:length]):
            return None
        return text[:length].decode()

    # --- running

    def run(self, function, on_call):
        """Runs a function and calls `on_call(target, [x0 ... x7])` for every call it would make.

        Returns "ok" if it got to its end, "stopped" at a limit, else the name of the error. What was seen until then
        is valid in any case.
        """
        uc = self.uc
        uc.mem_write(*self.writable)
        zero = bytes(MB)
        for at in range(HEAP, min(self.heap + MB, HEAP + HEAP_SIZE - MB), MB):
            uc.mem_write(at, zero)
        uc.mem_write(STACK_TOP - MB, zero * 2)
        uc.mem_write(ARGUMENT, self.filler * 8)
        # written: address -> step of the last write; recent: addresses written since the caller last looked
        self.heap, self.written, self.recent = HEAP, {}, []
        self.steps = self.calls = 0
        self.on_call = on_call
        self.body, self.helper = range(function, self.program.function_end(function)), range(0)
        for i in range(8):
            uc.reg_write(UC_ARM64_REG_X0 + i, ARGUMENT + 0x10000 * i)
        uc.reg_write(SP, STACK_TOP)
        uc.reg_write(UC_ARM64_REG_X30, RETURN)
        try:
            uc.emu_start(function, RETURN, timeout=8_000_000, count=MAX_STEPS)
        except (UcError, MemoryError, OverflowError, ValueError) as error:
            return f"{type(error).__name__}"
        return "ok" if uc.reg_read(PC) == RETURN else "stopped"

    def _return(self, value=None):
        """Goes on after the call, as if the called function had returned `value`."""
        if value is not None:
            self.uc.reg_write(UC_ARM64_REG_X0, value)
        self.uc.reg_write(PC, self.x(30))

    def _step(self, uc, address, size, _):
        """Before each instruction: still inside the function? If not, it has just called something."""
        self.steps += 1
        if address in self.body or address in self.helper:
            return
        if address in (0, PLACEHOLDER):  # a method of an object that does not exist
            return self._return(PLACEHOLDER)
        target = address
        if address in self.program.plt:
            # Library calls go through a small stub that loads the real address from a table: read the table instead
            adrp, ldr = struct.unpack("<II", uc.mem_read(address, 8))
            target = self.pointer(adrp_page(adrp, address) + ((ldr >> 10) & 0xFFF) * 8)
        if target in self.external:
            return self._library(self.external[target])
        self.calls += 1
        if self.calls > MAX_CALLS:
            return uc.emu_stop()
        if address in self.program.text and self.x(1) in self.program.rodata and self._builds_string(address):
            # A fixed text as second argument and a small function: let it run, it makes a string of the text
            self.helper = range(address, self.program.function_end(address))
            return
        self.on_call(address, [self.x(i) for i in range(8)])
        self._return()

    @functools.lru_cache(None)
    def _builds_string(self, function):
        """Whether a function is so small that it can only be the constructor of a `std::string` from a text.

        Recognised by its shape, not by its address: short, and it calls nothing but the library.
        """
        end = self.program.function_end(function)
        if self.program.function_at(function) != function or end - function > 0x200:
            return False
        for at in range(function, end, 4):
            word = struct.unpack_from("<I", self.program.data, at)[0]
            if word & 0xFC000000 == 0x94000000 and at + 4 * signed(word & 0x3FFFFFF, 26) not in self.program.plt:
                return False
            if word & 0xFFFFFC1F == 0xD63F0000:
                return False
        return True

    def _allocate(self, size):
        """`malloc` in its simplest form: the next free place, never given back."""
        size = 0x1000 if size > MB else size
        if self.heap + size > HEAP + HEAP_SIZE - MB:
            raise MemoryError
        address, self.heap = self.heap, self.heap + ((size + 31) & ~15)
        return address

    def _library(self, name):
        """The library functions that strings need; every other one does nothing and returns its first argument."""
        uc, a, b, n = self.uc, self.x(0), self.x(1), self.x(2)
        if name in ("_Znwm", "malloc"):  # _Znwm is `new`
            return self._return(self._allocate(a))
        if name in ("memcpy", "memmove", "memset"):
            if 0 < n <= MB:
                uc.mem_write(a, bytes([b & 255]) * n if name == "memset" else bytes(uc.mem_read(b, n)))
                self._note(a, n)
        elif name == "strlen":
            length = 0
            while length < 4000 and uc.mem_read(a + length, 1) != b"\0":
                length += 1
            return self._return(length)
        elif name.endswith("9_M_createERmm"):  # std::string asks for memory, the size is behind a pointer
            return self._return(self._allocate(self.pointer(b) + 1))
        elif name.endswith("_M_appendEPKcm") or name.endswith("6appendEPKcm"):
            text = (self.string(a) or "").encode() + bytes(uc.mem_read(b, n))
            data = self._allocate(len(text) + 1)
            uc.mem_write(data, text + b"\0")
            uc.mem_write(a, struct.pack("<QQ", data, len(text)))
            self._note(a, 16)
        self._return(a)

    def _note(self, address, size):
        """Remembers when a place was written: this is how fresh strings are told from leftovers."""
        for word in range(address & ~7, min(address + size, address + 4096), 8):
            self.written[word] = self.steps
            self.recent.append(word)

    def _write(self, uc, access, address, size, value, _):
        self._note(address, size)

    def _unmapped(self, uc, access, address, size, value, _):
        """Access to memory that does not exist: create it, full of pointers to the placeholder, and go on."""
        if access == UC_MEM_FETCH_UNMAPPED:
            return False
        try:
            uc.mem_map(address & ~0xFFFF, 0x10000)
        except UcError:
            return False
        uc.mem_write(address & ~0xFFFF, self.filler)
        return True
