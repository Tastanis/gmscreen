import * as THREE from 'three';
import {readGlb} from './glb-reader.mjs';
import {createAnimatedMini} from './animated-mini.mjs';
import {createParticles,HERO_FX} from './hero-fx.mjs';
import {monsterMini} from './mini-variants.mjs';
import {setMiniFaded} from './mini-fade.mjs';
import {createMiniEffects} from './mini-effects.mjs';

// Hero minis: 3D figures for the player characters, standing on their token's base (assets/minis). minis.json says
// which character sheet (a placement's characterProfileId) gets which hero model, and which monster (its monsterId)
// gets which monster model (true size; a monster may have no base, its model floating at the token's height), and
// "names" does the same for a creature with no monster id, by its token's name; a model is fetched only when a
// token of that character is on the board. A mini turns to face the camera, as the flat tokens do, and is hidden
// with its floor above the Height cut. The token's portrait is hidden while its mini stands (class vtt3d-mini);
// its badges, bars and clicks stay on the token, whose box then covers the mini from its base to its head (tops).
// A token the board draws faded (hidden from the players and the like; a record's `faded`) has a see-through mini,
// in materials of its own (mini-fade.mjs).
const BASE_TOP=.17;
const url=name=>new URL(`./assets/minis/${name}${new URL(import.meta.url).search}`,import.meta.url).href;

// A model with several detail levels (top nodes named *_lod0, *_lod1, ...) is drawn as one, switching by camera
// distance: the finest close up, the lightest far off. These distances suit a hero-sized mini; fitDetail stretches them for a bigger one.
const LOD_STEPS=[0,4,10,20],HERO_RADIUS=.5;
function detailLevels(s){const levels=s.children.filter(c=>/_lod\d+$/.test(c.name)).sort((a,b)=>a.name.localeCompare(b.name));if(levels.length<2)return s;
 const lod=new THREE.LOD();levels.forEach((c,i)=>{s.remove(c);lod.addLevel(c,LOD_STEPS[i]??i*10);});s.add(lod);return s;}
// How much bigger than a hero a mini stands on the board (1 for a hero or smaller). A mini k times wider looks as big at k times the distance,
// so its detail levels switch k times farther off and its animation pauses k times farther off.
const sizeFactor=(entry,scale)=>Math.max(1,(entry.radius||0)*scale/HERO_RADIUS);
function fitDetail(mini,k){if(mini.userData.detail===k)return;mini.userData.detail=k;mini.traverse(o=>{if(o.isLOD)o.levels.forEach((l,i)=>{l.distance=(LOD_STEPS[i]??i*10)*k;});});}

// How much of the sky's soft light a mini takes: the map's own word (assets/scenes/index.json "light": {"minis": 0 to 1};
// scene-view.mjs, setArtLight), or all of it. A gloomy map takes that light off its walls, and minis that kept it looked
// lit from inside (Brandon, December 25, 2026: "its like glowing"). Set again when the mini fades: it changes materials.
function lightMini(mini,sky,faded){const key=sky+(faded?'f':'');if(mini.userData.sky===key)return false;mini.userData.sky=key;
 mini.traverse(o=>{if(o.isMesh)for(const m of [o.material].flat())if(m?.isMeshStandardMaterial)m.envMapIntensity=(m.userData.skyFull??=m.envMapIntensity)*sky;});return true;}

// How tall a model stands, from its meshes only (particles and glows reach past it). Its detail levels are the same size.
function modelBox(s){s.updateMatrixWorld(true);const box=new THREE.Box3();s.traverse(o=>{if(o.isMesh&&!/-glow|-fx|-ghost/.test(o.name))box.expandByObject(o);});return box;}
const modelHeight=box=>box.isEmpty()?1:Math.max(.2,box.max.y);
// How far it reaches out sideways from its centre (the widest of its levels, which are all the same size).
const modelRadius=box=>box.isEmpty()?.5:Math.max(Math.abs(box.min.x),box.max.x,Math.abs(box.min.z),box.max.z);
// Animation is skipped for a mini off screen or this far off (times its size factor): it is a few pixels tall there.
const ANIMATE_WITHIN=30,frustum=new THREE.Frustum(),viewMatrix=new THREE.Matrix4(),sphere=new THREE.Sphere();

