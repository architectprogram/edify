# Step 2. Packs addresses into one small file per two zip digits: { zip: [lat, lon, city, state, { street: blocks }] }. Only block corners are kept, no house list.
#   python ../addresses.py            every zip code, with streets for STREETS only. Add prefixes there when a client works somewhere else.
STREETS=[*map(str,range(43,56)),*map(str,range(60,69)),'91','92'] # the Midwest and San Diego
import duckdb,json,re,os,sys
W={'STREET':'ST','AVENUE':'AVE','AV':'AVE','BOULEVARD':'BLVD','ROAD':'RD','DRIVE':'DR','LANE':'LN','COURT':'CT','PLACE':'PL','CIRCLE':'CIR','PARKWAY':'PKWY','PKY':'PKWY','TERRACE':'TER','TERR':'TER','TRAIL':'TRL','HIGHWAY':'HWY','SQUARE':'SQ','POINT':'PT','CROSSING':'XING','HEIGHTS':'HTS','RIDGE':'RDG','NORTH':'N','SOUTH':'S','EAST':'E','WEST':'W','NORTHEAST':'NE','NORTHWEST':'NW','SOUTHEAST':'SE','SOUTHWEST':'SW','SAINT':'ST','FIRST':'1ST','SECOND':'2ND','THIRD':'3RD','FOURTH':'4TH','FIFTH':'5TH','SIXTH':'6TH','SEVENTH':'7TH','EIGHTH':'8TH','NINTH':'9TH','TENTH':'10TH'}
def norm(s): return ' '.join(W.get(w,w) for w in re.sub(r"[^A-Z0-9 ]",'',s.replace('-',' ')).split())
def enc(v):
    v=~(v<<1) if v<0 else v<<1; o=''
    while v>=32: o+=chr((32|(v&31))+63); v>>=5
    return o+chr(v+63)
def thin(P):
    # keep only the blocks a straight line between their neighbours would get wrong by more than about 50 m
    if len(P)<3: return P
    a,z=P[0],P[-1]; w,wi=0,0
    for i in range(1,len(P)-1):
        t=(P[i][0]-a[0])/(z[0]-a[0]); d=max(abs(a[1]+t*(z[1]-a[1])-P[i][1])*.75,abs(a[2]+t*(z[2]-a[2])-P[i][2]))
        if d>w: w,wi=d,i
    if w<=5: return [a,z]
    return thin(P[:wi+1])[:-1]+thin(P[wi:])
if __name__=='__main__':
    c=duckdb.connect(); c.execute("set memory_limit='9GB'"); c.execute("create view a as select z,s,b,sum(x_sum)x,sum(y_sum)y,sum(x_count)n from 'out/address-*.parquet' group by all")
    Z={z:(la,lo,ci,st) for z,la,lo,ci,st in json.load(open('zips.json'))}
    os.makedirs('pk/addr',exist_ok=True); tot=0
    pre=sorted({z[:2] for z in Z}); pre=[p for p in pre if not sys.argv[1:] or p in sys.argv[1:]]
    for p in pre:
        D={}
        for z,s,b,x,y,n in c.execute("select z,s,b,x,y,n from a where z like ? order by z",[p+'%']).fetchall() if p in STREETS else []:
            if z not in Z or len(s)>40: continue
            s=norm(re.split(r'\s(?:APT|UNIT|STE|SUITE|LOT|TRLR|BLDG|#)\b',s)[0]); 
            if not s: continue
            q=D.setdefault(z,{}).setdefault(s,{}); a=q.get(b)
            q[b]=(x+(a[0] if a else 0),y+(a[1] if a else 0),n+(a[2] if a else 0))
        O={}
        for z in Z:
            if z[:2]!=p: continue
            la,lo,ci,st=Z[z]; S={}
            for s,q in sorted(D.get(z,{}).items()):
                P=[(b,round(x/n*1e4),round(y/n*1e4)) for b,(x,y,n) in sorted(q.items())]
                P=thin([p for p in P if abs(p[1]-lo*1e4)<8000 and abs(p[2]-la*1e4)<8000]); pb=0;px=round(lo*1e4);py=round(la*1e4);o=''
                for b,X,Y in P: o+=enc(b-pb)+enc(X-px)+enc(Y-py); pb,px,py=b,X,Y
                if o: S[s]=o
            O[z]=[la,lo,ci,st,S]
        t=json.dumps(O,separators=(',',':')); tot+=len(t); open(f'pk/addr/{p}.json','w').write(t)
    print(len(pre),tot/1e6)
