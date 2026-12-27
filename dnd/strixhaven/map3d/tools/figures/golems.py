# the four finished golems into the Archive's file (called from archive.py)
import sys,math;sys.path.insert(0,'D:/strixhaven-figure-masters/sculpt');sys.path.insert(0,'D:/strixhaven-figure-masters/sculpt/arch')
from bind import *
import stand
S=os.environ.get('SMALL','D:/strixhaven-figure-masters/small');K=.04;NAMES=['hips','chest','head','arm0','fore0','arm1','fore1','thigh0','shin0','foot0','thigh1','shin1','foot1'];PART=['hips','chest','arm','fore','thigh','shin','foot','head']
def golem(B,g,**pic):
    z=np.load(f'{S}/g{g}-cut.npz');V,N,uv,I,part=z['V']/K,z['N'],z['uv'],z['I'],z['part'];b=stand.bones([((0,0,.1),(-.2,0,-.05)),((0,0,-.1),(-.2,0,.05))],[(6.2,0,0,0,.08),(-6.2,0,0,0,-.08)]);out=[]
    for k,p in enumerate(PART):
        for side in ((0,1) if k in(2,3,4,5,6) else (None,)):
            nm=p+('' if side is None else str(side));v=np.flatnonzero(part==k);m=np.full(len(V),-1);m[v]=np.arange(len(v));F=m[I[(part[I[:,0]]==k)]];W,M=V[v].copy(),N[v].copy()
            if side==1:W=W*[-1,1,1];M=M*[-1,1,1];F=F[:,::-1]
            out.append((W,M,uv[v],F,NAMES.index(nm),b[nm]))
    n=0;VV,NN,UU,II,BB,PP,QQ=[],[],[],[],[],[],[]
    for W,M,u,F,bi,m in out:VV.append(W);NN.append(M);UU.append(u);II.append(F+n);BB.append(np.full(len(W),bi));PP.append(W@m[:3,:3].T+m[:3,3]);QQ.append(M@m[:3,:3].T);n+=len(W)
    V,N,uv,I,bi,P,Q=[np.concatenate(x) for x in(VV,NN,UU,II,BB,PP,QQ)];ao=shade(P,Q,I);B.figure(f'golem{g}',V,N,uv,I,bi[:,None],np.ones((len(V),1)),ao,[[x,-1,[0,0,0]] for x in NAMES],B.picture(f'golem{g}',f'{S}/g{g}-paint.npz',**pic),far=5600)
if __name__=='__main__':
    B=Book();golem(B,0,col=1536,shape=768);B.save(f'{S}/test-golem.bin')
