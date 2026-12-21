import * as T from 'three';
import {layer,nearby,workshop,lights,pools,point,tau,night} from './campus-craft.js';

// Surveyed in arena.glb's fitted parent frame, including its plinth.
const grass=14.23,goalX=33.52;
const colors=[0xff7241,0x57dcff],pam=[0xffedab,0xaffff6];
const clip=x=>Math.max(0,Math.min(1,x));
const ease=x=>(x=clip(x),x*x*(3-2*x));

// Two pairs of players on different levels. Each curve is parameterised
// continuously, so steering and bank work at any frame rate or replay time.
export function flight(t,i,out){
 const a=(i%2)*Math.PI;
 if(i<2){
   // Crest above the two tall pennants, then dip over the uncovered ends.
   const p=t*.565+.18*Math.sin(t*.88)+a+.76;
   return out.set(54*Math.sin(p),61.4-6.4*Math.cos(p*2+.19)+2.2*Math.sin(p*3+.2),40*Math.cos(p));
 }
 const p=1.67-t*.813-.09*Math.sin(t*1.46)+a;
 return out.set(16*Math.sin(p),34.4+6*Math.sin(p*3-.54)+3*Math.cos(2*p),30*Math.cos(p));
}
const v1=point(),v2=point(),v3=point(),ax=point();
function steer(group,t,i){
 const p=flight(t,i,group.position),lo=flight(t-.095,i,v1),hi=flight(t+.095,i,v2);
 const vel=v3.subVectors(hi,lo).multiplyScalar(1/.19);
 const accel=ax.addVectors(lo,hi).addScaledVector(p,-2).multiplyScalar(1/(.095*.095));
 const speed=Math.hypot(vel.x,vel.z),cross=(vel.z*accel.x-vel.x*accel.z)/speed;
 const bank=-Math.atan2(cross,31);
 group.rotation.set(-Math.atan2(vel.y,speed)*.74,Math.atan2(vel.x,vel.z),bank,'YXZ');
 return bank;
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
   const u={uClock:time,phase:{value:2.37*i},tilt:player.lean,broomK:{value:o.scale.x},broomO:{value:o.position.clone()}};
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
     if(i%2)sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
       vec3 cloth=diffuseColor.rgb;
       float red=smoothstep(.18,.61,(cloth.r-cloth.g*2.65)/(.02+cloth.r));
       diffuseColor.rgb=mix(cloth,vec3(cloth.b*.71,cloth.r*.62,cloth.r*1.68),red);`);
   };
   mt.customProgramCacheKey=()=>'mage-riding-'+(i%2)+'-'+weight.itemSize;
   mt.needsUpdate=true;
 });
}
function riders(root,loader,camera,time,movers){
 const group=layer(root,'Mage Tower • chase',[0,0,0]),players=[];
 for(let i=0;i<4;i++){
   const mount=layer(group,(i%2?'Blue':'Red')+(i<2?' • chaser':' • guard'),[0,0,0]);
   mount.scale.setScalar(i<2?6.51:5.64);
   const player={mount,lean:{value:0},range:1e5,lo:null,hi:null};
   const aim=point(),offset=point(),line=point(),heading=point(),next=point(),prev=point();
   let following=false;
   const view={
     object:mount, title:(i%2?'blue':'red')+(i<2?' chaser':' guard'), min:11,
     get following(){return following},start(){following=true},stop(){following=false},
     place(t){
       player.lean.value=steer(mount,t,i);
       // Look across the track from the outside rail on the upper circuit.
       // Stay on the infield side when following the defenders below it.
       const p=mount.position;
       line.set(p.x,0,p.z).normalize();
       heading.subVectors(flight(t+.11,i,next),flight(t-.11,i,prev));
       heading.y=0;heading.normalize();
       aim.copy(p).addScaledVector(heading,.14);aim.y+=.33;
       offset.copy(line).multiplyScalar(i<2?19.2:-15.64).addScaledVector(heading,-1.36);
       offset.y=i<2?5.92:4.31;offset.add(aim);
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
 // One fetch and one geometry per tier, with independently posed costumes.
 let hiPending=false,lowFailed=false,again=0;
 function load(lod){
   if(lod==='hi')hiPending=true;
   loader.load('models/flier'+(lod==='hi'?'':'-lo')+'.glb',gltf=>{
     for(const [i,p] of players.entries()){
       const model=gltf.scene.clone(true);uniform(model,p,i,time);
       p[lod]=model;model.visible=lod==='lo'||!p.lo;p.mount.add(model);
     }
     if(lod==='hi')hiPending=false;
   },undefined,()=>{if(lod==='lo')lowFailed=true;else{hiPending=false;again=performance.now()+30000}});
 }
 let started=false;
 const near=point();
 const update=(t,dt,range)=>{
   if(!started){started=true;load('lo')}
   let d=1e8;
   for(const [i,p] of players.entries()){
     p.mount.visible=range<1380&&(i<2||range<860);if(!p.mount.visible)continue;
     p.lean.value=steer(p.mount,t,i);
     p.mount.getWorldPosition(near);p.range=near.distanceTo(camera.position);
     p.zone.center.copy(near);
     p.zone.radius=.59*p.mount.scale.x*root.matrixWorld.getMaxScaleOnAxis();
     d=Math.min(d,p.range);
     const sharp=p.hi&&(!p.lo||p.range<(p.hi.visible?223:185));
     if(p.hi)p.hi.visible=!!sharp;if(p.lo)p.lo.visible=!sharp;
   }
   if((d<420||lowFailed)&&!players[0].hi&&!hiPending&&performance.now()>=again)load('hi');
 };
 return {update,views:players.map(p=>p.view)};
}

// Reusable curved ribbons for spell paths. End-on trails are still capped by
// an independently lit head. Control points and widths breathe with each cast.
function streak(parent,hue){
 const n=26,geo=new T.BufferGeometry(),a=new Float32Array(n*6),colors=[],index=[];
 const c=new T.Color(hue);
 for(let j=0;j<n;j++){
   const k=j*2,p=(j/(n-1))**1.61;
   for(let h=0;h<2;h++)colors.push(c.r*p,c.g*p,c.b*p);
   if(j>0)index.push(k-2,k-1,k+1,k-2,k+1,k);
 }
 const pos=new T.BufferAttribute(a,3);pos.setUsage(T.DynamicDrawUsage);
 geo.setAttribute('position',pos);geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(index);
 const m=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:T.DoubleSide,depthWrite:false,transparent:true,blending:T.AdditiveBlending}));
 m.frustumCulled=false;m.raycast=()=>{};parent.add(m);
 const eye=point(),tangent=point(),p=point(),h=point(),r=point(),s=point();
 return (camera,fn,width,alpha)=>{
   m.visible=alpha>.01;if(!m.visible)return;
   m.material.opacity=alpha;m.parent.worldToLocal(eye.copy(camera.position));
   for(let j=0;j<n;j++){
     const t=j/(n-1);fn(t,p);fn(t+.001,h);
     tangent.subVectors(h,p);r.subVectors(eye,p);s.crossVectors(r,tangent).normalize().multiplyScalar(width*(.06+.94*t));
     pos.setXYZ(j*2,p.x-s.x,p.y-s.y,p.z-s.z);pos.setXYZ(j*2+1,p.x+s.x,p.y+s.y,p.z+s.z);
   }
   pos.needsUpdate=true;
 };
}
function radiance(root,shape,col,opacity=1){
 const m=new T.Mesh(shape,new T.MeshBasicMaterial({color:col,transparent:true,opacity,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
 m.raycast=()=>{};root.add(m);return m;
}

function cast(root,side,time,camera){
 const sign=side?1:-1,team=colors[side],paint=pam[side];
 const holder=layer(root,'Rising ward',[sign*30,grass,sign*14]);
 const deck=layer(holder,'Conjured battlement',[0,0,0]),pillar=workshop(deck),y=29;
 pillar.cyl(0x686079,0,13.5,0,2.53,2.19,26.99,8);
 for(let j=0;j<8;j++){
   const a=(j+.5)*tau/8,c=Math.cos(a),s=Math.sin(a);
   pillar.bar(0xdfd7bc,[2.41*c,0,2.41*s],[2.21*c,27,2.21*s],.3,.28,5);
   pillar.bar(team,[2.47*c,0,2.47*s],[2.22*c,26,2.22*s],.14,.12,5,'lamp');
 }
 for(let k=0;k<5;k++)pillar.cyl(k%2?team:0xdeb877,0,5+k*4.9,0,2.65,2.7,.44,8,0,k%2?'lamp':'metal');
 pillar.cyl(0xc9b380,0,26.97,0,2.54,3.72,2.04);
 pillar.cyl(0xece3ca,0,28.47,0,3.77,3.77,1.02);
 pillar.band(team,0,29,0,3.63,.18,undefined,'lamp',8);
 pillar.cyl(0x2c2c50,0,y,0,3.48,3.48,.16);
 pillar.finish();
 const ring=radiance(holder,new T.TorusGeometry(1,.044,5,32),team);ring.rotation.x=Math.PI/2;ring.position.y=.09;
 const orb=radiance(holder,new T.OctahedronGeometry(),paint);
 const dart=radiance(root,new T.IcosahedronGeometry(1.05,1),paint);
 const ring2=radiance(root,new T.TorusGeometry(1,.042,6,42),team);
 const flash=radiance(root,new T.IcosahedronGeometry(1,1),paint);
 const wave=radiance(root,new T.TorusGeometry(1,.025,4,30),paint);
 const trail=streak(root,team),core=streak(root,paint);
 const src=point(),goal=point(),axis=point(0,0,1);
 const glitter=layer(root,'Ward • refraction',[0,0,0]);
 const shards=workshop(glitter);
 for(let i=0;i<16;i++){
   const v=i*2.4,f=1+(i%4)*.16;
   shards.bead(i%3?paint:team,f*Math.cos(v),f*Math.sin(v),Math.cos(i*17)*.55,.16,.038,.04,[0,0,v],'lamp');
 }
 shards.finish().traverse(o=>{o.castShadow=false});
 let step=0;
 const curve=(t,p)=>{
   p.lerpVectors(src,goal,t);p.y+=4*t*(1-t)*15;p.z+=Math.sin(t*Math.PI)*6*sign;
 };
 const smear=(f,out)=>curve(Math.max(0,step-.36*(1-f)),out);
 return t=>{
   // Alternate ends. A summoning circle, a rising column, a shot, then a
   // ring dispersing over the defender's tower. No full-screen flashes.
   const s=t+side*4.96+.82,ph=s%9.92,round=Math.floor(s/9.92);
   const high=ease((ph-.32)/1.42)*(1-ease((ph-4.16)/1.6));
   const z=(round%2?1:-1)*sign*14;holder.position.z=z;
   holder.visible=ph<5.8;deck.visible=high>.002;
   // Grow out of the painted circle without protruding under the field.
   deck.scale.y=Math.max(.001,high);deck.rotation.y=1.58*(1-high);
   ring.material.opacity=ease(ph/.46)*(1-ease((ph-5.32)/.46));
   ring.scale.setScalar(5.1+Math.sin(ph*3.1)*.64);
   const charge=ease((ph-1.32)/.86)*(1-ease((ph-2.16)/.25));
   orb.visible=charge>.01;orb.position.y=high*y+2.45;
   orb.scale.setScalar(1.98*charge);orb.rotation.set(ph*2,ph*3,0);
   const travel=(ph-2.23)/1.54;
   step=clip(travel);
   src.set(30*sign,grass+y+2.45,z);
   goal.set(-goalX*sign,60.2,0);
   const stream=ease(travel*8)*(1-ease((travel-1)*4.6));
   dart.visible=travel>0&&travel<1;
   if(dart.visible){curve(step,dart.position);dart.scale.setScalar(1+Math.sin(step*Math.PI)*.33)}
   trail(camera,smear,1.44,stream*.73);core(camera,smear,.45,stream);
   const hit=(ph-3.72)/1.49,show=hit>0&&hit<1;
   for(const m of [flash,ring2,wave,glitter])m.visible=show;
   if(!show)return;
   const r=1-(1-hit)**2,soft=(1-hit)**1.42;
   ring2.position.copy(goal);ring2.quaternion.setFromUnitVectors(axis,v1.subVectors(src,goal).normalize());ring2.scale.setScalar(2+16*r);
   wave.position.copy(goal);wave.rotation.set(Math.PI/2+.33*sign,0,hit);wave.scale.setScalar(1+15*r);
   ring2.material.opacity=soft;wave.material.opacity=soft;
   flash.position.copy(goal);flash.scale.setScalar(1+8*r);flash.material.opacity=ease(hit*13)*(1-ease(hit*2))*.68;
   glitter.position.copy(goal);glitter.rotation.copy(ring2.rotation);glitter.scale.setScalar((2+10*r)*(1-ease((hit-.48)/.52)));
 };
}
export function mageTower({stadium,camera,anim,time,loader,movers}){
 if(!stadium)return;
 const root=layer(stadium.group,'Mage Tower • match',[0,0,0]);
 root.userData.keepHall=true;
 stadium.nearView=42;
 stadium.view=456;stadium.vantage={offset:[0,63,0],angle:2.83,tilt:.56};
 const fly=riders(root,loader,camera,time,movers);
 const left=cast(root,0,time,camera),right=cast(root,1,time,camera);
 const halos=[],under=[];
 for(const d of [-1,1]){
   const c=colors[d>0?1:0];
   halos.push([d*goalX,59,0,31,c,3.1],[d*goalX,48,0,25,c,2.41]);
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
   fly.update(t,dt,d);left(t);right(t);
 });
 return fly.views;
}
