import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';
import { getPowerRollSuggestions } from '../../../vtt/assets/js/ui/power-roll-suggestions.js';

// Roll control (the audit's fifth system): a roll that can't come out better than a tier, three dice with the best or
// the worst two kept, "on a natural 17 or higher", the tier deciding how many targets, and "reroll that roll".

const strike = (tiers = [1, 2, 3]) => ({ schema: 'ability-automation/v3', keywords: ['Melee', 'Strike', 'Weapon'], cards: [
  { type: 'target', name: 'target', mode: 'token', predicate: 'enemy', count: 1, distance: { form: 'melee', value: 1 } },
  { type: 'powerRoll', attribute: 'Might', target: 'target', tiers: {
    tier1: { effects: [{ kind: 'damage', amount: tiers[0] }] }, tier2: { effects: [{ kind: 'damage', amount: tiers[1] }] }, tier3: { effects: [{ kind: 'damage', amount: tiers[2] }] } } }] });

async function rollWith({ suggestions = [], might = 30, automation = strike(), targets = [{ id: 'goblin', name: 'Goblin' }], board = {} }) {
  const harness = await createAbilityAutomationHarness({});
  try {
    const result = await harness.runAutomation({
      automation, action: { id: 'a', name: 'Strike' }, hero: { name: 'Hero', stats: { might } }, heroName: 'Hero',
      sourcePlacement: { id: 'hero', name: 'Hero' }, attributes: { Might: might },
      targetSelections: targets.map((t) => ({ ...t, placement: { ...t } })),
      contextOverrides: { getPowerRollSuggestions: () => suggestions, ...board },
    });
    return { result, damage: (result.calls.applyDamage || []).map((c) => [c.placementId || c.targetId, c.amount]), chat: result.calls.postChat.map((c) => c.message).join('\n') };
  } finally { harness.close(); }
}

test('a roll that would be tier 3 comes out no better than its cap; a cap wins over a floor', async () => {
  assert.deepEqual((await rollWith({})).damage, [['goblin', 3]], 'Might 30: always tier 3');
  assert.deepEqual((await rollWith({ suggestions: [{ id: 'cap', kind: 'tiercap', label: 'Phase Strike', amount: 2 }] })).damage, [['goblin', 2]]);
  assert.deepEqual((await rollWith({ suggestions: [{ id: 'cap', kind: 'tiercap', label: 'Phase Strike', amount: 1 }, { id: 'floor', kind: 'tier', label: 'Star Power', amount: 3 }] })).damage, [['goblin', 1]]);
  assert.deepEqual((await rollWith({ suggestions: [{ id: 'cap', kind: 'tiercap', label: 'Phase Strike', amount: 1, active: false }] })).damage, [['goblin', 3]], 'clicked off: no cap');
});

test('a floor still lifts a low roll, as before', async () => {
  assert.deepEqual((await rollWith({ might: -30, suggestions: [{ id: 'floor', kind: 'tier', label: 'Expert Fencer', amount: 2 }] })).damage, [['goblin', 2]]);
});

test('three dice, the best two or the worst two kept, and the one set aside named', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const api = harness.window.AbilityAutomationRunner.__testing;
    const dice = [0.0, 0.95, 0.45]; // a 1, a 10 and a 5
    const real = harness.window.Math.random;
    let index = 0;
    harness.window.Math.random = () => dice[index++ % dice.length];
    try {
      index = 0;
      const high = api.rollFormulaKeeping('2d10', 1);
      assert.deepEqual([[...high.rolls].sort((a, b) => a - b), high.total, high.dropped, high.keep], [[5, 10], 15, 1, 'high']);
      index = 0;
      const low = api.rollFormulaKeeping('2d10', -1);
      assert.deepEqual([[...low.rolls].sort((a, b) => a - b), low.total, low.dropped, low.keep], [[1, 5], 6, 10, 'low']);
      index = 0;
      const plain = api.rollFormulaKeeping('2d10', 0);
      assert.deepEqual([plain.rolls.length, plain.total, plain.dropped], [2, 11, undefined]);
    } finally { harness.window.Math.random = real; }
    assert.equal(api.suggestedExtraDie({ rollSuggestions: [{ kind: 'dice', amount: 1, active: true }] }), 1);
    assert.equal(api.suggestedExtraDie({ rollSuggestions: [{ kind: 'dice', amount: 1, active: true }, { kind: 'dice', amount: -1, active: true }] }), 0, 'one of each: an ordinary roll');
    assert.equal(api.suggestedExtraDie({ rollSuggestions: [{ kind: 'dice', amount: -1, active: false }] }), 0);
  } finally { harness.close(); }
});

