# Step 1. Pulls the parts of Overture Maps (free, OpenStreetMap based) that the Job Board's city needs into work/out.
#   pip install pyarrow numpy shapely duckdb; npm pack zipcodes and save its list as work/zips.json: [[zip, lat, lon, city, state], ...]
#   cd work; python ../fetch.py list; for k in address segment building water; do python ../fetch.py $k 5; done      about 25 minutes, 15 GB read, 1 GB kept
import sys,os,pickle,json,time,numpy as np,pyarrow as pa,pyarrow.compute as pc,pyarrow.parquet as pq,pyarrow.fs as fs,shapely,threading
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
kind=sys.argv[1]
R='overturemaps-us-west-2/release/2026-12-16.0/' # change to the newest release
Z=json.load(open('zips.json')); M=set()
for z,la,lo,_,_ in Z:
    a,b=int(np.floor(la*10)),int(np.floor(lo*10))
    for i in range(-2,3):
        for j in range(-2,3): M.add((a+i,b+j))
mask=np.zeros((900,3600),bool)
for a,b in M:
    if 0<=a<900 and -1800<=b<1800: mask[a,b+1800]=1
def near(x,y): return mask[np.clip(np.floor(y*10).astype(int),0,899),np.clip(np.floor(x*10).astype(int)+1800,0,3599)]
L=threading.local()
def S():
    if not hasattr(L,'s'): L.s=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy'),tls_ca_file_path=os.environ.get('SSL_CERT_FILE'))
    return L.s
BB=['bbox.xmin','bbox.ymin','bbox.xmax','bbox.ymax']
def box(t):
    b=t['bbox'].combine_chunks(); return [np.asarray(b.field(k),dtype='f8') for k in ('xmin','ymin','xmax','ymax') if b.type.get_field_index(k)>=0]
def segment(t):
    t=t.filter(pc.is_in(t['class'],pa.array(['motorway','trunk','primary','secondary','tertiary'])))
    if not len(t): return
    x0,y0,x1,y1=box(t); k=near((x0+x1)/2,(y0+y1)/2); t=t.filter(pa.array(k))
    if not len(t): return
    g=shapely.simplify(shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False)),.00015)
    return pa.table({'c':t['class'].combine_chunks().cast('string'),'g':pa.array(shapely.to_wkb(shapely.set_precision(g,1e-5,mode='pointwise')),pa.binary())})
def water(t):
    x0,y0,x1,y1=box(t); big=((x1-x0)*(y1-y0)>8e-6)|np.isin(t['class'].to_numpy(zero_copy_only=False).astype(str),['river'])
    t=t.filter(pa.array(big)); 
    if not len(t): return
    g=shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False)); x0,y0,x1,y1=shapely.bounds(g).T
    k=near((x0+x1)/2,(y0+y1)/2)|((x1-x0)>.15)|((y1-y0)>.15); g=g[k]; t=t.filter(pa.array(k))
    if not len(t): return
    return pa.table({'c':t['class'].combine_chunks().cast('string'),'s':t['subtype'].combine_chunks().cast('string'),'g':pa.array(shapely.to_wkb(shapely.simplify(g,.0002)),pa.binary())})
def building(t):
    h=np.nan_to_num(np.asarray(t['height'].combine_chunks().to_numpy(zero_copy_only=False),dtype='f8')); f=np.nan_to_num(np.asarray(t['num_floors'].combine_chunks().to_numpy(zero_copy_only=False),dtype='f8')); h=np.where(h>0,h,f*3.6)
    x0,y0,x1,y1=box(t); k=(h>=18)&near(x0,y0)
    if k.any(): return pa.table({'x0':x0[k],'y0':y0[k],'x1':x1[k],'y1':y1[k],'h':h[k]})
