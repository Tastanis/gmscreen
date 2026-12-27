# python hull.py <in.npz> <out.npz> [corner spacing in the figure's own measure] : one closed outer surface round a sculpt made of many pieces (fur, cloth, chains), for a light model to be cut from
import sys,os,time;import numpy as np;from scipy import ndimage as nd;from scipy.spatial import cKDTree;from skimage.measure import marching_cubes
t0=time.time();NW=int(os.environ.get('CLAY_THREADS','4'));z=np.load(sys.argv[1]);V=z['rest'] if 'rest' in z.files and os.environ.get('REST') else z['V'];I=z['I'];h=float(sys.argv[3]) if len(sys.argv)>3 else float((V.max(0)-V.min(0)).max()/300);iso=h*1.05
P=[V];T=V[I];e=np.linalg.norm(T-np.roll(T,1,1),axis=2).max(1);big=e>h*.9     # large faces get points of their own
if big.any():
    T=T[big];n=np.minimum(np.ceil(e[big]/h/.7).astype(int),40)
    for k in np.unique(n):
        a,b=np.meshgrid(np.arange(k+1),np.arange(k+1));ok=a+b<=k;a,b=a[ok]/k,b[ok]/k;t=T[n==k];P.append((t[:,None,0]*(1-a-b)[None,:,None]+t[:,None,1]*a[None,:,None]+t[:,None,2]*b[None,:,None]).reshape(-1,3).astype('f'))
P=np.vstack(P);lo=P.min(0)-4*h;dim=np.ceil((P.max(0)+4*h-lo)/h).astype(int)+1;q=np.round((P-lo)/h).astype(int);occ=np.zeros(dim,bool);occ[tuple(q.T)]=True;near=nd.binary_dilation(occ,iterations=3);ix=np.argwhere(near);d,_=cKDTree(P).query(ix*h+lo,workers=NW,distance_upper_bound=4*h);G=np.full(dim,4*h,'f');G[tuple(ix.T)]=np.minimum(d,4*h);G-=iso
lab,_=nd.label(G>0);inner=(lab!=lab[0,0,0])&(G>0);G[inner]=-h;G=nd.gaussian_filter(G,.7);M,F,_,_=marching_cubes(G,0.,spacing=(h,)*3);M=(M+lo).astype('f')
p=M[F];
if np.einsum('ij,ij->i',p[:,0],np.cross(p[:,1],p[:,2])).sum()<0:F=F[:,::-1].copy()
c=np.zeros(len(M),int);import scipy.sparse as sp;from scipy.sparse.csgraph import connected_components as cc;g=sp.coo_matrix((np.ones(len(F)*2),(np.r_[F[:,0],F[:,1]],np.r_[F[:,1],F[:,2]])),(len(M),)*2);k,c=cc(g,False);sz=np.bincount(c);ok=sz[c]>60;F=F[ok[F].all(1)];u=np.unique(F);mp=np.full(len(M),-1);mp[u]=np.arange(len(u));M,F=M[u],mp[F]
n=np.cross(M[F[:,1]]-M[F[:,0]],M[F[:,2]]-M[F[:,0]]);N=np.zeros_like(M)
for j in range(3):
    for a in range(3):N[:,a]+=np.bincount(F[:,j],n[:,a],len(M)).astype('f')
N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9);d,i=cKDTree(P).query(M,workers=NW);M=M-N*np.minimum(d,iso)[:,None]*.85      # back onto the sculpt
np.savez(sys.argv[2],V=M,I=F.astype('i'),N=N);print(f'{time.time()-t0:.1f}s grid {tuple(dim)} hull corners {len(M)} faces {len(F)}')
