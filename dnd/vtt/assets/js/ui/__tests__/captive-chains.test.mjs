import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { monsterMini } from '../../../../board3d/mini-variants.mjs';
import { createMiniEffects } from '../../../../board3d/mini-effects.mjs';

// Match the VTT import map. The headless tests use the same Three build as the browser.
const root = new URL('../../../../board3d/',import.meta.url);
const three = new URL('lib/three.module.js',root).href;
register('data:text/javascript,'+encodeURIComponent(
  'export async function resolve(s,c,next){return s==="three"?{url:'+JSON.stringify(three)+',shortCircuit:true}:next(s,c)}'
));
const THREE = await import('three');
const { chainList, createChains, createRope, chainLength } = await import('../../../../board3d/captive-chains.mjs');
const config = JSON.parse(readFileSync(new URL('assets/minis/minis.json',root),'utf8'));
const names=['Captive Man','Captive Elf','Captive Child','Captive Woman','Captive Elder'];
const holder={id:'d', name:'Clawthesis', x:5, y:5};
const person=(i,x=7,y=6,z=0)=>({id:'c'+i,name:names[i],x,y,z});
const all=()=>[holder,...names.map((_,i)=>person(i,5+(i-2)*.05,6.5))];

function world(tokens) {
  const records=tokens.map(t=>({width:1,height:1,z:0,...t}));
  const camera={position:new THREE.Vector3(5,6,12)}, parent=new THREE.Group(), models=new Map();
  function place() {
    const parts=new Map();
    for (const r of records) {
      const spec=monsterMini(config,r,r.id);
      if (!spec) continue;
      let mini=models.get(r.id);
      if (!mini) { mini=new THREE.Object3D(); models.set(r.id,mini); }
      mini.userData.model=spec.model;
      mini.visible=!r.cut;
      mini.position.set(r.x,r.z+.17,r.y);
      mini.scale.setScalar(spec.scale||1);
      mini.rotation.y=Math.atan2(camera.position.x-r.x,camera.position.z-r.y);
      const binding=config.effects[spec.model]?.[0];
      parts.set(r.id,{id:r.id,mini,record:r,role:binding?.role,params:binding?.params});
    }
    return parts;
  }
  const list=groundAt=>chainList(place(),{groundAt});
  return {records,camera,parent,place,list};
}

function settle(rope,c) {
  let n=0;
  while (n<400 && rope.update(c.from,c.collar,c.bodies,c.floor,c.options)) n++;
  return n;
}
function measure(p) {
  let length=0,most=0;
  for (let i=1;i<p.length;i++) {
    const d=p[i].distanceTo(p[i-1]); length+=d; most=Math.max(most,d);
  }
  return {length,most};
}

test('five collars, three distinct right-hand grips and two distinct left-hand grips',()=>{
  const links=world(all()).list();
  assert.equal(links.length,5);
  assert.deepEqual(links.map(c=>c.from.x<5),[true,true,true,false,false]);
  assert.equal(new Set(links.map(c=>c.from.toArray().map(v=>v.toFixed(3)).join())).size,5);
  for (let i=0; i<names.length; i++) {
    const key='captive-'+names[i].split(' ')[1].toLowerCase();
    assert.equal(config.monsters['ashgrave-prisoner-'+key.slice(8)].model,key);
    assert.equal(config.names[names[i].replace('Captive','Freed').toLowerCase()].model,key);
  }
});

test('112 combinations of distance, angle and height keep both anchors, slack, body and floor clearance',()=>{
  for (const d of [.75,1,1.5,2.2,4,8,15]) for (let a=0;a<360;a+=45) for (const z of [0,2]) {
    const w=world([{...holder,x:20,y:20},person((a/45)%5,20+Math.cos(a*Math.PI/180)*d,20+Math.sin(a*Math.PI/180)*d,z)]);
    w.camera.position.set(22,6,30);
    const [c]=w.list(()=>0), rope=createRope();
    assert.ok(settle(rope,c)<=301);
    const p=rope.points(),ring=c.collar.center.clone().addScaledVector(rope.ring(),c.collar.radius);
    assert.ok(p[0].distanceTo(c.from)<.002);
    assert.ok(p.at(-1).distanceTo(ring)<.002);
    const give=measure(p).length/chainLength(c.from.distanceTo(c.collar.center),c.options);
    assert.ok(give<(z?1.08:1.05), 'stretch '+give);
    for (const q of p.slice(3,-3)) {
      assert.ok(c.floor(q.x,q.z,q.y)-q.y<.004);
      for (const b of c.bodies) if (q.y<b.top-.02) assert.ok(b.radius-Math.hypot(q.x-b.x,q.z-b.z)<.03);
    }
  }
});

