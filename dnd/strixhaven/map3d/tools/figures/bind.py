# the last step: light models, their pictures and their bones are packed into one file for a place.   from bind import *
import numpy as np,json,gzip,io,os,time,heapq;from PIL import Image;from scipy import ndimage as nd
A=np.array;nz=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9);srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,1e-9,None)**(1/2.4)-.055)
def ordered(I,n):   # faces that touch follow one another, corners are numbered as they are met: quicker on the card and smaller in the file
    adj={};
    for f,t in enumerate(I):
        for v in t:adj.setdefault(int(v),[]).append(f)
    seen=np.zeros(len(I),bool);out=[];from collections import deque
    for s in range(len(I)):
        if seen[s]:continue
        q=deque([s]);seen[s]=True
        while q:
            f=q.popleft();out.append(f)
            for v in I[f]:
                for g in adj[int(v)]:
                    if not seen[g]:seen[g]=True;q.append(g)
    return I[out]
def renumber(I,n):
    m=np.full(n,-1);k=0
    for v in I.ravel():
        if m[v]<0:m[v]=k;k+=1
    keep=np.argsort(m)[(m<0).sum():];return m,keep
def shade(V,N,I,ground=0.,rays=26,reach=.42,cells=96):   # how open each corner lies to the air round it, floor counted: 1 open, 0 shut in
    lo,hi=V.min(0),V.max(0);h=float((hi-lo).max())/cells;pad=6;o=lo-pad*h;dim=np.ceil((hi-lo)/h).astype(int)+2*pad;t=V[I];g=np.zeros(dim,bool);e=np.linalg.norm(t-np.roll(t,1,1),axis=2).max();k=int(np.clip(np.ceil(e/h*1.2),2,40));a,b=np.meshgrid(np.arange(k+1),np.arange(k+1));q=a+b<=k;a,b=a[q]/k,b[q]/k
    for s in range(0,len(t),4000):x=t[s:s+4000];p=(x[:,None,0]*(1-a-b)[None,:,None]+x[:,None,1]*a[None,:,None]+x[:,None,2]*b[None,:,None]).reshape(-1,3);g[tuple(((p-o)/h).astype(int).T)]=True
    g=nd.binary_fill_holes(g);G=nd.gaussian_filter(g.astype('f'),.8);rng=np.random.default_rng(3);d=nz(rng.normal(size=(len(V),rays,3)));d=nz(d+N[:,None]*1.05);T=np.ones((len(V),rays),'f');size=float((hi-lo)[1])
    for r in np.linspace(1.7,reach*size/h,9):p=V[:,None]+N[:,None]*h*.9+d*h*r;x=(p-o)/h-.5;s=nd.map_coordinates(G,x.reshape(-1,3).T,order=1,cval=0).reshape(T.shape);s=np.where(p[...,1]<ground,1.,s) if ground is not None else s;T*=1-np.clip(s*1.15,0,1)
    return np.clip(T.mean(1)*1.15,0,1)
def fewer(V,N,uv,I,want,hold=None):   # a much lighter list of faces over the same corners, so the same picture fits: corners are only ever pulled onto their neighbours
    I=[tuple(int(x) for x in t) for t in I];key={};W=np.empty(len(V),int)
    for i,p in enumerate(np.round(V/ (np.ptp(V,axis=0).max()*1e-6)).astype(np.int64)):W[i]=key.setdefault(tuple(p),len(key))
    n=len(key);P=np.zeros((n,3));P[W]=V;faces=[set() for _ in range(n)];alive=[True]*len(I)
    for f,t in enumerate(I):
        for v in t:faces[W[v]].add(f)
    Q=np.zeros((n,4,4))
    def plane(t):
        a,b,c=P[W[t[0]]],P[W[t[1]]],P[W[t[2]]];m=np.cross(b-a,c-a);l=np.linalg.norm(m);return m/l if l>1e-14 else m*0,l/2,a
    ec={}
    for f,t in enumerate(I):
        m,ar,a=plane(t);p=np.r_[m,-m@a];q=np.outer(p,p)*ar
        for v in t:Q[W[v]]+=q
        for j in range(3):x,y=t[j],t[(j+1)%3];wx,wy=W[x],W[y];ec.setdefault((min(wx,wy),max(wx,wy)),[]).append((f,x,y))
    for (x,y),l in ec.items():   # where two pieces of the picture meet, or a sheet ends, the line is held
        if len(l)==2 and {l[0][1],l[0][2]}=={l[1][1],l[1][2]}:continue
        for f,_,_ in l[:1]:
            m,ar,a=plane(I[f]);d=P[y]-P[x];c=np.cross(d,m);k=np.linalg.norm(c)
            if k<1e-14:continue
            c/=k;p=np.r_[c,-c@P[x]];q=np.outer(p,p)*(d@d)*.35;Q[x]+=q;Q[y]+=q
    if hold is not None:
        hw=np.zeros(n);np.maximum.at(hw,W,hold)
    else:hw=np.zeros(n)
    size=np.ptp(V,axis=0).max();h=[];ver=[0]*n;gone=[False]*n;left=len(I)
    def cost(u,v):p=np.r_[P[v],1.];return float(p@(Q[u]+Q[v])@p)*(1+8*hw[u])+1e-9*size*size*float(((P[u]-P[v])**2).sum())
    def push(u):
        nb={W[x] for f in faces[u] for x in I[f]}-{u}
        for v in nb:heapq.heappush(h,(cost(u,v),u,v,ver[u],ver[v]));heapq.heappush(h,(cost(v,u),v,u,ver[v],ver[u]))
    for u in range(n):
        for v in {W[x] for f in faces[u] for x in I[f]}-{u}:heapq.heappush(h,(cost(u,v),u,v,0,0))
    while h and left>want:
        c,u,v,a,b=heapq.heappop(h)
        if gone[u] or gone[v] or ver[u]!=a or ver[v]!=b:continue
        shared=faces[u]&faces[v]
        if not shared:continue
        to={}
        for f in shared:
            t=I[f];x=[q for q in t if W[q]==u][0];y=[q for q in t if W[q]==v][0];to.setdefault(x,y)
        mine={q for f in faces[u] for q in I[f] if W[q]==u}
        if not mine<=set(to):continue
        nu={W[x] for f in faces[u] for x in I[f]}-{u};nv={W[x] for f in faces[v] for x in I[f]}-{v}
        if len(nu&nv)>len(shared):continue
        ok=True;new=[]
        for f in faces[u]-shared:
            t=I[f];s=tuple(to[q] if W[q]==u else q for q in t);m0,_,_=plane(t);m1,a1,_=plane(s)
            if m0@m1<.25 or a1<1e-12*size*size:ok=False;break
            new.append((f,s))
        if not ok:continue
        for f in shared:
            alive[f]=False;left-=1
            for x in I[f]:faces[W[x]].discard(f)
        for f,s in new:
            I[f]=s;faces[v].add(f)
        faces[u]=set();gone[u]=True;Q[v]+=Q[u];hw[v]=max(hw[v],hw[u]*.0);ver[v]+=1;push(v)
    return np.array([t for f,t in enumerate(I) if alive[f]],int)
