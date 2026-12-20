import * as T from 'three';

// Small repeated details are collected into one draw per primitive/finish.
// Colours are sRGB paint values; illumination is controlled independently.
export const night={value:0}, twilight={value:0};
const shapes=new Map();
const shape=(key,fn)=>{if(!shapes.has(key))shapes.set(key,fn());return shapes.get(key)};
const yAxis=new T.Vector3(0,1,0);
export const tau=Math.PI*2;
export const point=(x,y,z)=>new T.Vector3(x,y,z);
export function workshop(parent,name='Campus detail'){
 const rows=new Map(),pose=new T.Object3D();
 function emit(g,c,p,s,r,finish='stone'){
    pose.position.fromArray(p);pose.scale.fromArray(s);
    if(r?.isQuaternion)pose.quaternion.copy(r);else if(Array.isArray(r))pose.rotation.set(...r);else pose.rotation.set(0,r||0,0);
    pose.updateMatrix();
    const key=g.uuid+finish;
    if(!rows.has(key))rows.set(key,{g,finish,items:[]});
    rows.get(key).items.push([pose.matrix.clone(),c]);
 }
 function box(c,x,y,z,w,h,d,rot,f){emit(shape('box',()=>new T.BoxGeometry()),c,[x,y,z],[w,h,d],rot,f)}
 function cyl(c,x,y,z,bot,top,h,n=8,rot=0,f){
    const ratio=Math.round(top/bot*1000)/1000;
    emit(shape('col'+ratio+'x'+n,()=>new T.CylinderGeometry(ratio,1,1,n)),c,[x,y,z],[bot,h,bot],rot,f);
 }
 function bead(c,x,y,z,w,h=w,d=w,rot=0,f,detail=0){
    emit(shape('bead'+detail,()=>new T.IcosahedronGeometry(1,detail)),c,[x,y,z],[w,h,d],rot,f);
 }
 function bar(c,a,b,r,top=r,n=6,f){
   const v=point(...b).sub(point(...a)),len=v.length();if(len<.001)return;
   cyl(c,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,top,len,n,new T.Quaternion().setFromUnitVectors(yAxis,v.normalize()),f);
 }
 function band(c,x,y,z,r,t,rot=[Math.PI/2,0,0],f,n=24){
   const k=Math.round(1000*t/r)/1000;
   emit(shape('band'+k+':'+n,()=>new T.TorusGeometry(1,k,5,n)),c,[x,y,z],[r,r,r],rot,f);
 }
 // Sparse custom shapes are merged in small batches, dense repeated ones instanced.
 function finish(){
   const group=new T.Group();group.name=name;parent.add(group);
   const paints={stone:new T.MeshStandardMaterial({roughness:.77}),metal:new T.MeshStandardMaterial({roughness:.36,metalness:.48}),lamp:new T.MeshBasicMaterial({toneMapped:false}),matte:new T.MeshStandardMaterial({roughness:.88,flatShading:true})};
   const sparse=new Map();
   for(const {g,items,finish} of rows.values()){
     if(items.length<36){if(!sparse.has(finish))sparse.set(finish,[]);sparse.get(finish).push([g,items]);continue}
     const m=new T.InstancedMesh(g,paints[finish],items.length);
     items.forEach(([a,c],i)=>{m.setMatrixAt(i,a);m.setColorAt(i,new T.Color(c))});
     m.raycast=()=>{};m.name=name+' '+finish;m.castShadow=finish!=='lamp';m.receiveShadow=m.castShadow;group.add(m);
   }
   for(const [f,batches] of sparse){
     const pos=[],col=[],nor=[],idx=[],v=new T.Vector3(),nm=new T.Matrix3();
     for(const [g,items] of batches){
       const a=g.attributes;
       for(const [matrix,color] of items){
         const base=pos.length/3,c=new T.Color(color);nm.getNormalMatrix(matrix);
         for(let i=0;i<a.position.count;i++){
           v.fromBufferAttribute(a.position,i).applyMatrix4(matrix);pos.push(v.x,v.y,v.z);
           v.fromBufferAttribute(a.normal,i).applyNormalMatrix(nm);nor.push(v.x,v.y,v.z);col.push(c.r,c.g,c.b);
         }
         if(g.index)for(const i of g.index.array)idx.push(i+base);
         else for(let i=0;i<a.position.count;i++)idx.push(i+base);
       }
     }
     const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setIndex(idx);
     const m=paints[f].clone();m.vertexColors=true;
     const o=new T.Mesh(g,m);o.name=name+' '+f;o.raycast=()=>{};o.castShadow=f!=='lamp';o.receiveShadow=o.castShadow;group.add(o);
   }
   rows.clear();return group;
 }
 return {box,cyl,bar,band,bead,emit,finish};
}
// Small additive glints. Radii are measured in the model's own space.
export function lights(parent,list,time,day=.45,max=1800,noise=.09){
 if(!list.length)return;
 const g=new T.BufferGeometry(),p=[],c=[],f=[];
 list.forEach(([x,y,z,r,paint,mul=1],i)=>{
   const v=new T.Color(paint);p.push(x,y,z);c.push(v.r*mul,v.g*mul,v.b*mul);f.push(r,(i*2.417)%tau);
 });
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('shade',new T.Float32BufferAttribute(c,3));g.setAttribute('sizePhase',new T.Float32BufferAttribute(f,2));
 const m=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{uTime:time,uDark:night,uDay:{value:day},uHeight:{value:900},uRange:{value:max},uNoise:{value:noise}},
  vertexShader:`attribute vec3 shade;attribute vec2 sizePhase;uniform float uTime,uDay,uDark,uHeight,uRange,uNoise;varying vec3 v;
   void main(){vec4 eye=modelViewMatrix*vec4(position,1.);
     float t=uTime+sizePhase.y*6.;float d=-eye.z;
     float weight=(1.-smoothstep(.69*uRange,uRange,d))*mix(uDay,1.,uDark)*(1.+uNoise*(sin(t*4.7)+.4*sin(t*12.1)));
     float sz=sizePhase.x*length(modelMatrix[0].xyz)*uHeight*projectionMatrix[1][1]/max(.1,d);
     gl_Position=projectionMatrix*eye;gl_PointSize=clamp(sz,1.,215.);v=shade*weight*min(sz*.33,1.);}`,
  fragmentShader:`varying vec3 v;void main(){float d=length(gl_PointCoord-.5)*2.;float a=max(0.,1.-d);gl_FragColor=vec4(v*(.34*a*a*a+.83*pow(a,12.)),1.);}`});
 const o=new T.Points(g,m);o.frustumCulled=true;o.raycast=()=>{};o.renderOrder=4;
 o.onBeforeRender=r=>{m.uniforms.uHeight.value=r.domElement.height};parent.add(o);return o;
}
export function pools(parent,list,day=.26){
 if(!list.length)return;
 const g=new T.PlaneGeometry(1,1);g.rotateX(-Math.PI/2);
 const m=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   uniforms:{uDark:night,uDay:{value:day}},
   vertexShader:`varying vec2 v;varying vec3 c;void main(){v=uv*2.-1.;c=instanceColor;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec2 v;varying vec3 c;uniform float uDark,uDay;void main(){float n=max(0.,1.-dot(v,v));gl_FragColor=vec4(c*n*n*n*mix(uDay,1.,uDark),1.);}`});
 const o=new T.InstancedMesh(g,m,list.length),a=new T.Object3D();
 list.forEach(([x,y,z,w,d,paint,power=1,angle=0],i)=>{a.position.set(x,y,z);a.rotation.y=angle;a.scale.set(w,1,d);a.updateMatrix();o.setMatrixAt(i,a.matrix);o.setColorAt(i,new T.Color(paint).multiplyScalar(power))});
 o.raycast=()=>{};o.renderOrder=1;parent.add(o);return o;
}
export function layer(parent,name,at,angle=0){
 const o=new T.Group();o.name=name;o.position.fromArray(at);o.rotation.y=angle;parent.add(o);return o;
}
export function nearby(obj,camera,anim,radius,distance,update){
 const center=new T.Vector3();obj.getWorldPosition(center);
 let last=0;
 anim.push((time,dt)=>{
  const range=camera.position.distanceTo(center)-radius;
  obj.visible=range<distance;
  if(!obj.visible)return;
  if(update && (range<distance*.62||time-last>.06||time<last)){last=time;update(time,dt,range)}
 });
 return obj;
}
