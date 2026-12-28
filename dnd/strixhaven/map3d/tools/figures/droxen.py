# SMALL=D:/strixhaven-figure-masters/small-droxen python droxen.py <out.bin> : Lord Droxen, cut and painted (fig.py droxen_specs.py droxen), is hung on his bones and packed for the page (droxen.js)
# He is kept as he sits, in metres: x his left, y up from the step under his boots, z forward. The throne's own numbers in dead-city.js are ten to the metre, the step at 37.8
import sys;os_=__import__('os');os_.environ.setdefault('SMALL','D:/strixhaven-figure-masters/small-droxen')
from loft_deep import *
import loft_deep
from droxen_specs import PARTS
PN=[p[0] for p in PARTS];KNOTS=12
def spread(s,n=KNOTS):   # how a point of the ribbon hangs on four of its n knots in a row, so that a wave runs along it without a corner
    x=np.clip(s,0,1)*(n-3);i=np.minimum(x.astype(int),n-4);t=x-i;W=np.zeros((len(s),n))
    for k,b in enumerate(((1-t)**3/6,(3*t**3-6*t**2+4)/6,(-3*t**3+3*t**2+3*t+1)/6,t**3/6)):W[np.arange(len(s)),i+k]+=b
    return W
def salt(V,N,uv,I,part,pic,bars,at):   # crystals that stand on the crust the sculpt was painted with: small needles with real points, each side flat
    rng=np.random.default_rng(11);T=pic['col'].shape[0];L=[]
    for name,sizes,gap in(('r-pauldrons',(.0130,.0270),(34,.0155,48,.0095)),('k-cloak',(.0170,.0400),(52,.056,110,.030))):
        F=I[(part[I[:,0]]==PN.index(name))];t=V[F];n=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]);ar=np.linalg.norm(n,axis=1);k=rng.choice(len(F),90000,p=ar/ar.sum());a,b=rng.random((2,len(k)));s=a+b>1;a,b=np.where(s,1-a,a),np.where(s,1-b,b);w=np.stack([1-a-b,a,b],1)[...,None];P=(V[F[k]]*w).sum(1);u=(uv[F[k]]*w).sum(1);fn=nz(n[k]);c=pic['col'][((1-u[:,1])*T).astype(int).clip(0,T-1),(u[:,0]*T).astype(int).clip(0,T-1)];m=pic['rm'][((1-u[:,1])*T).astype(int).clip(0,T-1),(u[:,0]*T).astype(int).clip(0,T-1),1]
        ok=(c.min(1)>.27)&(m<.3)&((fn[:,1]>-.1) if name=='k-cloak' else (P[:,0]<0)&(fn[:,1]>.05));P,fn=P[ok],fn[ok];put=np.zeros((0,3));print('   salt on',name,'ground',len(P))
        for big,(many,room) in((1,gap[:2]),(0,gap[2:])):   # the large ones first, well apart, then small ones between
            got=0
            for i in range(len(P)):
                if got>=many:break
                if len(put) and (np.linalg.norm(put-P[i],axis=1)<room).any():continue
                put=np.r_[put,P[i:i+1]];got+=1;l=(sizes[1]*rng.uniform(.75,1.35) if big else sizes[0]*rng.uniform(.7,1.3));d=nz(fn[i]+A([0,.35,0])+rng.normal(size=3)*(.42 if big else .6));L.append((P[i],d,l,l*rng.uniform(.17,.25),big))
    v,k_,t_,f,g=[],[],[],[],[];o=0
    for p,d,l,w,big in L:
        x=nz(np.cross(d,rng.normal(size=3)));y=np.cross(d,x);q=[x,y,-x,-y];b0=[p-d*l*.22+e*w for e in q];b1=[p+d*l*rng.uniform(.45,.62)+e*w*1.06 for e in q];tip=p+d*l+x*w*rng.uniform(-.4,.4);h=at[rng.integers(len(at))];U=lambda z:[h[0]+(h[1]-h[0])*z,h[2]]
        for j in range(4):
            e=(j+1)%4
            if big:
                c=[b0[j],b0[e],b1[e],b1[j],b1[j],b1[e],tip];v+=c;m=nz(q[j]+q[e]);m2=nz(np.cross(b1[e]-b1[j],tip-b1[j]));m2=m2*np.sign(m2@m);k_+=[m]*4+[m2]*3;t_+=[U(0),U(0),U(.6),U(.6),U(.6),U(.6),U(1)];f+=[[o,o+1,o+2],[o,o+2,o+3],[o+4,o+5,o+6]];g.append([o,o+1,o+6]);o+=7
            else:c=[b0[j],b0[e],tip];v+=c;m=nz(q[j]+q[e]+d*.25);k_+=[m]*3;t_+=[U(.1),U(.1),U(1)];f.append([o,o+1,o+2]);o+=3
    v,k_,t_,f,g=A(v),A(k_),A(t_),A(f),A(g);flip=lambda f:np.where((np.einsum('ij,ij->i',np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]),k_[f[:,0]])<0)[:,None],f[:,::-1],f);print('   crystals',len(L),'faces',len(f));return v,k_,t_,flip(f),flip(g)
