# the figures of the Underloft's deep part into one file: python loft_deep.py <out.bin> [figure...]      specs: loft_deep_specs.py, movements: underloft-folk.js
from bind import *
import bind
from scipy.spatial import cKDTree
S=os.environ.get('SMALL','D:/strixhaven-figure-masters/small-loft-deep');C=os.environ.setdefault('CLAY_OUT','D:/strixhaven-figure-masters/clay')
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1));r4=lambda p:[round(float(x),4) for x in p]
_fewer=bind.fewer;READY=[]
bind.fewer=lambda *a:READY.pop() if READY else _fewer(*a)
def cut(n):z=np.load(f'{S}/{n}-cut.npz');return z['V'].astype(float),z['N'].astype(float),z['uv'].astype(float),z['I'].astype(int),z['part']
def paint(n,most=.70):   # the picture of a figure; a slope steeper than this catches a glint where no light falls, so it is held back
    z={k:v.copy() for k,v in np.load(f'{S}/{n}-paint.npz').items()};q=z['nor'].astype('f');r=np.hypot(q[...,0],q[...,1]);k=np.minimum(1,most/np.maximum(r,1e-6));q[...,0]*=k;q[...,1]*=k;q[...,2]=np.sqrt(np.clip(1-q[...,0]**2-q[...,1]**2,0,1));z['nor']=q;return z
def strips(n,cols,w=30,h=5):   # a free corner of the picture takes a few small bars, dark to light, for hairs: gives the picture back and where each bar lies (u0, u1, v)
    z={k:v.copy() for k,v in np.load(f'{S}/{n}-paint.npz').items()};T=z['mask'].shape[0];H=h*len(cols);free=~z['mask'];q=nd.uniform_filter(free.astype('f'),(H+4,w+4),mode='constant');y,x=np.unravel_index(int(q.argmax()),q.shape);assert q[y,x]>.999,('no free corner',float(q.max()));y0,x0=y-H//2,x-w//2;at=[]
    for i,(a,b) in enumerate(cols):
        s=(slice(y0+i*h,y0+(i+1)*h),slice(x0,x0+w));k=ss(.15,1,np.linspace(0,1,w))[None,:,None];z['col'][s]=A(a)*(1-k)+A(b)*k;z['glow'][s]=0;z['rm'][s]=[.42,0];z['nor'][s]=[0,0,1];at.append(((x0+2.5)/T,(x0+w-2.5)/T,1-(y0+i*h+h/2)/T))
    return z,at
def hairs(L,col,bars,at,wide,V,W,k=3):   # each long hair a thin three-sided spike, bent in its middle, that hangs on the bones of the skin it grows from; and the same ones straight, with a third of the faces
    n=len(L);a,m,t=L[:,0],L[:,1],L[:,2];d=nz(m-a);x=nz(np.cross(d,nz(t-m)+A([.01,.02,.03])));y=np.cross(d,x);an=np.arange(k)*2*np.pi/k;w=wide*(np.linalg.norm(t-a,axis=1)/.08).clip(.6,1.3)[:,None,None];ring=x[:,None]*np.cos(an)[None,:,None]+y[:,None]*np.sin(an)[None,:,None];a=a-d*.012;mid=(a+m*2+t)/4
    v=np.concatenate([a[:,None]+ring*w,mid[:,None]+ring*w*.62,t[:,None]],1);N=np.concatenate([ring,ring,nz(t-m)[:,None]],1);c=2*k+1;o=np.arange(n)[:,None,None]*c;q=np.arange(k);p=(q+1)%k;f=np.concatenate([np.stack([q,p,q+k],1),np.stack([p,p+k,q+k],1),np.stack([q+k,p+k,np.full(k,2*k)],1)]);I=(o+f[None]).reshape(-1,3)
    e=v.reshape(-1,3)[I[:3]];fl=np.einsum('i,i->',np.cross(e[0,1]-e[0,0],e[0,2]-e[0,0]),N.reshape(-1,3)[I[0,0]]);J=(o+np.stack([q,p,np.full(k,2*k)],1)[None]).reshape(-1,3);I,J=(I,J) if fl>0 else (I[:,::-1],J[:,::-1])
    pick=np.argmin(np.linalg.norm(col[:,None]-A([b for _,b in bars])[None],axis=2),1);A_=A(at);u0,u1,vv=A_[pick].T;uv=np.empty((n,c,2));uv[...,1]=vv[:,None];uv[:,:k,0]=u0[:,None];uv[:,k:2*k,0]=(u0*.55+u1*.45)[:,None];uv[:,2*k,0]=u1
    _,i=cKDTree(V).query(L[:,0]);return v.reshape(-1,3),N.reshape(-1,3),uv.reshape(-1,2),I,J,np.repeat(W[i],c,0)
