import * as T from 'three';

// Only the mouth of the shaft can be seen from the main map below campus.
// Cull against its opening, not the two-mile bounding sphere behind the rock.
const clip=new T.Frustum(),pv=new T.Matrix4(),person=new T.Sphere(new T.Vector3(),7);
export function areaBounds(area,points,margin,floor,top){
  const box=new T.Box3(),p=new T.Vector3();
  for(const [x,z] of points) box.expandByPoint(p.set(x,0,z));
  box.min.y=floor;box.max.y=top;
  box.min.x-=margin;box.min.z-=margin;box.max.x+=margin;box.max.z+=margin;
  area.bounds=box;
}
export function visibleDepths(under,camera){
  clip.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const inside=!!under.shaft;
  for(const area of under.areas){
    let visible=inside?area.shaft:clip.intersectsBox(area.bounds);
    if(visible&&area.shaft&&!inside){
      const v=camera.position;
      // The first gallery lies 30 below the opening. A shallow sight line
      // cannot reach it through the rim from a different district.
      const span=area.bounds.max.distanceTo(area.bounds.min);
      const horizontal=Math.hypot(v.x-area.x,v.z-area.z);
      if(v.y<=0||horizontal>span*(.65+v.y/29))visible=false;
    }
    if(area.marker)area.marker.visible=visible;
    if(!area.build)area.root.visible=visible;
  }
  if(under.shaftCrew)under.shaftCrew.visible=inside;
  // A digging camp is visible through the shaft's lower galleries only.
  if(under.pitCamp)under.pitCamp.visible=inside&&camera.position.y<-2100;
}
export function present(camera,x,y,z){
  person.center.set(x,y+1.75,z);
  return person.center.distanceToSquared(camera.position)<520*520 && clip.intersectsSphere(person);
}

// Keep indexed masonry indexed. The old path expanded every cylinder, carved
// skull and paving block into separate triangles before merging the copies.
export function mergeUnder(group,mat,list){
  // Long galleries can extend far behind a close camera. Avoid a single
  // campus-sized draw for their most expensive opaque materials.
  if(!mat.transparent && list.length>=120){
    let count=0,lo=Infinity,hi=-Infinity;
    for(const geo of list){
      const pos=geo.attributes.position;
      if(!pos.count)continue;
      count+=geo.index?.count??pos.count;
      const x=pos.getX(0);lo=Math.min(x,lo);hi=Math.max(x,hi);
    }
    if(count>128000&&hi-lo>440){
      const cells=Array.from({length:Math.min(6,Math.ceil((hi-lo)/260))},()=>[]);
      for(const geo of list){
        const pos=geo.attributes.position;
        if(pos.count)cells[Math.min(cells.length-1,Math.floor(cells.length*(pos.getX(0)-lo)/(hi-lo)))].push(geo);
      }
      for(const cell of cells)if(cell.length)mergeRun(group,mat,cell);
      return;
    }
  }
  mergeRun(group,mat,list);
}
function mergeRun(group,mat,list){
  const fields=['position','normal','uv'];
  for(let start=0;start<list.length;start+=4000){
    const end=Math.min(start+4000,list.length);
    let vertices=0,count=0;
    for(let i=start;i<end;i++){
      const src=list[i];vertices+=src.attributes.position.count;
      count+=src.index?.count??src.attributes.position.count;
    }
    if(!count) continue;
    const out=new T.BufferGeometry();
    for(const field of fields){
      const dim=field==='uv'?2:3,buffer=new Float32Array(vertices*dim);
      let at=0;
      for(let i=start;i<end;i++){
        const src=list[i],attr=src.attributes[field];
        if(attr){
          if(attr.itemSize===dim && attr.array instanceof Float32Array && !attr.isInterleavedBufferAttribute)
            buffer.set(attr.array,at);
          else for(let j=0;j<attr.count;j++){
            buffer[at+j*dim]=attr.getX(j);buffer[at+j*dim+1]=attr.getY(j);
            if(dim===3)buffer[at+j*dim+2]=attr.getZ(j);
          }
        }
        at+=src.attributes.position.count*dim;
      }
      out.setAttribute(field,new T.BufferAttribute(buffer,dim));
    }
    const ix=vertices<65535?new Uint16Array(count):new Uint32Array(count);
    let n=0,base=0;
    for(let i=start;i<end;i++){
      const src=list[i],ind=src.index,sz=src.attributes.position.count;
      if(ind)for(let j=0;j<ind.count;j++)ix[n++]=ind.array[j]+base;
      else for(let j=0;j<sz;j++)ix[n++]=j+base;
      base+=sz;
    }
    out.setIndex(new T.BufferAttribute(ix,1));
    const m=new T.Mesh(out,mat);m.raycast=()=>{};group.add(m);
  }
}

