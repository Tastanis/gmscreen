# the rest of the campus. Central: low hills, grown (slow uplift against small streams and much creep, so they are round and drain properly). Witherbloom: water finds its way through flat wet ground
import os;MAP=os.path.dirname(os.path.abspath(__file__))+'/../../'
import json,numpy as np,heapq,sys
from scipy import ndimage as nd
from PIL import Image
M=json.load(open('h.json'));NX,NZ,dx=M['NX'],M['NZ'],M['dx'];x0,z0=-M['W']/2,-M['D']/2
H=np.fromfile('h.f32','f4').reshape(NZ,NX).astype(float);W=np.load('W.npy');K=np.load('K.npy')
# strewn small things ride on the ground: single specks do not hold it still
K[:2]=K[-2:]=True;K[:,:2]=K[:,-2:]=True;RC=np.hypot(*np.meshgrid(x0+np.arange(NX)*dx,z0+np.arange(NZ)*M['dz']+242.5));K|=RC<446
D=nd.distance_transform_edt(~K)*dx
X,Z=np.meshgrid(x0+np.arange(NX)*dx,z0+np.arange(NZ)*M['dz'])
def noise(seed,s,o=3,g=.5):
    r=np.random.default_rng(seed);t=np.zeros((NZ,NX));a=1.;n=0
    for k in range(o):
        q=r.standard_normal((int(M['D']/s)+5,int(M['W']/s)+5));t+=a*nd.map_coordinates(q,[(Z-z0)/s+1,(X-x0)/s+1],order=3,mode='nearest');n+=a*a;a*=g;s/=2.07
    return t/np.sqrt(n)
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def smooth(a,s):return nd.gaussian_filter(a,s)
UPN,UPR=18,2.15
# ---- Central: implicit stream power with creep, on every second cell (round hills need no more)
i0,i1,j0,j1=300,600,170,760;w=np.s_[j0:j1,i0:i1];C=W[0][w];kf=K[w]|(C<.25);hf=H[w].copy();df=nd.distance_transform_edt(~kf)*dx
q2=lambda a,f:f(f(a[0::2,0::2],a[1::2,0::2]),f(a[0::2,1::2],a[1::2,1::2]))
k=q2(kf,np.logical_or);h=q2(hf,lambda a,b:(a+b)/2);d=q2(df,np.minimum);c2=q2(C,np.minimum);step=2*dx
up=np.clip(.62+.62*q2(noise(3,165,2)[w],lambda a,b:(a+b)/2),.0,1.8)*ss(4,60,d)*ss(.3,.8,c2)
nz,nx=h.shape;z=h.copy();N=nz*nx;off=[(-1,0,1.),(1,0,1.),(0,-1,1.),(0,1,1.),(-1,-1,1.414),(-1,1,1.414),(1,-1,1.414),(1,1,1.414)]
base=k.ravel();r=np.random.default_rng(4);z+=r.random(z.shape)*.6*~k;edge=np.flatnonzero(base&nd.binary_dilation(~k).ravel())
for t in range(UPN):
    zf=z.ravel().tolist();seen=base.copy().tolist();rec=list(range(N));hp=[(zf[n],n) for n in edge];heapq.heapify(hp);order=[];ln=[1.]*N
    while hp:
        v,n=heapq.heappop(hp);order.append(n);a,b=divmod(n,nx)
        for p,q,l in off:
            y,x=a+p,b+q
            if 0<=y<nz and 0<=x<nx:
                m=y*nx+x
                if not seen[m]:seen[m]=True;zz=max(zf[m],v+1e-4);zf[m]=zz;rec[m]=n;ln[m]=l;heapq.heappush(hp,(zz,m))
    A=[1.]*N
    for n in reversed(order):
        if rec[n]!=n:A[rec[n]]+=A[n]
    zz=z.ravel()+UPR*up.ravel();zz[base]=h.ravel()[base];zz=zz.tolist()
    for n in order:
        R=rec[n]
        if R!=n:
            F=.045*max(0.,A[n]-6)**.5/ln[n]
            if zz[n]>zz[R]:zz[n]=(zz[n]+F*zz[R])/(1+F)
    z=np.array(zz).reshape(nz,nx)
    for _ in range(3):q=nd.gaussian_filter(z,.9,mode='nearest');z=np.where(k,h,.5*z+.5*q)
