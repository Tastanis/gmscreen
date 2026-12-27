# the labyrinth's figures into one file: python labyrinth.py [<out.bin>] [figure...]      (needs labyrinth_hang.py and labyrinth_specs.py done)
import sys,os,math;sys.path[:0]=['D:/strixhaven-figure-masters/sculpt','D:/strixhaven-figure-masters/sculpt/lab']
from bind import *
C=os.environ.setdefault('CLAY_OUT','D:/strixhaven-figure-masters/clay');S=os.environ.get('SMALL','D:/strixhaven-figure-masters/small-labyrinth');ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def cut(n):   # where a face is folded against the direction its corners look in, it gets corners of its own that look its way; it would be black otherwise
    z=np.load(f'{S}/{n}-cut.npz');V,N,uv,I,part=[z[k] for k in('V','N','uv','I','part')];g=np.cross(V[I[:,1]].astype(float)-V[I[:,0]],V[I[:,2]].astype(float)-V[I[:,0]]);g/=np.maximum(np.linalg.norm(g,axis=1,keepdims=True),1e-12);d=np.einsum('ij,ikj->ik',g,N[I]);f,c=np.nonzero(d<.04);v=I[f,c];m=N[v]+g[f]*(.42-d[f,c])[:,None];m/=np.linalg.norm(m,axis=1,keepdims=True);I=I.copy();I[f,c]=len(V)+np.arange(len(f));return [np.r_[V,V[v]],np.r_[N,m.astype(N.dtype)],np.r_[uv,uv[v]],I,np.r_[part,part[v]]]
def weigh(V,f,names,B=None,k=6):   # what each light corner hangs on, handed over from the sculpt
    W,_=from_sculpt(V,f,names,k);return W
def bones_of(b,extra=()):return list(b.n)+[e[0] for e in extra],[b.par[n] or '' for n in b.n]+[e[1] for e in extra],[b.p[n] for n in b.n]+[A(e[2],float) for e in extra]
def put(B,name,V,N,uv,I,W,names,parent,at,pic,far,ao=None,hold=None,drop=()):
    use=[i for i,n in enumerate(names) if n not in drop];bones,L=ordered_bones([names[i] for i in use],[parent[i] for i in use],[at[i] for i in use]);L=[use[i] for i in L];o,w=limit(W[:,L]);B.figure(name,V,N,uv,I,o,w,shade(V,N,I) if ao is None else ao,bones,pic,far=far,hold=hold)
LEGS=[a+b for b in('.L','.R') for a in('leg','shin','foot','toes')]
def skirt(V,W,nm,pa,at,top=None):   # a long robe hangs on eight bones of its own, four round the hips and four at the knees, instead of on the legs: it goes where the legs push it, all in one piece
    at=[A(x,float) for x in at];hp,kn=at[nm.index('leg.L')],at[nm.index('shin.L')];iz=[nm.index(x) for x in LEGS];s=W[:,iz].sum(1)
    if top:s=np.maximum(s,ss(top[0],top[1],V[:,1])*(1-W[:,[i for i,n in enumerate(nm) if n[:3] in('arm','for','han')]].sum(1)))
    W=W.copy();W[:,iz]=0;r=W.sum(1);W[r<1e-4,nm.index('hips')]=1;W=W/W.sum(1,keepdims=True)*(1-s)[:,None];x=ss(-.10,.10,V[:,0]);z=ss(-.09,.09,V[:,2]-.03);lo=ss(kn[1]+.10,kn[1]-.12,V[:,1]);nm=list(nm);pa=list(pa);E=[]
    for k,fx,fz,sx,sz in(('FL',x,z,1,1),('FR',1-x,z,-1,1),('BL',x,1-z,1,-1),('BR',1-x,1-z,-1,-1)):
        E+=[s*fx*fz*(1-lo),s*fx*fz*lo];nm+=['sk.'+k,'hem.'+k];pa+=['hips','sk.'+k];at+=[A([hp[0]*sx,hp[1],0.]),A([kn[0]*sx,kn[1],.06*sz])]
    return np.c_[W,np.stack(E,1)],nm,pa,at
def hero(B,n,col=832,shape=416,far=1500):
    V,N,uv,I,_=cut(n);f=f'{C}/lab-{n}-hung.npz';j=np.load(f,allow_pickle=True);nm=[str(x) for x in j['bone_names']];W=weigh(V.astype(float),f,nm);H=j['joint'][nm.index('head')]+[0,.1,.02];pa=[str(x) for x in j['parent']];at=list(j['joint'])
    if n=='mage':W,nm,pa,at=skirt(V,W,nm,pa,at)
    put(B,n,V,N,uv,I,W,nm,pa,at,B.picture(n,f'{S}/{n}-paint.npz',col=col,shape=shape,q=72,qs=74),far,hold=ss(.24,.12,np.linalg.norm(V-H,axis=1))*.6)
