import * as T from 'three';
import {night} from './campus-craft.js';

// Mount one portrait per pier. Opposite sides are deliberately staggered
// so the books, staffs, shields and spheres read separately in silhouette.
const figures=['Sentinel','Reader','Herald','Keeper','Scribe','Warden'];
const pattern=[[0,2,4,3,2,5,1,4,3,1,5,0],[3,1,5,4,1,3,0,2,5,4,2,0]];
const turn=[.83,.23,.57,.96,.39,.71,.54,.2,.77,.34,.98,.08];

function portrait(index,side){
  const rank=side>0?1:0;
  return {
    name:figures[pattern[rank][index]],
    yaw:Math.PI/2+side*(index===turn.length-1?.07:turn[(index+rank*3)%turn.length]),
    color:[0xfffaf1,0xffedd9,0xf9f6f0,0xfff6e8][(index+rank)%4]
  };
}

export function markEffigies(g,B,stone,trim,x,y,width,index,gate=false){
  const sites=g.userData.effigies??=[];
  for(const side of [-1,1]){
    const z=side*(width/2+1.5), end=x+(gate?6.5:0);
    // Cap the projecting corbel. At the east gate seat the last pair
    // beyond the towers, on a stone course bonded into the gate piers.
    B(gate?13.4:10.24,2.14,10.9,trim,end-(gate?1.55:0),y+1.47,z);
    B(gate?13:8.36,3.37,10.47,stone,end-(gate?2.17:0),y-1.25,z-side*.42);
    B(gate?12.64:6.75,3.54,9.18,trim,end-(gate?2.97:0),y-4.52,z-side*1.32);
    sites.push({x:end,y:y+2.54,z,...portrait(index,side)});
  }
}

function alabaster(U){
  const material=new T.MeshStandardMaterial({name:'Effigy Row • carved ivory',vertexColors:true,roughness:.83});
  material.userData.e0=material.emissive.clone();
  material.onBeforeCompile=shader=>{
    shader.uniforms.eNight=night;
    shader.uniforms.eNoise=U.uNoise;
    const vary='varying vec3 eLocal, eNormal;\n';
    shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      eLocal=position*511.984375; eNormal=normal;
    `);
    shader.fragmentShader=vary+'uniform float eNight;uniform sampler2D eNoise;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 plane=eLocal.xy+eLocal.z*vec2(.69,.23);
      float grain=texture2D(eNoise,plane*.072).r;
      float cloud=texture2D(eNoise,plane*.019).r;
      float vein=sin(eLocal.y*.41+eLocal.x*.24+6.*cloud+grain*.96);
      diffuseColor.rgb*=1.+.33*(grain-.5)+.57*(cloud-.5)-.09*smoothstep(.92,.998,vein);
    `).replace('#include <emissivemap_fragment>',`
      // The warm bounce falls off above the torches, leaving a cooler
      // silhouette on the upper folds and across the shoulders.
      float foot=1.-smoothstep(16.,62.,eLocal.y);
      float warm=(.058+.52*foot)*(.34+.59*abs(eNormal.x)+.42*max(0.,-eNormal.y));
      vec3 sky=vec3(.028,.06,.134)*(.54+.54*max(0.,eNormal.y));
      totalEmissiveRadiance+=eNight*diffuseColor.rgb*(sky+warm*vec3(1.,.45,.13));
    `);
  };
  return material;
}