test('a roll made with three dice says so in chat', async () => {
  const { chat } = await rollWith({ suggestions: [{ id: 'd', kind: 'dice', label: 'Blessing of Fate and Destiny', amount: 1 }] });
  assert.match(chat, /three dice \(\d+, \d+, \d+\), the lowest \(\d+\) set aside\./);
});

test('"on a natural 17 or higher" reads the dice alone', async () => {
  const withNatural = (min) => { const a = strike(); a.cards[1].tiers.tier3.effects.push({ kind: 'ifRoll', naturalMin: min, then: [{ kind: 'condition', name: 'prone', duration: 'endOfTurn' }] }); return a; };
  const never = await rollWith({ automation: withNatural(21) });
  assert.equal((never.result.calls.applyCondition || []).length, 0, 'Might 30 gives tier 3, but two d10 never show 21');
  const always = await rollWith({ automation: withNatural(2) });
  assert.equal((always.result.calls.applyCondition || []).length, 1);
});

test('the tier decides how many are picked afterwards', async () => {
  const automation = { schema: 'ability-automation/v3', keywords: ['Psionic', 'Ranged'], cards: [
    { type: 'powerRoll', attribute: 'Might', target: 'self', tiers: { tier1: { effects: [] }, tier2: { effects: [] }, tier3: { effects: [] } } },
    { type: 'target', name: 'hit', mode: 'token', predicate: 'enemy', count: { byTier: [1, 2, 3] }, distance: { form: 'ranged', value: 10 } },
    { type: 'effect', target: 'hit', effects: [{ kind: 'damage', amount: 4 }] }] };
  const three = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
  assert.equal((await rollWith({ automation, targets: three })).damage.length, 3, 'tier 3: three');
  assert.equal((await rollWith({ automation, targets: three, suggestions: [{ id: 'cap', kind: 'tiercap', label: 'x', amount: 1 }] })).damage.length, 1, 'tier 1: one');
});

test('"reroll that roll": the roller is told on their own screen, and chat says what stands', async () => {
  const asked = [];
  const automation = { schema: 'ability-automation/v3', cards: [
    { type: 'target', name: 'roller', mode: 'token', predicate: 'creature', count: 1, distance: { form: 'ranged', value: 10 } },
    { type: 'effect', target: 'roller', effects: [{ kind: 'reroll', keep: 'lower' }] }] };
  const { chat } = await rollWith({ automation, board: { askTokenOwner: async (payload) => { asked.push(payload); return { routed: true, answer: true, by: 'gm' }; } } });
  assert.equal(asked[0].placementId, 'goblin');
  assert.match(asked[0].question, /Goblin rerolls the power roll and must keep the lower result\./);
  assert.match(chat, /Rerolled\./);
});

test('a buff can cap the tier or add a die, and the roll window is handed both', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [
      { kind: 'buff', label: 'Phase Strike', tierCap: 2, side: 'against', duration: 'endOfTurn' }, { kind: 'buff', label: 'Fate', dice: 'keepHigh', duration: 'endOfEncounter', consume: 'duration' }] }] };
    assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []);
    const result = await harness.runAutomation({ automation, action: { id: 'a', name: 'Buffs' }, hero: { name: 'Hero', stats: {} }, heroName: 'Hero', sourcePlacement: { id: 'hero', name: 'Hero' } });
    const riders = result.calls.applyCondition.map((c) => c.condition.rider);
    assert.equal(riders[0].tierCap, 2);
    assert.equal(riders[0].side, 'against');
    assert.equal(riders[1].dice, 'keepHigh');
  } finally { harness.close(); }
  const at = (id, column, extra = {}) => ({ id, name: id, column, row: 0, width: 1, height: 1, ...extra });
  const hero = at('hero', 0, { conditions: [{ name: 'hiddenEffect', hidden: true, label: 'Fate', rider: { type: 'rollBuff', dice: 'keepHigh', appliesTo: { rollEvent: 'powerRoll' } } }] });
  const foe = at('foe', 1, { conditions: [{ name: 'hiddenEffect', hidden: true, label: 'Phase Strike', rider: { type: 'rollBuff', tierCap: 2, side: 'against', appliesTo: { rollEvent: 'powerRoll' } } }] });
  const chips = getPowerRollSuggestions({ actor: hero, targets: [foe], placements: [hero, foe], getTeam: (id) => id, context: { keywords: ['Melee', 'Strike'], rollEvent: 'powerRoll', targetIds: ['foe'] } });
  assert.deepEqual(chips.filter((c) => c.kind === 'dice').map((c) => [c.label, c.amount]), [['Fate', 1]]);
  assert.deepEqual(chips.filter((c) => c.kind === 'tiercap').map((c) => [c.label, c.amount]), [['Phase Strike', 2]]);
});
