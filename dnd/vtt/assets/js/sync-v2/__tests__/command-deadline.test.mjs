import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSerialQueue} from '../serial-queue.js';
import {createCommandClient} from '../command-client.js';

test('a queued task only gets a stall timer when it starts',async()=>{
  const timers=new Set(),started=[];
  const queue=createSerialQueue({setTimer:fn=>{timers.add(fn);return fn;},clearTimer:fn=>timers.delete(fn)});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  let finish;
  queue(()=>{started.push(1);return new Promise(()=>{});});
  queue(()=>{started.push(2);return new Promise(resolve=>{finish=resolve;});});
  const third=queue(()=>started.push(3));
  await tick();
  assert.equal(timers.size,1);
  for(const fn of [...timers]){ timers.delete(fn);fn(); }
  await tick();
  assert.deepEqual(started,[1,2]);
  finish();
  await third;
  assert.deepEqual(started,[1,2,3]);
  assert.equal(timers.size,0);
});

test('command deadlines cover stalled bodies, cancel requests and keep one operation ID',async()=>{
  const requests=[],late=[],ingested=[];
  const client=createCommandClient({endpoint:'/commands',timeoutMs:12,retryDelayMs:0,
    fetchImpl:async(_,options)=>{
      requests.push(options);
      return {ok:true,json:()=>new Promise(resolve=>late.push(resolve))};
    },
    eventStream:{ingest:event=>ingested.push(event)}});
  await assert.rejects(client.submit('placement.batch'),e=>e.unconfirmed && /timed out/.test(e.message));
  assert.equal(requests.length,2);
  assert.equal(requests[0].body,requests[1].body);
  assert.ok(requests.every(r=>r.signal.aborted));
  late.forEach(done=>done({success:true,event:{revision:1}}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(ingested,[]);
});
