import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecoveryPolling} from '../recovery-polling.js';
import {createRecoveryClient} from '../recovery-client.js';
import {createCommandClient} from '../command-client.js';
import {createTokenMovementRuntime} from '../token-movement-runtime.js';
import {retryAfterMilliseconds} from '../retry-after.js';
import {createPusherEventTransport} from '../event-stream.js';
const response=(status,body,header=null)=>({status,ok:status>=200&&status<300,json:async()=>body,headers:{get:()=>header}});

test('watching stays current without any input. Only a hidden document waits, then catches up once', async () => {
 let listener, now = 0, pulls = 0, finish;
 const doc = { hidden: false, addEventListener(name, fn) { assert.equal(name,'visibilitychange'); listener=fn; },
  removeEventListener(name, fn) { assert.equal(listener, fn); listener=null; } };
 const polling = createRecoveryPolling({ windowRef:{document:doc}, now:()=>now, getInterval:()=>2000,
   recover:async()=>{ pulls++; if (pulls===3) await new Promise(done=>finish=done); } });
 polling.start(); await polling.tick(); now=30000; await polling.tick();
 assert.equal(pulls,2);
 doc.hidden=true;listener();now=61000;await polling.tick();
 assert.equal(pulls,2);
 doc.hidden=false;listener();assert.equal(pulls,3);
 doc.hidden=true;listener();doc.hidden=false;listener();
 await polling.tick();assert.equal(pulls,3,'never overlap the ongoing read');
 finish();await new Promise(done=>setImmediate(done));assert.equal(pulls,4,'catch up after an in-flight older read');
 polling.stop();assert.equal(listener,null);
});

test('offline polling stops, reconnect catches up once and disposal removes its listener',async()=>{
 let online, count=0;
 const windowRef={navigator:{onLine:false},addEventListener(name,cb){assert.equal(name,'online');online=cb;},
  removeEventListener(name,cb){assert.equal(name,'online');assert.equal(cb,online);online=null;}};
 const polling=createRecoveryPolling({windowRef,recover:async()=>{count++;}});
 polling.start();await polling.tick();assert.equal(count,0);
 windowRef.navigator.onLine=true;online();assert.equal(count,1);
 polling.stop();assert.equal(online,null);
});

test('History notices ride on normal sync only while open', async () => {
 let scene=''; const calls=[],seen=[];
 const client=createRecoveryClient({endpoint:'/state?scope=gm',history:{watchScene:()=>scene,notice:(...args)=>seen.push(args)},
   fetchImpl:async url=>{calls.push(url);return response(200,{success:true,recovery:{events:[]},historyStamp:'31:20:4'});}});
 await client.recoverAfter(4);scene='map a';await client.recoverAfter(4);
 assert.deepEqual(calls,['/state?scope=gm&after=4','/state?scope=gm&after=4&historyScene=map%20a']);
 assert.deepEqual(seen,[['map a','31:20:4']]);
});

test('poll cadence slows only while subscribed and returns to fallback after a disconnect', async () => {
 let time=0,calls=0,healthy=false;
 const polling=createRecoveryPolling({now:()=>time,getInterval:()=>healthy?2000:500,windowRef:{setInterval(){return 1;},clearInterval(){}},recover:async()=>{calls++;}});
 polling.start(); await polling.tick(); assert.equal(calls,1);
 healthy=true; time=500; await polling.tick(); time=1500; await polling.tick(); assert.equal(calls,1);
 time=2000; await polling.tick(); assert.equal(calls,2);
 healthy=false; time=2500; await polling.tick(); assert.equal(calls,3);
 polling.stop(); time=5000; await polling.tick(); assert.equal(calls,3);
});

test('Pusher subscription health resets after errors, disconnect and reconnect', () => {
 const handlers={}; let connection,change;
 class Pusher { constructor(){connection=this.connection={state:'connected',bind(_name,fn){change=fn;}};} subscribe(){return {bind(name,fn){handlers[name]=fn;}};} disconnect(){} unsubscribe(){} }
 const transport=createPusherEventTransport({PusherClass:Pusher,key:'key',cluster:'cluster',channel:'private-test',onEvent(){}});
 transport.connect(); assert.equal(transport.isSubscribed(),false);
 handlers['pusher:subscription_succeeded'](); assert.equal(transport.isSubscribed(),true);
 handlers['pusher:subscription_error']({status:403}); assert.equal(transport.isSubscribed(),false);
 handlers['pusher:subscription_succeeded'](); connection.state='disconnected'; change({current:'disconnected'});
 connection.state='connected'; change({current:'connected'}); assert.equal(transport.isSubscribed(),false);
 handlers['pusher:subscription_succeeded'](); assert.equal(transport.isSubscribed(),true);
 transport.disconnect(); assert.equal(transport.isSubscribed(),false);
});