def address(t):
    t=t.filter(pc.equal(t['country'],'US'))
    if not len(t): return
    x,y=box(t)
    num=pc.extract_regex(pc.coalesce(t['number'].combine_chunks().cast('string'),pa.scalar('')),r'^\s*(?P<n>\d{1,6})'); n=pc.struct_field(num,'n').cast('int64'); n=pc.fill_null(n,-1).to_numpy(zero_copy_only=False)
    q=pa.table({'z':pc.utf8_slice_codeunits(pc.coalesce(t['postcode'].combine_chunks().cast('string'),pa.scalar('')),0,5),'s':pc.utf8_upper(pc.coalesce(t['street'].combine_chunks().cast('string'),pa.scalar(''))),'b':n//100,'x':x,'y':y})
    q=q.filter(pc.and_(pc.greater_equal(q['b'],0),pc.not_equal(q['s'],'')))
    q=q.group_by(['z','s','b']).aggregate([('x','sum'),('y','sum'),('x','count')]); return q
T={'segment':('theme=transportation/type=segment',['geometry','class','subtype']),'building':('theme=buildings/type=building',['height','bbox.xmin','bbox.ymin','bbox.xmax','bbox.ymax','num_floors']),'address':('theme=addresses/type=address',['street','number','postcode','country','bbox.xmin','bbox.ymin']),'water':('theme=base/type=water',['geometry','class','subtype']),'place':('theme=places/type=place',['names','categories','confidence','bbox.xmin','bbox.ymin'])}
B=[(-125,24.4,-66.8,49.5),(-160.6,18.8,-154.7,22.4),(-168,54,-130,71.5)]
def footer(a):
    k,p,cols=a
    m=pq.ParquetFile(S().open_input_file(p)).metadata; out=[]
    names=[m.schema.column(i).path for i in range(m.num_columns)]
    ix={n:i for i,n in enumerate(names)}
    for r in range(m.num_row_groups):
        g=m.row_group(r); s=lambda n:g.column(ix['bbox.'+n]).statistics
        x0,y0,x1,y1=s('xmin').min,s('ymin').min,s('xmax').max,s('ymax').max
        if any(x0<b[2] and x1>b[0] and y0<b[3] and y1>b[1] for b in B):
            out.append((p,r,g.num_rows,sum(g.column(i).total_compressed_size for i,n in enumerate(names) if any(n==c or n.startswith(c+'.') for c in cols))))
    return k,out
C={'segment':['class','geometry']+BB,'water':['class','subtype','geometry']+BB,'building':['height','num_floors']+BB,'address':['street','number','postcode','country','bbox.xmin','bbox.ymin']}.get(kind)
def file(a):
    i,p,rs=a; out=f'out/{kind}-{i}.parquet'
    if os.path.exists(out): return 0
    def rg(r):
        for k in range(4):
            try: return globals()[kind](pq.ParquetFile(S().open_input_file(p)).read_row_group(r,columns=C))
            except OSError as e: err=e; time.sleep(1+k)
        raise err
    with ThreadPoolExecutor(6) as e: T=[t for t in e.map(rg,rs) if t is not None]
    if T: pq.write_table(pa.concat_tables(T,promote_options='permissive'),out+'.t'); os.rename(out+'.t',out)
    return sum(map(len,T))
if __name__=='__main__':
    if kind=='list':
        D={k:[] for k in T}
        with ThreadPoolExecutor(32) as e:
            for k,o in e.map(footer,[(k,f.path,c) for k,(t,c) in T.items() for f in S().get_file_info(fs.FileSelector(R+t))]): D[k]+=o
        pickle.dump(D,open('rg.pkl','wb')); sys.exit()
    os.makedirs('out',exist_ok=True); D=pickle.load(open('rg.pkl','rb'))[kind]; F={}
    for p,r,_,_ in D: F.setdefault(p,[]).append(r)
    J=[]; 
    for p in sorted(F):
        for k in range(0,len(F[p]),24): J.append((len(J),p,F[p][k:k+24]))
    t0=time.time(); n=0
    with Pool(int(sys.argv[2])) as P:
        for d,c in enumerate(P.imap_unordered(file,J)): n+=c; print(d+1,len(J),n,int(time.time()-t0),flush=True)
    print('DONE')
