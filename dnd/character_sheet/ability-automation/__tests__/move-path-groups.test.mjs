import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// The path of a move (the audit's seventh system): one power roll against the creatures the user moved through or
// next to, and an amount equal to the squares moved.

const trample = (along, after) => ({ schema: 'ability-automation/v3', keywords: ['Melee', 'Weapon'], cards: [
  { type: 'effect', target: 'self', effects: [{ kind: 'move', verb: 'shift', distance: 5, alongPath: { predicate: 'creature', confirm: false, ...along } }] },
  ...after] });
const roll = (group) => ({ type: 'powerRoll', attribute: 'Might', target: group, tiers: {
  tier1: { effects: [{ kind: 'damage', amount: 3 }] }, tier2: { effects: [{ kind: 'damage', amount: 6 }] }, tier3: { effects: [{ kind: 'damage', amount: 9 }] } } });

async function run({ automation, moved = { movedDistance: 4, throughIds: ['goblin', 'orc'], adjacentIds: ['ogre'] } }) {
  const harness = await createAbilityAutomationHarness({});
  const tokens = { fury: { id: 'fury', name: 'Frunk' }, goblin: { id: 'goblin', name: 'Goblin' }, orc: { id: 'orc', name: 'Orc' }, ogre: { id: 'ogre', name: 'Ogre' } };
  try {
    const result = await harness.runAutomation({
      automation, action: { id: 'a', name: 'Tide of Death' }, hero: { name: 'Frunk', stats: { might: 30 } }, heroName: 'Frunk',
      sourcePlacement: { id: 'fury', name: 'Frunk' }, attributes: { Might: 30 },
      contextOverrides: { forceMove: async () => moved, getPlacementById: (id) => tokens[id] || null, getActiveScenePlacements: () => Object.values(tokens) },
    });
    return { result, damage: (result.calls.applyDamage || []).map((c) => [c.placementId || c.targetId, c.amount]) };
  } finally { harness.close(); }
}

test('one power roll against each creature the user moved through', async () => {
  const { damage, result } = await run({ automation: trample({ throughGroup: 'trampled' }, [roll('trampled')]) });
  assert.deepEqual(damage.map((d) => d[0]).sort(), ['goblin', 'orc']);
  assert.ok(damage.every((d) => d[1] === 9), 'Might 30: tier 3 for both, from the one roll');
  assert.equal((result.calls.postChat || []).filter((c) => /2d10/.test(c.message || '') || c.entries).length <= 2, true);
});

test('"group" holds both: moved through and moved next to; "adjacentGroup" only the second', async () => {
  const both = await run({ automation: trample({ group: 'passed' }, [{ type: 'effect', target: 'passed', effects: [{ kind: 'damage', amount: 2 }] }]) });
  assert.deepEqual(both.damage.map((d) => d[0]).sort(), ['goblin', 'ogre', 'orc']);
  const next = await run({ automation: trample({ adjacentGroup: 'beside' }, [{ type: 'effect', target: 'beside', effects: [{ kind: 'damage', amount: 2 }] }]) });
  assert.deepEqual(next.damage, [['ogre', 2]]);
});

test('the flat effects still run, beside the group', async () => {
  const { damage } = await run({ automation: trample({ throughGroup: 'trampled', through: [{ kind: 'damage', amount: 1 }] }, [{ type: 'effect', target: 'trampled', effects: [{ kind: 'damage', amount: 5 }] }]) });
  assert.deepEqual(damage.filter((d) => d[1] === 1).map((d) => d[0]).sort(), ['goblin', 'orc']);
  assert.deepEqual(damage.filter((d) => d[1] === 5).map((d) => d[0]).sort(), ['goblin', 'orc']);
});

test('nobody on the path: the group is empty, and what follows hits nobody (not the user)', async () => {
  const { damage } = await run({ automation: trample({ throughGroup: 'trampled' }, [{ type: 'effect', target: 'trampled', effects: [{ kind: 'damage', amount: 5 }] }]), moved: { movedDistance: 4, throughIds: [], adjacentIds: [] } });
  assert.deepEqual(damage, []);
});

test('"damage equal to the squares you moved"', async () => {
  const automation = { schema: 'ability-automation/v3', keywords: ['Melee', 'Weapon'], cards: [
    { type: 'effect', target: 'self', effects: [{ kind: 'move', verb: 'move', distance: 6 }] },
    { type: 'target', name: 'target', mode: 'token', predicate: 'enemy', count: 1, distance: { form: 'melee', value: 1 } },
    { type: 'effect', target: 'target', effects: [{ kind: 'damage', amount: 2, amountFrom: { source: 'movedSquares' } }] }] };
  const harness = await createAbilityAutomationHarness({});
  try {
    assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []);
    const result = await harness.runAutomation({ automation, action: { id: 'a', name: 'Devastating Rush' }, hero: { name: 'Frunk', stats: {} }, heroName: 'Frunk', sourcePlacement: { id: 'fury', name: 'Frunk' },
      targetSelections: [{ id: 'goblin', name: 'Goblin', placement: { id: 'goblin', name: 'Goblin' } }], contextOverrides: { forceMove: async () => ({ movedDistance: 4 }) } });
    assert.deepEqual(result.calls.applyDamage.map((c) => c.amount), [6], '2 and the 4 squares moved');
  } finally { harness.close(); }
});
