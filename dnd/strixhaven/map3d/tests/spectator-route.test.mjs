import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {duration,orbit,patrol,snarlName} from '../spectator-route.js';
import {flightEnd,flightStart,shieldEnd,wardPose} from '../ward-flight.js';
const loader=registerHooks({resolve(id,ctx,next){
 return id==='three'?{url:new URL('../lib/three/build/three.module.js',import.meta.url).href,shortCircuit:true}:next(id,ctx);
}});
const {burst,wardCue,surgeAt}=await import('../snarl-surge.js');
loader.deregister();
const torus={x:0,z:-1819,campus:'Quandrix'};
const paddocks={x:-770,z:-1819,campus:'Quandrix',name:'Terraced Beastward',labelY:244};
const snarl={x:-1085,z:-1758,campus:'Quandrix',name:snarlName,labelY:232,group:{position:{y:42}}};
const out={set(x,y,z){return {x,y,z}}};
const places=[torus,paddocks,snarl];
const route=patrol(torus,places,()=>22);
test('patrol joins smoothly, keeps moving and clears the Torus roof',()=>{
 const a=route(0,out),b=route(duration,out);
 assert.ok(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<.001);
 for(let i=0;i<duration*20;i++){
   const {x,y,z}=route(i/20,out),p=route((i+1)/20,out);
   assert.ok(Math.hypot(Math.max(0,Math.abs(x)-169),Math.max(0,Math.abs(z)-190))>28);
   const step=Math.hypot(x-p.x,z-p.z);
   assert.ok(step>.08&&step<3.6);
 }
});
test('the whole patrol stays over the map and outside the Beastward',()=>{
 // Half the board: 36 columns of 105 and 36 rows of 121.24 world units.
 const wide=1890,deep=2182;
 for(let i=0;i<duration*20;i++){
   const {x,z}=route(i/20,out),X=x+torus.x,Z=z+torus.z;
   assert.ok(Math.abs(X)<wide-90&&Math.abs(Z)<deep-90,`${X} ${Z}`);
   assert.ok(Math.hypot(X-paddocks.x,Z-paddocks.z)>140);
 }
});
test('he makes more than one full circle of the Great Snarl at an even distance',()=>{
 const {enter,leave,lap}=route.circle;
 assert.ok(enter>0&&leave<duration&&leave-enter>lap*1.4);
 let last=null,turned=0;
 for(let t=enter;t<=leave;t+=.05){
   const {x,z}=route(t,out),dx=x+torus.x-snarl.x,dz=z+torus.z-snarl.z,a=Math.atan2(dz,dx);
   assert.ok(Math.abs(Math.hypot(dx,dz)-orbit.radius)<5);
   if(last!==null)turned+=Math.atan2(Math.sin(a-last),Math.cos(a-last));
   last=a;
 }
 assert.ok(Math.abs(turned)>Math.PI*2.9);
});
test('observer rises ahead of a tall landmark and clears its roof',()=>{
 const tower={campus:'Quandrix',x:426,z:torus.z+226,labelY:244};
 const climb=patrol(torus,[...places,tower],()=>22);
 for(let i=0;i<duration*10;i++){
   const {x,y,z}=climb(i/10,out);
   if(Math.hypot(x-426,z-226)<95)assert.ok(y>270);
 }
});
test('the eagle flies once the Snarl has settled and never crowds the Spectator',()=>{
 const {enter}=route.circle,bird={};
 assert.ok(wardCue>burst+5&&wardCue+shieldEnd<duration);
 assert.ok(Math.abs(surgeAt(wardCue).swell-1)<.02);
 // He is faded out for the last third of a second.
 for(let e=flightStart;e<flightEnd-.35;e+=.05){
   const {x,y,z}=route(enter+wardCue+e,out);wardPose(e,bird);
   assert.ok(Math.hypot(x+torus.x-bird.x,y-bird.y,z+torus.z-bird.z)>115,`${e}`);
 }
});
