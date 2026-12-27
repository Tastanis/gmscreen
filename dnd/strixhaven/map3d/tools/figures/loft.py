# the people, the ratfolk and the beasts of the Underloft's trade into one file: python loft.py <out.bin> [figure...]
# Each stands as it was sculpted and is hung on the joints of its own stance (loft-joints.json). What a hand holds has a bone of its own, so the page can take it away (a bone of no size)
from bind import *
import bind
from scipy.spatial import cKDTree
S=os.environ.get('SMALL','D:/strixhaven-figure-masters/small-loft');C=os.environ.setdefault('CLAY_OUT','D:/strixhaven-figure-masters/clay');H=os.path.dirname(os.path.abspath(__file__));J=json.load(open(H+'/loft-joints.json'))
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def lines():   # the middle lines of the tentacles and of the eel, kept once worked out
    f=S+'/loft-lines.npz'
    if os.path.exists(f):return dict(np.load(f))
    import sys;os.chdir('D:/strixhaven-figure-masters/sculpt/loft');sys.path[:0]=['D:/strixhaven-figure-masters/sculpt/loft'];src=open('thing.py',encoding='utf8').read().replace('def bigarm(','def _bigarm(').replace('keep(','nokeep(');o={};rec=[]
    for p in('none','grab'):
        g=dict(__name__='x',nokeep=lambda *a:None,bigarm=lambda P,*a,**k:rec.append(np.asarray(P)) or []);a0=sys.argv;sys.argv=['thing.py',p];exec(src,g);sys.argv=a0
        if p=='none':
            for i,(b_,az,L,lean,turn,sw,st,s,r,sd) in enumerate(g['ARMS']):o[f'a{i}']=np.asarray(g['curl'](b_,az,L,lean*(1 if turn>0 else -1),abs(turn),sw,st,s)[0])
    o['grab']=rec[-1];o['eel']=np.load(C+'/loft-eel-body.npz')['V'][:57600].reshape(900,64,3).mean(1);np.savez(f,**o);return o
def chain(V,P,ts):   # how much each joint of a line has of a corner: from one joint to the next
    d,i=cKDTree(P).query(V);s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))];t=(s/s[-1])[i];W=np.zeros((len(V),len(ts)));x=np.interp(t,ts,np.arange(len(ts)));mid=np.clip(x-.0,0,len(ts)-1);a=np.floor(mid).astype(int);f=ss(.25,1.,mid-a)*.5;b=np.minimum(a+1,len(ts)-1);r=np.arange(len(V));W[r,a]+=1-f;W[r,b]+=f
    back=np.maximum(a-1,0);g=(1-ss(0.,.75,mid-a))*.5*(a>0);W[r,a]-=g;W[r,back]+=g;return W,d
def joints_at(P,ts):s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))];return [P[int(np.searchsorted(s/s[-1],t).clip(0,len(P)-1))] for t in ts]
def cut(n):
    z=np.load(f'{S}/{n}-cut.npz');V,N,uv,I,part=[z[k] for k in('V','N','uv','I','part')];f=f'{H}/loft-whisk-{n}.npy'
    if os.path.exists(f):   # whiskers: thin slivers, seen from both sides, all of one light spot of the picture
        L=np.load(f);L=L[np.argsort(L[:,1,0]*9+L[:,1,1])][::2];q=np.load(f'{S}/{n}-paint.npz');c=nd.uniform_filter(q['col'].astype('f'),(9,9,1));e=np.abs(c-[.62,.54,.42]).sum(2)+9*(nd.uniform_filter(q['mask'].astype('f'),9)<.99);r,k=divmod(int(e.argmin()),e.shape[1]);u=[(k+.5)/e.shape[1],1-(r+.5)/e.shape[0]];v=[];i=[];m=[]
        for a,b,t in L:
            d=nz(t-a);w=nz(np.cross(d,[0,0,1.]))*.0021;o=len(v);v+=[a-w,a+w,b-w*.8,b+w*.8,t];x=A([[0,1,2],[1,3,2],[2,3,4]]);nn=nz(np.cross(d,w));m+=[nn*np.sign(nn[2]+1e-9)]*5;i+=[*(x+o),*(x[:,::-1]+o)]
        b=len(V);V=np.r_[V,np.array(v)];N=np.r_[N,np.array(m)];uv=np.r_[uv,np.tile(u,(len(v),1))];I=np.r_[I,np.array(i)+b];part=np.r_[part,np.full(len(v),part.max()+1)]
    return V.astype(float),N,uv,I,part
