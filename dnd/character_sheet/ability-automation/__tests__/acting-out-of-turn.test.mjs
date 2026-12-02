import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Brandon, November 29, 2026, about abilities that let somebody else act: "It makes sense for it to tell the player
// that has the ability, like you can use x kind of ability or something. And to let them use it." The cost: "normally
// it depends on what the ability is. Like flashback doesn't make you spend anything." "if declined, it gets refunded.
// When they don't answer, it comes to the dm to take the turn or answer the thing after the time limit." Extra
// actions as a count on the token: "Yup do that." Controlling a monster: "Let's just have it tell the Gm what to do".

const grant = (effect, extra = {}) => ({ schema: 'ability-automation/v3', ...extra, cards: [
  { type: 'target', name: 'ally', mode: 'token', predicate: 'ally', count: 1, distance: { form: 'ranged', value: 10 } },
  { type: 'effect', target: 'ally', effects: [{ kind: 'grantAbility', ...effect }] }] });

async function run({ automation, name = 'Flashback', board = {}, targets = [{ id: 'sharon', name: 'Sharon' }] }) {
  const harness = await createAbilityAutomationHarness({});
  try {
    const result = await harness.runAutomation({
      automation, action: { id: 'a', name, cost: '7 Clarity' }, hero: { name: 'Indigo', stats: {} }, heroName: 'Indigo',
      sourcePlacement: { id: 'indigo', name: 'Indigo' },
      targetSelections: targets.map((t) => ({ ...t, placement: { ...t } })),
      contextOverrides: board,
    });
    return { result, chat: result.calls.postChat.map((c) => c.message).join('\n'), refunds: result.calls.refundAbility || [] };
  } finally { harness.close(); }
}

test('the ally is handed the offer, with what may be used and what it costs', async () => {
  const seen = [];
  const { chat, refunds } = await run({ automation: grant({ which: 'any', maxCost: 7, free: true }), board: { grantAbility: async (payload) => { seen.push(payload); return { used: true, name: 'Fireball' }; } } });
  assert.equal(seen.length, 1);
  assert.deepEqual([seen[0].placementId, seen[0].which, seen[0].maxCost, seen[0].free, seen[0].discount, seen[0].title, seen[0].casterName], ['sharon', 'any', 7, true, 0, 'Flashback', 'Indigo']);
  assert.match(chat, /Indigo - Flashback: Sharon uses Fireball\./);
  assert.equal(refunds.length, 0);
});

test('"at 3 less" and a kind of ability are passed on as written', async () => {
  const seen = [];
  await run({ automation: grant({ which: 'heroic', keyword: 'Strike', discount: 3 }), name: 'With My Blessing', board: { grantAbility: async (payload) => { seen.push(payload); return { used: true, name: 'Smite' }; } } });
  assert.deepEqual([seen[0].which, seen[0].keyword, seen[0].free, seen[0].discount], ['heroic', 'Strike', false, 3]);
});

test('declined: the ability that offered it is given back', async () => {
  const { chat, refunds } = await run({ automation: grant({ which: 'signature' }), board: { grantAbility: async () => ({ declined: true }) } });
  assert.match(chat, /Sharon does not use a signature ability\./);
  assert.match(chat, /declined, so it is given back/);
  assert.equal(refunds.length, 1);
  assert.equal(refunds[0].sourcePlacementId, 'indigo');
});

test('one of two takes it: nothing is given back', async () => {
  const automation = grant({ which: 'signature' });
  automation.cards[0].count = 2;
  const { chat, refunds } = await run({ automation, targets: [{ id: 'sharon', name: 'Sharon' }, { id: 'cal', name: 'Cal' }],
    board: { grantAbility: async (payload) => (payload.placementId === 'cal' ? { used: true, name: 'Judgment Strike' } : { declined: true }) } });
  assert.match(chat, /Sharon does not use a signature ability\./);
  assert.match(chat, /Cal uses Judgment Strike\./);
  assert.equal(refunds.length, 0);
});

test('"refundIfDeclined": false keeps the ability spent when its other effects stand on their own', async () => {
  const { refunds } = await run({ automation: grant({ which: 'signature', refundIfDeclined: false }), board: { grantAbility: async () => ({ declined: true }) } });
  assert.equal(refunds.length, 0);
});

test('an extra action is put on the token as a count', async () => {
  const given = [];
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [{ kind: 'extraAction', action: 'main', turn: 'next' }] }] };
  const { chat } = await run({ automation, name: 'Alacrity of the Heart', board: { grantExtraAction: async (payload) => { given.push(payload); return { given: true }; } } });
  assert.deepEqual(given, [{ placementId: 'indigo', kind: 'main', amount: 1, next: true }]);
  assert.match(chat, /Indigo has an extra main action on their next turn\./);
});

test('one of the Director\'s creatures is made to act: the Director is told what, and says when it is done', async () => {
  const asked = [];
  const automation = { schema: 'ability-automation/v3', cards: [
    { type: 'target', name: 'enemy', mode: 'token', predicate: 'enemy', count: 1, distance: { form: 'ranged', value: 10 } },
    { type: 'effect', target: 'enemy', effects: [{ kind: 'tellDirector', text: '{target} makes a free strike against a creature {user} chooses.' }] }] };
  const { chat } = await run({ automation, name: 'Puppet Strings', targets: [{ id: 'goblin', name: 'Goblin' }], board: { askTokenOwner: async (payload) => { asked.push(payload); return { routed: true, answer: true, by: 'gm' }; } } });
  assert.deepEqual([asked[0].placementId, asked[0].to, asked[0].question, asked[0].yesLabel, asked[0].noLabel], ['goblin', 'director', 'Goblin makes a free strike against a creature Indigo chooses.', 'Done', "Can't be done"]);
  assert.match(chat, /Goblin makes a free strike against a creature Indigo chooses\. Done\./);
});

test('the schema reads the three new effects clean', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [
      { kind: 'grantAbility', which: 'signatureOrHeroic', keyword: 'Strike', maxCost: 7, free: true }, { kind: 'extraAction', action: 'maneuver', amount: 1 }, { kind: 'tellDirector', text: 'x' }] }] };
    assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []);
  } finally { harness.close(); }
});
