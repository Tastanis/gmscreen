import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scarSurface} from '../riverbed.js';
import {burrows,trails,sample,crowd,rimDistance} from '../scar-runs.js';
import {bindRig,pace,pawAt,poseAt,strideData} from '../scar-gait.js';

function rng(s){
  return ()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return s/4294967296};
}
const path=Array.from({length:40},(_,i)=>({x:i*16,z:Math.sin(i/8)*35}));
const mouths=burrows(path,rng(3307)),tracks=trails(path,mouths,rng(6031));

test('the horde scatters, reverses along the valley, skips dens and circles home',()=>{
  assert.equal(new Set(mouths).size,15);
  assert.ok(tracks.length>300&&tracks.length<750);
  const delta=t=>mouths.indexOf(t.b)-mouths.indexOf(t.a);
  const directions=new Array(8).fill(0);
  for(const t of tracks){
    const {hx,hz}=sample(t,13,{});
    directions[Math.floor(4*Math.atan2(hz,hx)/Math.PI+8)%8]++;
    assert.ok(t.knots instanceof Int16Array);
    assert.equal(t.knots.length,(t.n+3)*3);
  }
  assert.ok(directions.every(n=>n>=8));
  for(const k of [-2,-1,0,1,2])assert.ok(tracks.filter(t=>delta(t)===k).length>=15);
});

test('routes enter and leave below the lip with a unit heading following the path',()=>{
  for(const t of tracks){
    const at=u=>sample(t,(u-t.offset)/t.cycles,{});
    const first=at(.000001),last=at(.999999);
    assert.ok(Math.hypot(first.x-t.a.x,first.z-t.a.z)<.01);
    assert.ok(Math.hypot(last.x-t.b.x,last.z-t.b.z)<.01);
    assert.ok(first.pitch>.6&&last.pitch<-.6);
    assert.ok(first.lift<.001&&last.lift<.001);
    let prev=first,visible=0;
    for(let j=1;j<48;j++){
      const p=at(j/48);
      assert.ok(p.stride>=prev.stride);
      assert.ok(Math.abs(Math.hypot(p.hx,p.hz)-1)<1e-6);
      assert.ok(p.lift>=0&&p.lift<=1);
      assert.ok(Number.isFinite(p.stride+p.pitch+p.rise));
      const next=at(j/48+.000001);
      assert.ok((next.x-p.x)*p.hx+(next.z-p.z)*p.hz>0);
      if(p.lift===1)visible++;
      prev=p;
    }
    assert.ok(visible>18);
  }
});

test('a circular den keeps its radius along a wall and climbing slows the stride',()=>{
  const height=(x,z)=>2*x-.6*z;
  const steep=burrows(path,rng(3307),height);
  for(const m of steep){
    const d=m.r/Math.sqrt(5);
    assert.ok(Math.abs(rimDistance(m,m.x+d,m.z)-m.r)<1e-8);
    assert.ok(Math.abs(rimDistance(m,m.x,m.z+m.r/Math.sqrt(1.36))-m.r)<1e-8);
  }
  const uphill=trails(path,steep,rng(6031),height);
  assert.equal(uphill.length,tracks.length);
  for(let i=0;i<tracks.length;i++){
    const a=tracks[i],b=uphill[i];
    assert.ok(b.cycles<a.cycles);
    assert.ok(b.length<b.cost);
    assert.ok(b.length<510);
    assert.ok(Math.abs(sample(b,(.999999-b.offset)/b.cycles,{}).stride
      -b.phase/(2*Math.PI)-b.length/(pace*b.size))<.01);
  }
});

test('separation is repeatable when zooming away or dropping frames',()=>{
  const tick=crowd(tracks),now=tick(3.5);
  const saved=structuredClone(now);
  assert.ok(now.some(s=>s.sx!==0));
  for(const t of [0,19.5,134.84,300.5]){
    assert.equal(tick(t),now);
    for(let i=0;i<now.length;i++){
      const a=sample(tracks[i],t,{}),b=now[i];
      assert.ok(Math.hypot(b.x-a.x,b.z-a.z)<1.57);
    }
  }
  assert.deepEqual(tick(3.5),saved);
});

