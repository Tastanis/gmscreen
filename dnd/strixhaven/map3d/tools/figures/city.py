# the city's figures into one file:   python city.py <out.bin> [figure ...]
from bind import *
import sys
S='D:/strixhaven-figure-masters/small';C=os.environ.setdefault('CLAY_OUT','D:/strixhaven-figure-masters/clay')
EXTRA=dict(worker=[('hat','head'),('tool','hand.R')],waiter=[('hat','head'),('tool','hand.R')],townsman=[('hat','head')],lord=[('hat','head'),('tool','hand.L')],mummy=[('tool','hand.L')],skeleton=[('hat','head'),('tool','hand.R')],drowned=[])   # what can be taken off or put down: a bone of its own
def soften(V,F,r=.045,times=2):   # cloth lies in layers a finger apart: what lies close together moves together, or the under side comes through when an arm goes up
    from scipy.spatial import cKDTree
    d,i=cKDTree(V).query(V,k=90,distance_upper_bound=r*2.6,workers=4);g=np.where(np.isfinite(d),np.exp(-(np.where(np.isfinite(d),d,0)/r)**2),0);i=np.where(np.isfinite(d),i,0);g/=g.sum(1,keepdims=True)
    for _ in range(times):F=(F[i]*g[...,None]).sum(1)
    return F/F.sum(1,keepdims=True)
def person(B,n,far,col=768,shape=384,q=78,qs=80,**k):
    z=np.load(f'{S}/{n}-cut.npz');j=np.load(f'{C}/city-{n}-bones.npz',allow_pickle=True);order=[str(x) for x in j['order']];bones,_=ordered_bones(order,[str(x) for x in j['parent']],j['at']);V=z['V'].astype(float);W,nm=from_sculpt(V,f'{C}/city-s-{n}.npz');F=np.zeros((len(V),len(bones)+1));ix={b[0]:i for i,b in enumerate(bones)}
    for a,x in enumerate(nm):F[:,ix[x]]+=W[:,a]
    pt=z['part'].copy()
    if n=='lord':pt[(pt==1)&(V[:,1]<1.2)]=2   # the foot of his goblet was counted to the crown
    b=pt==0;F[b]=soften(V[b],F[b])
    F=np.c_[F,np.zeros(len(V))]
    for p,(m,on) in enumerate(EXTRA[n]):h=pt==p+1;F[h]=0;F[h,len(bones)]=1;bones.append([m,ix[on],[float(x) for x in V[h].mean(0)]])
    F=F[:,:len(bones)]
    o,w=limit(F);B.figure(n,V,z['N'],z['uv'],z['I'],o,w,shade(V,z['N'],z['I']),bones,B.picture(n,f'{S}/{n}-paint.npz',col=col,shape=shape,q=q,qs=qs,**k),far=far,stand=json.load(open(f'{S}/city-pose-{n}.json')))
def loadcut(n):z=np.load(f'{S}/{n}-cut.npz');return z,z['V'].astype(float)
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def giant(B):   # he lies: the head may turn a little, the chest breathes, the raised forearm jumps when the lightning comes, and the foot that waits stands on its own
    z,V=loadcut('giant');names=['root','chest','head','arm','fore','hand','foot'];at=[[.1,.155,0],[-.22,.143,0],[-.531,.166,.008],[-.419,.14,.307],[-.195,.286,.472],[-.109,.551,.5],[.95,.17,.35]];par=[-1,0,1,1,3,4,-1];W=np.zeros((len(V),7));A0,E,H=[A(at[i]) for i in(3,4,5)]
    body=z['part']==0;x=V[:,0];ch=ss(-.02,-.20,x)*ss(-.56,-.42,x)*ss(.16,.30,V[:,1]);hd=ss(-.50,-.58,x);u=nz(H-E);t=(V-E)@u;d=np.linalg.norm(V-E-np.clip(t,0,.62)[:,None]*u,axis=1);fo=ss(-.035,.045,t)*(d<.17)*(V[:,2]>.29)*(x>-.42)*(x<.06);ha=ss(-.03,.03,t-np.linalg.norm(H-E))*fo
    W[:,2]=hd;W[:,1]=ch*(1-hd);W[:,4]=fo-ha;W[:,5]=ha;W[:,1]*=1-fo;W[:,2]*=1-fo;W[~body]=0;W[:,0]=1-W[:,1:].sum(1);f=z['part']==2;W[f]=0;W[f,6]=1;o,w=limit(W);B.figure('giant',V,z['N'],z['uv'],z['I'],o,w,shade(V,z['N'],z['I'],ground=.155),[[n,p,[float(q) for q in a]] for n,p,a in zip(names,par,at)],B.picture('giant',f'{S}/giant-paint.npz',col=1280,shape=640,q=76,qs=78),far=2600)
