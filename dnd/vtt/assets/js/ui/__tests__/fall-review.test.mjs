import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountFallReview} from '../fall-review.js';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const record=(id='one')=>({kind:'fall',status:'pending',actorId:'GM',sceneId:'scene',operationId:id,targetId:id,details:{squares:3}});
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await delay(5);}assert.fail('Condition did not settle');}
function fixture(options={}){
 const matches=(el,selector)=>selector==='button'?el.tag==='button':selector==='[data-fall-review]'?Object.hasOwn(el.dataset,'fallReview'):selector==='.vtt-token--falling'?el.classList.contains('vtt-token--falling'):Object.hasOwn(el.dataset,'placementId');
 class Element {
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.style={};this.text='';this.disabled=false;const classes=new Set();this.classList={add:(...v)=>v.forEach(x=>classes.add(x)),remove:v=>classes.delete(v),contains:v=>classes.has(v)};}
  set textContent(value){this.text=value;} get textContent(){return this.text+this.children.map(c=>c.textContent).join('');}
  append(...children){for(const c of children){c.parent=this;this.children.push(c);}}
  remove(){this.parent.children=this.parent.children.filter(c=>c!==this);}
  setAttribute(){} getBoundingClientRect(){return {left:0,right:20,top:0,width:100,height:100};}
  querySelectorAll(selector){return this.children.flatMap(c=>[...(matches(c,selector)?[c]:[]),...c.querySelectorAll(selector)]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
 }
 const body=new Element('body'),mapToken=new Element('div');mapToken.dataset.placementId='one';body.append(mapToken);
 const doc={body,hidden:false,createElement:tag=>new Element(tag),querySelector:s=>body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),addEventListener(){},removeEventListener(){}};
 const old={document:globalThis.document,innerWidth:globalThis.innerWidth,innerHeight:globalThis.innerHeight};
 Object.assign(globalThis,{document:doc,innerWidth:1280,innerHeight:720});
 let sceneId='scene',records=[],reads=0,active=0,maxActive=0,damage=0,prone=0,claims=0,animations=0,writes=[];
 const token=document.querySelector('[data-placement-id]'),add=token.classList.add.bind(token.classList);
 token.classList.add=(...names)=>{if(names.includes('vtt-token--falling'))animations++;add(...names);};
 const handle=mountFallReview({context:()=>({userId:'GM',sceneId}),placement:id=>({id,name:id}),traits:async()=>({agility:options.agility||0,size:1}),
  damage:async()=>{damage++;if(options.failDamage)throw Error('uncertain');},prone:async()=>{prone++;},
  api:async request=>{
   if(request){writes.push(request);if(options.failFinish&&request.action==='finish')throw Error('uncertain dismissal');const r=records.find(r=>r.operationId===request.operationId);if(request.action==='start'){claims++;if(r.status!=='pending')return {granted:false};r.status='applying';return {granted:true};}r.status=request.status;return {};}
   reads++;active++;maxActive=Math.max(maxActive,active);const snapshot=structuredClone(records);
   try{if(options.read)await options.read(reads);return snapshot;}finally{active--;}
  },...options.mount});
 return {handle,get writes(){return writes;},get reads(){return reads;},get maxActive(){return maxActive;},get damage(){return damage;},get prone(){return prone;},get claims(){return claims;},get animations(){return animations;},
  set records(value){records=value;},get records(){return records;},scene:value=>sceneId=value,
  panel:()=>document.querySelector('[data-fall-review]'),close:()=>{handle();Object.assign(globalThis,old);}};
}
test('no ledger reads while offline or hidden, one catch-up when the table is visible again',async()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 const status={onLine:false};
 Object.defineProperty(globalThis,'navigator',{value:status,configurable:true});
 const f=fixture();
 try{
  await delay(25);assert.equal(f.reads,0);
  document.hidden=true;status.onLine=true;f.handle.wake();await delay(25);assert.equal(f.reads,0);
  document.hidden=false;f.handle.wake();f.handle.wake();await until(()=>f.reads===1);
 }finally{
  f.close();
  if(original)Object.defineProperty(globalThis,'navigator',original);else delete globalThis.navigator;
 }
});

for (const early of [true,false]) test('one catch offer, the bystander is independent, and the GM still reviews prone · early='+early,async()=>{
 const hits=[], prone=[], offered=[];
 const receipt={id:'fall:one',sourceId:'one'};
 const f=fixture({mount:{
  fallReaction:r=>({receipt,offer:()=>offered.push(r.targetId),track:id=>id!=='bystander'}),
  damage:async(id,n,type,options)=>hits.push([id,options?.strike?.id]),prone:async id=>prone.push(id),
 }});
 try{
  f.records=[{...record(),details:{squares:4,collidedIds:['catcher','bystander']}}];
  await until(f.panel);
  const press=label=>f.panel().querySelectorAll('button').find(b=>b.textContent===label).onclick();
  if(early){press('Offer catch');press('Offer catch');assert.deepEqual(offered,['one']);assert.equal(hits.length,0);}
  await press('Apply');
  assert.deepEqual(offered,['one']);
  assert.deepEqual(hits,[['one','fall:one'],['catcher','fall:one'],['bystander',undefined]]);
  assert.ok(prone.includes('one'));
  assert.equal(f.claims,1);
 }finally{f.close();}
});

