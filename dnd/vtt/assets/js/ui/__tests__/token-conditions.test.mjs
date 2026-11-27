import test from 'node:test';
import assert from 'node:assert/strict';
import {ensurePlacementConditions} from '../token-conditions.js';

test('shared condition hydration retains distinct sources and typed weaknesses without mutating input',()=>{
  const source=['Prone',['Prone',
    {name:'damageWeakness',amount:5,damageType:'fire'},
    {name:'damageWeakness',amount:5,damageType:'cold'},
    {name:'Slowed',duration:{type:'eot',targetTokenId:'one'}},
    {name:'Slowed',duration:{type:'eot',targetTokenId:'two'}},
    {name:'hiddenEffect',label:'Ready',sourceId:'one',rider:{type:'rollModifier',modifier:'edge'}},
  ]];
  const before=structuredClone(source),result=ensurePlacementConditions(source);
  assert.equal(result.length,6);
  assert.deepEqual(result.filter(c=>c.name==='damageWeakness').map(c=>c.damageType),['fire','cold']);
  assert.deepEqual(result.filter(c=>c.name==='Slowed').map(c=>c.duration.targetTokenId),['one','two']);
  assert.equal(result.at(-1).hidden,true);
  result.at(-1).rider.modifier='bane';
  assert.deepEqual(source,before);
});

test('rehydrating display conditions preserves persistent rider identity and handled boundaries',()=>{
  const source=[{name:'Burning',instanceId:'condition-one',riders:[
    {id:'tick',when:'turnStart',target:'bearer',effects:[{kind:'damage',amount:2}]},
  ],riderExecutions:{tick:'round-2-turn-one'}}];
  const first=ensurePlacementConditions(source);
  assert.equal(first[0].instanceId,'condition-one');
  assert.deepEqual(first[0].riderExecutions,source[0].riderExecutions);
  assert.deepEqual(ensurePlacementConditions(first),first);
});

// November 27, 2026: "the potency is reduced by 1 for the target" needs to know what a condition was resisted against.
test('a condition keeps the potency it came from, and one without it gains none', () => {
  const [slowed, prone] = ensurePlacementConditions([
    { name: 'Slowed', duration: { type: 'save-ends' }, sourceId: 'goblin', potency: { attribute: 'Might', threshold: 2, score: 1, actionId: 'spear', extra: 'dropped' } },
    { name: 'Prone', potency: { attribute: 'Might' } },
  ]);
  assert.deepEqual(slowed.potency, { attribute: 'Might', threshold: 2, score: 1, actionId: 'spear' });
  assert.equal(prone.potency, undefined, 'no numbers: not a record');
});
