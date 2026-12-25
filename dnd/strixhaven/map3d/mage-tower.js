import * as T from 'three';
import {layer,nearby,lights,pools,point,night} from './campus-craft.js';
import {playMatch,dressed,DECK,LOOP} from './mage-match.js?v=match-4';
import {RIDE} from './mage-puppet.js?v=match-4';
import {place,pose,outward} from './broom-duel.js?v=match-4';
import {inkling,fractal4B} from './tower-mascots.js?v=match-4';

// Surveyed in arena.glb's fitted parent frame, including its plinth.
const grass=14.23,goalX=33.52;
const colors=[0xb58cff,0x3df0b4];

// One rider a side, dueling round the field above the players on foot. Their flights are written in broom-duel.js.
const sit={};
function steer(group,t,i){
 place(t,i,group.position);pose(t,i,sit);
 group.rotation.set(sit.nose,sit.yaw,sit.roll,'YXZ');
 return sit.lean;
}
function uniform(m,player,i,time){
 // The original sculpt is quantized and its red vertex channel carries
 // the coat tails. Transform in model space, then restore the quantization.
 m.traverse(o=>{
   if(!o.isMesh)return;
   const g=o.geometry,weight=g.getAttribute('capeW')||g.getAttribute('color');
   o.castShadow=o.receiveShadow=false;o.raycast=()=>{};
   if(!weight)return;
   if(!g.attributes.capeW){g.setAttribute('capeW',weight);g.deleteAttribute('color')}
   const mt=o.material=o.material.clone();
   mt.vertexColors=false;mt.metalness=0;mt.roughness=.71;
   const u={uClock:time,uNight:night,phase:{value:2.37*i},tilt:player.lean,broomK:{value:o.scale.x},broomO:{value:o.position.clone()}};
   mt.onBeforeCompile=sh=>{
     Object.assign(sh.uniforms,u);
     sh.vertexShader=`attribute ${weight.itemSize===4?'vec4':'vec3'} capeW;
       uniform float uClock,phase,tilt,broomK;
       uniform vec3 broomO;
       mat2 hinge(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
       `+sh.vertexShader
     .replace('#include <begin_vertex>',`#include <begin_vertex>
       vec3 p=position*broomK+broomO;
       float t=uClock+phase, w=capeW.r;
       float lean=.051+.10*sin(t*2.26)+.15*abs(tilt);
       float trunk=smoothstep(.008,.205,p.y)*(1.-smoothstep(.29,.62,p.z))*(1.-smoothstep(.026,.82,w));
       // Hands remain at the broom grips, and the head looks into turns.
       p.yz=hinge(lean*trunk)*(p.yz-vec2(-.05,-.035))+vec2(-.05,-.035);
       p.xy=hinge(.24*tilt*trunk)*(p.xy-vec2(0.,-.08))+vec2(0.,-.08);
       p.xz=hinge((.38*tilt+.09*cos(t*2.2))*smoothstep(.35,.51,p.y))*(p.xz-vec2(0.,.24))+vec2(0.,.24);
       float leg=(1.-smoothstep(-.43,-.185,p.y))*(1.-smoothstep(.19,.41,abs(p.z+.062)));
       float kick=.125*sin(3.24*t+sign(p.x)*.87)-.13*abs(tilt);
       p.yz=hinge(kick*leg)*(p.yz-vec2(-.231,.289))+vec2(-.231,.289);
       float q=9.4*p.z+7.8*t+3.2*p.x;
       // Edge motion lags the yoke. Ripples divide at the split hem.
       p.y+=(.098*sin(q)+.039*sin(q*1.83+6.*p.x)-.046*p.x*tilt-.072)*w*w;
       p.z+=.025*w*sin(q+.35);
       p.x+=(.073*cos(q*.81+1.12)+tilt*.127+.033*sin(q*1.33))*w*w;
       transformed=(p-broomO)/broomK;`);
     // The sculpt's scarlet is dyed: ivory over violet for Silverquill, teal for Quandrix.
     sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
       vec3 cloth=diffuseColor.rgb;
       float red=smoothstep(.18,.61,(cloth.r-cloth.g*2.65)/(.02+cloth.r)),shade=smoothstep(.0,.42,cloth.r);
       diffuseColor.rgb=mix(cloth,${i%2?'mix(vec3(.0,.05,.06),vec3(.03,.50,.40),shade)':'mix(vec3(.07,.045,.13),vec3(.80,.74,.62),shade)'},red);`).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
       totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.86,.66)*mix(.08,.5,uNight);`);
     sh.fragmentShader='uniform float uNight;\n'+sh.fragmentShader;
   };
   mt.customProgramCacheKey=()=>'mage-riding-'+(i%2)+'-'+weight.itemSize;
   mt.needsUpdate=true;
 });
}
// The Quandrix rider is somebody else entirely: Thessa Quendris, a sculpt with
// bones like the players on foot, on a broom of her own.
function broom(){
 const parts=[],bark=new T.Color(0x5a3a1f),straw=[0xb98a3c,0x9c6f2c,0xd0a452].map(c=>new T.Color(c)),gold=new T.Color(0xe0b040);
 const add=(g,c)=>{const n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)a.set([c.r,c.g,c.b],i*3);g.setAttribute('color',new T.BufferAttribute(a,3));g.deleteAttribute('uv');parts.push(g.index?g.toNonIndexed():g)};
 const line=new T.CatmullRomCurve3([[0,-.13,-.60],[.006,-.10,-.30],[-.006,-.085,0],[.005,-.05,.32],[0,.057,.66]].map(p=>new T.Vector3(...p)));
 add(new T.TubeGeometry(line,26,.021,7),bark);
 add(new T.SphereGeometry(.027,8,6).translate(0,.057,.66),gold);
 for(const z of [-.52,-.58,-.65])add(new T.TorusGeometry(.043+(-.52-z)*.16,.012,5,14).translate(0,-.128+(z+.52)*.05,z),gold);
 const from=new T.Vector3(0,1,0),d=new T.Vector3(),q=new T.Quaternion();
 for(let i=0;i<92;i++){const a=i*2.4,r=Math.sqrt((i+.5)/92),L=.40+.13*Math.sin(i*7.3),w=.15*r;
  d.set(Math.cos(a)*w*1.25,Math.sin(a)*w-.03,-L);q.setFromUnitVectors(from,d.clone().normalize());
  const g=new T.ConeGeometry(.011,d.length(),4);g.translate(0,d.length()/2,0);g.applyQuaternion(q);g.translate(Math.cos(a)*.034*r,-.128+Math.sin(a)*.034*r,-.53);add(g,straw[i%3])}
 const all=k=>{let n=0;for(const g of parts)n+=g.attributes[k].array.length;const o=new Float32Array(n);n=0;for(const g of parts){o.set(g.attributes[k].array,n);n+=g.attributes[k].array.length}return new T.BufferAttribute(o,3)};
 const g=new T.BufferGeometry();for(const k of ['position','normal','color'])g.setAttribute(k,all(k));
 const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.8});
 m.onBeforeCompile=sh=>{sh.uniforms.uNight=night;sh.fragmentShader='uniform float uNight;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.86,.66)*mix(.08,.6,uNight);')};
 m.customProgramCacheKey=()=>'thessa-broom';
 const o=new T.Mesh(g,m);o.raycast=()=>{};return o;
}
function thessa(player,loader){
 const seat=new T.Group(),pose=new Float32Array(RIDE),wind=new T.Vector3();seat.visible=false;player.mount.add(seat);seat.add(broom());
 let puppet=null;
 dressed(loader,'thessa',1,1.52,p=>{puppet=p;seat.add(p.group);player.lo=player.hi=seat},()=>{seat.visible=true});
 player.ride=t=>{
  if(!puppet)return;const k=player.lean.value;pose.set(RIDE);
  pose[3]+=.22*k;pose[5]+=.05*Math.sin(t*2.1);pose[6]+=.12*k;pose[37]=.42*k+.10*Math.cos(t*1.3);   // chest and head go into the turn
  pose[23]+=.05*Math.sin(t*2.7);pose[26]-=.10*Math.sin(t*2.9);pose[33]-=.10*Math.sin(t*2.6+1);          // legs swing a little
  wind.set(k*3,-1.4-1.2*Math.sin(t*1.7),12.5);puppet.pose(pose,wind,t,1);
  puppet.group.position.y=.015-puppet.middle;
 };
}
function riders(root,loader,camera,time,movers,swap){
 const group=layer(root,'Mage Tower • chase',[0,0,0]),players=[];
 for(let i=0;i<2;i++){
   const mount=layer(group,(i?'Quandrix':'Silverquill')+' • broom rider',[0,0,0]);
   mount.scale.setScalar(6.1);
   const player={mount,lean:{value:0},range:1e5,lo:null,hi:null};
   player.range=1e5;const aim=point(),offset=point(),line=point(),heading=point();
   let following=false;
   const view={
     object:mount, title:(i?'Quandrix':'Silverquill')+' rider', min:11,
     get following(){return following},start(){following=true},stop(){following=false},
     place(t){
       player.lean.value=steer(mount,t,i);
       // Look across the track from the outside rail.
       const p=mount.position;
       const rail=outward(t,i);line.set(Math.sin(rail),0,Math.cos(rail));
       heading.set(Math.sin(sit.yaw),0,Math.cos(sit.yaw));
       aim.copy(p).addScaledVector(heading,.14);aim.y+=.33;
       offset.copy(line).multiplyScalar(19.2).addScaledVector(heading,-1.36);
       offset.y=5.92;offset.add(aim);
       root.localToWorld(aim);root.localToWorld(offset);offset.sub(aim);
       offset.multiplyScalar(Math.max(1,.96/camera.aspect));
     },
     anchor(){return {aim,offset}}
   };
   player.view=view;
   const zone=new T.Sphere(point(),.59*mount.scale.x);
   // A sphere follows the previous rendered pose, including fast turns.
   // No raycasting against detailed riders, and no extra note address.
   if(movers)movers.push({o:mount,zone,target:()=>root.visible&&player.range<546&&mount.visible&&
     (player.lo?.visible||player.hi?.visible)?{watch:view}:null});
   player.zone=zone;
   players.push(player);
 }

 let hiPending=false,lowFailed=false,again=0;
 function load(lod){
   if(lod==='hi')hiPending=true;
   loader.load('models/flier'+(lod==='hi'?'':'-lo')+'.glb',gltf=>{
     for(const [i,p] of [[0,players[0]]]){
       const model=gltf.scene.clone(true);uniform(model,p,i,time);
       p[lod]=model;model.visible=lod==='lo'||!p.lo;p.mount.add(model);
     }
     if(lod==='hi')hiPending=false;
   },undefined,()=>{if(lod==='lo')lowFailed=true;else{hiPending=false;again=performance.now()+30000}});
 }
 let started=false;
 const near=point();
 const update=(t,dt,range)=>{
   if(!started){started=true;load('lo');thessa(players[1],loader)}
   let d=1e8;
   for(const [i,p] of players.entries()){
     p.mount.visible=range<1380;if(!p.mount.visible)continue;
     p.lean.value=steer(p.mount,t,i);
     p.mount.getWorldPosition(near);p.range=near.distanceTo(camera.position);
     p.zone.center.copy(near);
     p.zone.radius=.59*p.mount.scale.x*root.matrixWorld.getMaxScaleOnAxis();
     d=Math.min(d,p.range);
     if(p.ride){if(p.range<900)p.ride(t);continue}
     const sharp=p.hi&&(!p.lo||p.range<(p.hi.visible?223:185))&&(!swap||swap.ready(p.hi,p.lo));
     if(p.hi)p.hi.visible=!!sharp;if(p.lo)p.lo.visible=!sharp;
   }
   if((players[0].range<420||lowFailed)&&!players[0].hi&&!hiPending&&performance.now()>=again)load('hi');
 };
 return {update,views:players.map(p=>p.view)};
}