def droxen(B,far=5000):
    V,N,uv,I,part=cut('droxen');j=json.load(open(C+'/droxen-joints.json'));J={k:A(v) for k,v in j['J'].items()};is_=lambda *a:np.isin(part,[PN.index(x) for x in a]);x,y,z=V.T
    F_=json.load(open(C+'/droxen-fingers.json'));bones=[['root',-1,[0,0,0]]];ix={'root':0}
    def add(n,p,at):ix[n]=len(bones);bones.append([n,ix[p],r4(at)])
    add('belly','root',J['spine']);add('chest','belly',J['chest']);add('neck','chest',J['neck']);add('head','neck',J['neck']*.35+J['head']*.65)
    for s in 'LR':
        for n,p in(('arm','chest'),('fore','arm.'+s),('hand','fore.'+s)):add(n+'.'+s,p if p=='chest' else p,J[n+'.'+s])
    for i in range(4):add(f'f{i+1}.R','hand.R',F_['R'][i][0])
    add('f1.L','hand.L',F_['L'][0][0]);R_=A(j['ribbon'],float);l=np.r_[0,np.cumsum(np.linalg.norm(np.diff(R_,axis=0),axis=1))];l/=l[-1]
    for k in range(KNOTS):q=np.clip((k-1)/(KNOTS-3),0,1);add(f'r{k}','root',[np.interp(q,l,R_[:,c]) for c in range(3)])
    W=np.zeros((len(V),len(bones)));P=lambda n:A(bones[ix[n]][2],float)
    a,b=ss(.74,.90,y),ss(.90,1.12,y);W[:,0]=1-a;W[:,ix['belly']]=a*(1-b);W[:,ix['chest']]=a*b      # the trunk, and all that is worn on it: the lap and the seat lie still, the breath is in the chest
    def give(m,n,k):W[m]*=(1-k)[:,None];W[m,ix[n]]+=k
    m=is_('h-face');W[m]=0;k=np.maximum(ss(1.255,1.335,y),ss(-.350,-.318,z)*ss(1.24,1.27,y))[m];W[m,ix['head']]=k;W[m,ix['neck']]=(1-k)*.5;W[m,ix['chest']]=(1-k)*.5
    m=is_('h-crown');W[m]=0;W[m,ix['head']]=1
    m=is_('h-hair');W[m]=0;k=ss(1.12,1.36,y)[m];k=.30+.70*k;W[m,ix['head']]=k;W[m,ix['chest']]=1-k
    m=is_('c-bodice');give(m,'neck',(ss(1.24,1.30,y)*.5*(np.abs(x)<.12))[m])
    for q in('r-collar','r-pauldrons'):m=is_(q);W[m]=0;W[m,ix['chest']]=1
    for s,g in(('L',1),('R',-1)):
        ks=['chest']+[n+'.'+s for n in('arm','fore','hand')];sub=[[n,-1 if i==0 else i-1,P(n) if i else P('arm.'+s)+A([-g*.12,.0,0])] for i,n in enumerate(ks)];m=is_('c-sleeves')&(x*g>0);w=from_joints(V[m],sub,{'hand.'+s:P('hand.'+s)*1.3-P('fore.'+s)*.3},.045);W[m]=0;W[np.ix_(np.flatnonzero(m),[ix[n] for n in ks])]=w
        m=is_('c-hands')&(x*g>0);W[m]=0;W[m,ix['hand.'+s]]=1
        for i in(range(4) if s=='R' else [0]):   # each finger from its knuckle on
            L=A(F_[s][i],float);D=np.min([np.linalg.norm(V-(L[c]+np.clip((V-L[c])@(L[c+1]-L[c])/((L[c+1]-L[c])@(L[c+1]-L[c])),0,1)[:,None]*(L[c+1]-L[c])),axis=1) for c in range(len(L)-1)],0);O=[np.min([np.linalg.norm(V-(M[c]+np.clip((V-M[c])@(M[c+1]-M[c])/((M[c+1]-M[c])@(M[c+1]-M[c])),0,1)[:,None]*(M[c+1]-M[c])),axis=1) for c in range(len(M)-1)],0) for q,M in enumerate(A(f,float) for f in F_[s]) if q!=i]
            d=nz(L[1]-L[0]);k=ss(-.004,.018,(V-L[0])@d)*(D<np.min(O,0))*ss(.022,.016,D)*m;give(m,f'f{i+1}.{s}',k[m])
    m=is_('c-legs','r-staff');W[m]=0;W[m,0]=1
    m=is_('r-ribbon');_,i=cKDTree(R_).query(V[m]);W[m]=0;W[np.ix_(np.flatnonzero(m),[ix[f'r{k}'] for k in range(KNOTS)])]=spread(l[i])
    hold=is_('h-face')*.9+is_('c-hands')*.35+is_('h-crown','r-staff')*.25+is_('r-ribbon')*.6;bars=[((.36,.42,.52),(.93,.96,1.)),((.44,.48,.56),(.84,.89,.95)),((.50,.42,.47),(.95,.92,.94))];pic,at=strips('droxen',bars);q=pic['nor'].astype('f');r=np.hypot(q[...,0],q[...,1]);T=q.shape[0];soft=np.zeros((T,T),np.uint8);import cv2;[cv2.fillConvexPoly(soft,np.round(np.c_[uv[t][:,0]*T,(1-uv[t][:,1])*T]).astype(np.int32),1) for t in I[np.isin(part[I[:,0]],[PN.index('k-cloak'),PN.index('k-lining')])]];k=np.minimum(1,np.where(soft>0,.38,.70)/np.maximum(r,1e-6));q[...,0]*=k;q[...,1]*=k;q[...,2]=np.sqrt(np.clip(1-q[...,0]**2-q[...,1]**2,0,1));pic['nor']=q
    # (above: a cloth's slopes are held back more, for a steep one catches a green glint like a slit)
    v,n,u,f,g=salt(V,N,uv,I,part,pic,bars,at);w=np.zeros((len(v),len(bones)));up=v[:,1]>.9;w[up,ix['chest']]=1;w[~up,0]=1;ao=np.r_[shade(V,N,I,ground=-.285),np.full(len(v),.92)];e=len(V);READY.append(np.r_[loft_deep._fewer(V,N,uv,I,far-len(g),hold),g+e]);V,N,uv,I,W=np.r_[V,v],np.r_[N,n],np.r_[uv,u],np.r_[I,f+e],np.r_[W,w];o,w4=limit(W)
    B.figure('droxen',V,N,uv,I,o,w4,ao,bones,B.picture('droxen',pic,col=2048,shape=1536,q=80,qs=76),far=far,eyes=j['eyes'],mouth=j['mouth'],chin=j['chin'],gem=j['gem'],staff=j['staff'],tips=[r4(f[-1]) for f in F_['R']],units=10,floor=37.8)
