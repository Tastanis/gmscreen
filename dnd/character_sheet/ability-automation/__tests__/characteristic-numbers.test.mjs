import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// "Damage weakness equal to your Might score", "takes damage equal to your Might score at the end of each of your
// turns", "shift up to your Agility score". These were literals in the format, so a recipe had the hero's score typed
// into it (Frunk's had three 2s) and went wrong when the hero grew. A condition's amount, a rider's amount and a
// shift's distance now take a characteristic, as damage always has.

const guard = { id: 'guard', name: 'Guard', placement: { id: 'guard', name: 'Guard' } };

async function run(effects, { attributes = { Might: 2, Agility: 3 }, target = 'foe' } = {}) {
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = { schema: 'ability-automation/v3', keywords: ['Melee'], cards: [
      { type: 'target', name: 'foe', predicate: 'enemy', count: { value: 1, mode: 'exact' }, distance: { form: 'melee', value: 1 } },
      { type: 'effect', target, effects }] };
    const validation = harness.validateAutomation(automation, { strict: false });
    const result = await harness.runAutomation({
      automation, action: { id: 'a', name: 'Brand' }, hero: { name: 'Frunkle', resource: { value: 0 }, stats: { might: 2, agility: 3 } }, heroName: 'Frunkle',
      sourcePlacement: { id: 'frunk', name: 'Frunkle' }, attributes, targetSelections: [guard],
    });
    return { result, issues: validation.issues, normalized: validation.normalized };
  } finally { harness.close(); }
}

test('a weakness equal to a characteristic is that user\'s score when it is applied', async () => {
  const { result, issues } = await run([{ kind: 'condition', name: 'damageWeakness', duration: 'endOfTurn', amount: 0, attribute: 'Might' }]);
  assert.deepEqual(issues, [], 'amount 0 with a characteristic is not an empty weakness');
  assert.equal(result.calls.applyCondition[0].condition.amount, 2);
  const grown = await run([{ kind: 'condition', name: 'damageWeakness', duration: 'endOfTurn', amount: 5, attribute: 'M', multiplier: 2 }], { attributes: { Might: 3 } });
  assert.equal(grown.result.calls.applyCondition[0].condition.amount, 11, '5 + twice Might 3');
  const highest = await run([{ kind: 'condition', name: 'damageWeakness', duration: 'endOfTurn', attribute: ['Might', 'Reason', 'Intuition', 'Presence'] }],
    { attributes: { Might: 1, Reason: -1, Intuition: 4, Presence: 0 } });
  assert.equal(highest.result.calls.applyCondition[0].condition.amount, 4, 'the highest of a list');
  const plain = await run([{ kind: 'condition', name: 'damageWeakness', duration: 'endOfTurn', amount: 3 }]);
  assert.equal(plain.result.calls.applyCondition[0].condition.amount, 3);
});

test('a rider\'s amount equal to a characteristic is written into the rider as a number', async () => {
  const { result, issues } = await run([{ kind: 'condition', name: 'bleeding', duration: 'saveEnds',
    riders: [{ id: 'blood', when: 'turnEnd', whose: 'source', target: 'bearer', effects: [{ kind: 'damage', amount: 0, attribute: 'Might' }] }] }]);
  assert.deepEqual(issues, []);
  const [rider] = result.calls.applyCondition[0].condition.riders;
  assert.deepEqual(rider.effects, [{ kind: 'damage', amount: 2, amountDice: '', markBonusDice: '', markPredicate: '', damageType: 'untyped' }].map((expected) => ({ ...rider.effects[0], amount: expected.amount })));
  assert.equal(rider.effects[0].amount, 2);
  assert.equal(rider.effects[0].attribute, undefined, 'the board runs it later with nobody\'s sheet: it needs the number');
});

test('a shift up to a characteristic', async () => {
  const { result, normalized, issues } = await run([{ kind: 'shift', distance: 0, attribute: 'Agility' }], { target: 'self' });
  assert.deepEqual(issues, []);
  assert.equal(result.calls.forceMove[0].distance, 3);
  assert.equal(normalized.cards[1].effects[0].attribute, 'Agility');
  const more = await run([{ kind: 'shift', distance: 1, attribute: 'Agility' }], { target: 'self' });
  assert.equal(more.result.calls.forceMove[0].distance, 4, '1 + Agility');
  await assert.rejects(run([{ kind: 'shift', distance: 0 }], { target: 'self' }), /shift has 0 distance/, 'still said when there is neither');
});
  assert.ok(none.issues.some((issue) => /shift has 0 distance/.test(issue)));
});
