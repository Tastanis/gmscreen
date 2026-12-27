# blender -b --factory-startup -P cut.py -- job.json : the closed outer surfaces of a figure's pieces, cut down to a light model and laid out flat for one picture
# job: {"out":"a-cut.npz","parts":[{"hull":"a-hull.npz","faces":3000,"room":1.0}],"margin":0.004}   room = how much of the picture a piece is given, against its size.  A hull file may hold 'keep' (0..1 per corner: how much finer to stay there) and 'room' (per corner)
import bpy,bmesh,json,sys,time,numpy as np
J=json.load(open(sys.argv[sys.argv.index('--')+1]));t0=time.time();say=lambda *a:print('Saved:',f'{time.time()-t0:5.1f}s',*a,flush=True);bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene
def solid(V,I,n):
    m=bpy.data.meshes.new(n);m.vertices.add(len(V));m.vertices.foreach_set('co',V.astype('f').ravel());m.loops.add(len(I)*3);m.loops.foreach_set('vertex_index',I.ravel().astype('i'));m.polygons.add(len(I));m.polygons.foreach_set('loop_start',np.arange(0,len(I)*3,3,dtype='i'));m.polygons.foreach_set('use_smooth',np.ones(len(I),bool));m.update();m.validate();o=bpy.data.objects.new(n,m);S.collection.objects.link(o);return o
def only(*o):
    bpy.ops.object.select_all(action='DESELECT')
    for x in o:x.select_set(True)
    bpy.context.view_layer.objects.active=o[-1]
obs=[];scale=max(float(np.ptp(np.load(p['hull'])['V'],axis=0).max()) for p in J['parts'])
for k,p in enumerate(J['parts']):
    y=np.load(p['hull']);V=y['V'];o=solid(V,y['I'],f'p{k}');only(o);n0=len(y['I']);want=p['faces'];g=None
    if 'keep' in y.files:
        g=o.vertex_groups.new(name='keep');K=1-np.round(np.clip(y['keep'],0,1)*20)/20
        for v in np.unique(K):g.add(np.flatnonzero(K==v).tolist(),float(v),'REPLACE')
    for step in ((1,) if n0<want*12 else (0,1)):
        d=o.modifiers.new('d','DECIMATE');d.ratio=min(1.,(want*8 if step==0 else want)/len(o.data.polygons));d.use_collapse_triangulate=True
        if g:d.vertex_group='keep';d.vertex_group_factor=J.get('hold',1.5)
        bpy.ops.object.modifier_apply(modifier='d')
    m=o.data;a=m.attributes.new('part','INT','FACE');a.data.foreach_set('value',np.full(len(m.polygons),k,'i'));obs.append(o);say('piece',k,n0,'->',len(m.polygons))
only(*obs)
if len(obs)>1:bpy.ops.object.join()
o=bpy.context.view_layer.objects.active;m=o.data;o.scale=(1/scale,)*3;bpy.ops.object.transform_apply(scale=True);o.vertex_groups.clear()
# loose crumbs of a few faces are dropped
bm=bmesh.new();bm.from_mesh(m);seen=set();drop=[]
for f in bm.faces:
    if f in seen:continue
    st=[f];isl=[];seen.add(f)
    while st:
        x=st.pop();isl.append(x)
        for e in x.edges:
            for q in e.link_faces:
                if q not in seen:seen.add(q);st.append(q)
    if len(isl)<J.get('crumb',8):drop+=isl
