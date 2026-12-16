import { BufferAttribute, BufferGeometry, Matrix3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Weld only freshly merged static triangle soup. All components are compared
// at the same 1e-4 precision as mergeVertices, so hard edges, leaf colours
// and UV seams remain separate. The input arrays are private scratch space.
export function weldParts(parts) {
  const geo=mergeGeometries(parts);
  const channels=Object.values(geo.attributes),pos=geo.attributes.position,n=pos.count;
  if(n<1024 || Object.keys(geo.morphAttributes).length || pos.itemSize!==3 ||
     channels.some(a=>a.normalized || !(a.array instanceof Float32Array) ||
       a.isInterleavedBufferAttribute || a.count!==n)) return mergeVertices(geo);

  // Hash positions into open-addressed slots. A position collision is only
  // a candidate: normals, colours and every other attribute must match too.
  const xyz=pos.array, size=2**Math.ceil(Math.log2(n*1.5)), mask=size-1;
  const slots=new Uint32Array(size),original=new Uint32Array(n);
  // Already-indexed vines reuse each source vertex many times. Memorize the
  // first encounter so the hash and collision checks run once per vertex.
  const src=geo.index?.array, remap=src?new Uint32Array(n):null;
  const indices=new Uint32Array(src?src.length:n);
  const quantize=x=>(x*10000+.5)|0;
  function same(a,b) {
    for(const {array,itemSize} of channels) {
      for(let j=0;j<itemSize;j++){
        if(quantize(array[a*itemSize+j])!==quantize(array[b*itemSize+j]))return false;
      }
    }
    return true;
  }
  let used=0;
  for(let k=0;k<indices.length;k++) {
    const i=src?src[k]:k;
    if(remap&&remap[i]){ indices[k]=remap[i]-1;continue; }
    const p=i*3;
    let slot=(Math.imul(quantize(xyz[p]),73856093)^Math.imul(quantize(xyz[p+1]),19349663)^
      Math.imul(quantize(xyz[p+2]),83492791))&mask;
    while(slots[slot]&&!same(i,original[slots[slot]-1]))slot=(slot+1)&mask;
    if(!slots[slot]){
      original[used]=i;slots[slot]=++used;
    }
    if(remap) remap[i]=slots[slot];
    indices[k]=slots[slot]-1;
  }
  for(const [name,{array,itemSize}] of Object.entries(geo.attributes)){
    const packed=new Float32Array(used*itemSize);
    for(let v=0;v<used;v++){
      const from=original[v]*itemSize;
      for(let j=0;j<itemSize;j++)packed[v*itemSize+j]=array[from+j];
    }
    geo.setAttribute(name,new BufferAttribute(packed,itemSize));
  }
  geo.setIndex(new BufferAttribute(used<=65535?new Uint16Array(indices):indices,1));
  return geo;
}


// The Thornbriar's fine silhouette matters. At table scale, retain every
// hooked thorn and every cane. Walk a sparser set of their actual rings,
// indexing the original positions, ridge colours and normals in place.
export function outlineIndex(full, parts) {
  const src=full.index.array, len=src.length, dst=new src.constructor(len);
  let start=0, end=0;
  for(const part of parts){
    if(part.type==='TubeGeometry') {
      const {radialSegments:sides,tubularSegments:rows}=part.parameters;
      const ring=(j,i)=>{
        const k=start+6*(Math.min(j,rows-1)*sides+Math.min(i,sides-1));
        return src[k+(i===sides?(j===rows?4:2):(j===rows?1:0))];
      };
      const width=Math.ceil(sides/1.84);
      for(let j=0;j<rows;j+=2)for(let i=0;i<width;i++) {
        const step=Math.min(j+2,rows),u=Math.round(i*sides/width),v=Math.round((i+1)*sides/width);
        const a=ring(j,u),b=ring(step,u),c=ring(step,v),d=ring(j,v);
        dst[end++]=a;dst[end++]=b;dst[end++]=d;
        dst[end++]=b;dst[end++]=c;dst[end++]=d;
      }
    } else {
      // Two smooth bands from the base to the bend and a fan to the tip.
      const count=part.index.count,sides=count/15;
      if(!Number.isInteger(sides)||sides<3)return null;
      const width=Math.max(3,Math.ceil(sides*.5)),tip=src[start+12*sides+1];
      for(let i=0;i<width;i++){
        const u=Math.floor(i*sides/width),v=Math.floor((i+1)*sides/width)%sides;
        const a=src[start+u*6],b=src[start+12*sides+u*3];
        const d=src[start+v*6],c=src[start+12*sides+v*3];
        dst[end++]=a;dst[end++]=b;dst[end++]=d;
        dst[end++]=b;dst[end++]=c;dst[end++]=d;
        dst[end++]=b;dst[end++]=tip;dst[end++]=c;
      }
    }
    start+=part.index.count;
  }
  if(start!==len||end>=len)return null;
  const outline=new full.constructor();
  for(const [key,attribute] of Object.entries(full.attributes))outline.setAttribute(key,attribute);
  outline.setIndex(new BufferAttribute(dst.slice(0,end),1));
  if(!full.boundingSphere)full.computeBoundingSphere();
  outline.boundingSphere=full.boundingSphere.clone();
  return outline;
}
export function useThornOutline(mesh,parts,camera,renderer,anim){
  const full=mesh.geometry, coarse=outlineIndex(full,parts);
  if(!coarse)return;
  mesh.updateWorldMatrix(true,false);
  const center=full.boundingSphere.center.clone().applyMatrix4(mesh.matrixWorld);
  const update=()=>{
    // Hysteresis avoids toggling on the boundary. Keep the full mesh if the
    // camera enters the thicket even in a short window.
    const unit=renderer.domElement.height*camera.projectionMatrix.elements[5]*.5;
    const distance=camera.position.distanceTo(center)-full.boundingSphere.radius;
    mesh.geometry=distance>Math.max(930,unit*(mesh.geometry===coarse?1.31:1.55))?coarse:full;
  };
  anim.push(update);update();
}


// Keep the original order of faces, UVs and normals, but transform each
// input vertex once. Measure first to avoid a temporary copy for each part.
// Objects without UVs keep the old separate-mesh behaviour.
export function bakeStatic(list) {
  let verts=0,corners=0;
  for(const {geometry:g} of list){
    const {position:p,normal:n,uv:t}=g.attributes;
    if(!p || !n || !t || p.itemSize!==3 || n.itemSize!==3 || t.itemSize!==2 ||
       [p,n,t].some(a=>a.normalized||a.isInterleavedBufferAttribute||!(a.array instanceof Float32Array)) ||
       n.count!==p.count || t.count!==p.count || Object.keys(g.morphAttributes).length) return null;
    verts+=p.count;corners+=g.index?.count??p.count;
  }
  const I=verts>65535?Uint32Array:Uint16Array;
  const indexed=verts*32+corners*I.BYTES_PER_ELEMENT<corners*32;
  const count=indexed?verts:corners;
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3),uvs=new Float32Array(count*2);
  const dst=indexed?new I(corners):null;
  const normalMatrix=new Matrix3();
  let base=0,idx=0;
  for(const m of list) {
    const g=m.geometry,src=g.index?.array;
    const {position:p,normal:n,uv:t}=g.attributes;
    m.updateMatrix();normalMatrix.getNormalMatrix(m.matrix);
    const num=src?src.length:p.count;
    if(dst) {
      if(src)for(let j=0;j<num;j++)dst[idx++]=src[j]+base;
      else for(let j=0;j<num;j++)dst[idx++]=j+base;
    }
    const end=dst?p.count:num;
    const e=m.matrix.elements,f=normalMatrix.elements;
    const P=p.array,N=n.array,U=t.array;
    // These are object transforms (affine). Use the same evaluation order
    // as Vector3.applyMatrix4 and applyNormalMatrix, including normalization.
    for(let j=0;j<end;j++){
      const k=!dst&&src?src[j]:j,offset=base+j,from=k*3,to=offset*3;
      const x=P[from],y=P[from+1],z=P[from+2];
      positions[to]=e[0]*x+e[4]*y+e[8]*z+e[12];
      positions[to+1]=e[1]*x+e[5]*y+e[9]*z+e[13];
      positions[to+2]=e[2]*x+e[6]*y+e[10]*z+e[14];
      const a=N[from],b=N[from+1],c=N[from+2];
      const u=f[0]*a+f[3]*b+f[6]*c,v=f[1]*a+f[4]*b+f[7]*c,w=f[2]*a+f[5]*b+f[8]*c;
      const s=1/(Math.sqrt(u*u+v*v+w*w)||1);
      normals[to]=u*s;normals[to+1]=v*s;normals[to+2]=w*s;
      uvs[offset*2]=U[k*2];uvs[offset*2+1]=U[k*2+1];
    }
    base+=end;
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new BufferAttribute(positions,3));
  geo.setAttribute('normal',new BufferAttribute(normals,3));
  geo.setAttribute('uv',new BufferAttribute(uvs,2));
  if(dst)geo.setIndex(new BufferAttribute(dst,1));
  return geo;
}
