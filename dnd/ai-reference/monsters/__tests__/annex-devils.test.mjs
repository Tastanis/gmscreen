import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAbilityAutomationHarness} from '../../../character_sheet/ability-automation/__tests__/support/automation-harness.mjs';

test('Annex devils have valid automation matching the displayed attack rolls', async () => {
 const harness = await createAbilityAutomationHarness();
 try {
  let scripts = 0;
  for (const role of ['clerk','scrivener','notary','magistrate','adjudicator','high-judge']) {
   const id = 'devil-'+role;
   const monster = JSON.parse(readFileSync(new URL('../'+id+'.json',import.meta.url),'utf8'));
   assert.equal(monster.id,id);
   for (const ability of Object.values(monster.abilities).flat()) {
    if (!ability.automation) continue;
    scripts++;
    const label = id+' / '+ability.name;
    const {issues} = harness.validateAutomation(ability.automation,{strict:true});
    assert.deepEqual(Array.from(issues),[],label);
    for (const card of ability.automation.cards || []) {
     if (card.type !== 'powerRoll') continue;
     assert.equal(card.flatBonus,ability.roll_bonus,label);
     for (const [tier,roll] of Object.entries(card.tiers)) {
      const shown = ability.test[tier];
      assert.equal(roll.effects.find(e=>e.kind==='damage')?.amount ?? 0,Number(shown.damage_amount),label);
      if (shown.has_attribute_check) {
       const potency = roll.effects.find(e=>e.kind==='potency');
       assert.equal(potency.threshold,shown.attribute_threshold,label);
       assert.equal(potency.attribute,shown.attribute[0].toUpperCase(),label);
      }
     }
    }
   }
  }
  assert.equal(scripts,54);
 } finally { harness.close(); }
});