test('a full-height fall ignores both Agility and shorter falls and never offers Climbing',async()=>{
 const hits=[];
 const f=fixture({mount:{traits:async()=>({agility:4,fallReduction:3,size:1}),damage:async(id,n)=>hits.push([id,n])}});
 try{
  f.records=[{...record(),details:{squares:4,unreduced:true,movementKind:'walk'}}];
  f.handle.wake();await until(f.panel);
  assert.match(f.panel().textContent,/Full height.*No reductions/);
  assert.doesNotMatch(f.panel().textContent,/Climbing|Shorter fall/);
  await f.panel().querySelectorAll('button').find(b=>b.textContent==='Apply').onclick();
  assert.deepEqual(hits,[['one',8]]);assert.equal(f.prone,1);
 }finally{f.close();}
});

test('movement wakes coalesce during an in-flight read; prompt does not wait for animation; Apply runs once',async()=>{
 const gate=deferred();const f=fixture({read:n=>n===1?gate.promise:undefined});
 try{await until(()=>f.reads===1);f.records=[record()];for(let i=0;i<20;i++)f.handle.wake();gate.resolve();await until(f.panel);
  assert.equal(f.reads,2);assert.equal(f.maxActive,1);assert.equal(f.animations,1);
  assert.ok(document.querySelector('.vtt-token--falling'),'prompt exists while animation is still playing');
  for(let i=0;i<20;i++)f.handle.wake();await delay(20);assert.equal(f.reads,2);assert.equal(f.animations,1);
  const apply=[...f.panel().querySelectorAll('button')].find(b=>b.textContent==='Apply');await Promise.all([apply.onclick(),apply.onclick()]);
  await delay(20);assert.equal(f.damage,1);assert.equal(f.prone,1);assert.equal(f.claims,1);assert.equal(f.records[0].status,'completed');assert.equal(f.panel(),null);
 }finally{f.close();}
});
test('closing a review immediately advances to the next receipt without reapplying the first',async()=>{
 const f=fixture();try{f.records=[record(),record('two')];await until(f.panel);
  await [...f.panel().querySelectorAll('button')].find(b=>b.textContent==='Dismiss').onclick();await until(()=>f.panel()?.textContent.includes('two'));
  assert.equal(document.querySelectorAll('[data-fall-review]').length,1);assert.equal(f.records[0].status,'dismissed');assert.equal(f.damage,0);
 }finally{f.close();}
});
test('uncertain damage remains blocked through repeated wakeups and Apply attempts',async()=>{
 const f=fixture({failDamage:true});try{f.records=[record()];await until(f.panel);const apply=[...f.panel().querySelectorAll('button')].find(b=>b.textContent==='Apply');
  await apply.onclick();f.handle.wake();await apply.onclick();await delay(20);assert.equal(f.damage,1);assert.equal(f.claims,1);assert.equal(f.records[0].status,'needs_review');assert.match(f.panel().textContent,/Outcome uncertain/);
 }finally{f.close();}
});
test('scene change or disposal during trait loading cannot open an obsolete popup',async()=>{
 for(const dispose of [false,true]){const gate=deferred();let loading=false;const f=fixture({mount:{traits:async()=>{loading=true;await gate.promise;return {};}}});
  try{f.records=[record()];await until(()=>loading);if(dispose)f.handle();else f.scene('other');gate.resolve();await delay(20);assert.equal(f.panel(),null);assert.equal(f.animations,0);}finally{f.close();}}
});
test('ledger polling never opens another actor or scene review',async()=>{
 const f=fixture();try{f.records=[{...record(),actorId:'Cal'},{...record('two'),sceneId:'other'}];await until(()=>f.reads>0);await delay(20);assert.equal(f.panel(),null);assert.equal(f.damage,0);}finally{f.close();}
});


