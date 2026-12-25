# Silverquill's land outside the wall: the flat, open, dry scrubland it always was. The ground keeps its shape but for one shallow dry wash with a faint side arm, and a little sand
# blown in from the desert to the south: low drifts, some of them behind the trees of the dark wood. The rest of the file says where the scrub is thick, where the earth is bare and cracked, and where nothing may stand
import os;MAP=os.path.dirname(os.path.abspath(__file__))+'/../../'
import json,numpy as np,gzip,struct
from scipy import ndimage as nd
from skimage.graph import MCP_Geometric
from PIL import Image
M=json.load(open('h.json'));NX,NZ,dx=M['NX'],M['NZ'],M['dx'];x0,z0=-M['W']/2,-M['D']/2;W=np.load('W.npy',mmap_mode='r');K=np.load('Kk.npy');N0=np.load('N.npy')
i0,j0=540,0;i1,j1=NX,660;w=np.s_[j0:j1,i0:i1];X,Z=np.meshgrid(x0+np.arange(i0,i1)*dx,z0+np.arange(j0,j1)*M['dz']);h=N0[w].copy();k=K[w];S=np.array(W[2][w]);DU=np.array(W[3][w])
# the city stands inside its wall (civic-plan.js `inset`): nothing moves there, nor within 26 of it
cx,cz=1230,-935;q=2**-.5;U=(X-cx+Z-cz)*q;V=(Z-cz-X+cx)*q;ward=np.minimum.reduce([510-np.abs(U),348-V,330+V,(676-np.abs(U)-np.abs(V))*q]);k=k|(ward>-26)
# small gaps between what stands on a plaza are plaza too
k=nd.binary_closing(np.pad(k,8),iterations=3)[8:-8,8:-8]|k;lb,_=nd.label(~k);k|=(np.bincount(lb.ravel())<420)[lb];D=nd.distance_transform_edt(~k)*dx
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def noise(seed,s,o=3,sx=1.):
    r=np.random.default_rng(seed);t=np.zeros(X.shape);a=1.;n=0
    for q in range(o):
        g=r.standard_normal((int(np.ptp(Z)/s)+5,int(np.ptp(X)/(s*sx))+5));t+=a*nd.map_coordinates(g,[(Z-Z.min())/s+1,(X-X.min())/(s*sx)+1],order=3,mode='nearest');n+=a*a;a*=.5;s/=2.1
    return t/np.sqrt(n)
at=lambda x,z:(int(round((z-Z.min())/M['dz'])),int(round((x-X.min())/dx)))
# ---- the wash: the way water would find after a storm, winding round what stands and keeping to the lower ground. It never comes near a road
low=nd.gaussian_filter(h,4);cost=1+2.6*ss(-.6,1.1,noise(41,120,2))+.35*np.clip(low-low[D>20].min(),0,20)+400*(D<26)+30*ss(60,26,D)
def way(a,b,cost,turn,swing):
    m=MCP_Geometric(cost);m.find_costs([at(*a)],[at(*b)]);P=np.array(m.traceback(at(*b)),float);P=np.stack([nd.gaussian_filter1d(P[:,i],9,mode='nearest') for i in (0,1)],1)
    # and it swings from side to side as it goes, no two bends alike
    T=np.gradient(P,axis=0);T/=np.linalg.norm(T,axis=1)[:,None]+1e-9;g=np.random.default_rng(turn);n=len(P);s=np.cumsum(np.interp(range(n),np.linspace(0,n,9),g.uniform(.6,1.5,9)))/27*2*np.pi;b=swing/dx*np.sin(s)*np.interp(range(n),np.linspace(0,n,8),g.uniform(.45,1.25,8))*ss(0,16,np.arange(n))*ss(n-1,n-14,np.arange(n));P=P+np.stack([T[:,1],-T[:,0]],1)*b[:,None];return P
def dist(P):
    m=np.ones(X.shape,bool);t=np.linspace(0,len(P)-1,len(P)*4);y=np.interp(t,range(len(P)),P[:,0]);x=np.interp(t,range(len(P)),P[:,1]);m[np.round(y).astype(int),np.round(x).astype(int)]=0
    d,(a,b)=nd.distance_transform_edt(m,return_indices=True);u=np.zeros(X.shape);u[np.round(y).astype(int),np.round(x).astype(int)]=t/(len(P)-1);return nd.gaussian_filter(d*dx,.8),u[a,b]
A=way((600,-262),(1010,400),cost,3,21);j=A[int(len(A)*.62)];B=way((1255,-95),(float(X[0,int(j[1])]),float(Z[int(j[0]),0])),cost,8,14);wash=np.zeros_like(h);wob=1+.28*noise(43,34,2)
for P,wide,deep in ((A,4.4,1.),(B,2.6,.55)):
    d,u=dist(P);r=wide*(.55+.6*u)*wob;end=ss(0,.12,u)*(ss(1.,.86,u) if P is A else 1);wash=np.maximum(wash,deep*end*(1-ss(r*.4,r+8,d)))