export function createMinis(scene,effectContext={}){
 const root=new THREE.Group();root.name='vtt-hero-minis';scene.add(root);
 const models=new Map(),standing=new Map(),animated=new Map();let config=null,configLoad=null,changed=false,time=0;
 let effects=null,disposed=false;
 const loadConfig=()=>configLoad??=fetch(url('minis.json')).then(r=>r.ok?r.json():null).catch(()=>null).then(c=>{
  if(disposed)return;
  config=c;effects=createMiniEffects(root,c?.effects,effectContext);changed=true;
 });
 const model=name=>{if(models.has(name))return models.get(name);const entry={template:null,extras:null,failed:false};models.set(name,entry);
  readGlb(url(name+'.glb')).then(({scene:s,extras,animations=[]})=>{entry.animations=animations;s.traverse(o=>{if(!o.isMesh)return;if(o.isSkinnedMesh){o.bindMatrix.identity();o.updateMatrixWorld(true);}const fx=o.material.userData.additive||o.material.type==='MeshBasicMaterial';const see=o.material.transparent&&!o.material.userData.additive;o.castShadow=!fx&&!see&&!/-glow|-fx|-ghost/.test(o.name);o.receiveShadow=!o.material.userData.additive&&!see;o.renderOrder=o.material.userData.additive?5:see?4:0;});entry.template=detailLevels(s);const box=modelBox(s);entry.height=modelHeight(box);entry.radius=modelRadius(box);for(const fx of HERO_FX[name]||[])entry.template.add(createParticles({...fx,clock:()=>time}));entry.extras=extras;changed=true;})
   .catch(error=>{entry.failed=true;console.warn('[3D board] hero mini not loaded:',name,error);});
  return entry;};
 /**
  * records: board tokens {id,x,y,z,width,height,level}; profiles: id -> {hero: characterProfileId, monster: monsterId}; visible(record) whether
  * its floor is shown; camera: to face. Returns the ids with a mini standing, and whether shadows need redrawing.
  */
 function update(records,profiles,visible,camera,dt=0){
  loadConfig();time+=dt;const seen=new Set();
  camera.updateMatrixWorld();frustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const noBase=new Set(),tops=new Map();
  // Models are keyed by hero name. Linked tokens can have a custom title on the map.
  const heroByName=n=>{const text=String(n||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(),has=id=>Object.hasOwn(config.heroes||{},id);
   const word=text.split(' ').find(has);if(word)return word;const aliases=globalThis.vttConfig?.playerAliases||{};
   return Object.keys(aliases).find(id=>has(id)&&(aliases[id]||[]).some(a=>a&&` ${text} `.includes(` ${a} `)));};
  if(config)for(const r of records){
   const who=profiles.get(r.id)||{},monster=monsterMini(config,who,r.id);
   const heroKey=who.hero && (globalThis.vttConfig?.playerKeys?.[who.hero]||heroByName(globalThis.vttConfig?.playerNames?.[who.hero]));
   const name=monster?.model||config.heroes?.[heroKey]||config.heroes?.[who.hero]||config.heroes?.[heroByName(who.name)];if(!name)continue;if(monster?.noBase)noBase.add(r.id);const entry=model(name);if(!entry.template)continue;
   let mini=standing.get(r.id);if(!mini||mini.userData.model!==name){animated.get(r.id)?.dispose();animated.delete(r.id);if(mini){setMiniFaded(mini,false);root.remove(mini);}if(entry.animations?.length){const instance=createAnimatedMini(entry.template,entry.animations);mini=instance.root;animated.set(r.id,instance);}else mini=entry.template.clone();mini.userData={model:name,extras:entry.extras,placementId:r.id};standing.set(r.id,mini);root.add(mini);changed=true;}
   const scale=monster?(monster.scale??1)*(r.bodyScale??1):(config.scale||1)*Math.max(r.width,r.height),x=r.x,z=r.y,y=r.z+(monster?.noBase?0:BASE_TOP),yaw=Math.atan2(camera.position.x-x,camera.position.z-z),show=visible(r)&&!r.gone;
   if(mini.position.x!==x||mini.position.y!==y||mini.position.z!==z||mini.scale.x!==scale||mini.visible!==show||Number.isFinite(r.grow))changed=true;
   // A token coming back from a teleport grows out of nothing (r.grow, 0 to 1: token-motion.mjs).
   mini.position.set(x,y,z);mini.scale.setScalar(Number.isFinite(r.grow)?scale*(.15+.85*r.grow):scale);mini.rotation.y=animated.get(r.id)?.facing(yaw)??yaw;mini.visible=show;seen.add(r.id);tops.set(r.id,y+(entry.height||1)*scale);
   // Faded on the board (hidden from the players, invisible, banished): see-through, and shown again as it was.
   if(setMiniFaded(mini,!!r.faded))changed=true;
   if(lightMini(mini,scene.userData.miniSky??1,!!r.faded))changed=true;
   // A falling token's model shakes (r.shake, 1 at the start of the fall down to 0), as the flat token's picture did.
   const shake=Number(r.shake)||0;if(shake>0){mini.rotation.z=Math.sin(time*38)*.22*shake;mini.position.x+=Math.sin(time*31)*.05*shake;changed=true;}else if(mini.rotation.z){mini.rotation.z=0;changed=true;}
   effects?.observe(mini,r,who);
   const k=sizeFactor(entry,scale);fitDetail(mini,k);
   const instance=animated.get(r.id);if(instance&&show){const h=(entry.height||1)*scale;sphere.center.set(x,y+h/2,z);sphere.radius=Math.max(entry.radius||.5,(entry.height||1)/2)*scale*1.5;
    if(frustum.intersectsSphere(sphere)&&camera.position.distanceTo(sphere.center)<ANIMATE_WITHIN*k){instance.update(dt,camera,{x,z,scale,walk:!!r.walk});if(dt>0)changed=true;}}
   // Idle motion from the model's own hint: its glow and effects breathe and turn a little.
   mini.traverse(o=>{if(o.isMesh&&/-fx$/.test(o.name)){o.rotation.y=Math.sin(time*.8)*.25;o.material.opacity=(.75+.25*Math.sin(time*5.3+x))*(o.material.userData.fade??1);}});
  }
  for(const [id,mini] of standing)if(!seen.has(id)){animated.get(id)?.dispose();animated.delete(id);setMiniFaded(mini,false);root.remove(mini);standing.delete(id);changed=true;}
  if(effects?.update(dt,camera))changed=true;
  const redraw=changed;changed=false;return {ids:new Set(standing.keys()),noBase,tops,redraw};
 }
 return {update,dispose(){disposed=true;effects?.dispose();effects=null;
  for(const instance of animated.values())instance.dispose();animated.clear();for(const mini of standing.values())setMiniFaded(mini,false);standing.clear();scene.remove(root);for(const e of models.values())e.template?.traverse(o=>{if(o.isPoints){o.geometry.dispose();o.material.dispose();}if(o.isMesh){o.geometry.dispose();o.material.map?.dispose();o.material.emissiveMap?.dispose();o.material.dispose();}});}};
}
