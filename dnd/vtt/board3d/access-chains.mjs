import * as THREE from 'three';

// Optional map-authored hanging access, separate from the pick meshes.
// Rings are instanced and grouped by height for the same cutaway as the art.
export function addAccessChains(view,chains,levels){
  if(!chains?.length)return;
  const links=new Map(),fittings=new Map(),parts=[];
  const ordered=levels.map((l,i)=>({z:l.height,i})).sort((a,b)=>b.z-a.z);
  for(const c of chains){
    const span=c.top-c.bottom,count=Math.min(256,Math.ceil(span/.135));
    if(count<=0||span>36)continue;
    const level=ordered.find(l=>c.seat>=l.z-.01)?.i??0;
    if(!fittings.has(level))fittings.set(level,[]);
    fittings.get(level).push(c);
    for(let i=0;i<count;i++){
      const z=c.top-(i+.5)*span/count,level=ordered.find(l=>z>=l.z-.01)?.i??0;
      if(!links.has(level))links.set(level,[]);
      links.get(level).push({x:c.x,y:c.y,z,turn:i%2,scale:span/count/.135,end:i===0||i===count-1});
    }
  }
  if(!fittings.size)return;
  const geometry=new THREE.TorusGeometry(.061,.016,6,14);
  const mat=new THREE.MeshStandardMaterial({color:0xffffff,metalness:.46,roughness:.41});
  const obj=new THREE.Object3D();
  for(const [level,items] of links){
    const mesh=new THREE.InstancedMesh(geometry,mat,items.length);
    mesh.name='Climbable chain';
    for(const [i,link] of items.entries()){
      obj.position.set(link.x,link.z,link.y);
      obj.rotation.set(0,.32+link.turn*Math.PI/2,0);
      obj.scale.set(link.end?1.22:1,1.53*link.scale,1);obj.updateMatrix();
      mesh.setMatrixAt(i,obj.matrix);
      mesh.setColorAt(i,new THREE.Color(link.end?0xc08e4b:link.turn?0x6e645e:0x49444a));
    }
    mesh.castShadow=mesh.receiveShadow=true;
    view.addLevelArt(mesh,level);parts.push(mesh);
  }
  // A forged spindle passes through the upper eye and seats in the
  // actual rail. Standalone chains bolt into the edge of the deck.
  const spindle=new THREE.CylinderGeometry(1,1,1,10);
  for(const [level,anchors] of fittings){
    const mesh=new THREE.InstancedMesh(spindle,mat,anchors.length*3);
    mesh.name='Chain fittings';
    for(const [i,c] of anchors.entries()){
      const z=c.top-.065;
      const pin=(j,offset,width,radius,color)=>{
        obj.position.set(c.x-offset*c.dx,z,c.y-offset*c.dy);
        obj.rotation.set(c.dy?Math.PI/2:0,0,c.dx?Math.PI/2:0);
        obj.scale.set(radius,width,radius);obj.updateMatrix();
        mesh.setMatrixAt(i*3+j,obj.matrix);
        mesh.setColorAt(i*3+j,new THREE.Color(color));
      };
      pin(0,c.reach/2,c.reach+.16,.032,0x514a47);
      pin(1,c.reach,.075,.095,0x69523c);
      pin(2,-.075,.052,.054,0xc08e4b);
    }
    mesh.castShadow=mesh.receiveShadow=true;
    view.addLevelArt(mesh,level);parts.push(mesh);
  }
  return ()=>{
    for(const mesh of parts){view.removeLevelArt(mesh);mesh.dispose();}
    parts.length=0;geometry.dispose();spindle.dispose();mat.dispose();
  };
}
