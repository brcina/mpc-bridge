"""Prototype (028): functions of the MPC program that refer to the scripting help texts. Reads a local copy only."""
import struct, numpy as np, bisect, pickle
from elftools.elf.elffile import ELFFile
import os
CACHE=os.path.expanduser('~/.cache/mpc-bridge/firmware/3.10.1.12/')
P=CACHE+'MPC'
d=open(P,'rb').read(); e=ELFFile(open(P,'rb'))
h=e.get_section_by_name('.eh_frame_hdr'); o=h['sh_offset']; va=h['sh_addr']
print('hdr',d[o:o+4].hex())
n=struct.unpack_from('<I',d,o+8)[0]
t=np.frombuffer(d,dtype='<i4',count=2*n,offset=o+12).reshape(-1,2)
starts=sorted((t[:,0].astype('int64')+va).tolist()); print('funcs',n)
tx=e.get_section_by_name('.text'); b=tx['sh_addr']; off=tx['sh_offset']; w=np.frombuffer(d,dtype='<u4',count=tx['sh_size']//4,offset=off)
ap=np.nonzero((w&0x9F000000)==0x90000000)[0]
ins=w[ap].astype('int64'); imm=((((ins>>5)&0x7FFFF)<<2)|((ins>>29)&3)); imm=np.where(imm&(1<<20),imm-(1<<21),imm)
page=((b+ap*4)&~0xFFF)+(imm<<12)
lo,hi=0x4f79000,0x4f85000
sel=ap[(page>=lo)&(page<hi)]
from collections import Counter
c=Counter()
for i in sel: c[starts[bisect.bisect_right(starts,b+int(i)*4)-1]]+=1
for f,k in c.most_common(60):
    j=bisect.bisect_right(starts,f); print(hex(f),k,'size',starts[j]-f)
print('total funcs',len(c),sum(c.values()))
pickle.dump((starts,c),open(CACHE+'functions.pkl','wb'))