test('a drag pays out and retracts individual links in one mesh',()=>{
  const w=world([holder,person(1,6,5)]), batch=createChains(w.parent),counts=[];
  for (const x of [6,7,9,14,9,7,6]) {
    w.records[1].x=x; batch.sync(w.list());
    for (let i=0;i<20;i++) batch.update(1/60);
    counts.push(batch.mesh.count);
  }
  assert.ok(counts[1]>counts[0] && counts[2]>counts[1] && counts[3]>counts[2]);
  assert.ok(Math.abs(counts[6]-counts[0])<=2);
  assert.equal(w.parent.children.length,1);
  batch.dispose();
  assert.equal(w.parent.children.length,0);
});

test('dragging rapidly in two full circles never tears or invalidates a rope',()=>{
  const w=world([holder,person(0,6,5)]), rope=createRope();
  for (let i=0;i<240;i++) {
    const a=i/240*Math.PI*4;
    w.records[1].x=5+Math.cos(a)*(1+i/60); w.records[1].y=5+Math.sin(a)*(1+i/60);
    const [c]=w.list();
    rope.update(c.from,c.collar,c.bodies,c.floor,c.options);
    const m=measure(rope.points());
    assert.ok(Number.isFinite(m.length)); assert.ok(m.most<.16);
  }
});

test('slack follows hilly ground',()=>{
  const land=(x,y)=>.55+.55*Math.sin(x*1.5+.6)*Math.cos(y*1.3);
  let touch=0;
  for (const [x,y] of [[9,5],[2,9],[7,10],[5.8,5.6],[12,2]]) {
    const w=world([{...holder,z:land(5,5)},person(3,x,y,land(x,y))]);
    const [c]=w.list(land), rope=createRope();
    settle(rope,c);
    for (const q of rope.points().slice(3,-3)) {
      assert.ok(land(q.x,q.z)-q.y<.004);
      if (q.y-land(q.x,q.z)<.02) touch++;
    }
  }
  assert.ok(touch>20);
});

function board(tokens,options={},definitions=config.effects) {
  const w=world(tokens), fx=createMiniEffects(w.parent,definitions,options);
  function step() {
    for (const {record,mini} of w.place().values()) fx?.observe(mini,record,record);
    return fx?.update(1/60,w.camera);
  }
  const mesh=()=>w.parent.getObjectByName('vtt-captive-chains');
  async function ready() {
    const deadline=Date.now()+3000;
    while (!mesh() && Date.now()<deadline) {
      step();
      if (!mesh()) await new Promise(resolve=>setTimeout(resolve,5));
    }
    assert.ok(mesh()?.count>1);
  }
  return {...w,fx,step,ready,mesh};
}

test('the manager sleeps settled physics, wakes for camera, movement or terrain and clears hidden, released or gone ends',async()=>{
  let samples=0,version=0;
  const b=board([holder,person(2)],{groundAt:()=>{ samples++;return 0; },groundVersion:()=>version});
  await b.ready();
  let n=0;
  while (b.step() && n<400) n++;
  assert.ok(n<=301);
  const old=samples, rendered=b.mesh().instanceMatrix.version;
  for (let i=0; i<600; i++) assert.equal(b.step(),false);
  assert.equal(samples,old);
  assert.equal(b.mesh().instanceMatrix.version,rendered);
  version++; assert.equal(b.step(),true); assert.ok(samples>old);
  b.records[1].x=7.5; assert.equal(b.step(),true);
  b.camera.position.set(-5,10,2); assert.equal(b.step(),true);
  for (const prop of ['gone','cut','hidden','faded']) for (const r of b.records) {
    r[prop]=true; b.step(); assert.equal(b.mesh(),undefined,prop);
    r[prop]=false; b.step(); assert.ok(b.mesh()?.count>10);
  }
  b.records[1].name='  FREED Child'; b.step(); assert.equal(b.mesh(),undefined);
  b.records[1].name='Captive Child'; b.step(); assert.ok(b.mesh());
  b.fx.dispose(); assert.equal(b.parent.children.length,0);
});

