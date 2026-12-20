import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {tableSource} from '../table-clock.js';
function fake(){
 const host=new EventTarget();host.document=new EventTarget();host.parent=host;host.document.hidden=false;
 host.hits=[];host.block='block1';host.revision=2;
 host.fetch=async (url,options)=>{
   host.hits.push({url,options});
   return {ok:true,status:200,json:async()=>({snapshot:{clock:{block:host.block,revision:host.revision}}})};
 };
 return host;
}
const tick=()=>new Promise(r=>setImmediate(r));
test('anonymous GM preview never contacts the private clock',()=>{
 const h=fake();assert.equal(tableSource('',h),undefined);assert.equal(tableSource('<?php',h),undefined);
 assert.equal(h.hits.length,0);
});
test('the embedded map uses its own Table subscription and detaches',()=>{
 const h=fake();let saved,off=false;
 h.parent={PartyTime:{user:'admin',subscribe(fn){fn({block:'block2'});saved=fn;return ()=>off=true}}};
 const events=[],stop=tableSource('admin',h)(b=>events.push(b));
 saved(null);saved({block:'block3'});assert.deepEqual(events,['block2','block3']);
 stop();assert.equal(off,true);assert.equal(h.hits.length,0);
});
test('standalone map reads only the current user, ignores stale snapshots, yields while hidden',async()=>{
 const h=fake(),events=[];
 h.parent={PartyTime:{user:'other',subscribe(){assert.fail('mismatched Table')}}};
 const stop=tableSource('admin',h)(b=>events.push(b));
 try{
   await tick();assert.deepEqual(events,['block1']);
   const {url,options}=h.hits.at(-1);assert.equal(url,'/dnd/table/party.php');
   assert.equal(options.method||'GET','GET');assert.equal(options.credentials,'same-origin');
   assert.equal(options.headers['X-Table-User'],'admin');assert.equal(options.body,undefined);
   h.block='block3';h.revision=1;h.dispatchEvent(new Event('online'));await tick();
   assert.deepEqual(events,['block1']);
   h.document.hidden=true;h.revision=3;h.document.dispatchEvent(new Event('visibilitychange'));await tick();
   assert.equal(h.hits.length,2);
   h.document.hidden=false;h.document.dispatchEvent(new Event('visibilitychange'));await tick();
   assert.deepEqual(events,['block1','block3']);
 }finally{stop()}
 h.dispatchEvent(new Event('pageshow'));await tick();assert.equal(h.hits.length,3);
});
test('do not keep polling after session expiry',async()=>{
 const h=fake();let hits=0;
 h.fetch=async()=>{hits++;return {ok:false,status:401}};
 const stop=tableSource('admin',h)(()=>assert.fail('unauthenticated'));
 try{await tick();h.dispatchEvent(new Event('online'));await tick();assert.equal(hits,1)}
 finally{stop()}
});
