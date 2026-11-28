import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// A Recovery is its creature's own to spend, and a free strike is its creature's own to aim. An ability ran both on
// the page of whoever clicked it: an ally's Recovery was spent without asking that ally's player, and "an ally makes
// a free strike" was aimed by the clicker. Both now go to the creature's own player (the same road as a yes/no put to
// a target's player: owner-question.js), with nothing new asked when the creature is the clicker's own.

const sharon = { id: 'sharon', name: 'Sharon', placement: { id: 'sharon', name: 'Sharon' } };

async function run({ effects, ask, promptAnswers = [], withBoard = true, spendRecoveryResults = [{ recoveryValue: 12, spent: 1, name: 'Sharon' }] }) {
  const harness = await createAbilityAutomationHarness({});
  const asked = [];
  const strikes = [];
  try {
    const result = await harness.runAutomation({
      automation: { schema: 'ability-automation/v3', keywords: ['Magic'], cards: [
        { type: 'target', name: 'ally', predicate: 'ally', count: { value: 1, mode: 'exact' }, distance: { form: 'ranged', value: 10 } },
        { type: 'effect', target: 'ally', effects }] },
      action: { id: 'grace', name: 'Healing Grace' }, hero: { name: 'Cal', resource: { value: 0 } }, heroName: 'Cal',
      sourcePlacement: { id: 'cal', name: 'Cal' }, targetSelections: [sharon], promptAnswers, spendRecoveryResults,
      contextOverrides: { runFreeStrike: async (payload) => { strikes.push(payload); return {}; },
        ...(withBoard ? { askTokenOwner: async (payload) => { asked.push(payload); return ask(payload); } } : {}) },
    });
    return { result, asked, strikes };
  } finally { harness.close(); }
}
const chat = (result) => result.calls.postChat.map((entry) => entry.message).join('\n');
const heal = [{ kind: 'heal', recoveries: 1 }];

test('an ally\'s Recovery is asked of that ally\'s player before it is spent', async () => {
  const yes = await run({ effects: heal, ask: () => ({ routed: true, answer: true, by: 'sharon' }) });
  assert.equal(yes.asked.length, 1);
  assert.deepEqual([yes.asked[0].placementId, yes.asked[0].question, yes.asked[0].yesLabel, yes.asked[0].title, yes.asked[0].askedByName],
    ['sharon', 'Does Sharon spend a Recovery to regain Stamina?', 'Spend a Recovery', 'Healing Grace', 'Cal']);
  assert.equal(yes.result.calls.spendRecoveryForTarget.length, 1);
  assert.match(chat(yes.result), /Does Sharon spend a Recovery to regain Stamina\? Spend a Recovery \(answered by sharon\)/);

  const no = await run({ effects: heal, ask: () => ({ routed: true, answer: false, by: 'sharon' }) });
  assert.equal(no.result.calls.spendRecoveryForTarget.length, 0, 'she said no: nothing is spent');
  assert.equal(no.result.calls.applyHeal.length, 0);
  assert.match(chat(no.result), /Sharon: does not spend a Recovery\./);
});

test('nothing new is asked when there is nobody else to ask', async () => {
  const own = await run({ effects: heal, ask: () => ({ routed: false, reason: 'here' }) });
  assert.equal(own.result.calls.spendRecoveryForTarget.length, 1, 'this user\'s own creature: spent as it always was');
  assert.equal(own.result.calls.selectTarget.length, 1);
  const old = await run({ effects: heal, withBoard: false });
  assert.equal(old.result.calls.spendRecoveryForTarget.length, 1, 'a board that cannot send questions: as before');
  // The asker took the question back ("Answer it myself"): this user answers for her.
  const mine = await run({ effects: heal, ask: () => ({ routed: false, reason: 'asker' }), promptAnswers: [false] });
  assert.equal(mine.result.calls.spendRecoveryForTarget.length, 0);
});

test('a recipe that already put the question to that player does not have it asked twice', async () => {
  const wrapped = [{ kind: 'ifPrompt', ask: 'target', question: 'Does {target} spend a Recovery?', yesLabel: 'Spend a Recovery', noLabel: 'No', then: heal }];
  const { result, asked } = await run({ effects: wrapped, ask: () => ({ routed: true, answer: true, by: 'sharon' }) });
  assert.equal(asked.length, 1, 'the recipe\'s own question, once');
  assert.equal(result.calls.spendRecoveryForTarget.length, 1);
});

test('a Recovery the user spends for the target ("recoverySource": "self") is the user\'s own: no question', async () => {
  const { result, asked } = await run({ effects: [{ kind: 'heal', recoveries: 1, recoverySource: 'self' }], ask: () => ({ routed: true, answer: false }) });
  assert.equal(asked.length, 0);
  assert.equal(result.calls.spendRecoveryForTarget.length, 1);
});

test('"ask": "target" on a free strike hands the strike to the striking creature\'s player', async () => {
  const strike = (extra) => [{ kind: 'freeStrike', against: 'enemy', ...extra }];
  const handed = await run({ effects: strike({ ask: 'target' }), ask: () => ({ routed: false }) });
  assert.deepEqual([handed.strikes[0].byCandidateIds, handed.strikes[0].ask], [['sharon'], 'target']);
  const plain = await run({ effects: strike({}), ask: () => ({ routed: false }) });
  assert.equal(plain.strikes[0].ask, undefined, 'without it whoever clicked picks, as before');
});