export function mageTower({stadium,camera,anim,time,loader,movers,swap}){
 if(!stadium)return;
 const root=layer(stadium.group,'Mage Tower • match',[0,0,0]);
 root.userData.keepHall=true;
 stadium.nearView=42;
 stadium.view=456;stadium.vantage={offset:[0,63,0],angle:2.83,tilt:.56};
 const fly=riders(root,loader,camera,time,movers,swap);
 const match=playMatch({root,camera,time,loader,flight:place});
 const alive=layer(stadium.group,'Mage Tower • mascots',[0,0,0]);
 alive.userData.keepHall=true;
 const ink=inkling(alive,{time,camera,at:[-goalX,DECK,0],loop:LOOP}),fractal=fractal4B(alive,{time,camera,at:[goalX,DECK+6.3,0],loop:LOOP});
 nearby(alive,camera,anim,145,2300,(t,dt)=>{ink(t,dt);fractal(t,dt)});
 const halos=[],under=[];
 for(const d of [-1,1]){
   const c=colors[d>0?1:0];
   halos.push([d*goalX,59,0,31,c,1.1],[d*goalX,48,0,25,c,1.5]);
   under.push([d*goalX,grass+.12,0,44,44,c,.66]);
 }
 // Match action is local. Keep the goals and their wash on the pitch lit
 // independently of camera distance and the stadium's two model copies.
 const goals=layer(stadium.group,'Mage Tower • goal lights',[0,0,0]);
 goals.userData.keepHall=true;
 lights(goals,halos,time,.42,50000,.04);
 pools(goals,under,.19);
 nearby(root,camera,anim,145,1430,(t,dt,d)=>{
   if(!stadium.hallModel?.children.length){root.visible=false;return}
   fly.update(t,dt,d);match(t,dt,d);
 });
 return fly.views;
}