test('one holder serves all five in either drop order, re-adds a removed model and respects viewer sight',async()=>{
  for (const holderFirst of [true,false]) {
    const team=all();
    let invisible=null;
    const b=board(holderFirst?team.slice(0,1):team.slice(1),{canSee:r=>r.id!==invisible});
    b.step(); assert.equal(b.mesh(),undefined);
    b.records.push(...(holderFirst?team.slice(1):team.slice(0,1)).map(t=>({width:1,height:1,z:0,...t})));
    await b.ready();
    const c=b.mesh(),count=c.count;
    assert.ok(count>100);
    invisible='c1'; b.step(); assert.ok(c.count<count);
    invisible=null; b.step(); assert.ok(c.count>count*.95);
    const ix=b.records.findIndex(r=>r.id==='c3'), [removed]=b.records.splice(ix,1);
    b.step(); assert.ok(c.count<count);
    b.records.push(removed); b.step(); assert.ok(c.count>count*.95);
    let freed=0;
    for (const item of [c.geometry,c.material,c]) item.addEventListener('dispose',()=>freed++);
    invisible='d'; b.step(); assert.equal(b.mesh(),undefined); assert.equal(freed,3);
    invisible=null; b.step(); assert.ok(b.mesh()); assert.notEqual(b.mesh(),c);
    b.records.splice(b.records.findIndex(p=>p.id==='d'),1);
    b.step(); assert.equal(b.mesh(),undefined);
    b.fx.dispose();
  }
});

test('links follow resolved models, including renamed monster drops, explicit player minis and a new model using only JSON',async()=>{
  const b=board([{...holder,name:'Warden A',monster:'ashgrave-clawthesis'},
    {...person(2),name:'Child #7',mini:{model:'captive-child',scale:1.15}}]);
  await b.ready();
  b.records[1].name='Freed Child #7'; b.step(); assert.equal(b.mesh(),undefined);
  b.fx.dispose();
  const defs={'nora-ann-wu':config.effects['clawthesis-chain-devil'],'captive-elf':config.effects['captive-elf']};
  const other=board([{...holder,name:'Nora'},person(1)],{},defs);
  await other.ready(); other.fx.dispose();
});

test('the nearest matching holder wins, memory drops removed pairs, and separate groups cannot cross',async()=>{
  const copy={...holder,id:'copy',x:12};
  const w=world([holder,copy,person(2)]), memory=new Map();
  assert.equal(chainList(w.place(),{memory})[0].key,JSON.stringify(['d','c2']));
  w.records[2].x=11;
  assert.equal(chainList(w.place(),{memory})[0].key,JSON.stringify(['copy','c2']));
  assert.equal(memory.size,1);
  w.records.pop(); chainList(w.place(),{memory}); assert.equal(memory.size,0);
  const defs=structuredClone(config.effects);
  defs['captive-child'][0].group='another party';
  const b=board([holder,person(2)],{},defs);
  b.step(); await new Promise(resolve=>setImmediate(resolve)); b.step();
  assert.equal(b.parent.children.length,0); b.fx.dispose();
});

test('disabled, unrelated, incomplete and unregistered setups load no effect module',()=>{
  let loads=0,visibleChecks=0;
  const opts={effects:new Map([['chains',{roles:['holder','captive'],load(){loads++; return Promise.resolve({});}}]]),
    canSee:()=>{visibleChecks++; return true;}};
  const unrelated=board(Array.from({length:100},(_,i)=>({id:'u'+i,name:'Nora',x:i,y:0})),opts);
  for(let i=0;i<25;i++) unrelated.step();
  assert.equal(visibleChecks,0);
  unrelated.fx.dispose();
  for (const change of ['disabled','missing','path','constructor']) {
    const defs=structuredClone(config.effects),binding=defs['clawthesis-chain-devil'][0];
    if (change==='disabled') binding.enabled=false;
    if (change==='missing') delete defs['clawthesis-chain-devil'];
    if (change==='path') binding.id='./unexpected.mjs';
    if (change==='constructor') binding.id='constructor';
    const b=board(all(),opts,defs);
    b.step(); b.step(); b.fx.dispose();
    assert.equal(b.parent.children.length,0);
  }
  assert.equal(loads,0);
});