// A soft column with feathered edges and a vanishing upper end. No hard
// cylindrical cap across the city, and nothing to intercept a hex click.
export function skylight(color,x,y,z){
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{tint:{value:new T.Color(color)}},
    vertexShader:`varying vec3 norm,eye;varying float h;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);eye=-p.xyz;
      norm=normalMatrix*normal;h=uv.y;gl_Position=projectionMatrix*p;
    }`,
    fragmentShader:`varying vec3 norm,eye;varying float h;uniform vec3 tint;
    void main(){
      float f=max(0.,dot(normalize(eye),normalize(norm)));
      float fade=(1.-smoothstep(.06,1.,h))*smoothstep(.0,.035,h);
      float k=f*f;float edge=k*k;
      gl_FragColor=vec4(tint,fade*(.045*k+.097*edge+.076*edge*edge*edge)*smoothstep(28.,135.,length(eye)));
    }`
  });
  const m=new T.Mesh(new T.CylinderGeometry(33,14,195,24,1,true),mat);
  m.position.set(x,y+97.5,z);m.raycast=()=>{};m.name='Light from the surface';return m;
}

// Most of the small ossuary skulls are smaller than a few pixels. Keep the
// source sculpt close up, reuse one mesh per neighbourhood, and use the same
// ivory silhouette with its inset jaw for a distant wall instead of spheres.
let distantSkull;
export function skullCarvings(root,source){
  const batches=new Map(),o=new T.Object3D();
  function add(scale,mat,x,y,z,ry){
    const cx=Math.round(x/152)*152,cz=Math.round(z/152)*152;
    const key=[cx,cz,mat.id,scale>2].join('/');
    if(!batches.has(key))batches.set(key,{cx,cz,mat,scale,matrix:[]});
    const part=batches.get(key);
    o.position.set(x-cx,y,z-cz);o.rotation.set(0,ry,0);o.scale.setScalar(scale);o.updateMatrix();
    part.matrix.push(o.matrix.clone());
  }
  function finish(){
    if(!batches.size)return;
    if(!distantSkull){
      distantSkull=new T.IcosahedronGeometry(.56,0);
      const p=distantSkull.attributes.position;
      for(let j=0;j<p.count;j++){
        const f=p.getY(j)<-.13?.63:.9;
        p.setXYZ(j,p.getX(j)*.99,.51+p.getY(j),p.getZ(j)*f);
      }
      distantSkull.computeVertexNormals();
    }
    for(const part of batches.values()){
      const lod=new T.LOD();lod.name='Ossuary relief';lod.raycast=()=>{};
      lod.position.set(part.cx,20,part.cz);root.add(lod);
      function mesh(geo){
        const m=new T.InstancedMesh(geo,part.mat,part.matrix.length);
        part.matrix.forEach((matrix,i)=>m.setMatrixAt(i,matrix));
        m.position.y=-20;m.raycast=()=>{};m.computeBoundingSphere();return m;
      }
      lod.addLevel(mesh(source.geo),0);
      lod.addLevel(mesh(distantSkull),part.scale*88+77,.12);
    }
    batches.clear();
  }
  return {add,finish};
}