# ---- sand: in tongues from the desert's edge into the wood, thinner the further it comes
de=nd.distance_transform_edt(DU<.5)*dx;reach=125+85*noise(51,130,2);sand=np.clip(ss(1.,.05,de/np.maximum(reach,18)),0,1)*ss(.02,.3,S+DU);sand*=np.clip(.62+.5*noise(52,38,2)+.6*ss(60,0,de),0,1)
ang=.35;dr=np.clip(noise(53,26,2,2.6),0,2.2)*sand*.75
trees=[t for t in json.load(open('trees.json')) if t[4] in('inkdark','inkpale','bare')];n=0
for tx,ty,tz,ts,_ in trees:
    if not(X.min()<tx<X.max() and Z.min()<tz<Z.max()):continue
    j,i=at(tx,tz);j=min(j,h.shape[0]-1);i=min(i,h.shape[1]-1)
    if sand[j,i]<.35 or (int(tx)*7+int(tz)*13)%3:continue
    a,b=max(0,j-8),max(0,i-8);y=np.s_[a:j+9,b:i+9];n+=1;u=(X[y]-tx)*np.cos(-1.2)+(Z[y]-tz)*np.sin(-1.2);v=(Z[y]-tz)*np.cos(-1.2)-(X[y]-tx)*np.sin(-1.2);m=np.exp(-((u-7)/8.5)**2-(v/4.8)**2);dr[y]=np.maximum(dr[y],1.15*sand[j,i]*m);sand[y]=np.maximum(sand[y],.95*sand[j,i]**.5*m)
e=ss(5,26,D)*ss(.25,.6,S+DU);out=np.where(k,h,h+(dr-1.5*wash)*e*ss(.05,.5,S));wash*=e;sand*=ss(3,14,D)
# ---- how thick the scrub stands: 0 bare and cracked, .25 bare, 1 thick. Thicker by the wash, thinner in the sand
f=noise(61,170,3);g=noise(62,46,2);thick=np.clip(.40+.26*f+.18*g+.35*ss(34,10,np.minimum(dist(A)[0],dist(B)[0]+8))*(wash<.3),0,1)*(1-.72*sand)*(1-ss(.15,.5,wash))
pan=ss(1.0,1.35,noise(63,74,2)-.35*f)*(sand<.1)*(wash<.02)*ss(14,34,D)*ss(.75,.95,S);scrub=np.where(pan>0,.25*(1-pan),0)+(pan<=0)*(.25+.75*thick);scrub=np.where(pan>0,.25*(1-pan),.25+.75*thick);scrub=nd.gaussian_filter(scrub,.8)
print('up',(out-h).max().round(2),'down',(out-h).min().round(2),'drifts',n,'sand share',round(float((sand[S>.5]>.4).mean()),3),'cracked',round(float((scrub[(S>.7)&~k]<.1).mean()),3),'wash',[[int(X[0,int(p[1])]),int(Z[int(p[0]),0])] for p in A[::18]])
own=ss(.12,.6,S);m8=np.clip(np.round(np.stack([sand,wash,scrub,own],2)*255),0,255).astype('u1')
d=out-h;d[np.abs(d)<.04]=0;q=np.round(d*16).astype(np.int64);nj,ni=d.shape;df=np.diff(np.concatenate([np.zeros((nj,1),int),q],1),axis=1)&65535
raw=struct.pack('>I',0x53494c31)+struct.pack('<HHfff',ni,nj,dx,float(X.min()),float(Z.min()))+(df&255).astype('u1').tobytes()+(df>>8).astype('u1').tobytes()+b''.join(m8[...,c].tobytes() for c in range(4))+np.clip(D,0,255).astype('u1').tobytes()
z=gzip.compress(raw,9,mtime=0);open(MAP+'terrain/silverquill-land-1.bin.gz','wb').write(z);print('file',len(z));np.save('S1.npy',out)
gy,gx=np.gradient(out,dx);sh=np.clip(.62+2.2*(-gx*.62-gy*.5)/np.sqrt(1+gx*gx+gy*gy),.1,1.3)[...,None];c3=lambda *c:np.array(c,float);mix=lambda a,b,t:a*(1-t[...,None])+b*t[...,None]
rgb=np.ones(X.shape+(3,))*c3(190,165,118);rgb=mix(rgb,c3(120,128,84),.7*np.clip((scrub-.25)/.75,0,1));rgb=mix(rgb,c3(222,210,185),np.clip(1-scrub*4,0,1));rgb=mix(rgb,c3(240,212,150),sand);rgb=mix(rgb,c3(205,195,178),wash);rgb=rgb*sh;rgb[k]=rgb[k]*.6+c3(110,70,200)*.4;rgb[own<.3]*=.55
Image.fromarray(np.clip(rgb,0,255).astype('u1')).resize((ni*3,nj*3),1).save('silver.png')
