"""Prototype (028): runs a registration function in an emulator and prints the strings it passes on.

Usage: emulate.py 0x3007f44   (firmware 3.10.1.12: mpc.exporter). Needs unicorn and pyelftools, and the output of
find_registrations.py. Nothing runs on the MPC; calls out of the function are skipped.
"""
import struct,sys,pickle,bisect
from unicorn import *; from unicorn.arm64_const import *
from elftools.elf.elffile import ELFFile
import os
CACHE=os.path.expanduser('~/.cache/mpc-bridge/firmware/3.10.1.12/')
P=CACHE+'MPC'
d=open(P,'rb').read(); e=ELFFile(open(P,'rb'))
starts=pickle.load(open(CACHE+'functions.pkl','rb'))[0]
X=[UC_ARM64_REG_X0+i for i in range(29)]+[UC_ARM64_REG_X29,UC_ARM64_REG_X30]
STK=0x700000000000; HEAP=0x600000000000; OBJ=0x500000000000; EXT=0x400000000000
mu=Uc(UC_ARCH_ARM64,UC_MODE_ARM)
for s in e.iter_segments():
    if s['p_type']=='PT_LOAD':
        a=s['p_vaddr']&~0xffff; end=(s['p_vaddr']+s['p_memsz']+0xffff)&~0xffff
        mu.mem_map(a,end-a); mu.mem_write(s['p_vaddr'],d[s['p_offset']:s['p_offset']+s['p_filesz']])
# relocations
ext={}; dyn=e.get_section_by_name('.dynsym')
for s in e.iter_sections():
    if s['sh_type']!='SHT_RELA': continue
    raw=s.data()
    for o,info,add in struct.iter_unpack('<QQq',raw):
        t=info&0xffffffff; sym=info>>32
        if t==1027: mu.mem_write(o,struct.pack('<Q',add))
        elif t in (1025,1026,257) and sym:
            y=dyn.get_symbol(sym)
            if y['st_shndx']!='SHN_UNDEF': v=y['st_value']+add
            else: v=ext.setdefault(y.name,EXT+16*len(ext))
            mu.mem_write(o,struct.pack('<Q',v))