test('healthy polling stays at 500ms and suppresses overlap with pending/explicit recovery',async()=>{
 let callback,cleared=false,calls=0,release,external=false;
 const polling=createRecoveryPolling({windowRef:{setInterval(fn,ms){assert.equal(ms,500);callback=fn;return 7;},clearInterval(id){assert.equal(id,7);cleared=true;}},isRecovering:()=>external,recover:()=>{calls++;return new Promise(resolve=>release=resolve);}});
 polling.start();external=true;await callback();assert.equal(calls,0);external=false;
 const pending=callback();await callback();assert.equal(calls,1);release();await pending;
 const next=callback();assert.equal(calls,2);release();await next;
 polling.stop();await callback();assert.equal(calls,2);assert.equal(cleared,true);
});

test('fast failures make six recovery requests per minute instead of 120, then resume normal delivery',async()=>{
 let time=0,calls=0,failed=true,errors=0;
 const polling=createRecoveryPolling({now:()=>time,windowRef:{setInterval(){return 1;},clearInterval(){}},recover:async()=>{calls++;if(failed)throw Error('503 fixture');},onError:()=>errors++});polling.start();
 for(time=500;time<=60000;time+=500)await polling.tick();
 assert.equal(calls,6);assert.equal(errors,6);
 failed=false;time=61500;await polling.tick();assert.equal(calls,7);
 time=62000;await polling.tick();assert.equal(calls,8);polling.stop();
});

test('Retry-After is bounded, accepts dates, and suppresses duplicate EventStream errors',async()=>{
 assert.equal(retryAfterMilliseconds(response(503,{},'5')),5000);
 assert.equal(retryAfterMilliseconds(response(503,{},'999999')),60000);
 assert.equal(retryAfterMilliseconds(response(503,{},'bad header')),0);
 const now=Date.parse('2026-09-29T12:00:00Z');assert.equal(retryAfterMilliseconds(response(429,{},'Tue, 29 Sep 2026 12:00:08 GMT'),now),8000);
 let time=0,calls=0,errors=0;
 const polling=createRecoveryPolling({now:()=>time,windowRef:{setInterval(){return 1;}},recover:async()=>{calls++;throw Object.assign(Error('reported already'),{syncRecovery:true,retryAfterMs:10000});},onError:()=>errors++});polling.start();await polling.tick();time=9999;await polling.tick();assert.equal(calls,1);time=10000;await polling.tick();assert.equal(calls,2);assert.equal(errors,0);polling.stop();
});

test('recovery client propagates backpressure without changing the requested cursor',async()=>{
 let requested;const client=createRecoveryClient({endpoint:'/sync',fetchImpl:async(url)=>{requested=url;return response(503,{success:false},'9');}});
 await assert.rejects(client.recoverAfter(42),e=>e.status===503&&e.retryAfterMs===9000);assert.equal(requested,'/sync?after=42');
});

test('command backpressure retains identical operation/body and bounded retries',async()=>{
 const bodies=[],waits=[];
 const client=createCommandClient({endpoint:'/commands',eventStream:{ingest:async()=>({status:'applied'})},operationIdFactory:()=> 'same-operation',sleep:async ms=>waits.push(ms),fetchImpl:async(_url,options)=>{bodies.push(options.body);return bodies.length===1?response(503,{success:false},'3'):response(200,{success:true,event:{revision:1}});}});
 await client.submit('token.move',{column:3,row:4},{sceneId:'s',entityId:'t'});assert.equal(bodies.length,2);assert.equal(bodies[0],bodies[1]);assert.deepEqual(waits,[3000]);
});

test('runtime explicit recovery bypasses poll backoff and reports one failure',async()=>{
 let callback,requests=0,snapshots=0;const errors=[];
 const runtime=createTokenMovementRuntime({enabled:true,commandsEndpoint:'/commands',eventsEndpoint:'/sync',snapshotEndpoint:'/snapshot',windowRef:{setInterval(fn){callback=fn;return 1;},clearInterval(){}},onError:e=>errors.push(e),fetchImpl:async url=>{
  if(url==='/snapshot'){snapshots++;return response(200,{success:true,snapshot:{revision:0,state:{}}});}
  requests++;return requests===1?response(503,{success:false}):response(200,{success:true,recovery:{mode:'events',fromRevision:0,revision:0,events:[]}});
 }});await runtime.start();await callback();assert.equal(requests,1);assert.equal(errors.length,1);
 await runtime.recover();assert.equal(requests,2);assert.equal(snapshots,1);runtime.stop();
});
