import {T,V} from './prismari-craft.js';
import {bakeStatic} from './static-mesh.js';

// One rigid assembly can move as a group. Do not merge anything attached
// later (the lifts, pendants, animated stone or levitation effects).
export function rigidIsland(node){
  const batches=new Map();
  for(const part of node.children){
    if(!part.isMesh||part.isInstancedMesh||part.material.transparent||part.userData.keepSep)continue;
    const key=part.material.uuid+!!part.userData.noShadow;
    if(!batches.has(key))batches.set(key,[]);
    batches.get(key).push(part);
  }
  for(const parts of batches.values()){
    if(parts.length<2)continue;
    const geometry=bakeStatic(parts);if(!geometry)continue;
    const mesh=new T.Mesh(geometry,parts[0].material);
    mesh.userData.noShadow=!!parts[0].userData.noShadow;
    node.remove(...parts);node.add(mesh);
  }
}
function movingBatch(parent,ctx,name,geo,material,count,centre,radius,put){
  const batch=new T.InstancedMesh(geo,material,count);batch.name=name;
  const proxy=new T.Object3D();
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  batch.boundingSphere=new T.Sphere(centre,radius);
  batch.userData.noShadow=true;batch.raycast=()=>{};
  parent.add(batch);
  const anchor=parent.localToWorld(centre.clone());
  function tick(time){
    const limit=2100+radius;
    batch.visible=ctx.camera.position.distanceToSquared(anchor)<limit*limit;
    if(!batch.visible)return;
    for(let i=0;i<count;i++){
      put(proxy,i,time);proxy.updateMatrix();batch.setMatrixAt(i,proxy.matrix);
    }
    batch.instanceMatrix.needsUpdate=true;
  }
  tick(0);ctx.anim.push(tick);
}
export function islandDrift(g,ctx,isle,rng,cx,cy,cz,mat){
  const orbit=Array.from({length:16},()=>[1.5+rng()*3,rng()*6.283,46+rng()*20,-10-rng()*46,.05+rng()*.08]);
  ctx.anim.push(t=>{isle.position.y=cy+Math.sin(t*.5)*3;isle.rotation.y=Math.sin(t*.11)*.08});
  movingBatch(g,ctx,'Orbiting stone',new T.DodecahedronGeometry(),mat,16,V(cx,cy-33,cz),82,
    (m,i,t)=>{
      const [size,a0,r,y,speed]=orbit[i],a=a0+t*speed;
      m.position.set(cx+Math.cos(a)*r,cy+y+Math.sin(t*.7+a0)*2,cz+Math.sin(a)*r);
      m.scale.setScalar(size);m.rotation.set(t*speed*3,a,0);
    });
}
export function hoist(g,ctx,pad,top,mat){
  movingBatch(g,ctx,'Ashlar blocks in transit',new T.BoxGeometry(5,3.2,3.2),mat,5,
    pad.clone().lerp(top,.5),pad.distanceTo(top)*.5+11,(m,i,t)=>{
      const f=(t*.05+i/5)%1;
      m.position.copy(pad).lerp(top,f);m.position.y+=Math.sin(f*Math.PI)*6;
      m.rotation.set(Math.sin(t+i)*.3,t*.4+i,Math.cos(t*.8+i)*.3);
      m.scale.setScalar(Math.min(1,f*8,(1-f)*8));
    });
}
