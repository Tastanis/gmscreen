import json,numpy as np
from scipy import ndimage as nd
from PIL import Image,ImageDraw,ImageFont
M=json.load(open('h.json'));H=np.fromfile('h.f32','f4').reshape(M['j1'],M['i1']);dx,dz=M['dx'],M['dz'];x0,z0=-M['W']/2,-M['D']/2
L=json.load(open('lines.json'));w=np.array(L['w']).reshape(155,108);W=nd.zoom(w,4,order=1,grid_mode=False)[:620,:430]
X=x0+np.arange(430)*dx;Z=z0+np.arange(620)*dz
f=json.load(open('feet.json'));o=np.array(f['occ']).reshape(f['nz'],f['nx'])
def feet(sel):
    a=sel.astype(float);den=nd.uniform_filter(a,5);b=(den>.36)
    i=np.clip(np.round((X-f['x0'])/f['st']).astype(int),0,f['nx']-1);j=np.clip(np.round((Z-f['z0'])/f['st']).astype(int),0,f['nz']-1);r=b[np.ix_(j,i)];r[(Z<f['z0'])|(Z>f['z0']+f['nz']*f['st'])]=0;r[:,(X>f['x0']+f['nx']*f['st'])]=0;return r
K=feet(o>0)
im=Image.new('L',(430,620));d=ImageDraw.Draw(im)
def line(p,r):
    q=[((p[i]-x0)/dx,(p[i+1]-z0)/dz) for i in range(0,len(p),2)];d.line(q,fill=255,width=max(1,int(round(2*r/dx))));[d.ellipse((a-r/dx,b-r/dz,a+r/dx,b+r/dz),fill=255) for a,b in q]
l=L['lines'];[line(p,30) for p in l['walks']];line(l['wander'],42);[line(p,ww+18) for p,ww in l['rivers']];line(l['chasm'],70);line(l['scar'],52);line(l['kroad'],20);[line(p,24) for p in l['streams']]
K|=np.array(im)>0
np.save('K.npy',K);np.save('W.npy',W)
if __name__=='__main__':
    gx=np.gradient(H,axis=1)/dx;gz=np.gradient(H,axis=0)/dz;sh=np.clip(.75-.5*gx-.5*gz,.15,1.3);c=np.clip(H/260,0,1)
    rgb=np.stack([(90+165*c)*sh,(70+150*c)*sh,(60+110*c)*sh],2);rgb*=np.where(W>.5,1,.45)[...,None];rgb[K]=rgb[K]*.5+np.array([40,90,220])*.5
    I=Image.fromarray(np.clip(rgb,0,255).astype('uint8')).resize((430*3,620*3));q=ImageDraw.Draw(I);F=ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf',18)
    for gx in range(-1800,0,200):q.line([((gx-x0)/dx*3,0),((gx-x0)/dx*3,1860)],fill=(90,90,90));q.text(((gx-x0)/dx*3,900),str(gx),font=F,fill='white')
    for gz in range(-2100,500,200):q.line([(0,(gz-z0)/dz*3),(1290,(gz-z0)/dz*3)],fill=(90,90,90));q.text((2,(gz-z0)/dz*3),str(gz),font=F,fill='white')
    I.crop((0,300,1290,1860)).save('keep.png');print((W>.5).sum(),((W>.5)&~K).sum())
