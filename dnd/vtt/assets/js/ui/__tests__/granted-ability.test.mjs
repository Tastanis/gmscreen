import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { costAmount, grantPhrase, grantableAbilities, withExtraAction, extraActionsLeft, extraActionsAtTurnEnd, extraActionBadges, extraActionKey } from '../granted-ability.js';

// Brandon, November 29, 2026: the player who is given an ability to use is told "you can use x kind of ability", and
// uses it; an extra action is a count on the token.

const actions = {
  mains: [
    { id: 'm1', name: 'Mind Spike', cost: '', keywords: ['Psionic', 'Ranged', 'Strike'], automation: { cards: [{}] } },
    { id: 'm2', name: 'Melee Free Strike', cost: '', keywords: ['Melee', 'Strike', 'Weapon'] },
    { id: 'm3', name: 'Awe', cost: '3 Clarity', keywords: ['Psionic', 'Ranged'], automation: { cards: [{}] } },
    { id: 'm4', name: 'Synaptic Override', cost: '9 Clarity', keywords: ['Psionic', 'Ranged', 'Strike'] },
  ],
  maneuvers: [{ id: 'n1', name: 'Minor Telekinesis', cost: '', keywords: ['Psionic'] }, { id: 'n2', name: 'Flashback', cost: '7 Clarity', keywords: ['Psionic'] }],
  triggers: [{ id: 't1', name: 'Again', cost: '', keywords: ['Psionic'] }],
};
const names = (list) => list.map((entry) => entry.name);

test('a cost is read from its words', () => {
  assert.deepEqual(['3 Clarity', '5', '', 'Signature', 7].map(costAmount), [3, 5, 0, 0, 7]);
});

test('the offer names what may be used', () => {
  assert.equal(grantPhrase({ which: 'signature' }), 'a signature ability');
  assert.equal(grantPhrase({ which: 'heroic', keyword: 'Strike' }), 'a heroic strike ability');
  assert.equal(grantPhrase({ which: 'main' }), 'a main action');
  assert.equal(grantPhrase({ which: 'any', maxCost: 7 }), 'an ability that costs 7 or less');
  assert.equal(grantPhrase({ ability: 'Charge' }), 'Charge');
});

test('a hero\'s abilities that fit the offer', () => {
  assert.deepEqual(names(grantableAbilities({ actions, which: 'signature' })), ['Mind Spike'], 'a main action with no cost, and never a free strike');
  assert.deepEqual(names(grantableAbilities({ actions, which: 'heroic' })), ['Awe', 'Synaptic Override', 'Flashback']);
  assert.deepEqual(names(grantableAbilities({ actions, which: 'heroic', keyword: 'Strike' })), ['Synaptic Override']);
  assert.deepEqual(names(grantableAbilities({ actions, which: 'signatureOrHeroic', maxCost: 7 })), ['Mind Spike', 'Awe', 'Flashback']);
  assert.deepEqual(names(grantableAbilities({ actions, which: 'maneuver' })), ['Minor Telekinesis', 'Flashback']);
  assert.deepEqual(names(grantableAbilities({ actions, which: 'triggered' })), ['Again']);
  assert.deepEqual(names(grantableAbilities({ actions, ability: 'awe' })), ['Awe']);
  const [spike] = grantableAbilities({ actions, which: 'signature' });
  assert.deepEqual([spike.id, spike.category, spike.automated, spike.cost], ['m1', 'mains', true, 0]);
  assert.equal(grantableAbilities({ actions, which: 'heroic' })[1].automated, false, 'one with no recipe is offered, to be used by hand');
});

test('a monster\'s abilities that fit the offer', () => {
  const abilities = { action: [{ name: 'Spear Charge', keywords: 'Signature, Melee, Strike' }, { name: 'Bury the Point', resource_cost: '3 Malice' }], maneuver: [{ name: 'Slip Away' }], villain_action: [{ name: 'Doom' }] };
  assert.deepEqual(names(grantableAbilities({ abilities, which: 'signature' })), ['Spear Charge']);
  assert.deepEqual(names(grantableAbilities({ abilities, which: 'main' })), ['Spear Charge', 'Bury the Point']);
  assert.deepEqual(names(grantableAbilities({ abilities, which: 'any' })), ['Spear Charge', 'Bury the Point', 'Slip Away'], 'never a villain action');
  assert.equal(grantableAbilities({ abilities, which: 'main' })[1].index, 1);
});

test('extra actions: given, used one at a time, gone when the turn ends', () => {
  let counters = withExtraAction({ rage: 2 }, 'main', 1);
  assert.deepEqual(counters, { rage: 2, 'extra main action': 1 });
  assert.equal(extraActionsLeft(counters, 'main'), 1);
  assert.equal(extraActionsLeft(counters, 'maneuver'), 0);
  counters = withExtraAction(counters, 'main', -1);
  assert.deepEqual(counters, { rage: 2 });
  assert.deepEqual(extraActionsAtTurnEnd({ rage: 2, 'extra maneuver': 1 }), { rage: 2 });
  assert.equal(extraActionsAtTurnEnd({ rage: 2 }), null);
});

test('an extra action "on your next turn" waits for that turn, then lasts it', () => {
  const given = withExtraAction({}, 'main', 1, { next: true });
  assert.deepEqual(given, { [extraActionKey('main', true)]: 1 });
  assert.equal(extraActionsLeft(given, 'main'), 0, 'not this turn');
  const due = extraActionsAtTurnEnd(given);
  assert.deepEqual(due, { 'extra main action': 1 });
  assert.equal(extraActionsLeft(due, 'main'), 1);
  assert.deepEqual(extraActionsAtTurnEnd(due), {});
  assert.deepEqual(extraActionBadges(given), [{ name: 'next extra main action', label: 'Next extra main action', value: 1 }]);
});

test('the board hands these to abilities, shows the offer on the owner\'s page, and clears the count at the turn\'s end', () => {
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /grantAbility: function \(payload\) \{ return grantAbilityToToken\(payload \|\| \{\}\); \}/);
  assert.match(board, /takeExtraAction: function \(payload\) \{ return takeExtraActionFromToken\(payload \|\| \{\}\); \}/);
  assert.match(board, /question\.task = \{ kind: 'grantedAbility',/);
  assert.match(board, /const yes = choice \? choice !== 'defer' : question\.task\?\.kind === 'grantedAbility'/);
  assert.match(board, /if \(eventType === 'turnEnd' && payload\.placementId === placement\.id\) \{\s+const after = extraActionsAtTurnEnd\(set\);/);
  const panel = readFileSync(new URL('../character-summary-panel.js', import.meta.url), 'utf8');
  assert.match(panel, /async runGranted\(\{ characterId, sourceToken = null, abilityId = '', name = '', free = false, discount = 0 \} = \{\}\)/);
  assert.match(panel, /if \(Number\(options\?\.costDiscount\) > 0\) cost\.amount = Math\.max\(0, cost\.amount - Math\.trunc\(Number\(options\.costDiscount\)\)\);/);
  const runner = readFileSync(new URL('../../../../../character_sheet/ability-automation/runner.js', import.meta.url), 'utf8');
  assert.match(runner, /if \(state\.action\?\._granted\) return "free";/);
  assert.match(runner, /const take = boardFn\(state, "takeExtraAction"\);/);
});