def parts(B):   # four things on hooks, each a bone of its own; the middle of each bone is the eye of its hook
    z,V=loadcut('parts');n=len(V);names=['head','arm','leg','hand'];b=[]
    for i,m in enumerate(names):q=z['part']==i;top=V[q,1].max();t=V[q][V[q,1]>top-.03].mean(0);b.append([m,-1,[float(t[0]),float(top),float(t[2])]])
    B.figure('parts',V,z['N'],z['uv'],z['I'],z['part'][:,None].astype(int),np.ones((n,1)),shade(V,z['N'],z['I'],ground=None),b,B.picture('parts',f'{S}/parts-paint.npz',col=1024,shape=512,q=76,qs=78),far=1700)
def dragon(B):   # the yard's own measure is V/.012 (less .02 in x); the bones carry the names of the yard's moving pieces
    z,V=loadcut('dragon');P=(V-A([.02,0,0]))/.012;part=z['part'];order=['neck','back','tail','ribsu','ribsd','breast','girdles','legsf','legsh','skull','jaw','wing','folded','rags','hide'];names=['still']+[f'neck{i}' for i in range(8)]+['head','jaw','upperarm','forearm','finger0','finger1','finger2'];ix={n:i for i,n in enumerate(names)};W=np.zeros((len(V),len(names)));W[:,0]=1
    J=json.load(open(f'{S}/city-dragon-joints.json'));own=lambda n:part==order.index(n)
    def put(q,w):W[q]=0;W[np.ix_(np.flatnonzero(q),range(len(names)))]=w
    q=own('skull');W[q]=0;W[q,ix['head']]=1;q=own('jaw');W[q]=0;W[q,ix['jaw']]=1
    C=A(J['neck']);s=np.arange(len(C));q=np.flatnonzero(own('neck'));from scipy.spatial import cKDTree;f=np.linspace(0,14,141);line=np.stack([np.interp(f,s,C[:,k]) for k in range(3)],1);_,i=cKDTree(line).query(P[q]);v=f[i]   # which of the fifteen: the first hangs on the first piece, then two by two
    g=np.clip((v+1)/2,0,7);W[q]=0;j=np.clip(np.floor(g+.5).astype(int),0,7);W[q,1+j]=1
    el,wr=A([24,66,-30.]),A([12,93,-51.]);a=A(J['wing']);F=[[wr,A([39,107,-51.]),A([66,104,-46.])],[wr,A([38,92,-43.]),A([62,84,-31.])],[wr,A([43,74,-28.])]]
    def seg(p,a,b):u=b-a;t=np.clip((p-a)@u/(u@u),0,1);return np.linalg.norm(p-a-t[:,None]*u,axis=1)
    def dist(p):return np.stack([seg(p,a,el),seg(p,el,wr)]+[np.min([seg(p,x,y) for x,y in zip(t[:-1],t[1:]+([t[-1]+nz(t[-1]-t[-2])*9]))],0) for t in F],1)
    q=np.flatnonzero(own('wing'));D=dist(P[q]);k=D.argmin(1);W[q]=0;W[q,ix['upperarm']+k]=1
    q=np.flatnonzero(own('hide'));D=dist(P[q]);w=1/(D+.35)**2.2;w/=w.sum(1,keepdims=True);W[q]=0;W[np.ix_(q,range(ix['upperarm'],ix['upperarm']+5))]=w
    o,w=limit(W);B.figure('dragon',V,z['N'],z['uv'],z['I'],o,w,shade(V,z['N'],z['I'],rays=36,cells=190,reach=.5),[[n,-1,[0,0,0]] for n in names],B.picture('dragon',f'{S}/dragon-paint.npz',col=2048,shape=1024,q=74,qs=76),far=9000)
FIGS=dict(worker=lambda B:person(B,'worker',1500),waiter=lambda B:person(B,'waiter',1500),townsman=lambda B:person(B,'townsman',1500),lord=lambda B:person(B,'lord',1500),mummy=lambda B:person(B,'mummy',1400),skeleton=lambda B:person(B,'skeleton',1900),drowned=lambda B:person(B,'drowned',1300,col=768,shape=384),giant=giant,parts=parts,dragon=dragon)
if __name__=='__main__':
    B=Book()
    for n in sys.argv[2:] or FIGS:FIGS[n](B)
    B.save(sys.argv[1])
