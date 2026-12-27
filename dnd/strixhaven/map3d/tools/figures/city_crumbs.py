import numpy as np,sys
S='D:/strixhaven-figure-masters/small'
for n in sys.argv[1:]:
    z=np.load(f'{S}/{n}-cut.npz');V=z['V'];I=z['I'];k=np.unique(np.round(V/1e-5).astype(np.int64),axis=0,return_inverse=True)[1].ravel();p=np.arange(k.max()+1)
    def f(a):
        while p[a]!=a:p[a]=p[p[a]];a=p[a]
        return a
    for t in k[I]:
        a=f(t[0])
        for b in t[1:]:p[f(b)]=a
    g=np.array([f(a) for a in k[I[:,0]]])
    for q in np.unique(g):
        m=g==q
        if m.sum()<140:c=V[I[m]].reshape(-1,3);print(n,'faces',m.sum(),'part',np.unique(z['part'][I[m]]),'at',c.mean(0).round(3),'size',np.ptp(c,axis=0).round(3))
