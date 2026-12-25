# her new picture, taken from the full sculpt at twice the size; the face gets the largest share of it
import os;MAP=os.path.dirname(os.path.abspath(__file__))+'/../../'
import bpy,numpy as np
S=os.environ['SCULPTS']+'/';C=bpy.context;name='sharon'
bpy.ops.wm.open_mainfile(filepath=S+'hd2/b.blend');A=[x for x in bpy.data.objects if x.type=='ARMATURE'][0];ms=sorted((q for q in bpy.data.objects if q.type=='MESH'),key=lambda q:len(q.data.polygons));o,h=ms[-2],ms[-1]
for q in list(C.selected_objects):q.select_set(False)
C.view_layer.objects.active=o;o.select_set(True);me=o.data;gi=o.vertex_groups['head'].index;wt=np.array([max([g.weight for g in v.groups if g.group==gi] or [0]) for v in me.vertices])
nf=len(me.polygons);Vc=np.array([v.co for v in me.vertices]);tri=np.array([p.vertices[:] for p in me.polygons]);fn=np.array([p.normal for p in me.polygons]);ar=np.array([p.area for p in me.polygons]);ex=(wt[tri]>.6).all(1)&(Vc[tri][:,:,2].mean(1)>.42);HX,HY=-.12,-.06
from collections import defaultdict
ed=defaultdict(list)
for f,t3 in enumerate(tri):
    for a,b_ in((0,1),(1,2),(2,0)):ed[tuple(sorted((int(t3[a]),int(t3[b_]))))].append(f)
pr=np.array([v[:2] for v in ed.values() if len(v)==2]);g=fn*np.sqrt(ar)[:,None]
same=ex[pr[:,0]]==ex[pr[:,1]];same&=(fn[pr[:,0]]*fn[pr[:,1]]).sum(1)>-.2;pr=pr[same]
for it in range(14):
    q=g.copy()
    for k in range(3):q[:,k]+=np.bincount(pr[:,0],g[pr[:,1],k],nf)+np.bincount(pr[:,1],g[pr[:,0],k],nf)
    q/=np.maximum(np.linalg.norm(q,axis=1,keepdims=True),1e-9);q[(q*fn).sum(1)<.15]=fn[(q*fn).sum(1)<.15];g=q
D8=np.array([(0,-1,0),(0,1,0),(1,0,0),(-1,0,0),(0,0,1),(0,0,-1),(.7,-.7,0),(-.7,-.7,0),(.7,.7,0),(-.7,.7,0)],float);D8/=np.linalg.norm(D8,axis=1,keepdims=True);w=g@D8.T;w[:,6:]*=.93
for d in range(10):w[:,d]-=9*((fn@D8[d])<.12)*(w[:,d]<.9)
lab=w.argmax(1);par=np.arange(nf)
def root(a):
    while par[a]!=a:par[a]=par[par[a]];a=par[a]
    return a
for a,b_ in pr:
    if lab[a]==lab[b_]:
        a,b_=root(a),root(b_)
        if a!=b_:par[a]=b_
R_=np.array([root(a) for a in range(nf)]);ids,inv=np.unique(R_,return_inverse=True);print('ISLANDS',name,len(ids))
uv=np.zeros((nf,3,2));c_=Vc[tri].mean(1);big=np.where(ex,1.5,.86);big=np.where(ex&(c_[:,1]<HY-.052)&(c_[:,2]<.668)&(np.abs(c_[:,0]-HX)<.075),3.7,big)
for d in range(10):
    z=D8[d];u=np.cross((0,0,1),z) if abs(z[2])<.9 else np.array((1.,0,0));u/=np.linalg.norm(u);v=np.cross(z,u);m_=lab==d;uv[m_,:,0]=(Vc[tri[m_]]@u);uv[m_,:,1]=(Vc[tri[m_]]@v)
uv*=big[:,None,None]*.1;uv+=np.stack([(inv%60)*1.0,(inv//60)*1.0],-1)[:,None]
o.data.uv_layers.new(name='u');L_=np.array([p.loop_indices[:] for p in me.polygons]);fl=np.zeros((len(me.loops),2),'f');fl[L_.ravel()]=uv.reshape(-1,2);me.uv_layers[0].data.foreach_set('uv',fl.ravel())
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.select_all(action='SELECT');bpy.ops.uv.pack_islands(margin=.002,rotate=True);bpy.ops.object.mode_set(mode='OBJECT')


N=2048;mt=h.data.materials[0];nt=mt.node_tree;p=[n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'][0];l=p.inputs['Base Color'].links[0].from_socket;e=nt.nodes.new('ShaderNodeEmission');nt.links.new(l,e.inputs[0]);nt.links.new(e.outputs[0],[n for n in nt.nodes if n.type=='OUTPUT_MATERIAL'][0].inputs[0])
im=bpy.data.images.new('b',N,N);m2=bpy.data.materials.new('m');m2.use_nodes=True;t=m2.node_tree.nodes.new('ShaderNodeTexImage');t.image=im;m2.node_tree.nodes.active=t;o.data.materials.clear();o.data.materials.append(m2);[setattr(p,'material_index',0) for p in me.polygons]
sc=C.scene;sc.render.engine='CYCLES';sc.cycles.samples=2;sc.cycles.device='CPU';sc.render.threads_mode='FIXED';sc.render.threads=10
for q in list(C.selected_objects):q.select_set(False)
h.select_set(True);o.select_set(True);C.view_layer.objects.active=o;bpy.ops.object.bake(type='EMIT',use_selected_to_active=True,cage_extrusion=.010,max_ray_distance=.03,margin=10)
im.filepath_raw=S+'hd2/sharon-col.png';im.file_format='PNG';im.save();# SCULPT NORMALS: the light falls on her head as it does on the full sculpt
from mathutils.bvhtree import BVHTree
from mathutils import Vector
Mh=np.array(h.matrix_world);hv=np.empty(len(h.data.vertices)*3,'f');h.data.vertices.foreach_get('co',hv);hv=hv.reshape(-1,3)@Mh[:3,:3].T+Mh[:3,3];ht=np.empty(len(h.data.polygons)*3,'i');h.data.polygons.foreach_get('vertices',ht);ht=ht.reshape(-1,3);m_=(hv[ht][:,:,2].min(1)>0.36)&(np.abs(hv[ht][:,:,0]-(-0.12)).max(1)<.32);ids,inv=np.unique(ht[m_],return_inverse=True);tree=BVHTree.FromPolygons(hv[ids].tolist(),inv.reshape(-1,3).tolist())
NN=[v.normal.copy() for v in me.vertices];kk=0
for i,v in enumerate(me.vertices):
    if wt[i]<.75 or v.co.z<0.42:continue
    s_=Vector()
    for p,n,_,d in tree.find_nearest_range(v.co,.0032):
        if n.dot(NN[i])>-.1:s_+=n*(.0036-d)
    if s_.length>0:
        w_=min(1,(wt[i]-.75)/.15);NN[i]=(NN[i]*(1-w_)+s_.normalized()*w_).normalized();kk+=1
bpy.data.objects.remove(h)
for q in list(C.selected_objects):q.select_set(False)
me.normals_split_custom_set_from_vertices(NN);print('NORMALS',kk,len(NN));o.select_set(True);A.select_set(True);bpy.ops.export_scene.gltf(filepath=S+'hd2/sharon-raw.glb',use_selection=True,export_animations=False,export_materials='NONE',export_yup=True);print('BAKED',len(me.polygons));bpy.ops.wm.save_as_mainfile(filepath=S+'hd2/c.blend')