test('head-on runners sidestep to opposite sides without a jump at the passing point',()=>{
  const make=dir=>{
    const a={x:-12*dir,z:0,r:2.8,gx:0,gz:0},b={...a,x:-a.x};
    const knots=new Int16Array(33);
    for(let i=0;i<11;i++){
      knots[i*3]=(i-1)*3*dir*96;
      knots[i*3+2]=(i-1)*3*64;
    }
    return {a,b,knots,n:8,size:1,phase:0,cycles:.25,offset:0,length:24};
  };
  const tick=crowd([make(-1),make(1)]);
  const [a,b]=tick(2);
  assert.ok(a.z*b.z<0&&Math.abs(a.z-b.z)>1.5);
  for(const t of [1.89,2.025,2.16]){
    const prev=structuredClone(tick(t-.00001));
    for(const [i,p] of tick(t+.00001).entries()){
      assert.ok(Math.hypot(p.x-prev[i].x,p.z-prev[i].z)<.001);
      assert.ok(Math.abs(Math.hypot(p.hx,p.hz)-1)<.00001);
    }
  }
});

test('all fourteen joints loop smoothly in the same small pose texture on either slope',()=>{
  const {width,height,data}=strideData();
  assert.equal(width,33);assert.equal(height,14*3*3);
  assert.ok(data.every(Number.isFinite));assert.ok(data.length*2<34000);
  for(let r=0;r<height;r++)for(let k=0;k<4;k++){
    const i=4*r*width+k;
    assert.ok(Math.abs(data[i]-data[i+(width-1)*4])<.000001);
  }
});

test('hand stays planted through weight transfer, reaches higher up a slope and leads the opposite foot',()=>{
  const transform=(m,v)=>m.map(row=>row[3]+v.reduce((s,c,j)=>s+row[j]*c,0));
  const palm=(u,slope)=>transform(poseAt(u,slope)[4],[.934,.06,.91]);
  for(const slope of [-1,0,1]){
    const a=palm(.05,slope),b=palm(.28,slope);
    assert.ok(Math.abs(a[0]-b[0]-.23*pace)<.00001);
    assert.ok(Math.abs(a[1]-b[1])<.00001);
    assert.ok(palm(.8,slope)[1]>a[1]+.3);
    for(let i=0;i<32;i++){
      const u=i/32,p=pawAt(0,u,slope,{});
      assert.ok(Math.hypot(...palm(u,slope).map((v,k)=>v-[p.x,p.y,p.z][k]))<1e-6);
    }
  }
  assert.ok(palm(.2,1)[0]>palm(.2,0)[0]+.2);
  assert.ok(pawAt(0,.2,0,{}).swing===0&&pawAt(2,.2,0,{}).swing>.5);
});

test('the packed rig distinguishes neighboring palms and feet while preserving weight sums',()=>{
  const ids=bindRig([[.8,.1,.8],[.9,.1,-.3],[-1,.09,.7],[-.6,.12,-1]],[]);
  assert.deepEqual(ids.map(a=>a[1]>>4),[1,2,3,4]);
  for(const [ab,cl,w,t] of ids){
    assert.ok((ab&15)<14&&(ab>>4)<14&&(cl&15)<14);
    assert.ok(w+t<=255);
  }
});

test('the salt bed respects both triangle splits, even when terrain omits vertices or releases buffers',()=>{
  for(const diag of [true,false]){
    const pos=[];
    for(let j=0;j<5;j++)for(let i=0;i<5;i++)pos.push(i*3-6,1234,j*4-8);
    const verts=[0,4,20,24],heights=[4,10,11,28];
    for(const [i,v] of verts.entries())pos[3*v+1]=heights[i];
    const idx=new Uint32Array(diag?[0,24,4,0,20,24]:[0,20,4,20,24,4]);
    const tiles={children:[0,3].map(start=>({geometry:{index:{array:idx},attributes:{position:{array:pos}},
      drawRange:{start,count:3},boundingBox:{min:{x:-6,z:-8},max:{x:6,z:8}}}}))};
    const floor=scarSurface(tiles,[{x:0,z:0}],5,3,4,()=>-9876);
    idx.fill(0);pos.fill(0);
    for(let i=0;i<83;i++){
      const u=(i*.2837)%1,v=(i*.7235)%1;
      const want=4+6*u+7*v+11*(diag?Math.min(u,v):Math.max(0,u+v-1));
      assert.ok(Math.abs(floor(12*u-6,16*v-8)-want)<.00001);
    }
    assert.equal(floor(1500,0),-9876);
    assert.equal(floor(-25,7),-9876);
  }
});
