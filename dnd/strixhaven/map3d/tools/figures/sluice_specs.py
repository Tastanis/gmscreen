# the crew of the pit at the Sanguine Sluice (hauler, digger, corpse and their six tools): their sculpts are in D:/strixhaven-figure-masters/sculpt/sluice.   Set SMALL=D:/strixhaven-figure-masters/small-sluice
import os,subprocess,sys,numpy as np
A=np.array;C=os.environ.setdefault('CLAY_OUT','D:/strixhaven-figure-masters/clay');S=os.environ['SMALL'];HERE=os.path.dirname(os.path.abspath(__file__));os.makedirs(S,exist_ok=True);os.environ['KEEP']='1'
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1));TOOLS=('pole','rake','broom','shovel','lantern','halberd');STEP=.6
newer=lambda o,*F:os.path.exists(o) and all(os.path.getmtime(o)>=os.path.getmtime(f) for f in F)
def one(name,files,at=(0,0,0)):   # sculpts made one file, moved to where they stand
    o=f'{C}/{name}.npz';F=[f'{C}/{f}.npz' for f in files]
    if not newer(o,*F):z=[np.load(f,allow_pickle=True) for f in F];n=np.cumsum([0]+[len(q['V']) for q in z]);d={k:np.concatenate([q[k] for q in z]) for k in z[0].files if k not in('I','bone_names') and all(k in q.files and len(q[k])==len(q['V']) for q in z)};d['V']=(d['V']+A(at)).astype('f');np.savez(o,I=np.vstack([q['I']+k for q,k in zip(z,n)]),**({'bone_names':z[0]['bone_names']} if 'bone_names' in z[0].files else {}),**d)
    return name
def closed(f,h):   # the hull is made here and once: the painter asks for the same one twice (to tell what lies under the clothes)
    o=f'{S}/{f}-hull.npz'
    if not newer(o,f'{C}/{f}.npz'):print('   '+subprocess.run(['python',HERE+'/hull.py',f'{C}/{f}.npz',o,str(h)],capture_output=True,text=True,check=True).stdout.strip(),flush=True)
    return f
def care(n,face=2.4,hand=1.6,r=.135,at=(0,.085,.06),fine=.45,finger=.35,low=1.,feet=0.):   # face and hands get more of the picture and stay finer
    def go(parts):
        z=np.load(f'{C}/slu-{n}-bones.npz',allow_pickle=True);j={str(a):p for a,p in zip(z['order'],z['at'])};f=j['head']+A(at)
        for p in parts:
            y=dict(np.load(p['hull']));V=y['V'];k=1-ss(r*.75,r*1.35,np.linalg.norm((V-f)*[1,.85,1],axis=1));h=np.zeros(len(V))
            for s in('.L','.R'):h=np.maximum(h,1-ss(.085,.145,np.linalg.norm(V-j['hand'+s]-(j['hand'+s]-j['fore'+s])/3.2,axis=1)))
            y['room']=((1+(face-1)*k+(hand-1)*h*(1-k))*(1 if low==1 else low+(1-low)*ss(j['shin.L'][1]-.05,j['hips'][1],V[:,1]))).astype('f');g=ss(j['foot.L'][1]+.10,j['foot.L'][1]+.02,V[:,1]);y['keep']=np.maximum(np.maximum(fine*k,finger*h),feet*g).astype('f');np.savez(p['hull'],**y)
    return go
def ready(f):   # the moss is made light by its own script (blades in sculpt/sluice/common.py): nothing to close or to cut
    import shutil;o=f'{S}/slu-s-{f}-hull.npz';a=f'{C}/slu-{f}-light.npz'
    if not newer(o,a):shutil.copy(a,o)
    return 'slu-s-'+f
def person(n,faces,more=(),h=.0060,**k):
    f=closed(one(f'slu-b-{n}',[f'slu-s-{n}',f'slu-s-{n}-eyes'] if os.path.exists(f'{C}/slu-s-{n}-eyes.npz') else [f'slu-s-{n}']),h);return dict(parts=[dict(f=f,faces=faces,h=h,seen=f,**({'deep':k.pop('deep')} if 'deep' in k else {}))]+[dict(f=ready(f'{n}-{a}'),faces=c,h=q,room=r,push=.012,k=12) for a,c,q,r in more],**{'tex':1024,'push':.016,'k':48,'cells':560,'after':care(n),**k})
def tools():return dict(parts=[dict(f=closed(one('slu-t-'+n,['slu-p-'+n],(i*STEP,0,0)),h),faces=c,h=h,room=r) for i,(n,c,h,r) in enumerate(zip(TOOLS,(330,760,760,620,1150,820),(.0040,.0040,.0042,.0036,.0026,.0034),(.8,.9,.9,1.2,1.7,1.2)))],tex=1024,push=.010,k=12,cells=640)
MAKE=dict(hauler=lambda:person('hauler',5000,(('moss',4000,.0040,.5),),h=.0064,cone=95,cells=860,deep=.002,after=care('hauler',2.2,1.5,.14,(0,.085,.06),.16,.10,feet=.08)),digger=lambda:person('digger',6000,cone=95,after=care('digger',2.1,1.5,.13,(0,.085,.08),.16,.14,feet=.10)),corpse=lambda:person('corpse',4200,h=.0058,cone=100,after=care('corpse',2.2,1.4,.13,(0,.085,.05),.16,.10,feet=.10)),props=tools)
FIG={n:MAKE[n]() for n in sys.argv[2:] if n in MAKE}