def names(n):return [p['name'].split('-',1)[1] for p in json.load(open(f'{S}/{n}-cut.json'))['parts']]+['whisk']
def peak(V,q,N):   # the squared top of the masks' hood drawn up a little, and its edge down
    m=q('masks-cloak')&(np.linalg.norm(V[:,[0,2]]-A(J['masks']['neck'])[[0,2]],axis=1)<.24);top=V[m,1].max();c=V[m&(V[:,1]>top-.02)][:,[0,2]].mean(0);d=np.linalg.norm(V[:,[0,2]]-c,axis=1);D=np.zeros_like(V);D[:,1]=m*ss(top-.22,top-.05,V[:,1])*(.035-.085*ss(.0,.11,d)-.05*(N[:,1]<0));return D
def cover(V,N,I,part,ds=(.007,.014,.022,.032,.044)):   # corners that lie close under another piece of clothing
    rng=np.random.default_rng(1);t=V[I];ar=np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1)/2;fp=part[I[:,0]];out=np.zeros(len(V),bool)
    for p in np.unique(part):
        o=np.flatnonzero((fp!=p)&(ar>0));k=rng.choice(o,90000,p=ar[o]/ar[o].sum());a,b=rng.random((2,90000));s=a+b>1;a,b=np.where(s,1-a,a),np.where(s,1-b,b);Q=t[k,0]*(1-a-b)[:,None]+t[k,1]*a[:,None]+t[k,2]*b[:,None];fn=nz(np.cross(t[k,1]-t[k,0],t[k,2]-t[k,0]));T=cKDTree(Q);m=np.flatnonzero(part==p)
        for d in ds:e,i=T.query(V[m]+N[m]*d,distance_upper_bound=.0085);ok=np.isfinite(e);g=np.zeros(len(m),bool);g[ok]=np.einsum('ij,ij->i',fn[i[ok]],N[m][ok])>.25;out[m]|=g
    return out
_fewer=bind.fewer;KEEP={}
bind.fewer=lambda V,N,uv,I,want,hold=None:_fewer(V,N,uv,I if 'far' not in KEEP else KEEP.pop('far'),want,hold)
def islands(I,n,V):   # corners that hang together, joined where they lie in the same spot
    import scipy.sparse as sp;from scipy.sparse.csgraph import connected_components as cc
    _,w=np.unique(np.round(V,5),axis=0,return_inverse=True);w=w.ravel();q=w[I];k,l=cc(sp.coo_matrix((np.ones(len(q)*2),(np.r_[q[:,0],q[:,1]],np.r_[q[:,1],q[:,2]])),(w.max()+1,)*2),False);return l[w]
