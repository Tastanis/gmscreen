import {test} from 'node:test';
import assert from 'node:assert/strict';
import {duration,patrol} from '../spectator-route.js';
const torus={x:0,z:-1819,campus:'Quandrix'};
const out={set(x,y,z){return {x,y,z}}};
const route=patrol(torus,[torus],()=>22);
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
test('observer rises ahead of a tall landmark and clears its roof',()=>{
 const tower={campus:'Quandrix',x:426,z:torus.z+226,labelY:244};
 const climb=patrol(torus,[torus,tower],()=>22);
 for(let i=0;i<duration*10;i++){
   const {x,y,z}=climb(i/10,out);
   if(Math.hypot(x-426,z-226)<95)assert.ok(y>270);
 }
});