test('a late import cannot attach to a deleted pair or to the next map',async()=>{
  let finish,created=0,loads=0;
  const wait=new Promise(resolve=>{finish=resolve;});
  const effects=new Map([['chains',{roles:['holder','captive'],load:()=>{loads++;return wait;}}]]);
  const old=board(all(),{effects}), removed=board(all(),{effects});
  old.step(); removed.step(); old.step(); removed.step(); assert.equal(loads,2);
  old.fx.dispose(); removed.records.shift(); removed.step();
  finish({createEffect(){created++;return {};}}); await wait;
  old.step(); removed.step();
  assert.equal(created,0); assert.equal(old.parent.children.length,0); assert.equal(removed.parent.children.length,0);
  removed.fx.dispose();
});

test('Vesper’s confirmed burst is anchored to the cast, expires at five seconds and ignores hidden or unrelated uses',async()=>{
  let time=0;
  const events=new EventTarget(), parent=new THREE.Group(), mini=new THREE.Group();
  mini.userData.model='vesper-nyxvale';
  mini.position.set(3,2,7);
  const fx=createMiniEffects(parent,config.effects,{events,now:()=>time});
  const tick=(hidden=false)=>{fx.observe(mini,{id:'v',hidden},{});fx.update(.1);};
  const fire=(actionName='Smoke Bomb',sourceId='v')=>events.dispatchEvent(new CustomEvent('ability-automation:committed',{
    detail:{sourceId,actionName}
  }));
  tick(true);fire();tick();fire('Other');fire('Smoke Bomb','second');
  const settle=async()=>{await import('../../../../board3d/area-smoke.mjs');await new Promise(resolve=>setImmediate(resolve));tick();};
  await settle();assert.equal(parent.children.length,0);
  fire();mini.position.x+=10;time=250;await settle();
  assert.equal(parent.children.length,1);
  const cloud=parent.children[0];
  assert.equal(cloud.name,'vtt-area-smoke');
  assert.deepEqual(cloud.position.toArray(),[3,2,7]);
  let freed=0;
  for(const entry of [cloud.geometry,cloud.material])entry.addEventListener('dispose',()=>freed++);
  time=4999;tick(true);assert.equal(parent.children.length,1);
  time=5000;tick();assert.equal(parent.children.length,0);assert.equal(freed,2);
  fire();await settle();assert.equal(parent.children.length,1);
  fx.dispose();fire();await settle();assert.equal(parent.children.length,0);
});

test('remote puffs never echo, outlive five seconds, or reveal an unseen caster',async()=>{
  const events=new EventTarget(), parent=new THREE.Group(), mini=new THREE.Group();
  mini.userData.model='vesper-nyxvale';
  let time=0,visible=false,sent=0;
  const fx=createMiniEffects(parent,config.effects,{events,now:()=>time,canSee:()=>visible});
  events.addEventListener('vtt:share-mini-effect',()=>sent++);
  const tick=()=>{fx.observe(mini,{id:'v'},{});return fx.update(.1);};
  const receive=(ageMs,slot=0)=>events.dispatchEvent(new CustomEvent('vtt:receive-mini-effect',{
    detail:{sourceId:'v',slot,ageMs},
  }));
  const settle=async()=>{await import('../../../../board3d/area-smoke.mjs');await new Promise(resolve=>setImmediate(resolve));tick();};
  tick();receive(20);visible=true;tick();receive(5000);receive(100,9);
  await settle();assert.equal(parent.children.length,0);
  receive(3100);await settle();assert.equal(parent.children.length,1);
  assert.equal(tick(),false,'smoke needs no shadow update');
  time=1899;tick();assert.equal(parent.children.length,1);
  time=1900;tick();assert.equal(parent.children.length,0);
  receive(0);await settle();assert.equal(parent.children.length,1);
  fx.dispose();assert.equal(parent.children.length,0);assert.equal(sent,0);
});
