import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

const catalog = JSON.parse(readFileSync(new URL('../../builder/ability-catalog.json',import.meta.url),'utf8')).abilities;
async function run(id, amount, paid, answers = [], overrides = {}) {
  const h = await createAbilityAutomationHarness({});
  const actor = {id:'hero',name:'Hero'};
  const a=catalog[id];
  try {
    const result=await h.runAutomation({
      automation:a.automation,action:{name:a.name,actionLabel:'Triggered Action'},actionType:'triggers',
      hero:{name:'Hero'},sourcePlacement:actor,triggerPayload:{eventType:'damage',
        payload:{amount,placementId:'hero',sourceId:'bad',actionId:'strike'}},
      spendHeroicResourceResults:[{spent:paid}],promptAnswers:answers,timeoutMs:3400,
      targetSelections:[{skipped:true}],reducePotencyResults:[{ended:[],kept:[]}],
      contextOverrides:{getPlacementById:id=>id==='hero'?actor:{id:'bad',name:'Enemy'},
        consumeTriggeredAction:()=>({consumed:true}),...overrides},
    });
    return result.calls;
  } finally { h.close(); }
}

test('A click before the pending hit arrives spends neither the reaction nor its upgrade',async()=>{
  for (const id of ['null-1-5','shadow-in-all-this-confusion']) {
    const h=await createAbilityAutomationHarness({});
    try {
      const a=catalog[id]; let used=0;
      const {calls}=await h.runAutomation({automation:a.automation,action:{name:a.name,actionLabel:'Triggered Action'},
        actionType:'triggers',sourcePlacement:{id:'hero'},contextOverrides:{manualTriggerResolution:true,consumeTriggeredAction:()=>used++}});
      assert.equal(used,0);
      assert.equal(calls.spendHeroicResource.length,0);
      assert.equal(calls.applyHeal.length,0);
    } finally { h.close(); }
  }
});

test('Inertial Shield halves odd damage downward, paying for exactly one potency on the original hit',async()=>{
  for(const n of [1,10,11]){
    const calls=await run('null-1-5',n,1,[false]);
    assert.equal(calls.applyHeal[0].damageRefund.take,Math.floor(n/2));
    assert.equal(calls.reducePotency.length,1);
    const p=calls.reducePotency[0];
    assert.deepEqual([p.placementId,p.sourceId,p.actionId,p.amount,p.oneEffect],['hero','bad','strike',1,true]);
  }
});

test('Declining Discipline still halves the damage',async()=>{
  const calls=await run('null-1-5',11,0,[false]);
  assert.equal(calls.applyHeal[0].amount,6);
  assert.equal(calls.reducePotency.length,0);
});

test('Too Slow has no second payable trigger and its strike is optional within this use',async()=>{
  const entry=catalog['shadow-in-all-this-confusion'].automation;
  const spend=entry.cards[2].effects[0];
  assert.equal(spend.amount,5);
  assert.equal(spend.effects[2].kind,'ifPrompt');
  assert.equal(spend.effects[2].then[0].kind,'freeStrike');
  assert.equal(entry.cards[6].effects[0].key,'use:too-slow');
  assert.equal(entry.cards[6].effects[0].afterTeleport,true);
  assert.equal(catalog['shadow-too-slow'].automation.cards.some(c=>c.type==='trigger'),false);
  for(const paid of [5,0]){
    const calls=await run('shadow-in-all-this-confusion',11,paid,[false,false]);
    assert.equal(calls.applyHeal[0].amount,6);
    assert.equal(calls.spendHeroicResource.filter(x=>x.amount===5).length,1);
    assert.equal(calls.spendRecoveryForTarget.length,0);
    assert.equal(calls.setScopedFlag?.length||0,0);
  }
});

test('Too Slow offers the Recovery only after an actual teleport',async()=>{
  for(const skipped of [true,false]){
    const calls=await run('shadow-in-all-this-confusion',11,5,[false,true],{
      applyTeleport:()=>({skipped,movedDistance:skipped?0:2})
    });
    assert.equal(calls.spendRecoveryForTarget.length,skipped?0:1);
  }
});