test('harmless ground falls dismiss durably without popup or effects, including after reload',async()=>{
 for(const [squares,agility] of [[1,0],[3,2]]){
  const f=fixture({agility});let saved;
  try{
   f.records=[{...record(),details:{squares}}];await until(()=>f.records[0].status==='dismissed');
   assert.equal(f.panel(),null);assert.equal(f.claims,0);assert.equal(f.damage,0);assert.equal(f.prone,0);
   assert.deepEqual(f.writes,[{operationId:'one',targetId:'one',action:'finish',status:'dismissed'}]);
   saved=structuredClone(f.records);
  }finally{f.close();}
  const reload=fixture({agility});try{
   reload.records=saved;await until(()=>reload.reads>0);await delay(20);
   assert.equal(reload.panel(),null);assert.deepEqual(reload.writes,[]);assert.equal(reload.claims,0);
  }finally{reload.close();}
 }
});
test('zero damage still reviews creature landing and placement consequences',async()=>{
 for(const details of [{squares:1,collidedIds:['two']},{squares:1,needsPlacementReview:true}]){
  const f=fixture();try{
   f.records=[{...record(),details}];await until(f.panel);
   assert.deepEqual(f.writes,[],'Consequential receipt stays pending for explicit review');
   assert.equal(f.records[0].status,'pending');
   if(details.collidedIds)assert.match(f.panel().textContent,/Will be prone/);
   else assert.match(f.panel().textContent,/choose a free landing space/);
  }finally{f.close();}
 }
});
test('uncertain harmless dismissal retains review and never loops or applies effects',async()=>{
 const f=fixture({failFinish:true});try{
  f.records=[{...record(),details:{squares:1}}];await until(f.panel);
  assert.match(f.panel().textContent,/Dismissal unconfirmed/);
  assert.equal(f.records[0].status,'pending');assert.equal(f.writes.length,1);
  assert.equal(f.panel().querySelectorAll('button').every(b=>b.disabled),true);
  for(let i=0;i<20;i++)f.handle.wake();await delay(20);
  assert.equal(f.writes.length,1);assert.equal(f.claims,0);assert.equal(f.damage,0);assert.equal(f.prone,0);
 }finally{f.close();}
});

test('uncertain dismissal settling after scene change cannot open obsolete panel or retry on return',async()=>{
 const gate=deferred();let finishes=0;
 const f=fixture({mount:{api:async request=>{
  if(!request)return [{...record(),details:{squares:1}}];
  finishes++;await gate.promise;throw Error('uncertain');
 }}});
 try{
  await until(()=>finishes===1);f.scene('other');gate.resolve();await delay(20);
  assert.equal(f.panel(),null);f.scene('scene');f.handle.wake();await until(f.panel);
  assert.match(f.panel().textContent,/Dismissal unconfirmed/);assert.equal(finishes,1);
  assert.equal(f.damage,0);assert.equal(f.prone,0);
 }finally{f.close();}
});

test('a walked fall offers Climbing: no damage, no prone, the climb is charged once; a forced fall does not', async()=>{
 const walked=(kind,id='one')=>({...record(id),details:{squares:3,movementKind:kind}});
 const charges=[];const climbing={extra:(r)=>r.details.squares-1,charge:(r,extra)=>charges.push([r.targetId,extra])};
 let f=fixture({mount:{climbing}});
 try{f.records=[walked('walk')];await until(f.panel);
  const buttons=[...f.panel().querySelectorAll('button')].map(b=>b.textContent);assert.deepEqual(buttons,['Dismiss','Climbing','Apply']);
  assert.match(f.panel().textContent,/Climbing: no damage, 2 more movement\./);
  const climb=buttons.indexOf('Climbing');const button=[...f.panel().querySelectorAll('button')][climb];
  await Promise.all([button.onclick(),button.onclick()]);await delay(20);
  assert.deepEqual(charges,[['one',2]],'charged exactly once');assert.equal(f.damage,0);assert.equal(f.prone,0);assert.equal(f.claims,0);
  assert.equal(f.records[0].status,'dismissed');assert.equal(f.panel(),null);
 }finally{f.close();}
 // Pushed over the edge: the ordinary review, with no Climbing choice.
 f=fixture({mount:{climbing}});
 try{f.records=[walked('forced')];await until(f.panel);
  assert.deepEqual([...f.panel().querySelectorAll('button')].map(b=>b.textContent),['Dismiss','Apply']);assert.doesNotMatch(f.panel().textContent,/Climbing/);
 }finally{f.close();}
 // Dismiss on a walked fall is still "no damage, no extra movement".
 charges.length=0;f=fixture({mount:{climbing}});
 try{f.records=[walked('walk')];await until(f.panel);await [...f.panel().querySelectorAll('button')].find(b=>b.textContent==='Dismiss').onclick();await delay(20);
  assert.deepEqual(charges,[]);assert.equal(f.records[0].status,'dismissed');assert.equal(f.damage,0);
 }finally{f.close();}
 // A climber is offered the choice at no cost; without the option the review is exactly as before.
 f=fixture({mount:{climbing:{extra:()=>0,charge:(r,extra)=>charges.push([r.targetId,extra])}}});
 try{f.records=[walked('walk')];await until(f.panel);assert.match(f.panel().textContent,/Climbing: no damage\./);
  await [...f.panel().querySelectorAll('button')].find(b=>b.textContent==='Climbing').onclick();await delay(20);assert.deepEqual(charges,[['one',0]]);
 }finally{f.close();}
 f=fixture();
 try{f.records=[walked('walk')];await until(f.panel);assert.deepEqual([...f.panel().querySelectorAll('button')].map(b=>b.textContent),['Dismiss','Apply']);}finally{f.close();}
});
test('a dismissal that cannot be confirmed does not charge the climb', async()=>{
 const charges=[];const f=fixture({failFinish:true,mount:{climbing:{extra:()=>2,charge:(r,extra)=>charges.push(extra)}}});
 try{f.records=[{...record(),details:{squares:3,movementKind:'walk'}}];await until(f.panel);
  await [...f.panel().querySelectorAll('button')].find(b=>b.textContent==='Climbing').onclick();await delay(20);
  assert.deepEqual(charges,[]);assert.match(f.panel().textContent,/Dismissal unconfirmed/);
 }finally{f.close();}
});

