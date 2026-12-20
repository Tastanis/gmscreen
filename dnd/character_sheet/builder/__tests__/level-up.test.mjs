import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planLevel } from '../level-up.mjs';
import { CLASSES } from '../rules.mjs';

const db=JSON.parse(readFileSync(new URL('../rules.json',import.meta.url),'utf8'));
const sample=(key,sub,level)=>({
  hero:{class:CLASSES[key].name,classTrack:sub.name,xp:(level-1)*16,level,advancedThrough:level-1,
    stats:{might:1,reason:2,agility:2,presence:2,intuition:1},vitals:{currentStamina:20,staminaMax:36}},
  actions:{mains:[{id:'custom',name:'Table action'}]},features:[{id:'personal',title:'Custom'}]
});
function chooseAll(sheet){
  const picks={};
  for(let step=0;step<20;step++){
    const plan=planLevel(db,sheet,picks);
    if(plan.complete)return plan;
    const choice=plan.choices.find(c=>!c.current);
    assert.ok(choice.id && choice.items.every(item=>typeof item.id==='string' && item.id));
    assert.equal(new Set(choice.items.map(item=>item.id)).size,choice.items.length);
    picks[choice.id]=String(choice.items[0].id);
  }
  assert.fail('Level choices did not finish');
}
test('Advancement is incremental, guarded by earned XP and preserves custom actions and damage',()=>{
  const sheet=sample('talent',{},5);
  sheet.hero.xp=63;
  assert.equal(planLevel(db,sheet),null);
  sheet.hero.xp=64;
  const original=structuredClone(sheet);
  const plan=chooseAll(sheet);
  assert.deepEqual(sheet,original);
  const values=Object.fromEntries(plan.changes.map(c=>[c.path.join('.'),c.value]));
  assert.equal(values['hero.vitals.staminaMax'],42);
  assert.equal(values['hero.vitals.currentStamina'],undefined);
  assert.equal(values['hero.advancedThrough'],5);
  assert.ok(plan.changes.some(c=>c.path[0]==='actions'&&c.value.at(-1).catalogId));
  if(values['actions.mains'])assert.equal(values['actions.mains'][0].id,'custom');
  sheet.hero.advancedThrough=5;
  assert.equal(planLevel(db,sheet),null);
});
test('A subclass ability requires a deliberate selection and each menu value teaches the selected ability',()=>{
  const sheet=sample('censor',db.censor.subclasses.find(s=>s.name==='Paragon'),6);
  const initial=planLevel(db,sheet);
  const branch=initial.choices.find(c=>c.items.some(x=>x.name==='Congregation'));
  assert.ok(branch && !branch.current && !initial.complete);
  const other=Object.fromEntries(initial.choices.map(c=>[c.id,c.items[0].id]));
  for(const item of branch.items){
    const plan=planLevel(db,sheet,{...other,[branch.id]:item.id});
    assert.ok(plan.complete);
    assert.ok(plan.changes.some(c=>c.path[0]==='actions' && c.value.some(a=>a.catalogId===item.id)));
  }
});
for(const key of Object.keys(CLASSES)){
 test(key+' advancement can render every class tier and choose a valid first option',()=>{
  for(const track of db[key].subclasses?.length?db[key].subclasses:[{}]){
   for(let level=2;level<=10;level++){
    const sheet=sample(key,track,level),plan=chooseAll(sheet);
    assert.equal(plan.level,level);
    assert(!plan.changes.some(c=>c.path.join('.')==='hero.xp'));
    assert(!JSON.stringify(plan.changes).includes('NaN'));
    if(plan.changes.some(c=>c.path[0]==='features'))assert.equal(plan.changes.find(c=>c.path[0]==='features').value[0].id,'personal');
   }
  }
 });
}
