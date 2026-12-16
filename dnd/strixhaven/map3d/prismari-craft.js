import * as T from 'three';
import { Relief as Batch } from './relief.js';
export { T };

// Keep the same building, materials and window positions at every distance.
// Store the largest pieces first in the index buffer. A shorter draw range
// then omits subpixel mouldings without loading a second model.
const at=new T.Vector3();
const limits=[8,4,2,1,.5,0];
function cutAtDistance(renderer,scene,camera,geometry){
  if(!camera.isPerspectiveCamera)return;
  const s=geometry.boundingSphere;
  const scale=this.matrixWorld.getMaxScaleOnAxis();
  const d=at.copy(s.center).applyMatrix4(this.matrixWorld).distanceTo(camera.position)/Math.max(1e-6,scale)-s.radius;
  const pixel=2*d/(renderer.domElement.height*camera.projectionMatrix.elements[5]);
  let i=0;
  while(i<limits.length-1&&limits[i]>pixel*1.18)i++;
  geometry.setDrawRange(0,geometry.userData.counts[i]);
}
function fullShadow(renderer,object,camera,shadowCamera,geometry){
  geometry.setDrawRange(0,geometry.index.count);
}
// Keep references to the source shapes until the batch closes. Knowing
// their final counts lets us transform straight into the packed buffers.
const turn=new T.Quaternion(),rotation=new T.Euler(),scale=new T.Vector3();
const transform=new T.Matrix4(),normals=new T.Matrix3();
const tint=new T.Color(),translation=new T.Vector3();
const sizeCache=new WeakMap();
function dimensions(geo){
  let s=sizeCache.get(geo);
  if(!s){
    if(!geo.boundingBox)geo.computeBoundingBox();
    s=geo.boundingBox.getSize(new T.Vector3());sizeCache.set(geo,s);
  }
  return s;
}
function sizeClass(geo,w,h,d){
  const s=dimensions(geo);
  const x=Math.abs(s.x*w),y=Math.abs(s.y*h),z=Math.abs(s.z*d);
  const area=Math.max(x*y,y*z,z*x);
  const score=Math.max(Math.sqrt(area),.27*Math.max(x,y,z));
  let i=0;
  while(i<limits.length-1&&score<limits[i])i++;
  return i;
}
export class Relief extends Batch {
  constructor(...args){
    super(...args);
    this.bins=limits.map(()=>[]);
    this.light=this.material.emissive.getHex()!==0;
    this.nv=0;this.ni=0;
  }
  put(g,c,x,y,z,w=1,h=1,d=1,rx=0,ry=0,rz=0){
    const i=this.light?0:sizeClass(g,w,h,d);
    // Batch.rod reuses a scratch quaternion. Preserve this part's rotation.
    this.bins[i].push({g,c,x,y,z,w,h,d,rx:rx?.isQuaternion?rx.clone():rx,ry,rz});
    this.nv+=g.attributes.position.count;
    this.ni+=g.index?g.index.count:g.attributes.position.count;
  }
  mount(){
    if(!this.nv)return;
    const pos=new Float32Array(this.nv*3);
    const nor=new Int16Array(pos.length),col=new Uint16Array(pos.length);
    const uv=this.material.map?new Float32Array(this.nv*2):null;
    const index=this.nv>=65535?new Uint32Array(this.ni):new Uint16Array(this.ni);
    const counts=[];let n=0,k=0;
    for(const parts of this.bins){
      for(const {g,c,x,y,z,w,h,d,rx,ry,rz} of parts){
        const a=g.attributes,offset=n;
        const q=rx?.isQuaternion?rx:turn.setFromEuler(rotation.set(rx,ry,rz));
        transform.compose(translation.set(x,y,z),q,scale.set(w,h,d));
        normals.getNormalMatrix(transform);
        tint.set(c);
        const r=Math.round(Math.min(1,tint.r)*65535),green=Math.round(Math.min(1,tint.g)*65535),b=Math.round(Math.min(1,tint.b)*65535);
        const src=a.position.array,N=a.normal.array,tex=a.uv?.array;
        const e=transform.elements,L=normals.elements;
        // The source pieces are ordinary, non-interleaved THREE primitives.
        // Transform first, then normalize and quantize each normal once.
        for(let m=0;m<src.length;m+=3,n++){
          const i=3*n,xx=src[m],yy=src[m+1],zz=src[m+2];
          pos[i]=e[0]*xx+e[4]*yy+e[8]*zz+e[12];
          pos[i+1]=e[1]*xx+e[5]*yy+e[9]*zz+e[13];
          pos[i+2]=e[2]*xx+e[6]*yy+e[10]*zz+e[14];
          const nx=N[m],ny=N[m+1],nz=N[m+2];
          const vx=L[0]*nx+L[3]*ny+L[6]*nz,vy=L[1]*nx+L[4]*ny+L[7]*nz,vz=L[2]*nx+L[5]*ny+L[8]*nz;
          const len=32767/(Math.sqrt(vx*vx+vy*vy+vz*vz)||1);
          nor[i]=Math.round(vx*len);nor[i+1]=Math.round(vy*len);nor[i+2]=Math.round(vz*len);
          col[i]=r;col[i+1]=green;col[i+2]=b;
        }
        if(uv&&tex)uv.set(tex,offset*2);
        if(g.index){
          const idx=g.index.array;
          for(let m=0;m<idx.length;m++)index[k++]=offset+idx[m];
        }else for(let m=offset;m<n;m++)index[k++]=m;
      }
      counts.push(k);parts.length=0;
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(pos,3));
    geo.setAttribute('normal',new T.BufferAttribute(nor,3,true));
    geo.setAttribute('color',new T.BufferAttribute(col,3,true));
    if(uv)geo.setAttribute('uv',new T.BufferAttribute(uv,2));
    geo.setIndex(new T.BufferAttribute(index,1));
    const mesh=new T.Mesh(geo,this.material);
    mesh.name=this.name;mesh.userData.keepSep=true;mesh.userData.noShadow=!this.shadow;
    if(k>=1800&&counts[0]<k){
      geo.userData.counts=counts;
      geo.computeBoundingSphere();
      mesh.onBeforeRender=cutAtDistance;
      mesh.onBeforeShadow=fullShadow;
    }
    this.group.add(mesh);
    return mesh;
  }
}

