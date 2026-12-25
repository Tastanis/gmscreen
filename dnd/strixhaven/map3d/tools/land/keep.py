# the whole campus: K = must not move, room = how far from anything that must stay clear
import json,numpy as np
from scipy import ndimage as nd
from PIL import Image,ImageDraw
M=json.load(open('h.json'));NX,NZ,dx=M['NX'],M['NZ'],M['dx'];x0,z0=-M['W']/2,-M['D']/2
H=np.fromfile('h.f32','f4').reshape(NZ,NX);L=json.load(open('lines.json'));S=L['S']
w=np.array(L['w'],float).reshape(-1,220,9)/255;W=np.stack([np.clip(nd.zoom(w[...,b],4,order=1),0,1)[:NZ,:NX] for b in range(9)]);np.save('W.npy',W.astype('f4'))
X=x0+np.arange(NX)*dx;Z=z0+np.arange(NZ)*M['dz']
f=json.load(open('feet.json'));o=np.array(f['occ']).reshape(f['nz'],f['nx'])
def feet(sel,n,t):
    b=nd.uniform_filter(sel.astype(float),n)>t;b=nd.binary_dilation(b&nd.binary_dilation(sel,iterations=1),iterations=1)
    i=np.clip(np.round((X-f['x0'])/f['st']).astype(int),0,f['nx']-1);j=np.clip(np.round((Z-f['z0'])/f['st']).astype(int),0,f['nz']-1);return b[np.ix_(j,i)]
soft=[255];K=feet((o>0)&~np.isin(o,soft),3,.30)|feet(np.isin(o,soft),3,.3)
K0=K.copy()
im=Image.new('L',(NX,NZ));d=ImageDraw.Draw(im)
def pts(p):
    a=p['pts'];a=[a[str(i)] for i in range(len(a))] if isinstance(a,dict) else a;return [(a[i]*S,a[i+1]*S) for i in range(0,len(a)-1,2)]
def line(p,r):
    q=[((x-x0)/dx,(z-z0)/dx) for x,z in p];d.line(q,fill=255,width=max(1,int(round(2*r/dx))));[d.ellipse((a-r/dx,b-r/dx,a+r/dx,b+r/dx),fill=255) for a,b in q]
[line(pts(p),28) for p in L['WALKS']];line(pts(L['WPATH']),42);[line(pts(r['p']),r['w']*S+16) for r in L['RIVERS']];line(pts(L['CHASM']),74);line(pts(L['WSCAR']),52);line(pts(L['KROAD']),20);[line(pts(p),24) for p in L['STREAMS']]
R=40
for _,n,x,z in f['at']:
    a,b=(x-x0)/dx,(z-z0)/dx;d.ellipse((a-R/dx,b-R/dx,a+R/dx,b+R/dx),fill=255)
K|=np.array(im)>0;np.save('K.npy',K)
D=nd.distance_transform_edt(~K)*dx;np.save('D.npy',D.astype('f4'))
B=['central','quan','silv','dune','bog','with','pris','volc','lore'];print({b:(int((W[i]>.5).sum()),int(((W[i]>.5)&~K).sum()),float(np.percentile(H[W[i]>.5],5).round(1)),float(np.percentile(H[W[i]>.5],50).round(1)),float(np.percentile(H[W[i]>.5],95).round(1))) for i,b in enumerate(B)})
gy,gx=np.gradient(H,dx);sh=np.clip(.62+.5*(-gx*.6-gy*.5)/np.sqrt(1+gx*gx+gy*gy)*1.6,.1,1.2)
C=np.array([[120,160,90],[70,170,110],[190,175,200],[210,180,120],[90,60,120],[60,110,60],[200,90,60],[60,40,40],[200,130,90]],float);rgb=np.einsum('bjk,bc->jkc',W,C)/np.maximum(W.sum(0),.2)[...,None]*sh[...,None];rgb[H<0]=rgb[H<0]*.4+np.array([40,80,130])*.6;rgb[K]=rgb[K]*.7+np.array([40,60,200])*.3
Image.fromarray(np.clip(rgb,0,255).astype('u1')).save('all.png')