UP=[('root',None),('hips','root'),('spine','hips'),('chest','spine'),('head','chest')]+[(a+'.'+s,b if b=='chest' else b+'.'+s) for s in 'LR' for a,b in(('arm','chest'),('fore','arm'),('hand','fore'))];LEGS=[(a+'.'+s,b if b=='hips' else b+'.'+s) for s in 'LR' for a,b in(('leg','hips'),('shin','leg'),('foot','shin'))]
SHORT=dict(pusher='pusher-legs',blades='blades-arms',cook='cook-arms',guard='guard-legs',taker='taker-limbs')
def person(B,n,held={},legs=True,tail=None,far=1400,beard=1.2,away=(),chin=.0,pic={},robes=(),capes=(),only={},deep=6,shy=2,hip=.255,waist=.20,rib=.185,stiff=False,nudge=None):
    only={**only,'whisk':'head'}
    V,N,uv,I,part=cut(n);V=V.astype(float);P=names(n)
    if nudge:V=V+nudge(V,lambda k:part==P.index(k),N)
    j=J[n];up=list(UP)+(LEGS if legs else []);at={k:A(j['neck' if k=='head' else k],float) for k,_ in up};nm=[k for k,_ in up];pa={k:b for k,b in up}
    if tail is not None:
        for i,p in enumerate(tail):k=f'tail{i}';nm.append(k);at[k]=A(p,float);pa[k]='hips' if i==0 else f'tail{i-1}'
    for q_ in 'LR':k='cuff.'+q_;nm.append(k);at[k]=at['fore.'+q_]*.65+at['hand.'+q_]*.35;pa[k]='root'
    for k,(par,where,_) in held.items():nm.append(k);at[k]=A(where,float);pa[k]=par
    ix={k:i for i,k in enumerate(nm)};bones=[[k,ix[pa[k]] if pa[k] else -1,[round(float(x),4) for x in at[k]]] for k in nm];W=np.zeros((len(V),len(nm)));is_=lambda *a:np.isin(part,[P.index(x) for x in a if x in P]);y,x,z=V[:,1],np.abs(V[:,0]),V[:,2];ny=at['head'][1];hy=at['hips'][1]
    sub=lambda ks:[[k,-1 if pa[k] not in ks else ks.index(pa[k]),at[k]] for k in ks]
    ends={'head':A(j['head'])+A([0,.16,.0]),**{'hand.'+s:at['hand.'+s]+(at['hand.'+s]-at['fore.'+s])*.45 for s in 'LR'},**({'foot.'+s:A(j['toes.'+s]) for s in 'LR'} if legs else {}),'root':A([0,0,0])}
    def hang(m,ks,soft):
        if m.any():w=from_joints(V[m],sub(ks),{k:e for k,e in ends.items() if k in ks},soft);W[m]=0;W[np.ix_(np.flatnonzero(m),[ix[k] for k in ks])]=w
    body=['hips','spine','chest','head'];arm=lambda s:['arm.'+s,'fore.'+s,'hand.'+s];leg=lambda s:['leg.'+s,'shin.'+s,'foot.'+s]
    hang(np.ones(len(V),bool),body+arm('L')+arm('R')+(leg('L')+leg('R') if legs else []),.05)
    cloth=is_(*robes,*capes)
    for s,g in(('L',1),('R',-1)):   # sleeves hang on the arm, trunk cloth does not
        out=ss(.0,.05,V[:,0]*g-np.interp(y,[hy-.05,hy+.05,at['arm.'+s][1]-.12,at['arm.'+s][1]],[hip,waist,rib,abs(at['arm.'+s][0])-.03]))*(y>hy-.22)*(is_(*robes) if stiff else cloth);m=out>.01
        if m.any():
            w0=from_joints(V[m],sub(body),{'head':ends['head']},.06);w1=from_joints(V[m],sub(arm(s)),{k:e for k,e in ends.items() if k in arm(s)},.07);o=out[m][:,None];W[m]=0;q=np.flatnonzero(m);W[np.ix_(q,[ix[k] for k in body])]=w0*(1-o);P_=np.array([at['arm.'+s],at['fore.'+s],at['hand.'+s],ends['hand.'+s]]);T_=np.concatenate([P_[i]+(P_[i+1]-P_[i])*np.linspace(0,1,24)[:,None] for i in range(3)]);d,i=cKDTree(T_).query(V[m]);hang_=(ss(.075,.17,T_[i,1]-V[m][:,1])*ss(.05,.10,d)*is_(*robes)[m])[:,None]
            W[np.ix_(q,[ix[k] for k in arm(s)])]+=w1*o*(1-hang_);W[q,ix['cuff.'+s]]+=(o*hang_)[:,0]
    inner=cloth&(x<.17)
    if inner.any():
        m=inner&(y>hy);hang(m,body,.07)
    # below the hips a long robe stays where it touches the ground and goes with the hips above
    low=is_(*robes)&(y<hy)&(W[:,[ix[k] for s in 'LR' for k in arm(s)]].sum(1)<.3)
    if low.any():
        hem=V[is_(*robes)][:,1].min();k=ss(max(hem-.5 if legs else hem,0),hy-.02,y[low]);W[low]=0
        if legs:
            w=from_joints(V[low],sub(['hips']+leg('L')+leg('R')),{k_:e for k_,e in ends.items() if k_[:4]=='foot'},.11);W[np.ix_(np.flatnonzero(low),[ix[k_] for k_ in ['hips']+leg('L')+leg('R')])]=w*(1-k*.6)[:,None];W[low,ix['hips']]+=k*.6
        else:W[low,ix['hips']]=k;W[low,ix['root']]=1-k
    if capes:   # what falls below the waist from a cloak hangs still at its hem
        m=is_(*capes)&(y<at['chest'][1]);k=ss(0,at['chest'][1],y[m]) if V[is_(*capes)][:,1].min()<.3 else 1.
        if np.ndim(k):W[m]*=k[:,None];W[m,ix['root']]+=1-k
    lean=(y-ny)+beard*np.clip(z-.05-chin,-.03,.3);h=ss(-.03,.05,lean)*(x<.24)*(~is_(*robes))   # head, beard and hood go with the head
    if away:h=h*~is_(*away)
    W*=(1-h)[:,None];W[:,ix['head']]+=h
    if tail is not None:
        src=np.asarray(tail,float);T=np.stack([np.interp(np.linspace(0,1,200),np.linspace(0,1,len(src)),src[:,q]) for q in range(3)],1);d,_=cKDTree(T).query(V);m=is_(SHORT[n])&(d<.075)&(V[:,2]<at['foot.L'][2]-.10+.0)&(y<hy);
        if m.any():w,_=chain(V[m],T,np.linspace(0,1,len(src)));W[m]=0;W[np.ix_(np.flatnonzero(m),[ix[f'tail{i}'] for i in range(len(src))])]=w
    for s_ in 'LR':   # a hand is one piece
        a,b=at['hand.'+s_],ends['hand.'+s_]+(ends['hand.'+s_]-at['hand.'+s_])*.35;d=b-a;t=np.clip((V-a)@d/(d@d),0,1);h=(ss(.16,.13,np.linalg.norm(V-a-t[:,None]*d,axis=1))*ss(-.02,.02,(V-a)@d/np.linalg.norm(d))*~cloth)[:,None];W*=1-h;W[:,ix['hand.'+s_]]+=h[:,0]
    if stiff:   # a cloak held open by the arms comes down with them
        for s_,e_ in(('L',1),('R',-1)):w=(is_(*capes)*ss(.22,.38,e_*V[:,0])*ss(.30,.95,y)*ss(1.40,1.28,y)*.95)[:,None];W*=1-w;W[:,ix['cuff.'+s_]]+=w[:,0]
    isl=islands(I,len(V),V)
    for k,b in only.items():m=is_(k);W[m]=0;W[m,ix[b]]=1
    far_=V.copy();ho=np.zeros(len(V))
    for i,(k,(par,where,rule)) in enumerate(held.items()):   # rule(V, is_) picks what is held; whole islands unless told otherwise
        m=rule(V,is_)
        if k[0]!='_':
            c=np.bincount(isl,m.astype(float))/np.maximum(np.bincount(isl),1);m=c[isl]>.5
        W[m]=0;W[m,ix[k]]=1;far_[m]+=[6.+3*i,0,0];ho[m]=1.;print('   ',k,int(m.sum()),'corners')
    tr=torn(V,W,I,ix,at);print('    torn',int(tr.sum()));I=I[~tr];o,w=limit(W);f=A(j['head'])+A([0,.05,.08]);ho=np.maximum(ho,.7*(1-ss(.09,.16,np.linalg.norm(V-f,axis=1))));ho=np.maximum(ho,.5*np.max([1-ss(.07,.12,np.linalg.norm(V-grown(n,s_),axis=1)) for s_ in 'LR'],axis=0));crown=V[(ho<.99)&(np.linalg.norm(V[:,[0,2]]-A(j['head'])[[0,2]],axis=1)<.2),1].max();ho=np.where(ho<.99,np.maximum(ho,.95*ss(crown-.10,crown-.03,V[:,1])),ho);ao=shade(far_,N,I);bare=(W[:,[ix[k] for s_ in 'LR' for k in arm(s_)]].sum(1)>.5)&~cloth&np.all([np.linalg.norm(V-at['arm.'+s_],axis=1)>.13 for s_ in 'LR'],axis=0);k=(ao[I].max(1)>.045)|(ho[I].max(1)>.99)|bare[I].all(1);print('    under cloth, left out',int((~k).sum()),'of',len(I));I=I[k];cv=cover(far_,N,I,part)&(ho<.99)&~bare;I=I[~cv[I].all(1)|(ao[I].max(1)>.5)];cf=cover(far_,N,I,part,(.007,.014,.022,.032,.044,.056)[:deep])&(ho<.99)&~bare&(V[:,1]<crown-.24);KEEP['far']=I[cf[I].sum(1)<shy];print('    lying close under something: left',len(I),'far',len(KEEP['far']));hid=ss(.22,.10,ao);ho=np.where(hid>0,0,ho);B.figure(n,V,N,uv,I,o,w,ao,bones,B.picture(n,f'{S}/{n}-paint.npz',**{**dict(col=896,shape=448,q=76,qs=78),**pic}),far=far,hold=ho)