test('a creature with a climb speed that walks off an edge climbs down: no pop-up, no damage, no prone', async()=>{
 const walked=(kind)=>({...record(),details:{squares:4,movementKind:kind}});
 const charges=[];const climbing={extra:()=>4,free:()=>true,charge:(r,extra)=>charges.push(extra)};
 let f=fixture({mount:{climbing}});
 try{f.records=[walked('walk')];await until(()=>f.records[0].status==='dismissed');await delay(20);
  assert.equal(f.panel(),null,'never shown the fall review or the Climbing button');assert.equal(f.damage,0);assert.equal(f.prone,0);assert.equal(f.animations,0,'it does not play the fall');assert.deepEqual(charges,[0],'nothing added to its movement');
 }finally{f.close();}
 // Pushed over the edge, the same creature falls like anyone else.
 f=fixture({mount:{climbing}});
 try{f.records=[walked('forced')];await until(f.panel);assert.deepEqual([...f.panel().querySelectorAll('button')].map(b=>b.textContent),['Dismiss','Apply']);}finally{f.close();}
 // A creature without a climb speed still gets the review with the Climbing choice.
 f=fixture({mount:{climbing:{...climbing,free:()=>false}}});
 try{f.records=[walked('walk')];await until(f.panel);assert.deepEqual([...f.panel().querySelectorAll('button')].map(b=>b.textContent),['Dismiss','Climbing','Apply']);assert.match(f.panel().textContent,/Climbing: no damage, 4 more movement\./);}finally{f.close();}
 // If the climber lands on someone, that still needs a look.
 f=fixture({mount:{climbing}});
 try{f.records=[{...record(),details:{squares:4,movementKind:'walk',collidedIds:['two']}}];await until(f.panel);assert.ok(f.panel());}finally{f.close();}
});

test('a fall that breaks what it lands on is always put to the reviewer, and says what breaks',async()=>{
 const {fallBreaks}=await import('../fall-review.js');
 assert.equal(fallBreaks({squares:3}),'');
 assert.equal(fallBreaks({breaks:[]}),'');
 assert.equal(fallBreaks({breaks:[{id:'a',material:'stone'},{id:'b',material:'stone'}]}),'stone');
 assert.equal(fallBreaks({breaks:[{id:'a',material:'wood'},{id:'b',material:'glass'}]}),'wood and glass');
 assert.equal(fallBreaks({breaks:[{id:'a'}]}),'an object');
 // A one-square fall does no damage and is normally closed without asking.
 const quiet=fixture();
 try{quiet.records=[{...record(),details:{squares:1}}];quiet.handle.wake();
  await until(()=>quiet.writes.some(w=>w.action==='finish'&&w.status==='dismissed'));assert.equal(quiet.panel(),null);
 }finally{quiet.close();}
 // The same fall onto a stone object is shown, with what it breaks, and waits for Apply.
 const f=fixture();
 try{f.records=[{...record(),details:{squares:1,breaks:[{id:'a',material:'stone'},{id:'b',material:'stone'}]}}];f.handle.wake();await until(f.panel);
  assert.match(f.panel().textContent,/Lands on and breaks\s*stone/);
  assert.equal(f.writes.length,0,'nothing is confirmed until the reviewer says so');
  f.panel().querySelectorAll('button').find(b=>b.textContent==='Apply').onclick();
  await until(()=>f.writes.some(w=>w.action==='finish'&&w.status==='completed'));
  assert.equal(f.claims,1,'Apply claims the fall once: the server breaks the walls with that claim');
  assert.equal(f.damage,0,'the fall\'s own damage only, and a one-square fall has none');
 }finally{f.close();}
});
