# finds where each kind of rock can stand on the new land: far enough from everything that must stay clear, on ground of the right kind
import json,numpy as np
from scipy import ndimage as nd
M=json.load(open('h.json'));dx=M['dx'];N=np.load('N.npy');K=np.load('K.npy');W=np.load('W.npy');x0,z0=-M['W']/2,-M['D']/2
D=nd.distance_transform_edt(~(K|(W<.55)))*dx;D[:,:6]=0
gz,gx=np.gradient(N,dx);sl=np.hypot(gx,gz)
def rng_h(R):
    n=int(round(R/dx))*2+1;y,x=np.ogrid[-(n//2):n//2+1,-(n//2):n//2+1];f=x*x+y*y<=(n/2)**2;return nd.maximum_filter(N,footprint=f)-nd.minimum_filter(N,footprint=f)
hi=N-nd.uniform_filter(N,31);R=np.random.default_rng(11);taken=[];out={}
def pick(name,n,cond,r,gap,score,ang=None):
    c=np.argwhere(cond&(D>r));s=score[c[:,0],c[:,1]]+R.random(len(c))*.6*np.std(score);got=[]
    for q in np.argsort(-s):
        j,i=c[q];x,z=x0+i*dx,z0+j*dx
        if any(np.hypot(x-a,z-b)<e+r for a,b,e in taken) or any(np.hypot(x-g[0],z-g[1])<gap for g in got):continue
        got.append([round(float(x)),round(float(z)),round(float(np.arctan2(gz[j,i],gx[j,i])),2),round(float(N[j,i])),round(float(D[j,i]))]);taken.append((x,z,r*.9))
        if len(got)>=n:break
    out[name]=got;print(name,len(got),got[:60])
flat20,flat32,flat12=rng_h(20),rng_h(34),rng_h(12);cl=nd.maximum_filter(N,13)-N   # how much rock towers over a spot
print('land',np.percentile(N[D>10],[5,50,95]))
pick('arch',7,(flat32<46),44,200,-flat32/20+D/90)
pick('butte',9,(flat32<52)&(hi<30),38,150,D/60-flat32/18)

pick('window',6,(flat32<50),38,170,-hi/14-flat32/12)
pick('hoodoo',13,(flat20<26),22,90,cl/50-flat20/16)
pick('balance',11,(flat12<9),12,110,hi/16)
json.dump(out,open('spots.json','w'))