// Seven instanced batches per detail level, including one for the carved
// plinths. Only the portraits near the camera use the full sculpt.
export function installEffigies(row,loader,anim,camera,renderer,U){
  const sites=row?.group.userData.effigies;
  if(!sites?.length)return;
  const parent=row.group, stone=alabaster(U), position=new T.Vector3();
  let ready;
  const forShaft=new Promise(resolve=>{ready=resolve;});
  row.mats.push(stone);
  const scale=.49;
  const make=(s,a)=>new T.Matrix4().makeRotationY(a).scale(new T.Vector3(scale,scale,scale))
    .setPosition(s.x,s.y,s.z);
  for(const s of sites){
    s.statue=make(s,s.yaw);s.base=make(s,0);
    s.center=new T.Vector3(s.x,s.y+19,s.z);
    s.tint=new T.Color(s.color);
    s.near=false;
  }
  function batch(scene,level){
    const out={};
    for(const name of [...figures,'Plinth']){
      const proto=scene.getObjectByName(name);
      const mesh=new T.InstancedMesh(proto.geometry,stone,sites.length);
      mesh.name='Effigy Row • '+name+' • '+level;
      mesh.castShadow=mesh.receiveShadow=true;
      const scale=new T.Matrix4().makeScale(proto.scale.x,proto.scale.y,proto.scale.z);
      const podium=name==='Plinth';
      const slots=sites.filter(s=>podium||s.name===name).map(s=>({
        site:s,matrix:new T.Matrix4().multiplyMatrices(podium?s.base:s.statue,scale)
      }));
      // A stable enclosing sphere remains valid as each batch is compacted.
      mesh.count=slots.length;
      // the tints are there from the start, or the first picture would need the shader made over again
      slots.forEach(({site,matrix},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,site.tint);});
      mesh.computeBoundingSphere();
      mesh.count=0;
      out[name]={mesh,slots};
    }
    for(const b of Object.values(out))parent.add(b.mesh);
    return out;
  }
  let small,large,pending=false,dirty=false;
  const load=(file,near)=>{
    loader.load('models/halls/'+file,({scene})=>{
      if(near)large=batch(scene,'near');
      else small=batch(scene,'far');
      ready(scene);
      dirty=true;
    },undefined,()=>{
      if(!near&&!pending){pending=true;load('effigy-row.glb',true);}
      else console.warn('Could not load '+file);
    });
  };
  load('effigy-row-lo.glb',false);
  anim.push(()=>{
    if(!parent.visible||!camera.layers.test(parent.layers)||(!small&&!large))return;
    position.copy(camera.position);
    parent.worldToLocal(position);
    for(const s of sites){
      const d=position.distanceToSquared(s.center);
      if(d<780*780&&!pending){pending=true;load('effigy-row.glb',true);}
      const near=!!large&&(!small||d<(s.near?348*348:295*295));
      if(s.near!==near){s.near=near;dirty=true;}
    }
    if(!dirty)return;
    for(const set of [small,large]){
      if(!set)continue;
      for(const {mesh,slots} of Object.values(set)){
        let count=0;
        for(const {site,matrix} of slots)if(site.near===(set===large)){
          mesh.setMatrixAt(count,matrix);mesh.setColorAt(count++,site.tint);
        }
        mesh.count=count;mesh.visible=!!count;
        mesh.instanceMatrix.needsUpdate=true;
        if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      }
    }
    dirty=false;renderer.shadowMap.needsUpdate=true;
  });
  return forShaft;
}

// The shaft has a separate bridge at a smaller scale. Its sky only shows
// while underground. Reuse the already-decoded distant sculptures, with
// independent transforms and no surface hover highlight or extra requests.
export async function lineShaftBridge(models,bridge,halfWidth,width,sandstone,iron,fire){
  const seats=[],lamps=[],matrix=new T.Matrix4(),length=2*(halfWidth+17);
  const pitch=length/(turn.length-1);
  for(const side of [-1,1]){
    const z=side*(width/2-1.2);
    for(let i=0;i<turn.length;i++){
      const x=i*pitch-length*.5;
      seats.push({x,z,...portrait(i,side)});
      if(i)lamps.push({x:x-pitch*.5,z});
    }
  }
  // The nearby rails are at y=67. Keep lamp glass outside the iron frame.
  function row(slots,geometry,material,y){
    const batch=new T.InstancedMesh(geometry,material,slots.length);
    slots.forEach(({x,z},i)=>batch.setMatrixAt(i,matrix.makeTranslation(x,y,z)));
    bridge.add(batch);
  }
  row(seats,new T.BoxGeometry(3.8,7,3.8),sandstone,65.5);
  row(lamps,new T.CylinderGeometry(.2,.32,6.5,6),iron,70.2);
  row(lamps,new T.CylinderGeometry(1.08,.43,1.1,6),iron,73.78);
  row(lamps,new T.CylinderGeometry(.78,.82,1.86,6),fire,75.2);
  row(lamps,new T.ConeGeometry(1.19,1.33,6),iron,76.71);
  if(!models)return;
  const scene=await models;
  const stone=new T.MeshStandardMaterial({color:0xc5bba9,vertexColors:true,roughness:.89});
  for(const name of [...figures,'Plinth']){
    const plinth=name==='Plinth',proto=scene.getObjectByName(name);
    const spots=seats.filter(s=>plinth||s.name===name);
    if(!spots.length)continue;
    const batch=new T.InstancedMesh(proto.geometry,stone,spots.length);
    batch.name='Pillardrop • '+name;
    const scale=proto.scale.clone().multiplyScalar(.195);
    spots.forEach((s,i)=>{
      matrix.makeRotationY(plinth?0:s.yaw).scale(scale).setPosition(s.x,69,s.z);
      batch.setMatrixAt(i,matrix);
    });
    // The model may arrive after the shaft has already been assigned
    // to its own render layer.
    batch.layers.mask=bridge.layers.mask;
    batch.raycast=()=>{};
    bridge.add(batch);
  }
}
