import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {climb,doors,porch,reader,size,standing,steps,tread,walkers} from '../library-steps.js';

const grass=.3,along=(w,t)=>[w.from[0]+(w.to[0]-w.from[0])*t,w.from[1]+(w.to[1]-w.from[1])*t];

test('walkers go up and down the Biblioplex steps without jumps, sinking or floating',()=>{
 let last=climb(80,grass);
 assert.ok(Math.abs(last-porch)<.001);
 for(let z=80;z<=153;z+=.02){
   const y=climb(z,grass);
   assert.ok(last-y<.04&&y-last<.01,`jump at ${z}`);
   // Away from an edge the feet are on the stone itself.
   if(steps.every(([edge])=>Math.abs(z-edge)>.8))assert.ok(Math.abs(y-tread(z,grass))<.02,`off the step at ${z}`);
   assert.ok(Math.abs(y-tread(z,grass))<.9);
   last=y;
 }
 assert.ok(Math.abs(last-grass)<.001);
});
test('they pass between the open doors, and never through anyone who stands or sits there',()=>{
 for(const w of walkers)for(let t=0;t<=1;t+=.005){
   const [x,z]=along(w,t);
   if(z>doors.from&&z<doors.to)assert.ok(Math.abs(x)+.24*size<doors.clear,`${x} ${z}`);
   for(const p of [...standing,reader])assert.ok(Math.hypot(x-p.at[0],z-p.at[1])>1.7,`${x} ${z}`);
 }
});
test('there are a few students, on the floor or a step, and the reader sits a step above their feet',()=>{
 assert.ok(walkers.length+standing.length+1<=8);
 for(const p of standing)assert.equal(tread(p.at[1]),porch);
 const [x,z]=reader.at;
 assert.equal(tread(z),reader.seat);
 assert.equal(tread(z+.44*size),reader.floor);
 assert.ok(Math.abs(x)<22);
});
test('no figures are baked into the hall itself',()=>{
 const file=readFileSync(new URL('../models/halls/biblioplex-2.glb',import.meta.url));
 const gltf=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)));
 let wood=0;
 for(const mesh of gltf.meshes)for(const p of mesh.primitives)if(gltf.materials[p.material].name==='wood')wood+=gltf.accessors[p.attributes.POSITION].count;
 // Doors, shelves and books come to about 3,100 points. The old stand-in figures brought it to 5,300.
 assert.ok(wood>2000&&wood<3600,`${wood}`);
});
