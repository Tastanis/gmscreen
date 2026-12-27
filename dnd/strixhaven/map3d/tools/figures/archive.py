# the Archive's figures into one file: python archive.py <out.bin>
from golems import *
C=os.environ.setdefault('CLAY_OUT','D:/strixhaven-figure-masters/clay');ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def half(B,**pic):
    z=np.load(f'{S}/half-cut.npz');V,N,uv,I,part=z['V']/K,z['N'],z['uv'],z['I'],z['part'];b=stand.bones(arms=[((.30,0,.20),(0,0,0)),((-.95,-.30,-.42),(-.80,0,.16))],feet=[(6.4,0,5.4,0,.10),(-6.2,0,-3.6,.16,-.10)],head=(-.20,-.26,-.10),hips=(.05,.06,-.05),chest=(.24,-.14,.07),drop=1.6);h=(b['fore1']@np.array([.9,-13.6,.2,1]))[:3];b['lantern']=stand.M(*h,.03,.3,.05)
    P=[('hips',0),('chest',0),('head',0),('arm0',0),('arm1',1),('fore1',1),('thigh0',0),('thigh1',0),('shin0',0),('shin1',0),('foot0',0),('foot1',0),('lantern',0)];NM=NAMES+['lantern'];V,N=V.copy(),N.copy();W,M=np.zeros_like(V),np.zeros_like(N);bi=np.zeros(len(V),int);fp=part[I[:,0]];I=I.copy()
    for k,(n,m) in enumerate(P):
        v=part==k
        if m:V[v]*=[-1,1,1];N[v]*=[-1,1,1];q=fp==k;I[q]=I[q][:,::-1]
        W[v]=V[v]@b[n][:3,:3].T+b[n][:3,3];M[v]=N[v]@b[n][:3,:3].T;bi[v]=NM.index(n)
    B.figure('half',V,N,uv,I,bi[:,None],np.ones((len(V),1)),shade(W,M,I),[[x,-1,[0,0,0]] for x in NM],B.picture('half',f'{S}/half-paint.npz',**pic),far=6500)
def lich(B,scale=20.,**pic):   # asleep: only its breath moves it, a little at the ribs and shoulders, a little less at the head
    z=np.load(f'{S}/lich-cut.npz');V,N,uv,I,part=[z[k] for k in('V','N','uv','I','part')];y=V[:,1];up=ss(.62,1.05,y);body=np.isin(part,[2,7,8]);robe=part==6;head=np.isin(part,[0,1]);w=np.zeros((len(V),3));c=np.where(body,ss(.60,.95,y),np.where(robe,up,np.where(part==9,.35*ss(.6,.75,y),0)));web=(part==8)&(np.abs(V[:,0])>.17)&(V[:,1]>1.0)|((part==8)&(V[:,2]<-.18));c=np.where(web,.0,c);w[:,1]=c;w[head]=[0,0,1];w[:,0]=1-w[:,1]-w[:,2]
    ao=np.zeros(len(V));ao[:]=shade(V,N,I,reach=.3);B.figure('lich',V*scale,N,uv,I,np.tile([0,1,2],(len(V),1)),w,ao,[['root',-1,[0,0,0]],['chest',0,[-.02*scale,.62*scale,-.12*scale]],['head',1,[-.12*scale,1.12*scale,-.02*scale]]],B.picture('lich',f'{S}/lich-paint.npz',**pic),far=7500)
if __name__=='__main__':
    B=Book();q=dict(col=1536,shape=768,q=76,qs=80)
    for g in range(4):golem(B,g,**q)
    half(B,**q);lich(B,**q);B.save(sys.argv[1])