export const TAU=Math.PI*2, PI=Math.PI, cos=Math.cos, sin=Math.sin;
export const clamp=t=>Math.min(1,Math.max(0,t));
export const rand=seed=>()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
export const V=(...v)=>new T.Vector3(...v);
export const unitRock=new T.DodecahedronGeometry(1,0);
export const rock2=new T.IcosahedronGeometry(1,1);
export const cone=new T.ConeGeometry(1,1,6);
export const tri=new T.ConeGeometry(1,1,4);
export const oct=new T.OctahedronGeometry(1);
export const polar=(a,r,y,x=0,z=0)=>[x+r*sin(a),y,z+r*cos(a)];
export const group=(p,name,x=0,y=0,z=0,turn=0)=>{
  const c=new T.Group(); c.name=name;c.position.set(x,y,z);c.rotation.y=turn;p.add(c);return c;
};
export const mount=(...batches)=>batches.forEach(b=>b.mount());
export function detail(parent,ctx,name,r=640,y=0){
  const g=group(parent,name),p=V(0,y,0);
  parent.localToWorld(p);
  ctx.anim.push(()=>{const d=ctx.camera.position.distanceToSquared(p);g.visible=d<r*r*(g.visible?1.16:1)});
  return g;
}
export function beam(b,c,a,z,w,d=w){
  const v=V(...z).sub(V(...a)),len=v.length(); if(len<.0001)return;
  b.block(c,(a[0]+z[0])/2,(a[1]+z[1])/2,(a[2]+z[2])/2,w,len,d,
    new T.Quaternion().setFromUnitVectors(V(0,1,0),v.normalize()));
}
export function spike(b,c,a,z,r,n=6){
  const v=V(...z).sub(V(...a)),len=v.length(); if(len<.0001)return;
  b.put(n===4?tri:cone,c,(a[0]+z[0])/2,(a[1]+z[1])/2,(a[2]+z[2])/2,r,len,r,
    new T.Quaternion().setFromUnitVectors(V(0,1,0),v.normalize()));
}
export function glass(parent,name,intensity=.52,emissive=0xff8e30){
  return new Relief(parent,name,'',{roughness:.27,metalness:.25,emissive,emissiveIntensity:intensity},false);
}
export function geo(data,idx){
  const g=new T.BufferGeometry();
  for(const [name,[arr,stride]] of Object.entries(data))g.setAttribute(name,new T.Float32BufferAttribute(arr,stride));
  if(idx)g.setIndex(ArrayBuffer.isView(idx)?new T.BufferAttribute(idx,1):idx);return g;
}
export function mesh(parent,geometry,material,name,decorative=false){
  const m=new T.Mesh(geometry,material);
  m.name=name;m.userData.keepSep=true;
  if(decorative){m.userData.noShadow=true;m.raycast=()=>{};}
  parent.add(m);return m;
}
// Access the attached material on the first draw. addThing clones materials
// for selection highlighting after construction, including their uniforms.
export function bindClock(m,ctx) {
  m.onBeforeRender=()=>{
    m.material.uniforms.uTime=ctx.time;
    if(m.material.uniforms.uGrain)m.material.uniforms.uGrain.value=texture();
    if (m.material.uniforms.uScale)m.material.uniforms.uScale=ctx.pixels;
    m.onBeforeRender=()=>{};
  };
  return m;
}
export function cloth(parent,name,ctx,attributes,idx,vertexShader,fragmentShader,extra={},opts={}) {
  const g=geo(attributes,idx);
  const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:{uTime:ctx.time,...extra},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,...opts});
  mat.forceSinglePass=true;
  return bindClock(mesh(parent,g,mat,name,true),ctx);
}
export function particles(parent,name,ctx,attributes,vertexShader,fragmentShader,centre,radius,opts={}){
  const g=geo(attributes);g.boundingSphere=new T.Sphere(V(...centre),radius);
  const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:{uTime:ctx.time,uScale:ctx.pixels},
    transparent:true,depthWrite:false,...opts});
  const points=new T.Points(g,mat);points.raycast=()=>{};points.name=name;
  parent.add(points);return points;
}
let noiseMap;
// Tileable, mipmapped value noise. Different channels carry broad rolls,
// turbulent detail, and thread-scale breakup across the whole district.
export function texture(){
  if(noiseMap)return noiseMap;
  const S=256, data=new Uint8Array(S*S*4), dice=rand(94137);
  for(let octave=0;octave<3;octave++){
    const k=[7,21,72][octave],grid=Float32Array.from({length:k*k},()=>dice());
    for(let j=0;j<S;j++)for(let i=0;i<S;i++){
      let u=i*k/S,v=j*k/S;const x=Math.floor(u),y=Math.floor(v),x1=(x+1)%k,y1=(y+1)%k;
      u-=x;v-=y;u=u*u*(3-2*u);v=v*v*(3-2*v);
      const a=(1-u)*grid[y*k+x]+u*grid[y*k+x1],b=(1-u)*grid[y1*k+x]+u*grid[y1*k+x1];
      const index=4*(j*S+i);data[index+octave]=Math.round(255*((1-v)*a+v*b));data[index+3]=255;
    }
  }
  noiseMap=new T.DataTexture(data,S,S);
  noiseMap.wrapS=noiseMap.wrapT=T.RepeatWrapping;noiseMap.magFilter=T.LinearFilter;
  noiseMap.minFilter=T.LinearMipmapLinearFilter;noiseMap.generateMipmaps=true;noiseMap.needsUpdate=true;
  return noiseMap;
}
export function tube(b,c,points,r,segments=20,sides=5){
  b.put(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>V(...p))),segments,r,sides),c,0,0,0);
}
export function glowTexture(){
  return {uGrain:{value:texture()}};
}