def torn(V,W,I,ix,at,far=.22):   # faces that tie a sleeve to the skirt it happened to touch: they would be drawn out as soon as the arm moves
    out=np.zeros(len(I),bool)
    for s_ in 'LR':
        a=W[:,[ix[k+'.'+s_] for k in('arm','fore','hand')]].sum(1)[:,None];p=at['arm.'+s_]
        for ax in(0,2):
            for an in(-.95,.95):
                R=np.eye(3);i,j=[(1,2),(2,0),(0,1)][ax];R[i,i]=R[j,j]=np.cos(an);R[i,j]=-np.sin(an);R[j,i]=np.sin(an);Q=V+a*((V-p)@R.T+p-V);t,q=V[I],Q[I]
                for k in range(3):out|=np.linalg.norm(q[:,k]-q[:,k-1],axis=1)-np.linalg.norm(t[:,k]-t[:,k-1],axis=1)>far
    return out
def grown(n,s,k=.33):j=J[n];h,f=A(j['hand.'+s]),A(j['fore.'+s]);return h+(h-f)*k
TAIL=dict(guard=[(0,.94,-.12),(.02,.74,-.30),(.10,.44,-.50),(.26,.17,-.60),(.50,.05,-.50),(.68,.034,-.24),(.66,.030,.02),(.55,.026,.16)],taker=[(0,.783,-.10),(-.02,.583,-.26),(-.10,.34,-.44),(-.26,.12,-.50),(-.44,.036,-.36),(-.52,.026,-.12),(-.44,.024,.10),(-.30,.050,.17),(-.24,.11,.14)])
DO=dict(
 seller=lambda B:person(B,'seller',{'hold':('hand.L',grown('seller','L'),lambda V,q:q('seller-cage'))},legs=False,robes=('seller-robe',),capes=('seller-cape',),only={'seller-bits':'hips'}),
 blades=lambda B:person(B,'blades',{'hold':('hand.R',grown('blades','R'),lambda V,q:q('blades-sword'))},robes=('blades-robe','blades-apron'),hip=.36,waist=.30,rib=.235),
 cook=lambda B:person(B,'cook',{'ladle':('hand.R',grown('cook','R'),lambda V,q:q('cook-gear')&(V[:,0]<-.30)&(V[:,1]>1.2)),'bowl':('hand.L',grown('cook','L'),lambda V,q:q('cook-gear')&(V[:,0]>.24)&(V[:,1]>1.2)&(V[:,2]>.2))},robes=('cook-robe',),only={'cook-gear':'hips'},hip=.45,waist=.50,rib=.28),
 oils=lambda B:person(B,'oils',{'vial':('hand.R',grown('oils','R'),lambda V,q:q('oils-jar')&(V[:,0]<-.1)),'jar':('hand.L',grown('oils','L'),lambda V,q:q('oils-jar')&(V[:,0]>-.1))},legs=False,robes=('oils-robe',),only={'oils-sash':'hips'},nudge=lambda V,q,N:np.outer(q('oils-head')*ss(1.42,1.385,V[:,1])*(V[:,2]<.02)*(np.abs(V[:,0])<.21),[0,0,.045])),
 masks=lambda B:person(B,'masks',{'hold':('hand.L',grown('masks','L'),lambda V,q:q('masks-gear')&(V[:,0]>.20)&(V[:,1]>1.24)&(V[:,2]>.2))},legs=False,robes=('masks-robe',),capes=('masks-cloak',),stiff=True,nudge=peak),
 pusher=lambda B:person(B,'pusher',{'pole':('root',(.25,1.22,.27),lambda V,q:q('pusher-pole')),'spy':('hand.R',(0,0,0),lambda V,q:q('spy'))},robes=('pusher-robe',),capes=('pusher-cape',),only={'pusher-belt':'hips'},nudge=lambda V,q,N:sum((A(J['pusher']['arm.'+k],float)-V)*(.45*q('pusher-skin')*ss(.19,.13,np.linalg.norm(V-A(J['pusher']['arm.'+k],float),axis=1)))[:,None] for k in 'LR')),
 guard=lambda B:person(B,'guard',{'pole':('hand.R',grown('guard','R'),lambda V,q:q('guard-pole')),'_axe':('pole',(-.44,1.72,.50),lambda V,q:q('guard-pole')&(V[:,1]>1.725)),'bow':('hand.R',(-.02,1.27,.2),lambda V,q:q('bow')),'lamp':('pole',(-.44,1.80,.50),lambda V,q:q('lamp'))},robes=('guard-robe','guard-mail'),tail=TAIL['guard'],far=2300,deep=4,shy=3,beard=1.0,away=('guard-arms','guard-pole','bow','lamp')),
 taker=lambda B:person(B,'taker',{'coin':('hand.R',grown('taker','R'),lambda V,q:q('taker-gear')&(V[:,0]<-.2)&(V[:,1]>1.2)),'book':('hand.L',grown('taker','L'),lambda V,q:q('taker-gear')&(V[:,0]>-.02)&(V[:,1]>1.0)&(V[:,2]>.2))},robes=('taker-robe',),tail=TAIL['taker'],far=1500,beard=1.0,away=('taker-limbs',),only={'taker-gear':'hips'}),
)
def thing(B):
    L=lines();V,N,uv,I,part=cut('thing');P=names('thing');ts=(0,.16,.34,.52,.70,.86);nm=[['root',-1,[0,0,0]],['head',0,[0,-.1,-.1]]];W=np.zeros((len(V),2+8*len(ts)));W[part==0,1]=1;who=[('a0',1),('a1',1),('a2',1),('a3',2),('a4',2),('a5',2),('a6',2),('grab',3)];best=np.full(len(V),9.)
    for i,(k,p) in enumerate(who):
        q=joints_at(L[k],ts);o=2+i*len(ts)
        for t,c in enumerate(q):nm.append([f'{k}.{t}',0 if t==0 else o+t-1,[round(float(x),4) for x in c]])
        w,d=chain(V,L[k],ts);m=(part==p)&(d<best);best[m]=d[m];W[m]=0;W[m,o:o+len(ts)]=w[m]
    m=(part==3)&(np.linalg.norm(V-A([.98,1.02,.78]),axis=1)<.36);g=2+7*len(ts);W[m]=0;W[m,g+3]=1   # what it has hold of
    o,w=limit(W);B.figure('thing',V,N,uv,I,o,w,shade(V,N,I,ground=None),nm,B.picture('thing',f'{S}/thing-paint.npz',col=768,shape=384,q=78,qs=80),far=2600)