def fur(L,V,N,uv,W,wide,rng):   # short tufts that break the outline: three faces each, in the colours of the coat they grow from
    n=len(L);_,i=cKDTree(V).query(L[:,1]);up=nz(N[i]);d=L[:,2]-L[:,0];l=np.linalg.norm(d,axis=1,keepdims=True);d=nz(d-up*np.einsum('ij,ij->i',d,up)[:,None]);x=nz(np.cross(d,up));w=(wide*rng.uniform(.7,1.3,n))[:,None];a=L[:,1]-up*np.einsum('ij,ij->i',L[:,1]-V[i],up)[:,None];t=a+(d+up*rng.uniform(.22,.65,n)[:,None]+x*rng.normal(0,.18,n)[:,None])*l*rng.uniform(.6,1.,n)[:,None];a=a-up*.004-d*.004;v=np.stack([a-x*w,a+x*w,a+up*w*.9,t],1);k=np.stack([nz(up-x*.5),nz(up+x*.5),up,nz(up+d*.4)],1);o=np.arange(n)[:,None,None]*4;f=o+A([[1,3,2],[2,3,0],[0,3,1]])[None];q=v[0][f[0,0]];fl=np.cross(q[1]-q[0],q[2]-q[0])@(up[0]+x[0]);f=f if fl>0 else f[:,:,::-1]
    return v.reshape(-1,3),k.reshape(-1,3),np.repeat(uv[i],4,0),f.reshape(-1,3),np.repeat(W[i],4,0)
def spider(B,many=1100,bent=600,tuft=3600,far=2300,farhair=200,fartuft=260):
    V,N,uv,I,part=cut('spider');j=json.load(open(C+'/deep-spider.json'));M=A([-1,1,1]);sd=(('L',1),('R',-1));bones=[['root',-1,[0,0,0]],['body',0,r4(j['body'])],['abdomen',1,r4(j['pin'])]];ix={'root':0,'body':1,'abdomen':2}
    def add(n,p,at):ix[n]=len(bones);bones.append([n,ix[p],r4(at)])
    for s,g in sd:m=A([g,1,1]);add('fang.'+s,'body',A(j['fang'][0])*m);add('feel.'+s,'body',A(j['palp'][0])*m);add('feeltip.'+s,'feel.'+s,A(j['palp'][2])*m)
    for s,g in sd:
        m=A([g,1,1])
        for i,L in enumerate(j['legs']):
            L=A(L)*m;p='body'
            for n,at in(('leg',L[0]*.3+L[1]*.7),('knee',L[2]),('shin',L[3]),('foot',L[4])):add(f'{n}{i+1}.{s}',p,at);p=f'{n}{i+1}.{s}'
    W=np.zeros((len(V),len(bones)))
    for k,f in enumerate(('deep-spider-body','deep-spider-legs')):
        m=part==k;w,nm=from_sculpt(V[m],f'{C}/{f}-big.npz')
        for i,n in enumerate(nm):W[m,ix[n]]+=w[:,i]
    for s,g in sd:   # a leg's first piece is held by the body
        for i,L in enumerate(j['legs']):
            L=A(L)*A([g,1,1]);d=L[1]-L[0];t=(V-L[0])@d/(d@d);m=(part==1)&(V[:,0]*g>0)&(W[:,ix[f'leg{i+1}.{s}']]>.5)&(t<1.05);k=(1-ss(.35,1.02,t))*m;W=W*(1-k)[:,None];W[:,1]+=k
    z=np.load(C+'/deep-spider-lines.npz');L,col,kind=z['line'].astype(float),z['col'].astype(float),z['kind'];ln=np.linalg.norm(L[:,2]-L[:,0],axis=1);rng=np.random.default_rng(4);take=np.argsort(-(ln*rng.uniform(.55,1.3,len(ln))*np.where(kind==0,1.05,np.where(kind>=4,1.,1.2))))[:many];L,col=L[take],col[take]
    dark=A([.013,.007,.005]);bars=[(dark,A(c)) for c in((.10,.055,.032),(.30,.115,.045),(.55,.42,.25),(.045,.026,.018))];pic,at=strips('spider',bars);c=pic['col'];g=c.mean(-1,keepdims=True);pic['col']=(g+(c-g)*.84)*(.84/(1+.95*g));v,n,u,f,g_,w=hairs(L,np.clip(col*1.5+.02,0,1),bars,at,.0026,V,W)
    T=np.load(C+'/deep-spider-tufts.npz');k=np.flatnonzero(T['kind']!=1);TL=T['line'][k].astype(float);TL=TL[rng.permutation(len(TL))[:tuft]];v2,n2,u2,f2,w2=fur(TL,V,N,uv,W,.0050,rng);o1=len(V);o2=o1+len(v)
    near=np.r_[I,f[:bent*9]+o1,g_[bent*3:]+o1,f2+o2];small=np.r_[_fewer(V,N,uv,I,far,None),g_[:farhair*3]+o1,f2[:fartuft*3]+o2];ao=np.r_[shade(V,N,I,ground=None),np.tile([.45]*3+[.85]*3+[1.],len(L)),np.tile([.6,.6,.8,1.],len(TL))];READY.append(small);o,w4=limit(np.r_[W,w,w2]);tips=[r4(A(L_[5])*A([g,1,1])) for _,g in sd for L_ in j['legs']]
    B.figure('spider',np.r_[V,v,v2],np.r_[N,n,n2],np.r_[uv,u,u2],near,o,w4,ao,bones,B.picture('spider',pic,col=1408,shape=1056,q=74,qs=74),far=far,tips=tips,spin=r4(A(j['abdomen'])+A([0,-.17,-.42])))
