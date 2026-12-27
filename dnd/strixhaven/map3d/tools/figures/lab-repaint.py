# python lab-repaint.py <figure> [push k deep] : paints a cut figure again, only from what lies on the outside of the sculpt
import json,os,subprocess,sys
S=os.environ['SMALL'];C=os.environ.setdefault('CLAY_OUT','D:/strixhaven-figure-masters/clay');n=sys.argv[1];push,k,deep=[float(x) for x in sys.argv[2:5]] if len(sys.argv)>4 else (.02,40,.006);J=json.load(open(f'{S}/{n}-paint.json'));J['cut']=f'{S}/{n}-cut.npz';J['out']=f'{S}/{n}'
for p in J['parts']:
    f=os.path.basename(p['in'])[:-4];h=f'{S}/{f}-hull.npz'
    if os.path.exists(h) and 'head' not in f:p['seen']=[p['in'],h];p['deep']=deep;p['push']=push;p['k']=int(k)
if n=='guard':   # steel over wool: at the shoulders the wool pushes up through the plates of the sculpt that stands straight, and lends no colour there
    import numpy as np;from scipy.spatial import cKDTree
    p=J['parts'][0];z=np.load(p['in']);V=z['rest'] if p.get('rest') else z['V'];m=z['metal']>.4;c=z['col'];wool=(c[:,1]>c[:,0]*1.25)&(c[:,1]>c[:,2]*1.25)&~m;box=(np.abs(V[:,0])>.13)&(np.abs(V[:,0])<.42)&(V[:,1]>1.22)&(V[:,1]<1.66);pl=m&box;d,_=cKDTree(V[pl]).query(V[wool&box],distance_upper_bound=.05,workers=4)
    H=np.load(p['seen'][1]);from scipy.spatial import cKDTree as K;P0=np.load(p['seen'][0])['V'];dd,i=K(H['V']).query(P0,workers=4);ok=np.einsum('ij,ij->i',H['V'][i]-P0,H['N'][i])<deep;ok|=pl;q=np.flatnonzero(wool&box);ok[q[np.isfinite(d)&(d<.030)]]=False;print('kept',ok.mean());np.savez(f'{S}/guard-lend.npz',V=V[ok],**{k:z[k][ok] for k in('N','col','glow','rough','metal') if k in z.files});p['in']=f'{S}/guard-lend.npz';p['rest']=False;del p['seen']
json.dump(J,open(f'{S}/{n}-again.json','w'));sys.exit(subprocess.run(['python',os.path.dirname(os.path.abspath(__file__))+'/paint.py',f'{S}/{n}-again.json']).returncode)