names={v:k for k,v in ext.items()}
mu.mem_map(EXT,0x100000); mu.mem_write(EXT,b'\xc0\x03\x5f\xd6'*(0x100000//4))
mu.mem_map(STK,0x800000); mu.mem_map(HEAP,0x8000000); mu.mem_map(OBJ,0x400000)
plt=[s for s in e.iter_sections() if s.name=='.plt'][0]; pl,ph=plt['sh_addr'],plt['sh_addr']+plt['sh_size']
heap=[HEAP]
DS=0x7b20000; DE=(0x7b23d10+0x59a1e9+0xffff)&~0xffff
SNAP=bytes(mu.mem_read(DS,DE-DS))
FAKE=0x510000000000; mu.mem_map(FAKE,0x10000); mu.mem_write(FAKE,struct.pack('<Q',FAKE)*0x2000); mu.mem_write(0,struct.pack('<Q',FAKE)*0x60)
ZERO=b'\0'*0x100000
def reset():
    mu.mem_write(DS,SNAP); used=heap[0]-HEAP
    for k in range(0,used+0x100000,0x100000):
        if HEAP+k+0x100000<=HEAP+0x8000000: mu.mem_write(HEAP+k,ZERO)
    heap[0]=HEAP; mu.mem_write(STK+0x500000,ZERO+ZERO)
    mu.mem_write(OBJ,struct.pack('<Q',FAKE)*(0x80000//8))
def rq(a): return struct.unpack('<Q',mu.mem_read(a,8))[0]
def cs(a,n=4000):
    try: b=bytes(mu.mem_read(a,n)); return b.split(b'\0')[0]
    except UcError: return None
def sstr(a):
    try: p,l=struct.unpack('<QQ',mu.mem_read(a,16))
    except UcError: return None
    if l>3000: return None
    if p!=a+16 and not(HEAP<=p<heap[0]): return None
    if p==a+16 and l>15: return None
    try: b=bytes(mu.mem_read(p,l+1))
    except UcError: return None
    if b[l]!=0 or any(c<9 or c>126 for c in b[:l]): return None
    return b[:l].decode()
def alloc(n):
    if n>0x100000: n=0x1000
    if heap[0]+n>HEAP+0x7000000: raise MemoryError
    p=heap[0]; heap[0]+=(n+31)&~15; return p
calls=[]
def ret(v=None):
    if v is not None: mu.reg_write(X[0],v)
    mu.reg_write(UC_ARM64_REG_PC,mu.reg_read(X[30]))
class St: root=(0,0); steps=0
def plthandler(nm):
    x=[mu.reg_read(X[i]) for i in range(4)]
    if nm in('_Znwm','malloc'): return ret(alloc(x[0]))
    if nm in('memcpy','memmove','memset') and x[2]>0x100000: return ret(x[0])
    if nm in('memcpy','memmove'): mu.mem_write(x[0],bytes(mu.mem_read(x[1],x[2]))) if x[2] else 0; return ret(x[0])
    if nm=='memset': mu.mem_write(x[0],bytes([x[1]&255])*x[2]); return ret(x[0])
    if nm=='strlen': return ret(len(cs(x[0]) or b''))
    if nm.endswith('9_M_createERmm'): return ret(alloc(rq(x[1])+1))
    if '_M_append' in nm and 'basic_string' in nm or nm.endswith('6appendEPKcm'):
        s=sstr(x[0]) or ''; n=s.encode()+bytes(mu.mem_read(x[1],x[2])); p=alloc(len(n)+1); mu.mem_write(p,n+b'\0'); mu.mem_write(x[0],struct.pack('<QQ',p,len(n))); return ret(x[0])
    return ret(0 if nm.startswith('_ZdlPv') else x[0])
def hook(uc,a,size,u):
    St.steps+=1
    if St.root[0]<=a<St.root[1]: return
    if a==FAKE or a==0: return ret(FAKE)
    if pl<=a<ph:  # resolve plt: adrp x16; ldr x17,[x16,#]
        i0,i1=struct.unpack('<II',uc.mem_read(a,8)); 
        imm=(((i0>>5)&0x7ffff)<<2)|((i0>>29)&3); imm=imm-(1<<21) if imm&(1<<20) else imm
        got=(a&~0xfff)+(imm<<12)+((i1>>10)&0xfff)*8
        v=rq(got); nm=names.get(v)
        if nm: return plthandler(nm)
    if a>=EXT and a in names: return plthandler(names[a])
    regs=[uc.reg_read(X[i]) for i in range(8)]
    if len(calls)>4000: uc.emu_stop(); return
    calls.append((uc.reg_read(X[30])-4,a,regs,uc.reg_read(UC_ARM64_REG_SP)))
    HOOK[0](calls[-1]); ret()
HOOK=[lambda c:None]
mu.hook_add(UC_HOOK_CODE,hook)
def bad(uc,acc,a,size,val,u):
    if acc==UC_MEM_FETCH_UNMAPPED: return False
    pg=a&~0xffff
    try: uc.mem_map(pg,0x20000)
    except UcError:
        try: uc.mem_map(pg,0x10000)
        except UcError: return False
    uc.mem_write(pg,struct.pack('<Q',FAKE)*0x2000); return True
mu.hook_add(UC_HOOK_MEM_UNMAPPED,bad)
def run(f,cb):
    HOOK[0]=cb; calls.clear(); end=starts[bisect.bisect_right(starts,f)]; St.root=(f,end); St.steps=0
    for i in range(8): mu.reg_write(X[i],OBJ+0x10000*i)
    reset()
    mu.reg_write(UC_ARM64_REG_SP,STK+0x600000); mu.reg_write(X[30],0x1234000000); 
    try: mu.emu_start(f,0x1234000000,timeout=8_000_000,count=400_000)
    except (UcError,MemoryError,OverflowError,ValueError,TypeError) as x: return f'{type(x).__name__} pc={mu.reg_read(UC_ARM64_REG_PC):#x}'
    return 'ok' if mu.reg_read(UC_ARM64_REG_PC)==0x1234000000 else f'stopped pc={mu.reg_read(UC_ARM64_REG_PC):#x}'
if __name__=='__main__':
    def show(c):
        site,t,r,sp=c; o=[]
        for i,v in enumerate(r):
            s=sstr(v)
            if s: 
                l=[s]; k=v+32
                while len(l)<8 and sstr(k): l.append(sstr(k)); k+=32
                o.append(f'x{i}={l}')
            elif v<0x8300000 and v>0x4000000 and cs(v) and len(cs(v))>2: 
                try:o.append(f'x{i}="{cs(v).decode()[:60]}"')
                except: pass
        print(hex(site),'->',hex(t),' '.join(o)[:700])
    for a in sys.argv[1:]: print(run(int(a,16),show),St.steps)