def cover(V,N,I,part,skin,over,ds=(.006,.012,.020,.030,.042)):   # skin that lies close under clothing is never seen: which corners
    rng=np.random.default_rng(1);t=V[I];ar=np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1);o=np.flatnonzero(np.isin(part[I[:,0]],over));k=rng.choice(o,120000,p=ar[o]/ar[o].sum());a,b=rng.random((2,120000));s=a+b>1;a,b=np.where(s,1-a,a),np.where(s,1-b,b);Q=t[k,0]*(1-a-b)[:,None]+t[k,1]*a[:,None]+t[k,2]*b[:,None];fn=nz(np.cross(t[k,1]-t[k,0],t[k,2]-t[k,0]));T=cKDTree(Q);m=np.flatnonzero(np.isin(part,skin));out=np.zeros(len(V),bool)
    for d in ds:e,i=T.query(V[m]+N[m]*d,distance_upper_bound=.012);ok=np.isfinite(e);g=np.zeros(len(m),bool);g[ok]=np.einsum('ij,ij->i',fn[i[ok]],N[m][ok])>.2;out[m]|=g
    return out
def under(V,N,I,hid,where,deep):   # skin under clothing: taken out well inside, sunk a little where it comes to the edge, so that it never pokes through
    e=hid&where;edge=np.zeros(len(V),bool);k={};key=np.unique(np.round(V,5),axis=0,return_inverse=True)[1].ravel();bad=~e[I].all(1);np.logical_or.at(edge,I[bad].ravel(),True);m=np.zeros(key.max()+1,bool);m[key[edge]]=True;keep=~(e&~m[key])[I].all(1);print('  under the clothes, taken out',int((~keep).sum()));n=np.zeros((key.max()+1,3));np.add.at(n,key,N);s=np.ones(key.max()+1,bool);s[key[~hid]]=False
    return V-nz(n)[key]*(s[key]*np.broadcast_to(deep,len(V)))[:,None],keep
UP=[('root',None),('hips','root'),('spine','hips'),('chest','spine'),('neck','chest'),('head','neck')]+[(a+'.'+s,b if b in('chest','hips') else b+'.'+s) for s in 'LR' for a,b in(('arm','chest'),('fore','arm'),('hand','fore'),('leg','hips'),('shin','leg'),('foot','shin'),('toes','foot'))]
def brute(B,far=2100,tall=2.0):   # the bones come with the sculpt; one unit is from his soles to his crown, the tail of hair stands higher
    V,N,uv,I,part=cut('brute');P=['deep-brute-'+a for a in('flesh','iron','breeches','belt','wraps','teeth')];j=json.load(open(C+'/deep-brute-joints.json'));nm=[k for k,_ in UP];ix={k:i for i,k in enumerate(nm)};W=np.zeros((len(V),len(nm)));order=[str(x) for x in np.load(f'{C}/{P[0]}.npz',allow_pickle=True)['bone_names']]
    for k,f in enumerate(P):
        m=part==k;w,n=from_sculpt(V[m],f'{C}/{f}.npz',order)
        for i,q in enumerate(n):W[m,ix[q]]+=w[:,i]
    V,keep=under(V,N,I,cover(V,N,I,part,[0],[1,2,3,4,5]),(V[:,1]<j['hips'][1]+.06)|(np.abs(V[:,0])>j['fore.L'][0]-.02),.012);I=I[keep];o,w4=limit(W);V=V/tall
    B.figure('brute',V,N,uv,I,o,w4,shade(V,N,I),[[k,ix[p] if p else -1,r4(A(j[k])/tall)] for k,p in UP],B.picture('brute',paint('brute'),col=1280,shape=896,q=75,qs=76),far=far)
