import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { speedRulesFor, speedAfterRules, conditionImmunityFor, triggeredActionsStoppedBy, immunityRemovedFor } from '../buff-rules.js';
import { createAbilityAutomationHarness } from '../../../../../character_sheet/ability-automation/__tests__/support/automation-harness.mjs';

// More buff kinds (the audit's sixth system): speed set to 0 or halved, can't be given a named condition, can't
// shift, can't use triggered actions, an immunity taken away for a while.

const fx = (label, rider) => ({ name: 'hiddenEffect', hidden: true, label, rider: { type: 'rollBuff', ...rider } });

test('"speed is 0" and "speed is halved": the lowest number wins, halving comes last', () => {
  assert.deepEqual(speedRulesFor([fx('Stasis Field', { speedSet: 0 })]), { set: 0, halved: false, labels: ['Stasis Field'] });
  assert.deepEqual(speedRulesFor([fx('Slow', { speedHalved: true }), fx('Mire', { speedSet: 3 }), fx('Web', { speedSet: 1 })]), { set: 1, halved: true, labels: ['Slow', 'Mire', 'Web'] });
  assert.deepEqual(speedRulesFor([{ name: 'slowed' }, fx('Haste', { speedBonus: 2 })]), { set: null, halved: false, labels: [] });
  assert.equal(speedAfterRules(7, { set: null, halved: true }), 3);
  assert.equal(speedAfterRules(7, { set: 0, halved: false }), 0);
  assert.equal(speedAfterRules(7, { set: 5, halved: true }), 2);
  assert.equal(speedAfterRules(2, { set: 5, halved: false }), 2, 'a speed already under it stays');
  assert.equal(speedAfterRules(7, { set: null, halved: false }), 7);
});

test('"can\'t be made dazed": by name, or every condition', () => {
  const steel = [fx('Steel', { conditionImmunity: ['dazed', 'slowed'] })];
  assert.equal(conditionImmunityFor(steel, 'Dazed'), 'Steel');
  assert.equal(conditionImmunityFor(steel, 'weakened'), '');
  assert.equal(conditionImmunityFor([fx('Unbreakable', { conditionImmunity: 'all' })], 'frightened'), 'Unbreakable');
  assert.equal(conditionImmunityFor([], 'dazed'), '');
});

test('"can\'t use triggered actions" and "loses its fire immunity"', () => {
  assert.equal(triggeredActionsStoppedBy([fx('Shower of Blood', { noTriggeredActions: true })]), 'Shower of Blood');
  assert.equal(triggeredActionsStoppedBy([fx('Haste', { speedBonus: 2 })]), '');
  const bane = [fx('Primordial Bane', { removeImmunity: ['fire'] })];
  assert.equal(immunityRemovedFor(bane, 'Fire'), true);
  assert.equal(immunityRemovedFor(bane, 'cold'), false);
  assert.equal(immunityRemovedFor([fx('Stripped', { removeImmunity: 'all' })], 'cold'), true);
  assert.equal(immunityRemovedFor([fx('Stripped', { removeImmunity: 'all' })], ''), true, 'untyped damage too');
});

test('a buff carries each rule on its rider, lasting its duration and not used up by a roll', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [
      { kind: 'buff', label: 'Stasis Field', speedSet: 0, noShift: true, duration: 'endOfTurn' },
      { kind: 'buff', label: 'Slow', speedHalved: true, duration: 'saveEnds' },
      { kind: 'buff', label: 'Steel', conditionImmunity: ['Dazed', 'Slowed'], duration: 'endOfEncounter' },
      { kind: 'buff', label: 'Shower of Blood', noTriggeredActions: true, duration: 'endOfTurn' },
      { kind: 'buff', label: 'Primordial Bane', removeImmunity: 'fire', duration: 'endOfEncounter' }] }] };
    assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []);
    const result = await harness.runAutomation({ automation, action: { id: 'a', name: 'Buffs' }, hero: { name: 'Hero', stats: {} }, heroName: 'Hero', sourcePlacement: { id: 'hero', name: 'Hero' } });
    const put = result.calls.applyCondition.map((call) => call.condition);
    assert.deepEqual(put.map((c) => c.label), ['Stasis Field', 'Slow', 'Steel', 'Shower of Blood', 'Primordial Bane']);
    assert.equal(put[0].rider.speedSet, 0);
    assert.equal(put[0].rider.noShift, true);
    assert.equal(put[1].rider.speedHalved, true);
    assert.deepEqual(put[2].rider.conditionImmunity, ['dazed', 'slowed']);
    assert.equal(put[3].rider.noTriggeredActions, true);
    assert.deepEqual(put[4].rider.removeImmunity, ['fire']);
    assert.ok(put.every((c) => c.consume === 'manual'), 'none is used up by the next roll');
  } finally { harness.close(); }
});

test('a condition the target can\'t be given is not announced as applied', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = { schema: 'ability-automation/v3', cards: [
      { type: 'target', name: 'target', mode: 'token', predicate: 'enemy', count: 1, distance: { form: 'melee', value: 1 } },
      { type: 'effect', target: 'target', effects: [{ kind: 'condition', name: 'dazed', duration: 'saveEnds' }] }] };
    const run = async (answer) => (await harness.runAutomation({ automation, action: { id: 'a', name: 'Bash' }, hero: { name: 'Hero', stats: {} }, heroName: 'Hero', sourcePlacement: { id: 'hero', name: 'Hero' },
      targetSelections: [{ id: 'golem', name: 'Golem', placement: { id: 'golem', name: 'Golem' } }], contextOverrides: { applyCondition: async () => answer } })).calls.postChat.map((c) => c.message).join('\n');
    assert.equal(/applies dazed/i.test(await run({ applied: false, immune: true, name: 'dazed' })), false);
    assert.equal(/applies dazed/i.test(await run({ applied: true, name: 'dazed' })), true);
  } finally { harness.close(); }
});

test('the board reads each rule where it matters', () => {
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /const buffed = speedRulesFor\(ensurePlacementConditions\(placement\.conditions \?\? placement\.condition \?\? null\)\);/, 'the movement ring and count');
  assert.match(board, /return speedAfterRules\(Math\.max\(0, Math\.trunc\(speed\) \+ captain \+ \(movementRulesFor\(placement\)\.speedBonus \|\| 0\)\), speedRulesFor\(conditionsOfToken\(placement\)\)\);/, 'the speed abilities ask for');
  assert.match(board, /const cannotGain = conditionImmunityFor\(conditionsOfToken\(getPlacementFromStore\(placementId\)\), name\);/);
  assert.match(board, /const stripped = immunityRemovedFor\(conditions, damageType\);/);
  assert.match(board, /triggeredActionsStopped: function \(placementId\)/);
  assert.match(board, /condition\?\.rider\?\.noShift === true/, 'the reminder that was already there');
  const runner = readFileSync(new URL('../../../../../character_sheet/ability-automation/runner.js', import.meta.url), 'utf8');
  assert.match(runner, /can't use triggered actions \(\$\{why\}\)\. Use this ability anyway\?/, 'asked, never refused');
});
