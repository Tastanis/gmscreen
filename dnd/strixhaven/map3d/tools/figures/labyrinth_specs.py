# the labyrinth: who is cut from what.   python slot.py python fig.py labyrinth_specs.py runner guard ...      (first: labyrinth_hang.py split, and for every adventurer and the minotaur)
import numpy as np,os
C=os.environ.setdefault('CLAY_OUT','D:/strixhaven-figure-masters/clay');ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def open_(V,N,rays=14,cells=110):   # how open each corner lies to the air round it (the inside of a coat gets little of the picture and few faces)
    from scipy import ndimage as nd;from scipy.spatial import cKDTree
    lo,hi=V.min(0),V.max(0);h=float((hi-lo).max())/cells;o=lo-6*h;g=np.zeros(np.ceil((hi-lo)/h).astype(int)+12,bool);g[tuple(((V-o)/h).astype(int).T)]=True;g=nd.binary_fill_holes(nd.binary_closing(g));G=nd.gaussian_filter(g.astype('f'),.7);r=np.random.default_rng(3);ix=r.permutation(len(V))[:16000];p,n=V[ix],N[ix];d=r.normal(size=(len(ix),rays,3));d/=np.linalg.norm(d,axis=2,keepdims=True);d=d+n[:,None]*1.05;d/=np.maximum(np.linalg.norm(d,axis=2,keepdims=True),1e-6);T=np.ones((len(ix),rays))
    for s in np.linspace(1.6,cells*.35,9):q=(p[:,None]+n[:,None]*h+d*h*s-o)/h-.5;T*=1-np.clip(nd.map_coordinates(G,q.reshape(-1,3).T,order=1).reshape(T.shape)*1.15,0,1)
    D,i=cKDTree(p).query(V,k=6,workers=4);return T.mean(1)[i].mean(1)
def more(*spots,shut=.35,only=None,back=None):   # spots: (x,y,z, radius, picture, faces) in the sculpt's own measure, both sides if x is written as a pair
    def f(parts):
        done=set()
        for k,p in enumerate(parts):
            if p['hull'] in done or(only is not None and k not in only):continue
            done.add(p['hull']);z=dict(np.load(p['hull']));V,N=z['V'],z['N'];a=open_(V,N);seen=ss(.03,.16,a);R=np.ones(len(V));K=np.zeros(len(V))
            for x,y,zz,r,room,keep in spots:
                for x_ in(x if isinstance(x,tuple) else(x,)):w=ss(1.,.6,np.linalg.norm(V-np.array([x_,y,zz]),axis=1)/r);R=np.maximum(R,1+(room-1)*w);K=np.maximum(K,keep*w)
            if back:b=back(V);R*=1-.85*b;K*=1-b
            z['room']=(R*(shut+(1-shut)*seen)).astype('f');z['keep']=(K*seen).astype('f');np.savez(p['hull'],**z);print('   shut in',f'{100*(seen<.5).mean():.0f}%')
    return f
def who(n,faces=5000,f=None,h=.0052):
    j=np.load(f'{C}/lab-{n}-hung.npz',allow_pickle=True);J={str(a):b for a,b in zip(j['bone_names'],j['joint'])};H,a=J['head'],[]
    for s in('.L','.R'):w,e=J['hand'+s],J['fore'+s];d=(w-e)/np.linalg.norm(w-e);p=w+d*.07;a.append((float(p[0]),float(p[1]),float(p[2]),.125,1.7,.55))
    return dict(parts=[dict(f=f or f'lab-{n}-rest',faces=faces,h=h)],tex=1024,push=.014,k=24,cells=700,after=more((float(H[0]),float(H[1])+.10,float(H[2])+.03,.20,2.7,.9),*a))
FIG={}
for n in('runner','guard','lamp','lady','mage','blade'):
    if os.path.exists(f'{C}/lab-{n}-hung.npz'):FIG[n]=who(n,f=f'lab-{n}-rest-accepted' if n in('mage','blade') else None)
E=lambda V:ss(.02,-.05,V[:,2])   # the back of a head in a cowl
FIG['wanderer']=dict(parts=[dict(f='lab-w-robe',faces=4300,h=.0062)]+[dict(f='lab-w-head-'+c,faces=760,h=.0034,room=2.6) for c in('teal','violet','red')],tex=1024,push=.014,k=24,cells=700,after=lambda P:(more(((-.12,.12),1.12,.24,.16,1.25,.3),(0,1.5,.10,.22,1.25,.4),only=(0,))(P),more((0,1.60,.09,.13,1.5,.5),only=(1,2,3),shut=.6,back=E)(P)))
FIG['minotaur']=dict(parts=[dict(f='minotaur-rest',faces=8600,h=.0062)],tex=1536,push=.016,k=24,cells=720)
FIG['sphinx']=dict(parts=[dict(f='lab-sphinx-accepted',faces=9200,h=.0070,rest=1)],tex=1536,push=.018,k=24,cells=720,after=more((0,1.24,.74,.34,2.6,.85),((-.22,.22),.10,.98,.17,1.4,.5)))
FIG['mimic']=dict(parts=[dict(f='lab-m-low',faces=2900,h=.017,room=.8),dict(f='lab-m-top',faces=2700,h=.017,room=.8),dict(f='lab-m-teeth',faces=2300,h=.012,room=.9),dict(f='lab-m-tongue',faces=760,h=.017),dict(f='lab-m-eyes',faces=1300,h=.0085,room=2.8)],tex=1024,push=.03,k=20,cells=700,soft=3.)
FIG['skeleton']=dict(parts=[dict(f='lab-skeleton',faces=3000,h=.0044,rest=1)],tex=768,push=.010,k=20,cells=560,crumb=6,after=more((0,1.62,.03,.19,1.7,.6),shut=.6))
FIG['stone']=dict(parts=[dict(f='lab-s-face',faces=4200,h=.0100),dict(f='lab-s-hand',faces=1500,h=.0066,room=1.3)],tex=1024,push=.03,k=20,cells=640,soft=3.,after=more((0,2.2,.35,.75,1.8,.6),only=(0,)))
