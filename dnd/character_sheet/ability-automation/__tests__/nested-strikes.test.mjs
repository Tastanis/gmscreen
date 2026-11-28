import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Found while writing the heroes' missing abilities (November 26, 2026):
//  - a free strike an ability grants rolled bare: the user's kit bonus was not on it (Cal's was 2 short);
//  - an ability used through another ability ("You use a strike signature ability twice") lost the kit bonus too,
//    because features are added once, to the ability that was clicked;
//  - "a free strike against whoever damaged you" never aimed itself on the board: the board hands a ready trigger
//    over as { eventType, payload } and only the bare payload was read.

const kit = { title: 'Kit', automation: { schema: 'ability-automation/v3', cards: [],
  modifiers: [{ label: 'Kit', match: { keywordsAll: ['Melee', 'Weapon'] }, apply: { damageBonus: 2 } }] } };
const guard = { id: 'guard', name: 'Guard', placement: { id: 'guard', name: 'Guard' } };

async function run({ automation, options = {} }) {
  const harness = await createAbilityAutomationHarness({});
  try {
    return await harness.runAutomation({
      automation, action: { id: 'a', name: 'Ability' },
      hero: { name: 'Cal', resource: { value: 0 }, stats: { might: 3, agility: -1 } }, heroName: 'Cal',
      sourcePlacement: { id: 'cal', name: 'Cal' }, attributes: { Might: 3, Agility: -1 },
      features: [kit], targetSelections: [guard], powerRollTiers: ['tier1', 'tier1'],
      ...options,
    });
  } finally { harness.close(); }
}
const damages = (result) => result.calls.applyDamage.map((entry) => entry.amount);

const riposte = { schema: 'ability-automation/v3', keywords: ['Magic'], cards: [
  { type: 'effect', effects: [{ kind: 'freeStrike', asPowerRoll: true, autoTarget: 'eventSource' }] }] };

test('a free strike an ability grants has the user\'s kit bonus on it', async () => {
  const result = await run({ automation: riposte });
  assert.deepEqual(damages(result), [2 + 3 + 2], 'tier 1: 2 + Might 3 + the kit\'s 2');
});

test('a free strike against whoever set the trigger off aims itself, however the trigger is handed over', async () => {
  const picks = (result) => result.calls.selectTarget.length;
  const asBoard = await run({ automation: riposte, options: { targetSelections: [], triggerPayload: { eventType: 'damage', payload: { sourceId: 'guard', sourceName: 'Guard' } },
    contextOverrides: { getPlacementById: (id) => (id === 'guard' ? { id: 'guard', name: 'Guard' } : null) } } });
  assert.equal(picks(asBoard), 0, 'the board\'s { eventType, payload }: nothing to pick');
  assert.equal(asBoard.calls.applyDamage[0].placementId || asBoard.calls.applyDamage[0].targetId, 'guard');
  const bare = await run({ automation: riposte, options: { targetSelections: [], triggerPayload: { sourceId: 'guard' },
    contextOverrides: { getPlacementById: (id) => (id === 'guard' ? { id: 'guard', name: 'Guard' } : null) } } });
  assert.equal(picks(bare), 0, 'the bare payload still works');
  assert.equal(picks(await run({ automation: riposte })), 1, 'with no trigger the target is picked');
});

test('an ability used through another ability keeps its own keywords and its user\'s kit', async () => {
  const signature = { name: 'Signature Strike', automation: { schema: 'ability-automation/v3', keywords: ['Melee', 'Strike', 'Weapon'], cards: [
    { type: 'target', name: 'foe', predicate: 'enemy', count: { value: 1, mode: 'exact' }, distance: { form: 'melee', value: 1 } },
    { type: 'powerRoll', attribute: 'Might', target: 'foe', tiers: { tier1: { effects: [{ kind: 'damage', amount: 3, attribute: 'Might' }] },
      tier2: { effects: [{ kind: 'damage', amount: 6, attribute: 'Might' }] }, tier3: { effects: [{ kind: 'damage', amount: 9, attribute: 'Might' }] } } }] } };
  // The outer ability is Magic only: the kit does not match it, and matched nothing when it alone was looked at.
  const twice = { schema: 'ability-automation/v3', keywords: ['Magic'], cards: [{ type: 'effect', effects: [{ kind: 'useAbility', ability: 'Signature Strike', times: 2 }] }] };
  const result = await run({ automation: twice, options: { targetSelections: [guard, guard], contextOverrides: { getAbility: async () => signature } } });
  assert.deepEqual(damages(result), [3 + 3 + 2, 3 + 3 + 2]);
});
