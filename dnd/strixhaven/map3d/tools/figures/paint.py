# python paint.py job.json : the pictures of a light model, looked up in the sculpt it was cut from (no rays, so no black slivers)
# job: {"cut":"a-cut.npz","out":"a","tex":1024,"parts":[{"in":"a.npz","rest":false}],"push":0.02}   writes a-paint.npz: col (linear 0..1), glow, rough, metal, nor, all as pictures
import sys,os,json,time;import numpy as np;from scipy import ndimage as nd;from scipy.spatial import cKDTree
J=json.load(open(sys.argv[1]));t0=time.time();NW=int(os.environ.get('CLAY_THREADS','4'));say=lambda *a:print(f'{time.time()-t0:5.1f}s',*a,flush=True)
l=np.load(J['cut']);T=J.get('tex',1024);L,LN,uv,I,fp=l['V'],l['N'],l['uv'],l['I'],l['fpart'];nz=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
xy=np.stack([uv[:,0]*T-.5,(1-uv[:,1])*T-.5],1);who=np.full((T,T),-1,np.int32);best=np.full((T,T),-9.,'f');ba=np.zeros((T,T,3),'f')
for f,(a,b,c) in enumerate(xy[I]):
    x0,y0=np.maximum(np.floor(np.minimum(np.minimum(a,b),c)-1).astype(int),0);x1,y1=np.minimum(np.ceil(np.maximum(np.maximum(a,b),c)+1).astype(int),T-1);D=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
    if abs(D)<1e-9 or x1<x0 or y1<y0:continue
    X,Y=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1));v=((X-a[0])*(c[1]-a[1])-(c[0]-a[0])*(Y-a[1]))/D;w=((b[0]-a[0])*(Y-a[1])-(X-a[0])*(b[1]-a[1]))/D;u=1-v-w;e=np.minimum(np.minimum(u,v),w)*abs(D)**.5;s=(slice(y0,y1+1),slice(x0,x1+1));ok=(e>-.75)&(e>best[s]);best[s]=np.where(ok,e,best[s]);who[s]=np.where(ok,f,who[s]);ba[s]=np.where(ok[...,None],np.stack([u,v,w],-1),ba[s])
m=who>=0;f=who[m];w=ba[m];t=I[f];P=np.einsum('ij,ijk->ik',w,L[t]);n=nz(np.einsum('ij,ijk->ik',w,LN[t]));say('spots',len(P),f'{100*m.mean():.0f}% of the picture used')
C={k:np.zeros((len(P),d),'f') for k,d in(('col',3),('rm',2),('glow',3),('nor',3))}
for q,part in enumerate(J['parts']):
    here=np.flatnonzero(fp[f]==q)
    if not len(here):continue
    z=np.load(part['in']);z={k:z[k] for k in('V','N','col','glow','rough','metal','rest') if k in z.files}
    if part.get('seen'):   # skin under cloth is left out: only what lies at the outer surface of the posed sculpt (same corners, same order) lends its colour
        P0=np.load(part['seen'][0]);H=np.load(part['seen'][1]);d,i=cKDTree(H['V']).query(P0['V'],workers=NW);deep=np.einsum('ij,ij->i',H['V'][i]-P0['V'],H['N'][i]);ok=deep<part.get('deep',.0045);say('left out, under something',f'{100*(1-ok.mean()):.0f}%');z={k:v[ok] for k,v in z.items()}
    V=z['rest'] if part.get('rest') and 'rest' in z else z['V'];N=z['N'];tree=cKDTree(V);K=part.get('k',J.get('k',14));push=part.get('push',J.get('push',.02));src=dict(col=z['col'],glow=z['glow'],rm=np.stack([z['rough'],z['metal']],1).astype('f'),nor=N)
    for a in range(0,len(here),200000):
        h_=here[a:a+200000];p,q_=P[h_],n[h_];d1,i1=tree.query(p+q_*push*.4,k=K,workers=NW);d2,i2=tree.query(p,k=K//2,workers=NW);i=np.c_[i1,i2];r=V[i]-p[:,None];h=np.einsum('ijk,ik->ij',r,q_);side=np.linalg.norm(r-h[...,None]*q_[:,None],axis=2);face=np.einsum('ijk,ik->ij',N[i],q_)
        s=np.clip(h,-push,push)-2.6*side-push*2.*(face<.05)-push*4*(np.abs(h)>push*1.6);s=np.exp(np.clip((s-s.max(1,keepdims=True))/(.0011*J.get('soft',1.)),-30,0));s/=s.sum(1,keepdims=True)
        for k in C:C[k][h_]=np.einsum('ij,ijk->ik',s,src[k][i])
    say('piece',q,len(here))
e1,e2=L[I[:,1]]-L[I[:,0]],L[I[:,2]]-L[I[:,0]];u1,u2=uv[I[:,1]]-uv[I[:,0]],uv[I[:,2]]-uv[I[:,0]];D=u1[:,0]*u2[:,1]-u2[:,0]*u1[:,1];D=np.where(np.abs(D)<1e-12,1e-12,D)[:,None];Tn=(e1*u2[:,1:]-e2*u1[:,1:])/D;Bn=(e2*u1[:,:1]-e1*u2[:,:1])/D
tn=Tn[f];tn=nz(tn-n*np.einsum('ij,ij->i',tn,n)[:,None]);bn=Bn[f];bn=nz(bn-n*np.einsum('ij,ij->i',bn,n)[:,None]);g=nz(C['nor']);g=np.stack([np.einsum('ij,ij->i',g,x) for x in(tn,bn,n)],1);g[:,2]=np.maximum(g[:,2],.12);C['nor']=nz(g)
ij=nd.distance_transform_edt(~m,return_distances=False,return_indices=True);o={}
for k,x in C.items():y=np.zeros((T,T,x.shape[1]),'f');y[m]=x;o[k]=y[ij[0],ij[1]].astype(np.float16)
np.savez(J['out']+'-paint.npz',mask=m,**o);say('painted')