up2=nd.zoom(z-h,2,order=1)[:hf.shape[0],:hf.shape[1]];up2=smooth(up2,1.4)
e=ss(3,46,df)*ss(.25,.6,C);cen=H.copy();cen[w]=hf+up2*e;lim=np.maximum(0,D-4)*.55;cen=H+np.clip(cen-H,-lim,lim)
# ---- Witherbloom: hummocks standing out of dark water, joined and parted by a net of narrow channels, with open pools between; levels are all within a few units of the water
wb=np.clip(W[5]+.0*W[4],0,1);e=ss(4,34,D)*ss(.35,.75,wb)
n1=noise(11,150,2);wx,wz=noise(12,90,2)*24,noise(13,90,2)*24
def warp(a):return nd.map_coordinates(a,[np.clip((Z+wz-z0)/dx,0,NZ-1),np.clip((X+wx-x0)/dx,0,NX-1)],order=1)
chan=np.minimum(np.abs(warp(noise(14,210,1))),1.25*np.abs(warp(noise(15,135,1))));chan=np.minimum(chan,1.7*np.abs(warp(noise(19,95,1))));ch=1-ss(.05,.27,chan)     # the net of channels
pool=ss(.12,.95,warp(noise(16,105,2)));hum=ss(-.35,1.3,noise(17,52,2));tuss=noise(18,15,2)
land=.75+3.0*hum+2.4*ss(.3,1.6,n1)+(1.15-.55*hum)*tuss
swamp=land*(1-np.maximum(ch,pool*.96))+(-3.1-1.2*pool)*np.maximum(ch,pool*.96)
# higher ground there keeps some of its shape (the knolls the old trees stand on)
hi=ss(5,16,smooth(H,3));tgt=swamp*(1-hi)+(H*.86+swamp*.35)*hi
wit=H+(tgt-H)*e;lim=np.maximum(0,D-3)*.8;wit=H+np.clip(wit-H,-lim,lim)
T=cen+(wit-H);T=np.where(K,H,T)
np.save('N.npy',T);np.save('Kk.npy',K);np.save('Dk.npy',D.astype('f4'))
print('central up',(cen-H).max().round(1),'down',(cen-H).min().round(1),'moved',(abs(cen-H)>.5).sum(),'swamp up',(wit-H).max().round(1),'down',(wit-H).min().round(1),'moved',(abs(wit-H)>.5).sum())
def pic(h,box,name,s=2):
    gy,gx=np.gradient(h,dx);sh=np.clip(.55+.95*(-gx*.62-gy*.5)/np.sqrt(1+gx*gx+gy*gy),.08,1.25);rgb=np.array([150,170,105.])*sh[...,None];wt=h<0;rgb[wt]=np.array([50,72,60])*(1+h[wt][:,None]*.06);rgb[K]=rgb[K]*.75+np.array([50,70,200])*.25
    a,b,c,d=box;Image.fromarray(np.clip(rgb,0,255).astype('u1')).crop((a,c,b,d)).resize(((b-a)*s,(d-c)*s),1).save(name)
pic(T,(300,600,170,760),'cen.png');pic(T,(340,740,600,1016),'wit.png')

import gzip,struct
d=T-H;d[np.abs(d)<.05]=0;jj=np.flatnonzero((d!=0).any(1));ii=np.flatnonzero((d!=0).any(0));a0,a1,b0,b1=max(0,ii[0]-1),min(NX,ii[-1]+2),max(0,jj[0]-1),min(NZ,jj[-1]+2);q=np.round(d[b0:b1,a0:a1]*16).astype(np.int64);n=(b1-b0,a1-a0)
df=np.diff(np.concatenate([np.zeros((n[0],1),int),q],1),axis=1)&65535
# how far from anything that must stay clear, and which college each spot belongs to (both on every 4th cell, whole board)
sp=np.clip(D[::4,::4],0,255).astype('u1');wt=np.stack([np.clip(W[b][::4,::4]*255,0,255) for b in (0,1,5,2,4)]).astype('u1')
raw=struct.pack('>I',0x4c414e31)+struct.pack('<HHfff',n[1],n[0],dx,x0+a0*dx,z0+b0*M['dz'])+(df&255).astype('u1').tobytes()+(df>>8).astype('u1').tobytes()+struct.pack('<HHfff',sp.shape[1],sp.shape[0],dx*4,x0,z0)+np.diff(np.concatenate([np.zeros((sp.shape[0],1),int),sp.astype(int)],1),axis=1).astype('u1').tobytes()+wt.tobytes()
out=MAP+'terrain/campus-land-1.bin.gz';z=gzip.compress(raw,9,mtime=0);open(out,'wb').write(z);print(n,'file',len(z))
