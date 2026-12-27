# the flat pieces of a skin laid close together on one square: each goes where it lets the square stay smallest, turned whichever way fits best
import numpy as np;from scipy import fft,ndimage as nd
def raster(P,I,W,H):   # P in cells
    m=np.zeros((H,W),bool)
    for a,b,c in P[I]:
        x0,y0=np.maximum(np.floor(np.minimum(np.minimum(a,b),c)).astype(int)-1,0);x1=min(int(max(a[0],b[0],c[0]))+2,W);y1=min(int(max(a[1],b[1],c[1]))+2,H);X,Y=np.meshgrid(np.arange(x0,x1)+.5,np.arange(y0,y1)+.5);D=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
        if abs(D)<1e-12:continue
        v=((X-a[0])*(c[1]-a[1])-(c[0]-a[0])*(Y-a[1]))/D;w=((b[0]-a[0])*(Y-a[1])-(X-a[0])*(b[1]-a[1]))/D;r=.72/max(abs(D)**.5,1e-6)*max(np.linalg.norm(b-a),np.linalg.norm(c-a),np.linalg.norm(b-c))/max(abs(D)**.5,1e-6);m[y0:y1,x0:x1]|=(v>=-r)&(w>=-r)&(1-v-w>=-r)
    return m
def pack(uv,I,isl,cells=640,gap=1,threads=4):
    ni=isl.max()+1;out=uv.copy();L=[]
    e=uv[I];area=np.abs((e[:,1,0]-e[:,0,0])*(e[:,2,1]-e[:,0,1])-(e[:,2,0]-e[:,0,0])*(e[:,1,1]-e[:,0,1])).sum()/2;k=np.sqrt(cells*cells*.72/area)
    for i in range(ni):
        F=np.flatnonzero(isl==i);v,ix=np.unique(I[F],return_inverse=True);ix=ix.reshape(-1,3);p=uv[v]*k;q=p-p.mean(0);best=None
        for a in np.radians(np.arange(0,90,3)):
            R=np.array([[np.cos(a),-np.sin(a)],[np.sin(a),np.cos(a)]]);r=q@R.T;s=np.ptp(r,axis=0);z=s[0]*s[1]
            if best is None or z<best[0]*.999:best=(z,r-r.min(0),s)
        long=best[2].max()/(cells*.9);best=best if long<=1 else (0,best[1]/long,best[2]/long)   # a strip longer than the picture is drawn smaller
        L.append((v,ix,best[1],best[2]))
    order=sorted(range(ni),key=lambda i:-max(L[i][3])*1.-.5*min(L[i][3]));N=int(cells*1.6);occ=np.zeros((N,N),'f');far=1
    Y,X=np.mgrid[:N,:N];S=fft.next_fast_len(N+200,True);small=[]
    for i in order:
        v,ix,p,s=L[i];pick=None;Fo=None
        for t in range(4):
            r=[p,np.c_[s[1]-p[:,1],p[:,0]],np.c_[s[0]-p[:,0],s[1]-p[:,1]],np.c_[p[:,1],s[0]-p[:,0]]][t];w,h=int(np.ceil(r[:,0].max()))+1+2*gap,int(np.ceil(r[:,1].max()))+1+2*gap;m=raster(r+gap,ix,w,h);m=nd.binary_dilation(m,iterations=gap) if gap else m
            lim=min(N,far+max(w,h)+2);Z=fft.next_fast_len(lim+max(w,h),True);o=occ[:lim,:lim];hit=fft.irfft2(fft.rfft2(o,(Z,Z),workers=threads)*np.conj(fft.rfft2(m.astype('f'),(Z,Z),workers=threads)),(Z,Z),workers=threads)[:lim-h+1,:lim-w+1] if lim>=max(w,h) else None
            if hit is None:continue
            free=hit<.5
            if not free.any():continue
            c=np.maximum(np.maximum(X[:free.shape[0],:free.shape[1]]+w,Y[:free.shape[0],:free.shape[1]]+h),far)*1000.+X[:free.shape[0],:free.shape[1]]+Y[:free.shape[0],:free.shape[1]];c=np.where(free,c,1e18);j=int(c.argmin());y,x=divmod(j,c.shape[1])
            if pick is None or c[y,x]<pick[0]:pick=(c[y,x],x,y,r,m)
        _,x,y,r,m=pick;occ[y:y+m.shape[0],x:x+m.shape[1]]=np.maximum(occ[y:y+m.shape[0],x:x+m.shape[1]],m);far=max(far,x+m.shape[1],y+m.shape[0]);out[v]=r+gap+[x,y]
    out/=far;return out,area*k*k/far**2,far
if __name__=='__main__':
    import sys,time;t0=time.time();f=sys.argv[1];z=dict(np.load(f));I=z['I'];uv,used,far=pack(z['uv'].astype(float),I,z['isl'],int(sys.argv[2]) if len(sys.argv)>2 else 640,threads=4);z['uv']=uv.astype('f');np.savez(f,**z);print(f'{time.time()-t0:.1f}s pieces {z["isl"].max()+1}, {100*used:.0f}% of the picture used')
