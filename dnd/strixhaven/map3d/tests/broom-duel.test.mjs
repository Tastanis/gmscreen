import test from 'node:test';
import assert from 'node:assert/strict';
import {ROUND,GOAL,HEART,WARD,DIVES,LOOSED,place,pose,since} from '../broom-duel.js';
const at=(t,i)=>{const o={set(x,y,z){this.x=x;this.y=y;this.z=z;return this}};return place(t,i,o)};
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z),STEP=1/60;
test('the riders fly one unbroken round, never too fast and never through each other',()=>{
  let close=1e9,when=0;
  for(const i of [0,1]){let top=0,tt=0;for(let t=0;t<ROUND;t+=STEP){const v=gap(at(t,i),at(t+STEP,i))/STEP;if(v>top){top=v;tt=t}}
    console.log('rider',i,'fastest',top.toFixed(1),'at',tt.toFixed(2));assert.ok(top<62,`rider ${i} reaches ${top} at ${tt}`);
    assert.ok(gap(at(ROUND-1e-6,i),at(0,i))<.05)}
  for(let t=0;t<ROUND;t+=STEP){const g=gap(at(t,0),at(t,1));if(g<close){close=g;when=t}}
  console.log('closest',close.toFixed(1),'at',when.toFixed(2));assert.ok(close>8.5,`${close} at ${when}`);
});
test('nobody ever reaches a mascot or flies through a tower',()=>{
  for(const i of [0,1]){let m=1e9,w=0;for(let t=0;t<ROUND;t+=STEP){const p=at(t,i);for(const s of [-1,1]){const g=gap(p,{x:s*GOAL,y:HEART,z:0});if(g<m){m=g;w=t}
    if(p.y<54)assert.ok(Math.hypot(p.x-s*GOAL,p.z)>9)}assert.ok(p.y>50&&p.y<82,`height ${p.y} at ${t}`)}
    console.log('rider',i,'nearest a mascot',m.toFixed(1),'at',w.toFixed(2));assert.ok(m>9.2,`${m} at ${w}`)}
});
test('each dive is turned back: off the shield, or out of the beam',()=>{
  for(const d of DIVES){const goal={x:(d.who?-1:1)*GOAL,y:HEART,z:0},hit=at(d.t,d.who);
    if(d.how==='ward')assert.ok(gap(hit,goal)>WARD&&gap(hit,goal)<WARD+2.6,'the broom touches the shield, the rider does not pass it');
    const later=at(d.t+(d.how==='ward'?1.2:LOOSED+.6),d.who);assert.ok(gap(later,goal)>gap(hit,goal)+14,'thrown clear');assert.ok(since(d.t+.5,d)>.49)}
});
test('headings turn smoothly, apart from a tumble',()=>{
  const near=a=>((a%(2*Math.PI))+3*Math.PI)%(2*Math.PI)-Math.PI;
  for(const i of [0,1]){let m=0,w=0;for(let t=0;t<ROUND;t+=STEP){const a=Math.abs(near(pose(t+STEP,i).yaw-pose(t,i).yaw));if(a>m){m=a;w=t}}console.log('rider',i,'sharpest turn',m.toFixed(3),'at',w.toFixed(2));assert.ok(m<.2)}
});
