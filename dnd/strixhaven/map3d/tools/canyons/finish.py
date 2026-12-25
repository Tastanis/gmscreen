# the grown land (smooth) read through a stack of hard and soft beds: hard beds stand as cliffs, soft beds weather back into slopes and benches. Then eased into the ground that must not move
import os;MAP=os.path.dirname(os.path.abspath(__file__))+'/../../'
import json,numpy as np,sys
from scipy import ndimage as nd
from PIL import Image
from show import shade
M=json.load(open('h.json'));dx=M['dx'];H=np.fromfile('h.f32','f4').reshape(620,430);K=np.load('K.npy');W=np.load('W.npy');z=np.fromfile('grown.f32','f4').reshape(620,430);D=nd.distance_transform_edt(~K)*dx
X=-M['W']/2+np.arange(430)*dx;Z=-M['D']/2+np.arange(620)*dx;X,Z=np.meshgrid(X,Z)
dip=.022*X-.016*Z+9*np.sin(X*.0043+1.3)*np.sin(Z*.0051)+12
def noise(seed,s,o=3):
    r=np.random.default_rng(seed);t=np.zeros((620,430));a=.5
    for k in range(o):
        g=r.standard_normal((int(620*dx/s)+4,int(430*dx/s)+4));t+=a*nd.map_coordinates(g,[(Z-Z.min())/s+1,(X-X.min())/s+1],order=3,mode='nearest');a*=.5;s/=2.1
    return t
# joints run north-west to south-east and across: they notch the rims into fins and alcoves
u=(X*.82+Z*.57);v=(-X*.57+Z*.82);wob=noise(3,120)*22
j1=np.abs(((u+wob)/34)%1-.5)*2;j2=np.abs(((v+wob*.7)/47)%1-.5)*2
flute=-7*np.clip((j1-.62)/.38,0,1)**1.5-5*np.clip((j2-.66)/.34,0,1)**1.5+5*noise(4,30,2)-4.5*np.abs(noise(6,19,1))
gy,gx=np.gradient(nd.gaussian_filter(z,1.5),dx);sl=np.clip((np.hypot(gx,gy)-.12)/.5,0,1)
s=z+flute*np.clip((D-10)/40,0,1)*(.12+.88*sl)+dip
# (level the smooth land has, level the rock stands at): flat where s runs on and the rock barely rises, steep where the rock climbs fast
beds=[(-60,-60),(0,0),(18,6),(30,14),(35,34),(40,40),(54,45),(68,56),(74,84),(79,90),(94,95),(108,106),(114,133),(119,139),(134,144),(150,157),(156,182),(161,188),(178,194),(196,206),(202,232),(208,238),(228,245),(246,262),(253,288),(300,300),(500,500)]
a,b=np.array(beds,float).T
t=np.interp(s,a,b)-dip
t=.88*t+.12*z
# close to a place the ground keeps its own level, and may climb away from it no faster than a slope of loose rock
e=np.clip((D-9)/46,0,1);e=e*e*(3-2*e);wl=np.clip((W-.3)/.4,0,1);wl=wl*wl*(3-2*wl)
N=H+(t-H)*e*wl;lim=np.maximum(0,D-6)*1.5
N=np.where(K,H,np.clip(N,H-lim,H+lim))
N=np.where(D<6,H,N)
np.save('N.npy',N)
def pic(h,name,box):
    sh=shade(h,dx);
    # cast shadows from a low sun
    cs=np.ones_like(h);r=h.copy();
    for k in range(1,60):
        q=nd.shift(h,(k*.62,k*.78),order=0,mode='nearest')-k*dx*.85;r=np.maximum(r,q)
    cs=np.where(r>h+.5,.42,1.)
    y=h+dip;b=.5+.5*np.sin(y*.21);c=np.clip(y/260,0,1);rgb=np.stack([(170+40*b),(98+45*b+20*c),(62+35*b+22*c)],2)*(sh*cs)[...,None]*1.25
    rgb[K]=rgb[K]*.72+np.array([40,70,140])*.28
    x0,x1,z0,z1=box;Image.fromarray(np.clip(rgb,0,255).astype('uint8')).crop((x0,z0,x1,z1)).resize(((x1-x0)*3,(z1-z0)*3),1).save(name)
pic(N,'new.png',(0,345,0,520))
print('moved cells',(np.abs(N-H)>.5).sum(),'up',(N-H).max().round(),'down',(N-H).min().round())
import gzip,struct
d=N-H;d[np.abs(d)<.05]=0;q=np.round(d*16).astype(np.int32)
diff=np.diff(np.concatenate([np.zeros((620,1),int),q],1),axis=1).astype(np.int64)&65535
# bare rock: Lorehold's land, less paved yards, roads and the made ground of its places; the chasm's own walls count as rock
import importlib;k2=np.load('KH.npy') if __import__('os').path.exists('KH.npy') else K
m=wl*(1-np.clip(1.25-nd.distance_transform_edt(~k2)*dx/18,0,1));m=nd.gaussian_filter(m,.8);mask=np.clip(np.round(m*255),0,255).astype('u1')
raw=struct.pack('>I',0x4c484331)+struct.pack('<HHfff',430,620,dx,-M['W']/2,-M['D']/2)+(diff&255).astype('u1').tobytes()+(diff>>8).astype('u1').tobytes()+mask.tobytes()+np.clip(nd.distance_transform_edt(~(K|(W<.5)))*dx,0,255).astype('u1').tobytes()
out=MAP+'terrain/lorehold-canyons-1.bin.gz';open(out,'wb').write(gzip.compress(raw,9,mtime=0));print('file',len(gzip.compress(raw,9)))
