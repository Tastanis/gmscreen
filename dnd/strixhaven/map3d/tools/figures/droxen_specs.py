# Lord Droxen on his throne (dead-city.js): his sculpt is in D:/strixhaven-figure-masters/sculpt/droxen (final.sh makes all of it, light.py the light cloak: run that one before every fig.py).   Set SMALL=D:/strixhaven-figure-masters/small-droxen
import json,os,numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
A=np.array;C=os.environ.get('CLAY_OUT','D:/strixhaven-figure-masters/clay')
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def seen(P,N,occ,lo,h,rays=110,far=1.6):   # which points anybody could ever see: some way out to the air, past himself and his throne
    r=np.random.default_rng(2);d=r.normal(size=(rays*4,3));d/=np.linalg.norm(d,axis=1)[:,None];d=d[(d[:,1]>-.30)&(d[:,2]>-.80)][:rays];o=np.zeros(len(P),bool);t=np.arange(1.,far/h,1.)
    for q in d:
        k=np.flatnonzero(~o&(N@q>-.25))
        if not len(k):continue
        p=(P[k]+N[k]*h*1.5-lo)/h;free=np.ones(len(k),bool)
        for s in range(0,len(t),24):
            a=np.flatnonzero(free)
            if not len(a):break
            x=np.round(p[a][:,None]+q*t[s:s+24][None,:,None]).astype(int);i=((x>=0)&(x<A(occ.shape))).all(2);v=np.zeros(i.shape,bool);v[i]=occ[tuple(x[i].T)];free[a[v.any(1)]]=False
        o[k[free]]=True
    return o
def finish(parts,h=.0085):   # what can never be seen is taken off before the faces are given out; face, eyes and hands keep more of the picture
    j=json.load(open(C+'/droxen-joints.json'));Z=[dict(np.load(p['hull'])) for p in parts];T=json.load(open(C+'/droxen-throne.json'));Q=[]
    for q in T['parts']:
        t=A(q['V'],float)[A(q['I']).reshape(-1,3)];e=np.linalg.norm(t-np.roll(t,1,1),axis=2).max(1)
        for x,l in zip(t,e):n=int(min(np.ceil(l/h/.8),260));a,b=np.meshgrid(np.arange(n+1),np.arange(n+1));k=a+b<=n;a,b=a[k]/n,b[k]/n;Q.append(x[0]*(1-a-b)[:,None]+x[1]*a[:,None]+x[2]*b[:,None])
    V=np.vstack([z['V'] for z in Z]);lo=V.min(0)-.05;dim=np.ceil((V.max(0)+.05-lo)/h).astype(int)+1;occ=np.zeros(dim,bool);q=np.round((np.vstack([V]+Q)-lo)/h).astype(int);q=q[((q>=0)&(q<dim)).all(1)];occ[tuple(q.T)]=True
    for p,z in zip(parts,Z):
        V,N,I=z['V'],z['N'],z['I'];key=np.unique(np.round(V/.010).astype(int)*8+np.round(N*1.2).astype(int),axis=0,return_index=True)[1];ok=seen(V[key],N[key],occ,lo,h);g=np.zeros(len(V),bool)
        if ok.any():d,_=cKDTree(V[key][ok]).query(V,distance_upper_bound=.020);g=np.isfinite(d)
        name=p['name'].split('-',1)[1]
        if name in('r-ribbon','r-staff','h-crown'):g[:]=True
        if name=='k-cloak':g[:]=True      # its outer side stays whole: sculpt/droxen/light.py made it as light as it should be
        if name in('c-bodice','h-face'):g|=(V[:,1]>1.16)&(V[:,1]<1.36)      # the neck shows when his head turns
        I=I[g[I].any(1)];u=np.unique(I);m=np.full(len(V),-1);m[u]=np.arange(len(u));V,N,I=V[u],N[u],m[I];room=np.ones(len(V));keep=np.zeros(len(V));E=np.min([np.linalg.norm(V-A(e),axis=1) for e in j['eyes']],0)
        if name=='h-face':a=1-ss(.095,.15,np.linalg.norm((V-A(j['face']))*[1,.85,1],axis=1));room=.35+1.65*a+1.2*(1-ss(.022,.045,E));keep=.50*a+.15*np.maximum(1-ss(.016,.032,E),1-ss(.018,.034,np.linalg.norm(V-A(j['mouth']),axis=1)))
        if name=='h-hair':a=ss(-.10,.05,(V-A(j['head']))[:,2]);room=.6+.7*a;keep=.3*a
        if name=='c-bodice':a=1-ss(.05,.10,np.linalg.norm((V-A(j['gem']))*[.6,1,1],axis=1));keep=np.maximum(.5*a,.45*ss(1.19,1.23,V[:,1]));room=1+.5*a
        if name in('k-cloak','k-lining'):a=ss(-.45,.10,V[:,2]);room=.45+.55*a;keep=.25*a
        if name=='r-staff':a=ss(1.40,1.46,V[:,1]);room=.55+.75*a;keep=.55*a
        t=V[I];ar=np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1)/2;p['room']=SHARE[name]/float((ar*room[I].mean(1)).sum())
        np.savez(p['hull'],V=V,N=N,I=I,room=room.astype('f'),keep=keep.astype('f'));print('   ',name,'seen',round(float(g.mean()),2),'faces',len(I),flush=True)
PARTS=[('h-face',2700,.0022),('h-hair',1800,.0032),('h-crown',700,.0016),('c-bodice',1500,.0028),('c-sleeves',560,.0034),('c-hands',1500,.0021),('c-legs',380,.0045),('k-skirts-out',900,0),('k-cloak',9999,0),('k-lining',9999,0),('r-collar',340,.0036),('r-pauldrons',1150,.0032),('r-staff',1600,.0024),('r-ribbon',400,.0024)]
SHARE={'h-face':.17,'h-hair':.10,'h-crown':.05,'c-bodice':.13,'c-sleeves':.03,'c-hands':.08,'c-legs':.012,'k-skirts-out':.10,'k-cloak':.10,'k-lining':.03,'r-collar':.025,'r-pauldrons':.08,'r-staff':.045,'r-ribbon':.013}      # how much of the picture each piece is given: most of it to his head, hands and breast
FIG=dict(droxen=dict(parts=[dict(f='droxen-'+f,faces=n,h=h,**({'k-cloak':dict(hull='droxen-k-cloak'),'k-lining':dict(hull='droxen-k-lining'),'k-skirts-out':dict(hull='droxen-k-skirts')}.get(f,{}))) for f,n,h in PARTS],tex=2048,push=.012,k=40,cells=900,soft=.7,after=finish))
