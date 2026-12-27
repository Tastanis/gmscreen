# the labyrinth's sculpts at rest with the bones each corner hangs on: python labyrinth_hang.py runner|mage|...|minotaur|split    (reads what lab/ made; writes lab-<name>-hung.npz, minotaur-rest.npz and the pieces of the wanderer, the mimic and the wall)
import sys,os,runpy,pickle;import numpy as np
H='D:/strixhaven-figure-masters/sculpt';sys.path[:0]=[H,H+'/lab'];C=os.environ.setdefault('CLAY_OUT','D:/strixhaven-figure-masters/clay');what=sys.argv[1]
def hung(B):t=np.argsort(-B,1)[:,:4].astype(np.uint8);w=np.take_along_axis(B,t.astype(int),1);w=w/np.maximum(w.sum(1,keepdims=True),1e-9);return t,np.round(w*255).astype(np.uint8)
if what!='split':
    os.environ['POSE']='0';import clay;last={};join0,save0=clay.join,clay.save
    def made(s):init(s);last['b']=s
    def join(parts):o=join0(parts);last['parts']=list(parts);return o
    def save(name,parts,bones=None):
        q=join(parts) if isinstance(parts,(list,tuple)) else parts;P=last['parts'];b=last['b'];nm=list(b.n);out=[]
        own=next((list(p.clay.bones) for p in P if getattr(p,'clay',None) is not None),None)
        for i,p in enumerate(P):
            B=getattr(p,'B',None)
            if B is not None and len(B)==len(p.V) and B.shape[1]==len(nm):out.append(B);continue
            if B is not None and own and len(B)==len(p.V) and B.shape[1]==len(own):
                F=np.zeros((len(B),len(nm)),'f')
                for k,n in enumerate(own):F[:,nm.index(n) if n in nm else 0]+=B[:,k]
                out.append(F);continue
            d=[min(np.linalg.norm(p.V-b.p[n],axis=1)) for n in('hand.L','hand.R')];k=nm.index(('hand.L','hand.R')[int(np.argmin(d))]);F=np.zeros((len(p.V),len(nm)),'f');F[:,k]=1;out.append(F);print('piece',i,len(p.V),'held by',nm[k],np.round(min(d),3),flush=True)
        t,w=hung(np.vstack(out));p=P[0];low=float((p.rest[0]-p.V[0])[1]) if getattr(p,'rest',None) is not None else float(pickle.load(open(f'{C}/lab-p-{what}-flesh.pkl','rb'))[0]['V'][0][1]-p.V[0][1]);J=np.array([b.p[n] for n in nm],'f')-np.array([0,low,0],'f');more=dict(bone4=t,weight4=w,bone_names=np.array(nm),parent=np.array([b.par[n] or '' for n in nm]),joint=J);print(name,len(q.V),'low',round(low,4),flush=True)
        if what=='minotaur':np.savez(C+'/minotaur-rest.npz',V=q.V,I=q.I,N=q.N,**q.a,**more)
        else:np.savez(f'{C}/lab-{what}-hung.npz',V=q.V,**more)
        return q
    clay.join=join;clay.save=save;import body;init=body.Bones.__init__;body.Bones.__init__=made;sys.argv=[what] if what=='minotaur' else ['people.py',what,'join'];sys.path[0:0]=[H+'/lab'] if what!='minotaur' else [H];os.chdir(H+'/lab' if what!='minotaur' else H);runpy.run_path(H+('/minotaur.py' if what=='minotaur' else '/lab/people.py'),run_name='__main__')
else:
    def cut(z,a,b,name,rest=True):
        I=z['I'];q=I[(I[:,0]>=a)&(I[:,0]<b)]-a;np.savez(f'{C}/{name}.npz',V=z['rest'][a:b] if rest and 'rest' in z else z['V'][a:b],I=q,**{k:z[k][a:b] for k in('N','col','rough','metal','glow','bone4','weight4') if k in z});print(name,b-a,len(q),flush=True)
    size=lambda f:[len(d['V']) for d in pickle.load(open(f'{C}/{f}.pkl','rb'))];op=lambda f:{k:v for k,v in np.load(f'{C}/{f}.npz',allow_pickle=True).items()}
    for col in('teal','violet','red'):z=op('lab-wanderer-'+col);n=sum(size('lab-p-wanderer-flesh-'+col));cut(z,0,n,'lab-w-head-'+col);col=='teal' and cut(z,n,len(z['V']),'lab-w-robe')
    z=op('lab-mimic');k=0
    for s in('low','top','teeth','tongue','eyes'):n=sum(size('lab-p-mimic-'+s));cut(z,k,k+n,'lab-m-'+s);k+=n
    z=op('lab-stoneface');n=sum(size('lab-p-stone-head'))+sum(size('lab-p-stone-curls'));cut(z,0,n,'lab-s-face',False)
    h=size('lab-p-stone-hand');z=op('lab-stonehand');print('hand pieces',h[:6]);cut(z,0,h[0],'lab-s-hand',False)
