import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Brandon, November 25, 2026: "there was no memory of what ability had just been done". When an ability has finished,
// the runner hands the board what it did; the board keeps it on the user's token (ability-log.js).

const slam = {
  schema: 'ability-automation/v3',
  keywords: ['Melee', 'Strike', 'Weapon'],
  cards: [
    { type: 'target', name: 'target', count: 1 },
    { type: 'powerRoll', target: 'target', attribute: 'Might', tiers: {
      tier1: { effects: [{ kind: 'damage', amount: 3 }, { kind: 'forcedMovement', verb: 'push', distance: 1 }] },
      tier2: { effects: [{ kind: 'damage', amount: 6 }, { kind: 'forcedMovement', verb: 'push', distance: 2 }] },
      tier3: { effects: [{ kind: 'damage', amount: 9 }, { kind: 'forcedMovement', verb: 'push', distance: 4 }] } } },
  ],
};

async function run(options) {
  const harness = await createAbilityAutomationHarness();
  try {
    return await harness.runAutomation({
      action: { id: 'slam', name: 'Brutal Slam' },
      heroName: 'Frunk',
      sourcePlacement: { id: 'frunk', name: 'Frunk' },
      ...options,
    });
  } finally { harness.close(); }
}

test('an ability that went off is recorded once, with who it hit, the roll, the damage and the squares', async () => {
  const result = await run({ automation: slam, powerRollTiers: ['tier2'], targetSelections: [{ id: 'goblin', name: 'Goblin' }] });
  assert.equal(result.calls.recordAbilityUse.length, 1);
  const record = result.calls.recordAbilityUse[0];
  assert.equal(record.sourceId, 'frunk');
  assert.equal(record.name, 'Brutal Slam');
  assert.deepEqual(record.targets, ['goblin']);
  assert.equal(record.roll.tier, 'tier2');
  assert.equal(record.damage, 6);
  assert.deepEqual(record.damageTo, { goblin: 6 });
  assert.deepEqual(record.moved, { goblin: 2 });
  assert.equal(record.reaction, false);
});

test('canceled before anything happened: nothing is recorded', async () => {
  // Its cost was not paid (the spend question was canceled): the ability never started.
  const result = await run({ automation: slam, spendResourceResults: [{ canceled: true }] });
  assert.equal(result.calls.recordAbilityUse.length, 0);
});

test('a trigger being set to watch is not a use', async () => {
  const watch = { schema: 'ability-automation/v3', cards: [
    { type: 'trigger', condition: 'You take damage.', match: { event: 'damage', filter: { whose: 'self' } } },
    { type: 'effect', target: 'self', effects: [{ kind: 'temporaryStamina', amount: 2 }] }] };
  const armed = await run({ automation: watch, action: { id: 'w', name: 'Watch', actionLabel: 'Triggered Action' }, actionType: 'triggers' });
  assert.equal(armed.calls.recordAbilityUse.length, 0);
});