def beasts(B):   # eel and bird are one drawing (one of the two is put away), the moth is another: all three share a picture
    L=lines();V,N,uv,I,part=cut('beasts');ts=(0,.18,.36,.52,.66,.78,.87,.94);pic=B.picture('beasts',f'{S}/beasts-paint.npz',col=768,shape=384,q=76,qs=80);fp=part[I[:,0]]
    def piece(ks):m=np.isin(fp,ks);f=I[m];u=np.unique(f);r=np.full(len(V),-1);r[u]=np.arange(len(u));return u,r[f]
    u,f=piece([0,1]);v,p=V[u],part[u];q=joints_at(L['eel'],ts);nm=[['root',-1,[0,0,0]],['eel',0,[0,.05,0]]]+[[f'eel.{i}',1+i,[round(float(x),4) for x in c]] for i,c in enumerate(q)];b0=len(nm);nm+=[['bird',0,[0,.52,0]],['neck',b0,[0,.78,.02]],['tail',b0,[0,.50,-.06]]];W=np.zeros((len(v),len(nm)));w,_=chain(v,L['eel'],ts);m=p==0;W[np.ix_(np.flatnonzero(m),range(2,2+len(ts)))]=w[m]
    m=p==1;y=v[:,1];h=ss(.74,.84,y);t=ss(.0,.14,-(v[:,2]+.03)+(.50-y)*.5)*(y<.56);W[m,b0]=((1-h)*(1-t))[m];W[m,b0+1]=h[m];W[m,b0+2]=(t*(1-h))[m];s=v.copy();s[m,0]+=4;o,w=limit(W);B.figure('caged',v,N[u],uv[u],f,o,w,shade(s,N[u],f,ground=None),nm,pic,far=1700)
    u,f=piece([2]);v=V[u];x=v[:,0];w=np.c_[1-ss(.035,.075,np.abs(x)),ss(.035,.075,x),ss(.035,.075,-x)];B.figure('moth',v,N[u],uv[u],f,np.tile([0,1,2],(len(v),1)),w,np.ones(len(v)),[['root',-1,[0,0,0]],['wing.L',0,[.03,.01,.03]],['wing.R',0,[-.03,.01,.03]]],pic)
if __name__=='__main__':
    import sys;B=Book();want=sys.argv[2:] or [*DO,'thing','beasts']
    for n in want:
        if not os.path.exists(f'{S}/{n}-paint.npz'):print('missing',n);continue
        {**DO,'thing':thing,'beasts':beasts}[n](B)
    B.save(sys.argv[1])