def trim(f):   # the woven diamonds of the golden hems are finer than the light picture: a shade darker than the gold is enough, or the hem looks torn
    from scipy import ndimage as nd
    z=dict(np.load(f));c=z['col'].astype('f');gold=((c[...,0]>.22)&(c[...,2]<.45*c[...,0])&(c[...,1]>.45*c[...,0])).astype('f');d=nd.gaussian_filter(gold,9);m=np.stack([nd.gaussian_filter(c[...,k]*gold,9) for k in range(3)],2)/np.maximum(d,1e-3)[...,None];L=c.max(2);teal=np.clip((c[...,1:].min(2)-c[...,0])/np.maximum(L,1e-3)*3.,0,1)
    k=ss(.10,.34,d)*ss(.30,.12,L)*(1-teal);z['col']=c+(m*.52-c)*(k*.85)[...,None];return z
def wanderer(B,far=1500):
    import wanderer as w;V,N,uv,I,part=cut('wanderer');nm,pa,at=bones_of(w.b,[(f'face{i}','head',w.b.p['head']) for i in range(3)]);W=np.zeros((len(V),len(nm)))
    for k,f in enumerate(('lab-w-robe','lab-w-head-teal','lab-w-head-violet','lab-w-head-red')):
        v=part==k
        if k:W[v,nm.index(f'face{k-1}')]=1
        else:W[v,:len(w.b.n)]=weigh(V[v].astype(float),f'{C}/{f}.npz',list(w.b.n))
    body=np.isin(part,(0,1));ao=np.ones(len(V))
    for k in(1,2,3):   # each head in the cowl by itself
        v=np.isin(part,(0,k));m=np.full(len(V),-1);m[v]=np.arange(v.sum());q=shade(V[v],N[v],m[I[v[I].all(1)]]);x=part[v]==k;ao[part==k]=q[x]
        if k==1:ao[part==0]=q[~x]
    W,nm,pa,at=skirt(V,W,nm,pa,at,(1.0,.84));put(B,'wanderer',V,N,uv,I,W,nm,pa,at,B.picture('wanderer',trim(f'{S}/wanderer-paint.npz'),col=1024,shape=512,q=72,qs=74),far,ao=ao)
def mend(V,I,W,rings=5,times=24,jump=.8):   # where cloth, tail and leg have grown together and hang on different bones, the change is spread over the faces round about, or one face takes it all and becomes a strip
    from scipy.sparse import coo_matrix,diags
    _,w=np.unique(np.round(V/2e-4),axis=0,return_inverse=True);w=w.ravel();n=w.max()+1;cnt=np.bincount(w,minlength=n)[:,None];X=np.stack([np.bincount(w,W[:,k],n) for k in range(W.shape[1])],1)/cnt;J=w[I];e=np.concatenate([J[:,[0,1]],J[:,[1,2]],J[:,[2,0]]]);bad=np.zeros(n);k=np.abs(X[e[:,0]]-X[e[:,1]]).sum(1)>jump*2*.6;bad[e[k].ravel()]=1
    M=coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(n,n)).tocsr();M.data[:]=1;M=M+diags(np.ones(n));D=diags(1/np.asarray(M.sum(1)).ravel());M=D@M;z=bad.copy();f=bad.copy()
    for i in range(rings):z=((M@z)>0).astype(float);f=np.maximum(f,z*(1-(i+1)/(rings+1)))
    for i in range(times):X=X*(1-f[:,None])+(M@X)*f[:,None]
    print('  mended round',int(bad.sum()),'corners');return X[w]
def coat(f):   # the light picture has only the bright tips of the fur; the dark between the strands, which is most of what one sees of it, is put back
    from scipy import ndimage as nd
    z=dict(np.load(f));c=z['col'].astype('f');r=np.maximum(c.max(2),1e-3);fur=ss(.25,.15,c[...,2]/r)*ss(.62,.52,c[...,1]/r)*ss(.06,.10,r)*ss(.24,.29,c[...,1]/r)*(1-z['rm'][...,1].astype('f'));fur=nd.gaussian_filter(fur.astype('f'),2.5);m=nd.gaussian_filter(r,7);rough=ss(.10,.165,nd.gaussian_filter(np.sqrt(np.maximum(nd.gaussian_filter(r*r,5)-nd.gaussian_filter(r,5)**2,0))/nd.gaussian_filter(r,5),16));k=np.clip((r/m)**1.9,.4,1.6)*.44*rough+.74*(1-rough)   # strands, or bare skin
    g=c*k[...,None];g=g*.86+.14*g.mean(2,keepdims=True);z['col']=c+(g-c)*fur[...,None];return z
