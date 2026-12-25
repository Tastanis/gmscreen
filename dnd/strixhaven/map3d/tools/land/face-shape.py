# Sharon again: her head cut finer and laid back onto the full sculpt, her face given most of a larger picture
import os;MAP=os.path.dirname(os.path.abspath(__file__))+'/../../'
import bpy,bmesh,numpy as np
from mathutils.bvhtree import BVHTree
from collections import defaultdict
S=os.environ['SCULPTS']+'/';C=bpy.context
bpy.ops.wm.open_mainfile(filepath=S+'hd2/src.blend');h=max((q for q in bpy.data.objects if q.type=='MESH'),key=lambda q:len(q.data.polygons));old=set(bpy.data.objects)
M=np.array(h.matrix_world);hv=np.empty(len(h.data.vertices)*3,'f');h.data.vertices.foreach_get('co',hv);hv=hv.reshape(-1,3)@M[:3,:3].T+M[:3,3];ht=np.empty(len(h.data.polygons)*3,'i');h.data.polygons.foreach_get('vertices',ht);ht=ht.reshape(-1,3);m=(hv[ht][:,:,2].min(1)>.36)&(np.abs(hv[ht][:,:,0]+.12).max(1)<.2);ids,inv=np.unique(ht[m],return_inverse=True);tree=BVHTree.FromPolygons(hv[ids].tolist(),inv.reshape(-1,3).tolist());print('sculpt near the head',m.sum())
bpy.ops.import_scene.gltf(filepath=S+'rig/sharon-raw.glb');new=[x for x in bpy.data.objects if x not in old];o=max((q for q in new if q.type=='MESH'),key=lambda q:len(q.data.polygons));A=[x for x in new if x.type=='ARMATURE'][0]
for q in new:
    if q is not o and q is not A and q.type=='MESH':bpy.data.objects.remove(q)
print('mesh world',[list(map(lambda x:round(x,3),r)) for r in o.matrix_world]);me=o.data;gi=o.vertex_groups['head'].index
bm=bmesh.new();bm.from_mesh(me);dl=bm.verts.layers.deform.verify()
# one skin: the slim model's corners were doubled along its picture's seams
for l in list(bm.loops.layers.uv):bm.loops.layers.uv.remove(l)
n0=len(bm.verts);bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.00002)
W=lambda v:v[dl].get(gi,0)
fs=[f for f in bm.faces if all(W(v)>.75 for v in f.verts) and f.calc_center_median().z>.42];ed={e for f in fs for e in f.edges};print('welded',n0,len(bm.verts),'head faces',len(fs))
bmesh.ops.subdivide_edges(bm,edges=[e for e in ed if e.calc_length()>.0080],cuts=1,use_grid_fill=True);bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>3])
fs=[f for f in bm.faces if all(W(v)>.75 for v in f.verts) and f.calc_center_median().z>.42 and f.calc_center_median().y<-.02];ed={e for f in fs for e in f.edges};bmesh.ops.subdivide_edges(bm,edges=[e for e in ed if e.calc_length()>.0068],cuts=1);bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>3])
bm.verts.ensure_lookup_table();k=0;far=0
for r in range(2):
    for v in bm.verts:
        if W(v)<.8 or v.co.z<.42:continue
        p,nn,_,d=tree.find_nearest(v.co)
        if p is None or d>.014:far+=1;continue
        v.co=v.co.lerp(p,.92);k+=1
    if r==0:bmesh.ops.smooth_vert(bm,verts=[v for v in bm.verts if W(v)>.85 and v.co.z>.44 and not v.is_boundary],factor=.18,use_axis_x=True,use_axis_y=True,use_axis_z=True)
bmesh.ops.recalc_face_normals(bm,faces=[f for f in bm.faces if f.calc_center_median().z>.42 and all(W(v)>.75 for v in f.verts)]) if False else None
bm.to_mesh(me);bm.free();print('laid on',k,'left',far,'faces now',len(me.polygons));me.shade_smooth()
nf=len(me.polygons);Vc=np.array([v.co for v in me.vertices]);tri=np.array([p.vertices[:] for p in me.polygons]);fn=np.array([p.normal for p in me.polygons]);ar=np.array([p.area for p in me.polygons]);wt=np.zeros(len(Vc))
for i,q in enumerate(me.vertices):
    for g in q.groups:
        if g.group==gi:wt[i]=g.weight
c=Vc[tri].mean(1);ex=(wt[tri]>.6).all(1)&(c[:,2]>.42);HB=Vc[wt>.9];print('head',HB.min(0),HB.max(0))
np.savez(S+'hd2/new.npz',v=Vc,t=tri,ex=ex,n=fn);bpy.ops.wm.save_as_mainfile(filepath=S+'hd2/b.blend')
