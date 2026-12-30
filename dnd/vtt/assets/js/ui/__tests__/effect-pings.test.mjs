import test from 'node:test';
import assert from 'node:assert/strict';
import { createEffectPings } from '../effect-pings.js';
import { reduceCanonicalEvent } from '../../sync-v2/event-reducer.js';

function table(fetchImpl) {
  const events = new EventTarget(), seen = [], acks = [];
  events.addEventListener('vtt:receive-mini-effect',e=>seen.push(e.detail));
  const runtime = () => ({enabled:true,getRevision:()=>0,getSocketId:()=>null,ingestEvents:async list=>acks.push(...list)});
  const relay = createEffectPings({events,runtime,endpoint:'/commands',fetchImpl,getSceneId:()=>'s'});
  return {events,seen,acks,...relay};
}
const ping={type:'miniEffect',sourceId:'v',slot:0};
const cue={type:'ping.added',sceneId:'s',revision:1,entityId:'id',operationId:'op',serverTime:Date.now(),payload:{ping:{...ping,ageMs:560}}};

test('one cast takes one post, consumes its own acknowledgement and survives duplicate delivery',async()=>{
  const posts=[];
  const caster=table(async (url,options)=>{
    const data=JSON.parse(options.body);
    posts.push(data);
    return {ok:true,json:async()=>({success:true,event:{...cue,entityId:data.entityId,operationId:data.operationId}})};
  });
  await caster.send({detail:{...ping,actionName:'Private',coordinates:[5,7]}});
  assert.equal(posts.length,1);
  assert.deepEqual(posts[0].payload,{ping});
  assert.equal(caster.acks.length,1);
  const event=caster.acks[0];
  assert.ok(caster.receive(event));
  assert.deepEqual(caster.seen,[]);
  const player=table();
  player.receive(event); player.receive(event);
  assert.deepEqual(player.seen,[{sourceId:'v',slot:0,ageMs:560}]);
  const state={pings:{a:{type:'ping',x:.2,y:.5}}};
  const result=reduceCanonicalEvent({revision:0,state},event);
  assert.equal(result.status,'applied');
  assert.equal(result.snapshot.revision,1);
  assert.deepEqual(result.snapshot.state.pings,state.pings);
  assert.equal(result.changeSet.pings,true);
});

test('other scenes, inactive tabs and stale replays are silent, regular pings pass through',()=>{
  const player=table();
  player.receive({...cue,sceneId:'elsewhere'});
  player.events.hidden=true;
  player.receive({...cue,entityId:'hidden'});
  player.events.hidden=false;
  player.receive({...cue,entityId:'expired',payload:{ping:{...ping,ageMs:21000}}});
  assert.equal(player.receive({...cue,payload:{ping:{type:'focus'}}}),false);
  assert.deepEqual(player.seen,[]);
});

test('offline visual requests never retry or put a maneuver in the save queue',async()=>{
  let count=0;
  const player=table(async()=>{count++;throw new Error('offline');});
  await player.send({detail:ping});
  assert.equal(count,1);assert.deepEqual(player.acks,[]);
});
