# the figures of the Underloft's deep part (the spider of the gorge, the fighting pit, the tavern).   Set SMALL=D:/strixhaven-figure-masters/small-loft-deep
import json,os,numpy as np
A=np.array;C=os.environ.get('CLAY_OUT','D:/strixhaven-figure-masters/clay')
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def grow(z,**k):   # written beside what is there: how much more of the picture, how much finer
    for q,v in k.items():z[q]=np.asarray(v,'f')
    return z
def spiderhead(parts):   # the eyes stay round, the face gets most of the picture
    j=json.load(open(C+'/deep-spider.json'));p=parts[0];z=dict(np.load(p['hull']));V=z['V'];d=np.linalg.norm((V-A([0,.47,.40]))*[1,.9,1],axis=1);k=1-ss(.13,.22,d);e=np.min([np.linalg.norm(V-A(c)*[s,1,1],axis=1)-r for c,r in j['eyes'] for s in(1,-1)],0);f=np.min([np.linalg.norm(V-(A(a)*(1-t)+A(b)*t)*[s,1,1],axis=1) for q in(j['fang'][2:],j['palp']) for a,b in zip(q,q[1:]) for t in(0,.25,.5,.75,1) for s in(1,-1)],0);np.savez(p['hull'],**grow(z,room=1+1.7*k,keep=np.maximum(np.maximum(.35*k,.45*ss(.10,.05,f)),1-ss(.002,.010,e))))
def near(at,r,room,more=(),fine=.45):   # a round spot (the face) gets more of the picture and stays finer; more: other spots (x, y, z, r, room)
    def go(parts):
        for p in parts:
            z=dict(np.load(p['hull']));V=z['V'];w=np.zeros(len(V));q=np.zeros(len(V))
            for c,r_,m in((at,r,room),*more):k=1-ss(r_*.75,r_*1.35,np.linalg.norm((V-A(c))*[1,.85,1],axis=1));w=np.maximum(w,k*(m-1));q=np.maximum(q,k*(fine if m==room else .3))
            np.savez(p['hull'],**grow(z,room=1+w,keep=q))
    return go
def one(name,*files):   # sculpts that meet in the open skin (a head and its neck) are made one before they are cut, or a seam shows
    o=f'{C}/{name}.npz';F=[f'{C}/{f}.npz' for f in files]
    if all(map(os.path.exists,F)) and not(os.path.exists(o) and all(os.path.getmtime(o)>os.path.getmtime(f) for f in F)):
        z=[np.load(f,allow_pickle=True) for f in F];assert all(list(q['bone_names'])==list(z[0]['bone_names']) for q in z);n=np.cumsum([0]+[len(q['V']) for q in z]);np.savez(o,bone_names=z[0]['bone_names'],I=np.vstack([q['I']+k for q,k in zip(z,n)]),**{k:np.concatenate([q[k] for q in z]) for k in z[0].files if k not in('I','bone_names') and all(k in q.files for q in z)})
    return name
def split(name,**tests):   # one sculpt's loose pieces in files of their own, each cut by itself (else a bandage takes all the faces): test(lowest, highest corner of a piece)
    f=f'{C}/{name}.npz';o={n:f'{C}/deep-brute-{n}.npz' for n in tests}
    if not os.path.exists(f) or all(os.path.exists(x) and os.path.getmtime(x)>os.path.getmtime(f) for x in o.values()):return
    import scipy.sparse as sp;from scipy.sparse.csgraph import connected_components as cc
    z=np.load(f);V,I=z['V'],z['I'];k,c=cc(sp.coo_matrix((np.ones(len(I)*2),(np.r_[I[:,0],I[:,1]],np.r_[I[:,1],I[:,2]])),(len(V),)*2),False);lo,hi=np.full(k,9.),np.full(k,-9.);np.minimum.at(lo,c,V[:,1]);np.maximum.at(hi,c,V[:,1])
    for n,t in tests.items():m=t(lo,hi)[c];u=np.flatnonzero(m);q=np.full(len(V),-1);q[u]=np.arange(len(u));np.savez(o[n],I=q[I[m[I[:,0]]]],**{a:z[a][u] for a in z.files if a!='I'})
split('deep-brute-cloth',breeches=lambda a,b:(a>.3)&(a<.9),belt=lambda a,b:(a>.95)&(b<1.4),wraps=lambda a,b:b<.32,teeth=lambda a,b:a>1.4)
FIG=dict(
 spider=dict(parts=[dict(f='deep-spider-body-big',faces=6200,room=1.1,h=.0046),dict(f='deep-spider-legs-big',faces=6800,room=1,h=.0050)],tex=1408,push=.026,k=30,soft=.5,cells=704,after=spiderhead),
 brute=dict(parts=[one('deep-brute-flesh','deep-brute-head','deep-brute-body')] and [dict(f='deep-brute-'+a,faces=n,room=r,h=h) for a,n,r,h in(('flesh',6000,1.,.0048),('iron',1700,1.05,.0042),('breeches',1350,.85,.0052),('belt',460,1.05,.0042),('wraps',420,.8,.0048),('teeth',460,.9,.0032))],tex=1280,push=.018,k=40,cells=576,soft=.8,after=near((0,1.83,.19),.19,2.4,(((0,1.83,0),.24,1.5),),.6)),
 drinker=dict(parts=[dict(f='deep-drinker-'+a,faces=n,room=r,h=h) for a,n,r,h in(('face',2300,1.25,.0040),('tunic',1000,.75,.0050),('cloak',2100,1.,.0045),('legs',900,.75,.0046),('mug',460,1.1,.0026),('cards',190,1.2,.0018),('belt',260,.9,.0030))],tex=1024,push=.014,k=40,cells=560,soft=.8,after=near((0,1.20,.30),.125,2.4,(((0,1.02,.26),.060,1.7),),.75)),
)
