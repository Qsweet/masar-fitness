import json,base64,sys,os
D=sys.argv[1]=='2'; N=319 if D else 160; O=sys.argv[2]
src=lambda i: f'site/f/{i:03d}.webp' if not D else (f'site/f/{i//2:03d}.webp' if i%2==0 else f'fm/{i:04d}.webp')
key=[i for i in range(0,N) if i%8==0 or i==N-1]; rest=[i for i in range(N) if i not in key]
size=24; P=[key[:20],key[20:]]+[rest[i:i+size] for i in range(0,len(rest),size)]; P=[p for p in P if p]
for k,p in enumerate(P): json.dump([[i,base64.b64encode(open(src(i),'rb').read()).decode()] for i in p],open(f'{O}/p{k}.json','w'),separators=(',\n',':'))
json.dump(list(range(len(P))),open('packs%s.txt'%sys.argv[1],'w')); print(len(P))
