# the rest sculpts of the city's people without what they hold, their hats and what they hold apart, and the skin drawn in under the cloth.   -> CLAY_OUT/city-s-<name>.npz, city-s-<name>-hat.npz, city-s-<name>-tool.npz
import numpy as np,os,sys,scipy.sparse as sp;from scipy.sparse.csgraph import connected_components as cc;from scipy.spatial import cKDTree
C=os.environ.setdefault('CLAY_OUT','D:/strixhaven-figure-masters/clay')
# hold: from which corner on things are left out (from, to); hat: (from, to); skin: the flesh; cloth: layers it must stay under
W=dict(worker=dict(drop=[(735252,9e9)],hat=[(698166,721428)],skin=[(0,114888)],cloth=[(114888,223008),(331128,410675)]),
 waiter=dict(drop=[(577353,638831)],hat=[(543634,563529)],skin=[(0,104968)],cloth=[(104968,176676),(248384,347008)]),
 townsman=dict(drop=[],hat=[(557663,588806)],skin=[(0,119015)],cloth=[(119015,264597),(410179,476252)]),
 lord=dict(drop=[(309653,9e9)],hat=[(271585,304007)],skin=[(0,128597)],cloth=[(128597,257761)]),
 mummy=dict(drop=[(501653,524361)],hat=[],skin=[],cloth=[]),
 skeleton=dict(drop=[(640902,9e9)],hat=[(601544,640902)],skin=[],cloth=[]),
 drowned=dict(drop=[],hat=[],skin=[(0,118389)],cloth=[(118389,221475)]))
def rng(n,l):
    q=np.zeros(n,bool)
    for a,b in l:q[int(a):int(min(b,n))]=True
    return q
def save(f,z,q):
    m=np.cumsum(q)-1;I=z['I'];I=m[I[q[I].all(1)]];np.savez(f,I=I.astype('i'),**{k:z[k][q] for k in z if k not in('I','bone_names')},bone_names=z['bone_names'])
for n in sys.argv[1:] or W:
    s=W[n];y=np.load(f'{C}/city-{n}-rest.npz',allow_pickle=True);z={k:y[k] for k in y.files};N=len(z['V']);b=np.load(f'{C}/city-{n}-bones.npz',allow_pickle=True)
    if 'bone_names' not in z:z['bone_names']=np.array([str(x) for x in b['order']] if len(set(z['bone4'].ravel()))<=len(b['order']) else [str(x) for x in b['names']])
    drop,hat,skin,cloth=[rng(N,s[k]) for k in('drop','hat','skin','cloth')]
    if skin.any():
        V=z['V'].copy();cl=np.flatnonzero(cloth);t=cKDTree(V[cl]);S=np.flatnonzero(skin);d,i=t.query(V[S],k=6,distance_upper_bound=.05,workers=4);ok=np.isfinite(d[:,0]);j=cl[np.minimum(i,len(cl)-1)]
        # the edges of the cloth: there the skin may come out
        I=z['I'];e=np.sort(np.vstack([I[:,[0,1]],I[:,[1,2]],I[:,[2,0]]]),1);u,c=np.unique(e,axis=0,return_counts=True);rim=np.zeros(N,bool);rim[u[c==1].ravel()]=True;rim&=cloth
        rd=cKDTree(V[rim]).query(V[S],distance_upper_bound=.05,workers=4)[0] if rim.any() else np.full(len(S),9.)
        sd=np.einsum('ijk,ijk->ij',V[S][:,None]-V[j],z['N'][j]).max(1);nn=z['N'][j].mean(1);nn/=np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-9);inside=np.einsum('ij,ij->i',z['N'][S],nn)>.1
        m=np.where(ok&inside&(rd>.012),np.clip(sd+.010,0,.045),0)*np.clip((rd-.012)/.02,0,1);V[S]-=nn*m[:,None].astype('f');z['V']=V;print(n,'skin drawn in:',int((m>0).sum()),'of',len(S))
    save(f'{C}/city-s-{n}.npz',z,~drop&~hat)
    if hat.any():save(f'{C}/city-s-{n}-hat.npz',z,hat)
    if drop.any():save(f'{C}/city-s-{n}-tool.npz',z,drop)
    print(n,int((~drop&~hat).sum()),int(hat.sum()),list(z['bone_names'])[:4])