def drinker(B,far=1700,tall=1.76):   # cut as he sits; one unit is as tall as he would stand, so he takes the same size as everybody else. The tankard and the cards have bones of their own
    V,N,uv,I,part=cut('drinker');P=['face','tunic','cloak','legs','mug','cards','belt'];is_=lambda *a:np.isin(part,[P.index(x) for x in a]);j={k:A(v) for k,v in json.load(open(C+'/deep-drinker-joints.json')).items()};up=[('root',None),('spine','root'),('chest','spine'),('head','chest')]+[(a+'.'+s,b if b=='chest' else b+'.'+s) for s in 'LR' for a,b in(('arm','chest'),('fore','arm'),('hand','fore'))]+[('mug','hand.R'),('cards','hand.L')]
    at={k:j[k] for k,_ in up if k in j};at['head']=lerp3(j['neck'],j['head'],.6);at['mug']=V[is_('mug')].mean(0);at['cards']=V[is_('cards')].mean(0);nm=[k for k,_ in up];pa=dict(up);ix={k:i for i,k in enumerate(nm)};W=np.zeros((len(V),len(nm)));sub=lambda ks:[[k,-1 if pa[k] not in ks else ks.index(pa[k]),at[k]] for k in ks];ends={'head':j['head']+A([0,.16,0]),**{'hand.'+s:j['hand.'+s]*1.45-j['fore.'+s]*.45 for s in 'LR'}}
    def hang(m,ks,soft):w=from_joints(V[m],sub(ks),{k:e for k,e in ends.items() if k in ks},soft);W[m]=0;W[np.ix_(np.flatnonzero(m),[ix[k] for k in ks])]=w
    body=['spine','chest','head'];arm=lambda s:['arm.'+s,'fore.'+s,'hand.'+s];x=V[:,0];d={s:np.linalg.norm(V-j['hand.'+s],axis=1) for s in 'LR'};hands=is_('face')&(np.minimum(d['L'],d['R'])<.24)&(V[:,1]<1.0)&~((np.abs(x)<.15)&(V[:,2]<.305))
    for s,g in(('L',1),('R',-1)):hang(hands&(x*g>0),['fore.'+s,'hand.'+s],.02)
    m=is_('face')&~hands;W[m]=0;k=ss(j['neck'][1]-.05,j['neck'][1]+.055,V[:,1])[m];W[m,ix['head']]=k;W[m,ix['chest']]=1-k
    hang(is_('tunic','cloak'),['spine','chest']+arm('L')[:2]+arm('R')[:2],.055);n=is_('cloak');k=ss(j['neck'][1]-.02,j['neck'][1]+.10,V[:,1])*n*(np.abs(x)<.19)*.9;W=W*(1-k)[:,None];W[:,ix['head']]+=k
    k=np.where(is_('tunic','cloak'),ss(.74,.60,V[:,1]+.25*np.clip(.05-V[:,2],0,.1)),0)*(1-W[:,[ix[a+'.'+q] for q in 'LR' for a in('arm','fore','hand')]].sum(1));W=W*(1-k)[:,None];W[:,0]+=k     # what lies on the seat and in the lap stays there; a wide sleeve goes with its arm
    for p,b in(('legs','root'),('mug','mug'),('cards','cards')):m=is_(p);W[m]=0;W[m,ix[b]]=1
    m=is_('belt');W[m]=0;W[m,0]=.7;W[m,1]=.3;W/=W.sum(1,keepdims=True)
    hid=cover(V,N,I,part,[P.index('tunic')],[P.index('cloak')])|cover(V,N,I,part,[P.index('legs')],[P.index('tunic'),P.index('cloak')]);hid|=is_('tunic')&(np.abs(x)>.15)&(V[:,1]>.80)&(cKDTree(V[I[is_('cloak')[I[:,0]]]].mean(1)).query(V)[0]<.035);G=V;V,keep=under(V,N,I,hid,np.ones(len(V),bool),np.where(is_('tunic')&(V[:,1]>.80),.022,.014));I=I[keep];o,w4=limit(W);g=G[is_('mug')];ax=j['hand.R'];rim=A([g[:,0].mean(),g[:,1].max()-.012,g[:,2].mean()-.044]);V=V/tall
    B.figure('drinker',V,N,uv,I,o,w4,shade(V,N,I),[[k,ix[p] if p else -1,r4(at[k]/tall)] for k,p in up],B.picture('drinker',paint('drinker'),col=1024,shape=768,q=75,qs=76),far=far,rim=r4(rim/tall),mouth=r4((j['head']+A([0,.040,.128]))/tall),seat=round(.45/tall,4))
lerp3=lambda a,b,t:A(a)*(1-t)+A(b)*t
DO=dict(spider=spider,brute=brute,drinker=drinker)
if __name__=='__main__':
    import sys;B=Book()
    for n in sys.argv[2:] or DO:
        if os.path.exists(f'{S}/{n}-paint.npz'):DO[n](B)
        else:print('missing',n)
    B.save(sys.argv[1])
