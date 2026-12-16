import * as T from 'three';
import { Relief } from './relief.js';

// Keep each run of stonework, metal or luminous glass in a single indexed buffer.
// In the local frame +z points towards the viewer and +y is always up.
export const TAU=Math.PI*2, sin=Math.sin, cos=Math.cos, pi=Math.PI;
export function seed(n) {
  return ()=>{ n=(Math.imul(n,1664525)+1013904223)>>>0; return n/4294967296; };
}
const up=new T.Vector3(0,1,0), dir=new T.Vector3(), rot=new T.Quaternion();
const shape=new Map();
function primitive(n,make){
  if(!shape.has(n))shape.set(n,make());
  return shape.get(n);
}
export class Carving extends Relief {
  constructor(group,name,finish='',shadow=false) {
    super(group,name,finish==='lit'?'':finish,{roughness:.82},shadow);
    if(finish==='lit')this.material=new T.MeshBasicMaterial({vertexColors:true,name});
  }
  beam(c,a,b,w,d=w){
    dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    const length=dir.length(); if(length<1e-4)return;
    rot.setFromUnitVectors(up,dir.normalize());
    this.block(c,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,w,length,d,rot);
  }
  cone(c,x,y,z,r,h,sides=8,taper=0,ry=0){
    this.put(primitive('spire'+sides+':'+taper,()=>new T.CylinderGeometry(taper,1,1,sides)),
      c,x,y,z,r,Math.abs(h),r,h<0?pi:0,ry);
  }
  hoop(c,x,y,z,r,t,ry=0,rx=0,n=24,arc=TAU){
    // Tubes with constant aspect ratio share a template.
    const q=Math.max(1,Math.round(t/r*500));
    const a=primitive('ring'+n+':'+q+':'+arc,()=>new T.TorusGeometry(1,q/500,5,n,arc));
    this.put(a,c,x,y,z,r,r,r,new T.Quaternion().setFromEuler(new T.Euler(rx,ry,0,'YXZ')));
  }
  // Axis-aligned in this frame even if the building faces down a diagonal canal.
  at(x,y,z,ry=0) {
    const a=cos(ry),b=sin(ry),p=(u,v,w)=>[x+u*a+w*b,y+v,z+w*a-u*b];
    const block=(c,u,v,w,X,Y,Z,rz=0,rx=0)=>this.block(c,...p(u,v,w),X,Y,Z,
      (rz||rx)?new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz,'YXZ')):0,ry);
    const beam=(c,A,B,width,depth)=>this.beam(c,p(...A),p(...B),width,depth);
    const rod=(c,A,B,width,n=6)=>this.rod(c,p(...A),p(...B),width,n);
    const post=(c,u,v,w,r,h,n=8)=>this.drum(c,...p(u,v,w),r,h,n,0,ry);
    const wheel=(c,u,v,w,r,t,n=20,arc=TAU)=>this.hoop(c,...p(u,v,w),r,t,ry,0,n,arc);
    const gem=(c,u,v,w,r,h=r,d=r)=>this.gem(c,...p(u,v,w),r,h,d,ry);
    const cap=(c,u,v,w,r,h,n=8,taper=0)=>this.cone(c,...p(u,v,w),r,h,n,taper,ry);
    const arch=(c,u,v,w,r,t,d,parts=11,trim=c)=>{
      const h=pi/parts;
      for(let i=0;i<parts;i++){
        const theta=(i+.5)*h,keystone=i*2+1===parts;
        block(keystone?trim:c,u+r*cos(theta),v+r*sin(theta),w,t*(keystone?1.36:1),2*r*Math.tan(.5*h)*.99,d*(keystone?1.13:1),theta);
      }
    };
    return {p,block,beam,rod,post,wheel,gem,cap,arch};
  }
}
export function lamps(root,name,range=1.55){
  const kit=new Carving(root,name,'lit');
  kit.material.color.setScalar(range);
  return kit;
}
export function group(parent,name,x=0,y=0,z=0,ry=0){
  const g=new T.Group();g.name=name;g.position.set(x,y,z);g.rotation.y=ry;parent.add(g);return g;
}
// Faces the camera, remains depth-tested against the masonry and fades at close range.
export function halos(parent,name,spots,scale,strength=1) {
  if(!spots.length)return;
  const geo=new T.BufferGeometry(),xyz=[],color=[],size=[],c=new T.Color();
  for(const [x,y,z,w,tint,k=1] of spots){
    xyz.push(x,y,z);c.set(tint).multiplyScalar(k*strength);
    color.push(c.r,c.g,c.b);size.push(w);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('tone',new T.Float32BufferAttribute(color,3));
  geo.setAttribute('width',new T.Float32BufferAttribute(size,1));
  const mat=new T.ShaderMaterial({depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    uniforms:{uScale:scale},
    vertexShader:`uniform float uScale;attribute float width;attribute vec3 tone;varying vec3 tint;
    void main(){
      vec4 mv=modelViewMatrix*vec4(position,1.);
      float s=width*uScale/max(1.,-mv.z);
      tint=tone*smoothstep(.5,4.,s)*smoothstep(.5,1.3,-mv.z/width);
      gl_PointSize=clamp(s,1.,146.);gl_Position=projectionMatrix*mv;
    }`,
    fragmentShader:`varying vec3 tint;void main(){
      vec2 uv=gl_PointCoord*2.-1.;float f=max(0.,1.-dot(uv,uv));
      gl_FragColor=vec4(tint,f*f*f*(.085+.46*f*f*f*f*f));
    }`});
  const points=new T.Points(geo,mat);points.name=name;points.raycast=()=>{};
  points.renderOrder=3;parent.add(points);return points;
}
