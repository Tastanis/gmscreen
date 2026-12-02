import test from 'node:test';
import assert from 'node:assert/strict';

import { createAbilityAutomationHarness } from './support/automation-harness.mjs';
import { bleedingOffer, bleedingOncePerUse } from '../../../vtt/assets/js/ui/bleeding-rules.js';

// Brandon, December 1, 2026: "a character who is bleading, whenever they do one of the thigns bleeding causes damage
// for, it should automatically deal the damage after an ask". The runner says once that a use of an ability has
// finished ("actionResolved"), after everything in it, with the kind of action and what its rolls were made with;
// the board's bleeding rule (vtt/assets/js/ui/bleeding-rules.js) hangs on that, so one use asks one question.

const strike = (attribute = 'Might') => ({
  schema: 'ability-automation/v3',
  cards: [
    { type: 'target', id: 'pick', name: 'primary', mode: 'token', predicate: 'enemy', count: { value: 1, mode: 'exact' } },
    {
      type: 'powerRoll', id: 'roll', attribute, target: 'primary',
      tiers: {
        tier1: { effects: [{ kind: 'damage', amount: 3 }] },
        tier2: { effects: [{ kind: 'damage', amount: 6 }] },
        tier3: { effects: [{ kind: 'damage', amount: 9 }] },
      },
    },
  ],
});

const resolvedOf = (result) => result.calls.fireTriggerEvent.filter((event) => event.eventType === 'actionResolved');
const bleeding = [{ name: 'Bleeding' }];
// What the board would ask for these events, for a bleeding level 3 hero whose d6 comes up 2.
function questionsFor(events) {
  const once = bleedingOncePerUse();
  return events
    .map((event) => bleedingOffer({ done: event.payload, name: 'Sharon', conditions: bleeding, hero: true, stamina: 12, level: 3, die: 2 }))
    .filter((offer, index) => offer && once.first(events[index].payload.actorId, 'this-use'))
    .map((offer) => offer.question);
}

async function harnessFor(attributes = { Might: 2, Agility: 1, Reason: 0 }) {
  return createAbilityAutomationHarness({
    attributes,
    sourcePlacement: { id: 'sharon', name: 'Sharon' },
    targets: [{ id: 'enemy-1', name: 'Goblin' }],
  });
}

test('a main action with a Might roll: one "actionResolved", after the roll and the damage, and so one question', async () => {
  const harness = await harnessFor();
  try {
    const result = await harness.runAutomation({
      automation: strike('Might'),
      action: { id: 'demon-door', name: 'Demon Door', actionLabel: 'Main Action' },
      targetSelections: [{ id: 'enemy-1', name: 'Goblin' }],
    });
    const resolved = resolvedOf(result);
    assert.equal(resolved.length, 1);
    assert.deepEqual(resolved[0].payload, { actorId: 'sharon', actionId: 'demon-door', actionName: 'Demon Door', actionKind: 'main', rolledWith: ['Might'] });
    // It is the last thing the ability says: the action was used, the roll accepted and the damage dealt before it.
    const order = result.callLog.map((entry) => (entry.name === 'fireTriggerEvent' ? entry.payload.eventType : entry.name));
    assert.equal(order.filter((name) => name === 'actionUsed').length, 1);
    assert.ok(order.indexOf('actionResolved') > order.indexOf('powerRoll'));
    assert.ok(order.indexOf('actionResolved') > order.lastIndexOf('applyDamage'));
    assert.equal(order.filter((name) => ['fireTriggerEvent', 'actionUsed', 'powerRoll', 'abilityRoll', 'rollMade', 'targeted', 'actionResolved'].includes(name)).pop(), 'actionResolved');
    // The main action and its Might roll are one thing done: one loss.
    assert.deepEqual(questionsFor(resolved), ['Sharon is bleeding: lose 5 Stamina (1d6 + level 3: rolled 2)?']);
  } finally {
    harness.close();
  }
});

test('canceled before anything happened: nothing is said, so nothing is asked', async () => {
  const harness = await harnessFor();
  try {
    const result = await harness.runAutomation({
      automation: strike('Might'),
      action: { id: 'demon-door', name: 'Demon Door', actionLabel: 'Main Action' },
      targetSelections: [{ canceled: true }],
    });
    assert.deepEqual(resolvedOf(result), []);
    assert.equal(result.calls.fireTriggerEvent.filter((event) => event.eventType === 'actionUsed').length, 0);
  } finally {
    harness.close();
  }
});

test('a maneuver costs nothing by itself; its roll does when it was made with Might or Agility', async () => {
  const maneuver = { id: 'grab', name: 'Grab', actionKind: 'maneuver', actionLabel: 'Maneuver' };
  const harness = await harnessFor({ Might: 2, Agility: 1, Reason: 3 });
  try {
    const withReason = await harness.runAutomation({ automation: strike('Reason'), action: maneuver, targetSelections: [{ id: 'enemy-1', name: 'Goblin' }] });
    assert.deepEqual(resolvedOf(withReason).map((event) => [event.payload.actionKind, event.payload.rolledWith]), [['maneuver', ['Reason']]]);
    assert.deepEqual(questionsFor(resolvedOf(withReason)), []);
  } finally {
    harness.close();
  }

  const second = await harnessFor({ Might: 2, Agility: 1, Reason: 3 });
  try {
    const withMight = await second.runAutomation({ automation: strike('Might'), action: maneuver, targetSelections: [{ id: 'enemy-1', name: 'Goblin' }] });
    assert.deepEqual(resolvedOf(withMight).map((event) => event.payload.rolledWith), [['Might']]);
    assert.deepEqual(questionsFor(resolvedOf(withMight)), ['Sharon is bleeding: lose 5 Stamina (1d6 + level 3: rolled 2)?']);
  } finally {
    second.close();
  }
});

test('"Might or Reason": the roll is made with the higher, and that is the one that is said', async () => {
  const maneuver = { id: 'trick', name: 'Trick', actionKind: 'maneuver', actionLabel: 'Maneuver' };
  const clever = await harnessFor({ Might: 1, Reason: 3 });
  try {
    const result = await clever.runAutomation({ automation: strike(['M', 'R']), action: maneuver, targetSelections: [{ id: 'enemy-1', name: 'Goblin' }] });
    assert.deepEqual(resolvedOf(result).map((event) => event.payload.rolledWith), [['Reason']]);
    assert.deepEqual(questionsFor(resolvedOf(result)), [], 'made with Reason: no loss');
  } finally {
    clever.close();
  }
  const strong = await harnessFor({ Might: 3, Reason: 1 });
  try {
    const result = await strong.runAutomation({ automation: strike(['M', 'R']), action: maneuver, targetSelections: [{ id: 'enemy-1', name: 'Goblin' }] });
    assert.deepEqual(resolvedOf(result).map((event) => event.payload.rolledWith), [['Might']]);
    assert.equal(questionsFor(resolvedOf(result)).length, 1, 'made with Might: one loss');
  } finally {
    strong.close();
  }
});

test('an ability another creature lets it use now is still the main action it is', async () => {
  const harness = await harnessFor();
  try {
    const result = await harness.runAutomation({
      automation: { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [{ kind: 'surgeGain', amount: 1 }] }] },
      action: { id: 'signature', name: 'Signature', actionLabel: 'Main Action', _granted: true },
    });
    assert.deepEqual(resolvedOf(result).map((event) => event.payload.actionKind), ['main']);
    assert.equal(result.calls.fireTriggerEvent.find((event) => event.eventType === 'actionUsed')?.payload.actionKind, 'free', 'it still takes none of its own turn\'s actions');
  } finally {
    harness.close();
  }
});
