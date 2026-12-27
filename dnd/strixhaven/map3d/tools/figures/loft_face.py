# the rat heads without their whiskers (they would close into one white lump): the whiskers are kept as lines and put back as slivers by loft.py
import os,numpy as np,scipy.sparse as sp;from scipy.sparse.csgraph import connected_components as cc
C=os.environ.setdefault('CLAY_OUT','D:/strixhaven-figure-masters/clay')
for n in('taker','guard'):
    z=dict(np.load(f'{C}/loft-{n}-head.npz'));V,I,c=z['V'],z['I'],z['col'];k,l=cc(sp.coo_matrix((np.ones(len(I)*2),(np.r_[I[:,0],I[:,1]],np.r_[I[:,1],I[:,2]])),(len(V),)*2),False);cnt=np.bincount(l);lo=np.full((k,3),9.);hi=-lo
    for j in range(3):np.minimum.at(lo[:,j],l,V[:,j]);np.maximum.at(hi[:,j],l,V[:,j])
    m=(np.linalg.norm(hi-lo,axis=1)>.07)&(cnt==92)&(np.stack([np.bincount(l,c[:,j])/cnt for j in range(3)],1).min(1)>.35);L=[]
    for q in np.flatnonzero(m):
        p=V[l==q];o=p.mean(0);u=np.linalg.svd(p-o,full_matrices=False)[2][0];t=(p-o)@u;t=(t-t.min())/np.ptp(t);t=t if np.abs(p[t<.15][:,0]).mean()<np.abs(p[t>.85][:,0]).mean() else 1-t;L.append([p[(t>=a)&(t<=b)].mean(0) for a,b in((0,.12),(.35,.65),(.9,1))])
    keep=~m[l];r=np.cumsum(keep)-1;f=keep[I].all(1);o={a:(r[I[f]].astype(I.dtype) if a=='I' else (b[keep] if len(b)==len(V) else b)) for a,b in z.items()};np.savez(f'{C}/loft-{n}-face.npz',**o);np.save(f'loft-whisk-{n}.npy',np.array(L));print(n,len(L),np.array(L)[0].round(3).tolist())
