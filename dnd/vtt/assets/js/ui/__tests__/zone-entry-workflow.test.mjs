import test from 'node:test';
import assert from 'node:assert/strict';
import {executeClaimedZoneEntry,zoneEntryRequest,assertZoneEntryOutcomesConfirmed,confirmedZoneSender} from '../../services/zone-entry-claims.js';

test('a refused condition after a saved hit leaves the claim for review with both steps named', async () => {
  const calls = [];
  const dispatch = confirmedZoneSender('board', async (event, payload) => {
    assert.equal(payload.confirmSceneId, 'board');
    if (event === 'condition') throw new Error('Dazed save failed.');
    return { amount: 3 };
  });
  const result = await executeClaimedZoneEntry({sceneId:'board',placementId:'hero'}, async () => {
    await dispatch('hit', { placementId: 'hero', amount: 5 });
    await dispatch('condition', { placementId: 'hero', condition: { name: 'Dazed' } });
  }, { api: async body => {
    calls.push(body);
    return { claimed:true, claimId:'entry' };
  } });
  assert.equal(result.status, 'needs_review');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].status, 'needs_review');
  assert.match(calls[1].reason, /Dazed.*3 damage/);
});

test('a legitimate immunity, ward or existing condition completes. A missing response does not', async () => {
  const effect = { placementId: 'hero', condition: { name: 'Dazed' } };
  for (const field of ['immune', 'negated', 'alreadyPresent']) {
    const send = confirmedZoneSender('board', async () => ({ applied: false, [field]: true }));
    assert.equal((await send('condition', effect))[field], true);
  }
  await assert.rejects(confirmedZoneSender('board', async () => ({ applied: false }))('condition', effect), /No acknowledgement/);
  await assert.rejects(confirmedZoneSender('board', () => new Promise(() => {}), { timeoutMs: 2 })('condition', effect), /timed out/);
});

test('movement automation continues only after resolved entry outcomes',()=>{
  assert.doesNotThrow(()=>assertZoneEntryOutcomesConfirmed([undefined,[],[{status:'completed'},{status:'dismissed'}]]));
  for(const status of ['pending','needs_review','unknown']) {
    assert.throws(()=>assertZoneEntryOutcomesConfirmed([[{status:'completed'},{status}]]),/Movement was saved.*review/);
  }
});

test('zone execution requires a fresh grant and acknowledges success once',async()=>{
  const calls=[];let executions=0;
  const result=await executeClaimedZoneEntry({zoneId:'zone'},async()=>{executions++;},{api:async request=>{
    calls.push(request);return request.action?{success:true}:{claimed:true,claimId:'claim',status:'pending'};
  }});
  assert.equal(executions,1);assert.equal(result.status,'completed');
  assert.deepEqual(calls[1],{action:'finish',claimId:'claim',status:'completed'});
});

test('duplicate, unresolved and final claims never replay effects',async()=>{
  for(const status of ['pending','needs_review','completed','dismissed']) {
    let executions=0;
    const result=await executeClaimedZoneEntry({},async()=>{executions++;},{api:async()=>({claimed:false,claimId:'claim',status})});
    assert.equal(executions,0);assert.equal(result.status,status);assert.equal(result.executed,false);
  }
});

test('lost claim responses never execute and partial effects remain for review',async()=>{
  let executions=0;
  const lost=await executeClaimedZoneEntry({},async()=>{executions++;},{api:async()=>{throw Error('lost response');}});
  assert.equal(executions,0);assert.equal(lost.status,'needs_review');
  const requests=[];
  const partial=await executeClaimedZoneEntry({},async()=>{executions++;throw Error('condition failed after damage');},{api:async request=>{
    requests.push(request);return {claimed:true,claimId:'claim'};
  }});
  assert.equal(executions,1);assert.equal(partial.status,'needs_review');
  assert.equal(requests.at(-1).status,'needs_review');
  assert.equal(requests.at(-1).reason,'condition failed after damage');
});

test('lost completion and review responses never retry gameplay',async()=>{
  let executions=0;const requests=[];
  const result=await executeClaimedZoneEntry({},async()=>{executions++;},{api:async request=>{
    requests.push(request);if(request.action)throw Error('offline');return {claimed:true,claimId:'claim'};
  }});
  assert.equal(executions,1);assert.equal(result.status,'needs_review');
  assert.deepEqual(requests.slice(1).map(request=>request.status),['completed','needs_review']);
});

test('claim transport rejects HTTP/application failures and aborts an unresponsive request',async()=>{
  await assert.rejects(zoneEntryRequest(null,{fetchImpl:async()=>({ok:false,json:async()=>({success:false,error:'denied'})})}),/denied/);
  await assert.rejects(zoneEntryRequest(null,{timeoutMs:1,fetchImpl:async(url,{signal})=>new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(Error('aborted')));
  })}),/aborted/);
});

test('overlapping zones reserve independently but serialize effects on one creature',async()=>{
  const order=[];let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const api=async request=>request.action?{}:{claimed:true,claimId:request.zoneId};
  const request={sceneId:'scene',placementId:'mover'};
  const first=executeClaimedZoneEntry({...request,zoneId:'first'},async()=>{order.push('first-start');await gate;order.push('first-end');},{api});
  const second=executeClaimedZoneEntry({...request,zoneId:'second'},async()=>{order.push('second');},{api});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.deepEqual(order,['first-start']);release();await Promise.all([first,second]);
  assert.deepEqual(order,['first-start','first-end','second']);
  const failed=executeClaimedZoneEntry({...request,zoneId:'failed'},async()=>{throw Error('failed');},{api});
  const later=executeClaimedZoneEntry({...request,zoneId:'later'},async()=>{order.push('later');},{api});
  await Promise.all([failed,later]);assert.equal(order.at(-1),'later','A failed effect must not poison later independent claims');
});
