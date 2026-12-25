import json,numpy as np
from scipy import ndimage as nd
M=json.load(open('h.json'));dx=M['dx'];N=np.load('N.npy');K=np.load('K.npy');W=np.load('W.npy');x0,z0=-M['W']/2,-M['D']/2
D=nd.distance_transform_edt(~(K|(W<.55)))*dx;D[:,:4]=0;H=lambda x,z:nd.map_coordinates(N,[[(z-z0)/dx],[(x-x0)/dx]],order=1)[0]
c=[];R=np.random.default_rng(3);P=np.argwhere(D>30);P=P[R.permutation(len(P))[:9000]]
for j,i in P:
    x,z=x0+i*dx,z0+j*dx;f=N[j,i]
    for a in np.arange(0,np.pi,np.pi/8):
        for s in(48,60,74):
            u=np.linspace(-.5,.5,13)*s;h=np.array([H(x+t*np.cos(a),z+t*np.sin(a)) for t in u]) if False else nd.map_coordinates(N,[(z+u*np.sin(a)-z0)/dx,(x+u*np.cos(a)-x0)/dx],order=1)
            rim=min(h[0],h[-1]);dep=rim-h[3:10].max()
            if abs(h[0]-h[-1])>9 or dep<22:continue
            # rims must be table, not a needle: the ground just beyond the feet stays up
            v=np.array([-.5*s-12,.5*s+12]);b=nd.map_coordinates(N,[(z+v*np.sin(a)-z0)/dx,(x+v*np.cos(a)-x0)/dx],order=1)
            if (b<rim-8).any():continue
            c.append((dep-abs(h[0]-h[-1])*2-s*.2,round(x),round(z),round(a,2),s,round(h[0]),round(h[-1]),round(rim-h.min())))
c.sort(reverse=True);got=[]
for q in c:
    if all(np.hypot(q[1]-g[1],q[2]-g[2])>150 for g in got):got.append(q)
print(len(c));[print(g) for g in got[:14]]