bmesh.ops.delete(bm,geom=drop,context='FACES');bm.to_mesh(m);bm.free();say('crumbs dropped',len(drop))
sys.path.insert(0,__file__.replace('\\','/').rsplit('/',1)[0]);from charts import charts
nf=len(m.polygons);lv=np.empty(nf*3,'i');m.loops.foreach_get('vertex_index',lv);T=lv.reshape(-1,3);co=np.empty(len(m.vertices)*3,'f');m.vertices.foreach_get('co',co);co=co.reshape(-1,3);part=np.empty(nf,'i');m.attributes['part'].data.foreach_get('value',part)
def lay(isl):   # the seams are where two pieces meet; Blender opens each piece out flat
    side={}
    for f in range(nf):
        for j in range(3):a,b=int(T[f,j]),int(T[f,(j+1)%3]);side.setdefault((a,b) if a<b else (b,a),set()).add(int(isl[f]))
    ev=np.empty(len(m.edges)*2,'i');m.edges.foreach_get('vertices',ev);ev=np.sort(ev.reshape(-1,2),1);m.edges.foreach_set('use_seam',np.array([len(side.get((int(a),int(b)),()))>1 for a,b in ev],bool));m.update()
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.unwrap(method=J.get('way','ANGLE_BASED'),margin=0.,fill_holes=True);bpy.ops.object.mode_set(mode='OBJECT');u=np.empty(nf*6,'f');m.uv_layers.active.data.foreach_get('uv',u);return u.reshape(-1,3,2)
if not m.uv_layers:m.uv_layers.new(name='uv')
isl,nb,_a=charts(co,T,part,cone=J.get('cone',80));say('pieces',isl.max()+1);uv=lay(isl);ar=lambda u:((u[:,1,0]-u[:,0,0])*(u[:,2,1]-u[:,0,1])-(u[:,2,0]-u[:,0,0])*(u[:,1,1]-u[:,0,1]))/2
def wrong(i):   # folded over itself, or stretched badly somewhere
    F=np.flatnonzero(isl==i);s=ar(uv[F]);a=np.linalg.norm(np.cross(co[T[F,1]]-co[T[F,0]],co[T[F,2]]-co[T[F,0]]),axis=1)/2;tot=s.sum()
    if not np.isfinite(uv[F]).all() or abs(tot)<1e-12:return True
    r=(np.abs(s)/np.abs(s).sum())/np.maximum(a/a.sum(),1e-9);return np.abs(s[np.sign(s)!=np.sign(tot)]).sum()/np.abs(s).sum()>.01 or (a[(r<.16)|(r>7)].sum()/a.sum())>.12
for turn in range(3):
    bad=[i for i in range(isl.max()+1) if (isl==i).sum()>1 and wrong(i)];say('to be cut again',len(bad))
    if not bad:break
    for i in bad:
        F=np.flatnonzero(isl==i);re=-np.ones(nf,int);re[F]=np.arange(len(F));o2,_,_=charts(co,T[F],part[F],k=max(4,len(F)//14),cone=J.get('cone',80)*(.72,.5,.35)[turn]);isl[F]=np.where(o2==0,i,isl.max()+o2)
    uv=lay(isl)
isl=np.unique(isl,return_inverse=True)[1];ni=isl.max()+1;uv0=uv
A3=np.linalg.norm(np.cross(co[T[:,1]]-co[T[:,0]],co[T[:,2]]-co[T[:,0]]),axis=1)/2
rooms=[]
for k,p in enumerate(J['parts']):y=np.load(p['hull']);rooms.append((p.get('room',1.),y['V']/scale,y['room'] if 'room' in y.files else None))
from mathutils.kdtree import KDTree
rf=np.array([rooms[k][0] for k in part],'f')
for k,(r,V,rm) in enumerate(rooms):
    if rm is None:continue
    ix=np.linspace(0,len(V)-1,min(len(V),40000)).astype(int);t=KDTree(len(ix));[t.insert(V[i],j) for j,i in enumerate(ix)];t.balance();F=np.flatnonzero(part==k);c=co[T[F]].mean(1);rf[F]*=np.array([rm[ix[t.find(q)[1]]] for q in c],'f')
folded=0
for i in range(ni):
    F=np.flatnonzero(isl==i);s=ar(uv[F]);tot=s.sum();bad=np.minimum(np.abs(s[np.sign(s)!=np.sign(tot)]).sum()/max(np.abs(s).sum(),1e-12),1)
    u=uv[F]
    if bad>.02 or not np.isfinite(u).all():u=uv0[F].copy();folded+=1;s=ar(u)
    a=np.abs(s).sum();w=float((rf[F]*A3[F]).sum()/max(A3[F].sum(),1e-12));k=np.sqrt(A3[F].sum()/max(a,1e-12))*np.sqrt(w);c=u.reshape(-1,2).mean(0);uv[F]=(u-c)*k+c
say('islands',ni,'folded',folded);n=nf*3;v=lv;uv=uv.reshape(-1,2);no=np.empty(n*3,'f');m.corner_normals.foreach_get('vector',no)
pa=np.repeat(part,3);K=np.c_[co[v],no.reshape(-1,3),uv,pa,np.repeat(isl,3)].astype('f');U,first,ix=np.unique(np.round(K,5),axis=0,return_index=True,return_inverse=True);order=np.argsort(first);rank=np.empty(len(order),int);rank[order]=np.arange(len(order));U=U[order];ix=rank[ix.ravel()]
np.savez(J['out'],V=(U[:,:3]*scale).astype('f'),N=U[:,3:6],uv=U[:,6:8],part=U[:,8].astype('i'),I=ix.reshape(-1,3).astype('i'),fpart=part,isl=isl);say('model corners',len(U),'faces',n//3)
