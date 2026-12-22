import test from 'node:test';
import assert from 'node:assert/strict';
import {gradeWalks} from '../campus-paths.js';
import {outer,publicFork} from '../civic-plan.js';

test('the two-tone paving leads from the fork to the gate without branches',()=>{
  const main=outer.filter(r=>r.procession);
  assert.equal(main.length,5);
  const route=[...main.filter(r=>r.procession>0),...main.filter(r=>r.procession<0).reverse().map(({a,b})=>({a:b,b:a}))];
  assert.equal(route[0].a,publicFork);
  for(let j=1;j<route.length;j++)assert.equal(route[j].a,route[j-1].b);
  assert.ok(Math.hypot(route.at(-1).b[0]-984,route.at(-1).b[1]+689)<1);
});
for(const dx of [4.3,7.9])test('level bridge landings preserve the channel and surrounding land at '+dx,()=>{
  const nx=Math.ceil(1610/dx),nz=Math.ceil(500/dx),n=nx*nz;
  const H=new Float32Array(n).fill(-6),nor=new Float32Array(n*3),pos=new Float32Array(n*3);
  for(let k=0;k<n;k++)pos.set([k%nx*dx,-6,Math.floor(k/nx)*dx],3*k);
  const seg=y=>({x:0,y,z:1500,w:y});
  const deck=gradeWalks({H,pos,nor,nx,nz,dx,dz:dx},[seg(75),null,null,seg(245),seg(408)],[800,408]);
  const at=(x,z)=>H[Math.round(z/dx)*nx+Math.round(x/dx)];
  for(const side of [-1,1]){
    for(const off of [-10,0,10])assert.ok(Math.abs(at(800+91*side,408+off)-deck-.6)<.01);
  }
  assert.equal(at(800,408),-6);
  assert.equal(at(680,345),-6);
  for(const z of [75,245,408]){
    assert.equal(at(350,z),-6);
    assert.equal(at(1400,z),-6);
    assert.ok(at(600,z)>0);
  }
});
