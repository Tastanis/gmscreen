# where nothing may move (K), softer than the first look: strewn stones ride on the ground, so only dense footprints count
import json,numpy as np
from scipy import ndimage as nd
from PIL import Image,ImageDraw
M=json.load(open('h.json'));dx,dz=M['dx'],M['dz'];x0,z0=-M['W']/2,-M['D']/2
L=json.load(open('lines.json'));w=np.array(L['w']).reshape(155,108);W=np.clip(nd.zoom(w,4,order=1)[:620,:430],0,1)
X=x0+np.arange(430)*dx;Z=z0+np.arange(620)*dz
f=json.load(open('feet.json'));o=np.array(f['occ']).reshape(f['nz'],f['nx']);o[:,:2]=0
def feet(sel,n,t):
    b=nd.uniform_filter(sel.astype(float),n)>t
    b=nd.binary_dilation(b&nd.binary_dilation(sel,iterations=1),iterations=1)
    i=np.round((X-f['x0'])/f['st']).astype(int);j=np.round((Z-f['z0'])/f['st']).astype(int);r=np.zeros((620,430),bool)
    I=(i>=0)&(i<f['nx']);J=(j>=0)&(j<f['nz']);r[np.ix_(J,I)]=b[np.ix_(j[J],i[I])];return r
names={a:n for a,n,*_ in f['at']}
soft=[i for i,n in names.items() if n in('The Pillardrop','Effigy Row','Large Pillar','White Scar','Pillardrop 492')]+[255]
hard=(o>0)&~np.isin(o,soft)
K=feet(hard,5,.4)|feet(np.isin(o,soft),7,.62)
im=Image.new('L',(430,620));d=ImageDraw.Draw(im)
def line(p,r):
    q=[((p[i]-x0)/dx,(p[i+1]-z0)/dz) for i in range(0,len(p),2)];d.line(q,fill=255,width=max(1,int(round(2*r/dx))));[d.ellipse((a-r/dx,b-r/dz,a+r/dx,b+r/dz),fill=255) for a,b in q]
l=L['lines'];[line(p,30) for p in l['walks']];line(l['wander'],42);[line(p,ww+18) for p,ww in l['rivers']];line(l['chasm'],74);line(l['scar'],52);line(l['kroad'],20);[line(p,24) for p in l['streams']]
# every place keeps a level pad round its own middle whatever the raster says
for n,x,z,r in [(n,x,z,46) for _,n,x,z in f['at']]:
    a,b=(x-x0)/dx,(z-z0)/dz;d.ellipse((a-r/dx,b-r/dz,a+r/dx,b+r/dz),fill=255)
K|=np.array(im)>0
np.save('K.npy',K);np.save('W.npy',W);K.astype('u1').tofile('K.u8');W.astype('f4').tofile('W.f32')
print('free lorehold cells',((W>.5)&~K).sum(),'of',(W>.5).sum())
# made ground (yards, floors, roads): not bare rock
KH=feet(np.isin(o,[i for i,n in names.items() if n in('Keystone Wall','Phalanx Crucible','Heapworks','Breach-knuckle Foundry','Glass Cofferdam','Kollema Hall','Breakline Trenches','Bone Sorter Mill','Cold Anchor Stones')]),5,.5)
im=Image.new('L',(430,620));d=ImageDraw.Draw(im);[line(p,14) for p in l['walks']];line(l['scar'],40);line(l['kroad'],12)
np.save('KH.npy',KH|(np.array(im)>0))