def minotaur(B,far=2600):
    f=C+'/minotaur-rest.npz';j=np.load(f,allow_pickle=True);nm=[str(x) for x in j['bone_names']];V,N,uv,I,_=cut('minotaur');W=weigh(V.astype(float),f,nm);l,r=[W[:,[nm.index(b+e) for b in('leg','shin','foot','toes')]].sum(1) for e in('.L','.R')];y=V[:,1]<.80;tail=(V[:,1]<.78)&(V[:,2]<-.04)&(l+r<.55);no=((l*y)[I].max(1)>.45)&((r*y)[I].max(1)>.45)|tail[I].any(1)&((l+r)[I].max(1)>=.55)&(V[I][:,:,1].max(1)<.78);print('  between the legs, taken out',no.sum());I=I[~no];W=mend(V,I,W);l=W[:,[nm.index(b+'.L') for b in('leg','shin','foot','toes')]].sum(1);q=V[I];I=I[~((np.ptp(l[I],axis=1)>.17)&(q[:,:,1].max(1)<.55)&(q[:,:,2].max(1)<-.08))];put(B,'minotaur',V,N,uv,I,W,nm,[str(x) for x in j['parent']],j['joint'],B.picture('minotaur',coat(f'{S}/minotaur-paint.npz'),col=1280,shape=640,q=62,qs=64),far)
def sphinx(B,far=3000):
    import sphinx as s;V,N,uv,I,_=cut('sphinx');W=weigh(V.astype(float),C+'/lab-sphinx-accepted.npz',list(s.b.n));nm,pa,at=bones_of(s.b);put(B,'sphinx',V,N,uv,I,W,nm,pa,at,B.picture('sphinx',f'{S}/sphinx-paint.npz',col=1280,shape=640,q=62,qs=64),far,ao=shade(V,N,I,ground=-.08))
def mimic(B,far=3000):   # its teeth come out only when it wakes; its eyelids close; its tongue lies in the lower half
    import mimic as m;V,N,uv,I,part=cut('mimic');V=V.astype(float);nm,pa,at=bones_of(m.b,[('teeth.low','low',(0,0,0)),('teeth.top','top',(0,0,0)),('lid.L','eye.L',m.b.p['eye.L']),('lid.R','eye.R',m.b.p['eye.R'])]);W=np.zeros((len(V),len(nm)));ix=nm.index
    for k,f in enumerate(('low','top','teeth','tongue','eyes')):
        v=part==k;w=weigh(V[v],f'{C}/lab-m-{f}.npz',list(m.b.n))
        if k==2:W[v,ix('teeth.low')]=w[:,ix('low')];W[v,ix('teeth.top')]=w[:,ix('top')]
        elif k==4:
            for sd,g in(('.L',1),('.R',-1)):   # the upper lid folds down over the ball; the rest of the socket goes with the eye
                q=v&(V[:,0]*g>0);d=V-[g*1.36,.40,.12];R=np.linalg.norm(d,axis=1)/.255;el=np.degrees(np.arctan2(d[:,1],np.maximum(d[:,2],.001)));l=np.where(R>1.012,ss(1.42,1.22,R)*ss(4,14,el)*ss(100,45,el),0)*(d[:,2]>-.05);W[q,ix('lid'+sd)]=l[q];W[q,ix('eye'+sd)]=1-l[q]
        else:W[v,:len(m.b.n)]=w
    put(B,'mimic',V,N,uv,I,W,nm,pa,at,B.picture('mimic',f'{S}/mimic-paint.npz',col=1024,shape=512,q=64,qs=68),far,ao=shade(V,N,I,ground=None))
def skeleton(B,far=1300):
    import skeleton as s;V,N,uv,I,_=cut('skeleton');W=weigh(V.astype(float),C+'/lab-skeleton.npz',list(s.b.n));nm,pa,at=bones_of(s.b);put(B,'skeleton',V,N,uv,I,W,nm,pa,at,B.picture('skeleton',f'{S}/skeleton-paint.npz',col=640,shape=320,q=72,qs=74),far)
def stone(B):
    V,N,uv,I,part=cut('stone');p=B.picture('stone',f'{S}/stone-paint.npz',col=1024,shape=512,q=72,qs=74)
    for k,(n,far) in enumerate((('face',1600),('hand',700))):
        v=part==k;m=np.full(len(V),-1);m[v]=np.arange(v.sum());X=V[v].astype(float);J=m[I[v[I].all(1)]]
        if k==0:q=X-[0,2.25,0];W=np.zeros((len(X),2));W[:,1]=ss(-.30,-.42,q[:,1])*ss(-.05,.12,q[:,2])*ss(.62,.40,np.abs(q[:,0]));W[:,0]=1-W[:,1];b=[['head',-1,[0,2.25,0]],['jaw',0,[0,2.12,-.05]]]
        else:W=np.ones((len(X),1));b=[['hand',-1,[0,1.2,0]]]
        o=np.tile(np.arange(W.shape[1]),(len(X),1));B.figure(n,X,N[v],uv[v],J,o,W,shade(X,N[v],J,ground=None),b,p,far=far)
ALL=dict(wanderer=wanderer,runner=hero,mage=hero,guard=hero,lamp=hero,lady=hero,blade=hero,minotaur=minotaur,sphinx=sphinx,mimic=mimic,skeleton=skeleton,stone=stone)
if __name__=='__main__':
    out=sys.argv[1] if len(sys.argv)>1 else 'figures-labyrinth-1.bin';B=Book()
    for n in(sys.argv[2:] or ALL):f=ALL[n];f(B,n) if f is hero else f(B)
    B.save(out)
