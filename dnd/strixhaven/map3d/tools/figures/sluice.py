# the crew of the pit at the Sanguine Sluice into one file:   python sluice.py <out.bin> [figure ...]     (worker, skeleton and townsman are the city's own, city.py)
from bind import *
import sys,city
S=os.environ.get('SMALL','D:/strixhaven-figure-masters/small-sluice');C=os.environ['CLAY_OUT'];TOOLS=('pole','rake','broom','shovel','lantern','halberd');STEP=.6;ss=city.ss
def held(V,j):   # the light model for a distance keeps its round head, its hands and its feet longest
    h=4*ss(j['neck'][1]-.01,j['neck'][1]+.05,V[:,1])*(np.abs(V[:,0])<.17);g=1.2*ss(j['foot.L'][1]+.10,j['foot.L'][1]+.02,V[:,1])
    for s in('.L','.R'):g=np.maximum(g,1.2*(1-ss(.10,.16,np.linalg.norm(V-j['hand'+s]*1.0-(j['hand'+s]-j['fore'+s])/3.2,axis=1))))
    return np.maximum(h,g)
def person(B,n,far,col,shape,q=76,qs=78,jaw=None,cloth=None,**k):
    z=np.load(f'{S}/{n}-cut.npz');j=np.load(f'{C}/slu-{n}-bones.npz',allow_pickle=True);bones,_=ordered_bones([str(x) for x in j['order']],[str(x) for x in j['parent']],j['at']);V=z['V'].astype(float);ix={b[0]:i for i,b in enumerate(bones)};pt=z['part'];F=np.zeros((len(V),len(bones)+1))
    for p in np.unique(pt):
        W,nm=from_sculpt(V[pt==p],f'{C}/slu-b-{n}.npz' if p==0 else f'{C}/slu-s-{n}-moss.npz')
        for a,x in enumerate(nm):F[pt==p,ix[x]]+=W[:,a]
    b=pt==0;f=V[:,1]>bones[ix['head']][2][1]-.02;g=F.copy();F[b]=city.soften(V[b],F[b],r=k.pop('soft',.035));F[f&b]=g[f&b]*.6+F[f&b]*.4   # the clothes move with what is under them; the head stays itself
    if jaw:   # the chin drops: jaw=(middle of the head, its measure)
        h,s=A(jaw[0]),jaw[1];u=(V-h)/s;w=ss(-.050,-.068,u[:,1]+.45*(u[:,2]-.09).clip(-.2,0)*-1.)*ss(-.145,-.115,u[:,1])*ss(-.01,.035,u[:,2])*ss(.075,.055,np.abs(u[:,0]));w=w*F[:,ix['head']];F[:,ix['head']]-=w;F[:,len(bones)]=w;bones.append(['jaw',ix['head'],[float(x) for x in h+A([0,-.028,.004])*s]])
    F=F[:,:len(bones)];o,w=limit(F);B.figure(n,V,z['N'],z['uv'],z['I'],o,w,shade(V,z['N'],z['I']),bones,B.picture(n,f'{S}/{n}-paint.npz',col=col,shape=shape,q=q,qs=qs),far=far,hold=held(V,{b[0]:A(b[2]) for b in bones}),stand=json.load(open(f'{C}/slu-pose-{n}.json')))
def props(B):   # six tools side by side, each a bone of its own at the place where the right fist holds it
    z=np.load(f'{S}/props-cut.npz');V=z['V'].astype(float);n=len(V);B.figure('props',V,z['N'],z['uv'],z['I'],z['part'][:,None].astype(int),np.ones((n,1)),shade(V,z['N'],z['I'],ground=None,cells=220,reach=.10),[[m,-1,[i*STEP,0.,0.]] for i,m in enumerate(TOOLS)],B.picture('props',f'{S}/props-paint.npz',col=1024,shape=512,q=76,qs=78),far=1700)
FIGS=dict(worker=lambda B:city.person(B,'worker',1500),skeleton=lambda B:city.person(B,'skeleton',1900),townsman=lambda B:city.person(B,'townsman',1500),
 hauler=lambda B:person(B,'hauler',1700,1024,512),digger=lambda B:person(B,'digger',1600,1024,512),corpse=lambda B:person(B,'corpse',960,1024,512,jaw=((0,1.5852,.042),1.03)),props=props)
if __name__=='__main__':
    B=Book()
    for n in sys.argv[2:] or FIGS:FIGS[n](B)
    B.save(sys.argv[1])