def webp(rgb,a,q,size=None):   # rgb and a: 0..1
    x=np.concatenate([rgb,a[...,None]],2) if a is not None else rgb
    if size and size!=x.shape[0]:k=x.shape[0]//size;x=x[:k*size,:k*size].reshape(size,k,size,k,-1).mean((1,3)) if x.shape[0]%size==0 else __import__('cv2').resize(x.astype('f'),(size,size),interpolation=3)
    im=Image.fromarray(np.round(np.clip(x,0,1)*255).astype(np.uint8),'RGBA' if a is not None else 'RGB');b=io.BytesIO();im.save(b,'WEBP',quality=q,method=6,exact=True,alpha_quality=80);return b.getvalue()
class Book:
    def __init__(s):s.figs=[];s.geo=b'';s.pics=b'';s.at={}
    def picture(s,name,paint,col=1024,shape=512,q=82,qs=84,gain=1.):   # colour, with (upside down) how much of it glows; fine shape in red and green, roughness in blue, metal (upside down) beside it
        z=np.load(paint) if isinstance(paint,str) else paint;c=np.clip(z['col'].astype('f')*gain,0,1);g=z['glow'].astype('f');k=g.max(2);w=np.clip(k*3,0,1)[...,None];c=c*(1-w)+np.clip(g/np.maximum(k,1e-4)[...,None],0,1)*w;kk=np.clip(k,0,1)**.5;n=z['nor'].astype('f');rm=z['rm'].astype('f').copy();dark=np.clip(1-c.max(2)/.07,0,1)*np.clip(rm[...,1],0,1);rm[...,1]*=1-.6*dark;c=c+dark[...,None]*np.array([.055,.055,.06])   # black iron mirrors nothing down here and reads as a hole: it is given a little tone of its own
        r=[]
        for b in (webp(srgb(c),1-kk*.9 if k.max()>.01 else None,q,col),webp(np.stack([n[...,0]*.5+.5,-n[...,1]*.5+.5,rm[...,0]],2),1-np.clip(rm[...,1],0,1)*.9 if rm[...,1].max()>.05 else None,qs,shape)):r.append([len(s.pics),len(b)]);s.pics+=b
        s.at[name]=r;print(f'  picture {name}: {r[0][1]>>10} + {r[1][1]>>10} KB');return name
    def figure(s,name,V,N,uv,I,bone,weight,ao,bones,pic,far=None,hold=None,**more):   # bones: [[name, parent, [x,y,z]]]; bone, weight: (n,k)
        t0=time.time();I=ordered(I,len(V));F=ordered(fewer(V,N,uv,I,far,hold),len(V)) if far else None;m,keep=renumber(I,len(V));V,N,uv,bone,weight,ao=[x[keep] for x in(V,N,uv,bone,weight,ao)];I=m[I];F=m[F] if F is not None else None;n=len(V);assert n<65536
        if 1<bone.shape[1]<4:e=4-bone.shape[1];bone=np.c_[bone,np.zeros((n,e),int)];weight=np.c_[weight,np.zeros((n,e))]
        k=bone.shape[1];o=np.argsort(-weight,1,kind='stable')[:,:4];b4=np.take_along_axis(bone,o,1).astype(int);w4=np.take_along_axis(weight,o,1);w4=np.round(w4/w4.sum(1,keepdims=True)*255).astype(int);w4[:,0]+=255-w4.sum(1);K=1 if (w4[:,0]==255).all() else 4
        lo,hi=V.min(0),V.max(0);step=float((hi-lo).max())/65535;d=[]
        def words(x):x=np.asarray(x).astype(np.int64);y=np.diff(x,prepend=0)&65535;d.append((y&255).astype(np.uint8).tobytes());d.append((y>>8).astype(np.uint8).tobytes())
        for j in range(3):words(np.round((V[:,j]-lo[j])/step))
        for j in range(3):d.append(np.round(np.clip(N[:,j],-1,1)*127).astype(np.int8).tobytes())
        d.append(np.round(np.clip(ao,0,1)*255).astype(np.uint8).tobytes());words(np.round(np.clip(uv[:,0],0,1)*65535));words(np.round(np.clip(1-uv[:,1],0,1)*65535))
        for j in range(K):d.append(b4[:,j].astype(np.uint8).tobytes())
        if K>1:
            for j in range(4):d.append(w4[:,j].astype(np.uint8).tobytes())
        words(I.ravel());
        if F is not None:words(F.ravel())
        b=b''.join(d);s.figs.append(dict(name=name,n=n,t=len(I)*3,f=0 if F is None else len(F)*3,k=K,lo=[float(x) for x in lo],hi=[float(x) for x in hi],step=step,at=len(s.geo),bones=bones,pic=pic,**more));s.geo+=b;print(f'  {name}: {n} corners, {len(I)} faces'+(f', far {len(F)}' if F is not None else '')+f', {time.time()-t0:.1f}s')
    def save(s,f):
        g=gzip.compress(s.geo,9);J=json.dumps(dict(figs=s.figs,pics=s.at,geo=len(g),raw=len(s.geo)),separators=(',',':')).encode();J+=b' '*((-len(J))%4);open(f,'wb').write(b'FOLK'+len(J).to_bytes(4,'little')+J+g+s.pics);print(f'{os.path.basename(f)}: {os.path.getsize(f)>>10} KB, shapes {len(g)>>10}, pictures {len(s.pics)>>10}')
