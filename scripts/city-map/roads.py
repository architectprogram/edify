# Step 3. Packs roads, water and tall buildings: one file per 6 degree square.   python ../roads.py
# road, water and skyline packs: one file per 6 degree square, half degree cells inside
import glob,json,os,sys,numpy as np,pyarrow.parquet as pq,pyarrow as pa,shapely,math
from shapely.ops import unary_union
from collections import defaultdict
from multiprocessing import Pool
from addresses import enc
C=.5; B=6
def line(P,z):
    o='';a=b=0
    P=np.round(P*z).astype(int); last=None;n=0
    for x,y in P:
        if last is not None and x==last[0] and y==last[1]: continue
        o+=enc(int(x)-a)+enc(int(y)-b);a,b=int(x),int(y);last=(x,y);n+=1
    return o if n>1 else ''
def cells(g):
    x0,y0,x1,y1=shapely.bounds(g).T
    return np.floor((x0+x1)/2/C).astype(int),np.floor((y0+y1)/2/C).astype(int)
def do(a):
    (bx,by),R,W,H=a; O={}
    for k in set(R)|set(W)|set(H):
        cx,cy=k; org=np.array([cx*C,cy*C]); r={}
        for c,g in R.get(k,{}).items():
            tol={'0':.0006,'1':.0007,'2':.0009,'3':.0011}[c]
            m=shapely.line_merge(shapely.union_all(shapely.from_wkb(g),grid_size=1e-4)); parts=shapely.get_parts(m)
            parts=parts[shapely.length(parts)>{'0':.001,'1':.0015,'2':.002,'3':.004}[c]]
            r[c]=[s for s in (line(shapely.get_coordinates(p)-org,5e3) for p in shapely.simplify(parts,tol)) if s]
        w=[]
        if W.get(k):
            box=shapely.box(org[0]-.002,org[1]-.002,org[0]+C+.002,org[1]+C+.002)
            u=shapely.simplify(shapely.intersection(shapely.union_all(shapely.make_valid(shapely.from_wkb(W[k])),grid_size=1e-4),box),.0009)
            for p in shapely.get_parts(u):
                if p.geom_type!='Polygon' or p.area<2.2e-5: continue
                rs=[line(shapely.get_coordinates(p.exterior)-org,5e3)]+[line(shapely.get_coordinates(i)-org,5e3) for i in p.interiors if shapely.Polygon(i).area>3e-5]
                if rs[0]: w.append([x for x in rs if x])
        h=sorted(H.get(k,[]),key=lambda q:-q[4])[:900]
        hs=[]
        for x,y,ww,d,z in h: hs+=[round((x-org[0])*1e4),round((y-org[1])*1e4),max(1,round(ww/8)),max(1,round(d/8)),round(z)]
        if r or w or hs: O[f'{cx},{cy}']={'r':r,'w':w,'h':hs}
    t=json.dumps(O,separators=(',',':')); open(f'pk/map/{bx}_{by}.json','w').write(t); return len(t),f'{bx}_{by}'
if __name__=='__main__':
    os.makedirs('pk/map',exist_ok=True); lim=[float(x) for x in sys.argv[1:5]]
    Z=set()
    for z,la,lo,_,_ in json.load(open('zips.json')):
        for i in (-.35,0,.35):
            for j in (-.45,0,.45): Z.add((math.floor((lo+j)/C),math.floor((la+i)/C)))
    if lim: Z={(x,y) for x,y in Z if lim[0]<=x*C<lim[2] and lim[1]<=y*C<lim[3]}
    R=defaultdict(lambda:defaultdict(list)); K={'motorway':'0','trunk':'1','primary':'1','secondary':'2','tertiary':'3'}
    for f in glob.glob('out/segment-*.parquet'):
        t=pq.read_table(f); g=t['g'].to_numpy(); cx,cy=cells(shapely.from_wkb(g)); c=t['c'].to_pylist()
        for i in range(len(g)):
            k=(int(cx[i]),int(cy[i]))
            if k in Z: R[k][K[c[i]]].append(g[i])
    W=defaultdict(list)
    for f in glob.glob('out/water-*.parquet'):
        t=pq.read_table(f); s=np.array(t['s'].to_pylist(),dtype=str); G=shapely.from_wkb(t['g'].to_numpy()); ty=shapely.get_type_id(G); ok=np.isin(ty,(3,6)); G=G[ok]
        if not len(G): continue
        x0,y0,x1,y1=shapely.bounds(G).T
        for i,g in enumerate(G):
            X=range(math.floor(x0[i]/C),math.floor(x1[i]/C)+1);Y=range(math.floor(y0[i]/C),math.floor(y1[i]/C)+1)
            ks=[(x,y) for x in X for y in Y if (x,y) in Z]
            if not ks: continue
            if len(X)*len(Y)==1: W[ks[0]].append(shapely.to_wkb(g)); continue
            g=shapely.make_valid(g)
            for k in ks:
                q=shapely.intersection(g,shapely.box(k[0]*C-.003,k[1]*C-.003,k[0]*C+C+.003,k[1]*C+C+.003))
                if not q.is_empty: W[k].append(shapely.to_wkb(q))
    H=defaultdict(list)
    for f in glob.glob('out/building-*.parquet'):
        t=pq.read_table(f).to_pydict(); 
        for x0,y0,x1,y1,h in zip(t['x0'],t['y0'],t['x1'],t['y1'],t['h']):
            if h>450: continue
            k=(math.floor(x0/C),math.floor(y0/C))
            if k in Z: m=math.cos(math.radians(y0)); H[k].append(((x0+x1)/2,(y0+y1)/2,(x1-x0)*111320*m,(y1-y0)*111320,h))
    J=defaultdict(list)
    for k in Z: J[(math.floor(k[0]*C/B)*B,math.floor(k[1]*C/B)*B)].append(k)
    A=[(b,{k:dict(R[k]) for k in ks if k in R},{k:W[k] for k in ks if k in W},{k:H[k] for k in ks if k in H}) for b,ks in J.items()]
    del R,W,H
    with Pool(4) as P: L=sorted(P.imap_unordered(do,A),reverse=True)
    print(len(L),sum(x[0] for x in L)/1e6,L[:6])
