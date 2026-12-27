# the skin of a light model cut into few, large pieces that lie flat well: faces gather round seeds, neighbours are then joined while the joined piece still opens out
import numpy as np,heapq
def charts(co,T,part,k=None,cone=78,iters=5,seed=1,most=None):
    nf=len(T);A=co[T];n=np.cross(A[:,1]-A[:,0],A[:,2]-A[:,0]);ar=np.linalg.norm(n,axis=1)/2;N=n/np.maximum(2*ar[:,None],1e-12);c=A.mean(1);ed={};nb=[[] for _ in range(nf)];L=[[] for _ in range(nf)]
    for f in range(nf):
        for j in range(3):
            a,b=int(T[f,j]),int(T[f,(j+1)%3]);ed.setdefault((a,b) if a<b else (b,a),[]).append(f)
    for (a,b),fs in ed.items():
        if len(fs)==2 and part[fs[0]]==part[fs[1]]:l=float(np.linalg.norm(co[a]-co[b]));f,g=fs;nb[f].append(g);nb[g].append(f);L[f].append(l);L[g].append(l)
    # every closed piece needs at least one seed
    comp=np.full(nf,-1);nc=0
    for f in range(nf):
        if comp[f]>=0:continue
        st=[f];comp[f]=nc
        while st:
            x=st.pop()
            for g in nb[x]:
                if comp[g]<0:comp[g]=nc;st.append(g)
        nc+=1
    k=k or max(24,nf//22);rng=np.random.default_rng(seed);tot=ar.sum();seeds=[]
    for q in range(nc):
        F=np.flatnonzero(comp==q);m=max(1,min(len(F),int(round(k*(.5*ar[F].sum()/tot+.5*len(F)/nf)))));p=ar[F]+1e-12+ar[F].mean()*.3;seeds+=list(rng.choice(F,m,replace=False,p=p/p.sum()))
    size=np.sqrt(tot/len(seeds))
    for it in range(iters):
        own=np.full(nf,-1);sN=[N[s].copy() for s in seeds];sC=[c[s].copy() for s in seeds];h=[(0.,s,i) for i,s in enumerate(seeds)];heapq.heapify(h)
        while h:
            d,f,i=heapq.heappop(h)
            if own[f]>=0:continue
            own[f]=i
            for g in nb[f]:
                if own[g]<0:heapq.heappush(h,((1-float(N[g]@sN[i]))*1.6+.10*float(np.linalg.norm(c[g]-sC[i]))/size+.15*d,g,i))
        if it==iters-1:break
        new=[]
        for i in range(len(seeds)):
            F=np.flatnonzero(own==i);m=(N[F]*ar[F,None]).sum(0);m/=max(np.linalg.norm(m),1e-12);p=(c[F]*ar[F,None]).sum(0)/max(ar[F].sum(),1e-12);new.append(int(F[np.argmin((1-N[F]@m)+.4*np.linalg.norm(c[F]-p,axis=1)/size)]))
        seeds=new
    # join neighbours: the longest shared border first, while the whole still faces roughly one way and stays one sheet without holes
    F={i:list(np.flatnonzero(own==i)) for i in range(len(seeds))};per={};S={i:{} for i in F};V={}
    for f in range(nf):
        for g,l in zip(nb[f],L[f]):
            a,b=own[f],own[g]
            if a!=b:S[a][b]=S[a].get(b,0)+l
            per[a]=per.get(a,0)+(l if a!=b else 0)
    cosm=np.cos(np.radians(cone));area={i:ar[F[i]].sum() for i in F}
    def euler(fs):
        fs=np.asarray(fs);t=T[fs];e=np.sort(np.r_[t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]],1);return len(np.unique(t))-len(np.unique(e[:,0].astype(np.int64)*2**32+e[:,1]))+len(fs)
    def axis(fs):
        m=(N[fs]*ar[fs,None]).sum(0);m/=max(np.linalg.norm(m),1e-12)
        for _ in range(4):   # lean the axis toward the faces that look furthest from it
            d=N[fs]@m;w=fs[int(np.argmin(d))];m=m+.25*N[w];m/=np.linalg.norm(m)
        return float((N[fs]@m).min())
    def score(a,b):
        s=S[a][b];return 2*s/max(per[a]+1e-12,1e-12)+2*s/max(per[b],1e-12)-1.2*(area[a]+area[b])/(tot/ (most or 1e9)) if most else s/max(per[a],1e-12)+s/max(per[b],1e-12)
    h=[];ver={i:0 for i in F}
    for a in S:
        for b in S[a]:
            if a<b:heapq.heappush(h,(-score(a,b),a,b,0,0))
    while h:
        q,a,b,va,vb=heapq.heappop(h)
        if a not in F or b not in F or ver[a]!=va or ver[b]!=vb:continue
        fs=np.array(F[a]+F[b])
        if axis(fs)<cosm or euler(fs)!=1:continue
        shared=S[a][b];F[a]=list(fs);area[a]+=area[b];per[a]=per[a]+per[b]-2*shared;ver[a]+=1
        for x,l in S[b].items():
            if x==a:continue
            S[a][x]=S[a].get(x,0)+l;S[x][a]=S[a][x];S[x].pop(b,None)
        S[a].pop(b,None);del F[b],S[b]
        for x in S[a]:p,q_=(a,x) if a<x else (x,a);heapq.heappush(h,(-score(p,q_),p,q_,ver[p],ver[q_]))
    own=np.empty(nf,int)
    for i,(k_,fs) in enumerate(F.items()):own[fs]=i
    return own,nb,ar