def cloth(limit=.30):   # after fig.py, before the rest: in a tight fold of the cloak a corner's direction was the mean of two sides that face away from each other, and the fold shone as if seen from behind. Every corner now goes only by the faces that lie its way
    import subprocess;S=os.environ['SMALL'];p=S+'/droxen-cut.npz';z=dict(np.load(p));V,I,part=z['V'].astype(float),z['I'],z['part'];fs=np.flatnonzero(np.isin(part[I[:,0]],[PN.index('k-cloak'),PN.index('k-lining')]));F=I[fs];t=V[F];fn=nz(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]))
    e=[nz(t[:,(j+1)%3]-t[:,j]) for j in range(3)];ang=np.stack([np.arccos(np.clip(-(e[j]*e[j-1]).sum(1),-1,1)) for j in range(3)],1);_,w=np.unique(np.c_[np.round(V[F.ravel()]*2e4).astype(int),part[F.ravel()]],axis=0,return_inverse=True);w=w.reshape(-1);at=[[] for _ in range(w.max()+1)]
    for i,q in enumerate(w):at[q].append(i)
    new=np.zeros((len(w),3));face=np.arange(len(w))//3;an=ang.ravel()
    for i,q in enumerate(w):c=np.array(at[q]);g=fn[face[c]];ok=g@fn[face[i]]>limit;new[i]=(g[ok]*an[c[ok]][:,None]).sum(0)
    new=nz(new);old=F.ravel();key,first,back=np.unique(np.c_[old,np.round(new*200).astype(int)],axis=0,return_index=True,return_inverse=True);n=len(V);z['I']=I.copy();z['I'][fs]=(n+back.reshape(-1)).reshape(-1,3)
    for k,v in(('V',z['V'][old[first]]),('N',new[first].astype(z['N'].dtype)),('uv',z['uv'][old[first]]),('part',part[old[first]])):z[k]=np.r_[z[k],v]
    used=np.unique(z['I']);to=np.full(len(z['V']),-1);to[used]=np.arange(len(used));z['I']=to[z['I']].astype(I.dtype)
    for k in('V','N','uv','part'):z[k]=z[k][used]
    np.savez(p,**z);f=z['I'][fs];print('  cloth: corners',n,'to',len(used),' least against its face %.2f'%(np.einsum('ijk,ik->ij',z['N'][f],fn).min()));subprocess.run([sys.executable,os.path.dirname(os.path.abspath(__file__))+'/paint.py',S+'/droxen-paint.json'],check=True,stdout=subprocess.DEVNULL)
if __name__=='__main__':
    if sys.argv[1]=='cloth':cloth()
    else:B=Book();droxen(B);B.save(sys.argv[1])