# ---- figures with joints. A sculpt that was hung on bones hands its weights to the light model; one that was not is hung on the joints it was made from
def from_sculpt(V,f,names=None,k=6,push=.004):   # f: a rest-pose sculpt with bone4, weight4, bone_names -> weights (n, bones), names
    from scipy.spatial import cKDTree
    z=np.load(f,allow_pickle=True);nm=[str(x) for x in (names if names is not None else z['bone_names'])];S=z['rest'] if 'rest' in z.files else z['V'];b,w=z['bone4'].astype(int),z['weight4'].astype('f')/255;d,i=cKDTree(S).query(V,k=k,workers=4);q=1/(d+1e-4)**2;q/=q.sum(1,keepdims=True);W=np.zeros((len(V),len(nm)),'f')
    for a in range(k):
        for c in range(b.shape[1]):np.add.at(W,(np.arange(len(V)),b[i[:,a],c]),q[:,a]*w[i[:,a],c])
    return W/np.maximum(W.sum(1,keepdims=True),1e-9),nm
def from_joints(V,bones,ends={},soft=.045,off=()):   # bones: [[name,parent,at]]; each corner hangs on the bones it lies nearest to. ends: where a last bone (head, hand, toes) reaches to
    n=len(bones);P=[A(b[2],float) for b in bones];kids=[[] for _ in bones];[kids[b[1]].append(i) for i,b in enumerate(bones) if b[1]>=0];D=np.full((len(V),n),9.,'f')
    for i,b in enumerate(bones):
        if b[0] in off:continue
        for e in ([A(ends[b[0]],float)] if b[0] in ends else [P[c] for c in kids[i]] or [P[i]+(P[i]-P[b[1]])*.6 if b[1]>=0 else P[i]]):
            u=e-P[i];t=np.clip(((V-P[i])@u)/max(u@u,1e-9),0,1);D[:,i]=np.minimum(D[:,i],np.linalg.norm(V-P[i]-t[:,None]*u,axis=1))
    m=D.min(1,keepdims=True);W=np.exp(-((D-m)/soft)**1.5*2.2)*(D<8);W[D-m>soft*3]=0;return W/W.sum(1,keepdims=True)
def limit(W):   # the four that count most
    o=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,o,1);w[w<.02]=0;return o,w/np.maximum(w.sum(1,keepdims=True),1e-9)
def ordered_bones(names,parent,at):   # parents before children, as the page wants them
    L=[];left=list(range(len(names)));put={}
    while left:
        for i in left:
            p=parent[i]
            if p in('',None,-1) or p in put or p not in names:put[names[i]]=len(L);L.append(i);left.remove(i);break
    return [[names[i],put.get(parent[i],-1),[round(float(x),4) for x in at[i]]] for i in L],L
