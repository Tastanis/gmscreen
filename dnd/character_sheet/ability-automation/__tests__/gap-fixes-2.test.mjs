import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Brandon, November 30, 2026: "More gaps first". The second round of what the recipe writers could not write:
// a condition tied to a creature picked at use time, effects that end on one save, a number only the table knows,
// what was summoned as targets (with a lifetime), and reacting to a roll before it is accepted.

const sharon = { id: 'sharon', name: 'Sharon', placement: { id: 'sharon', name: 'Sharon' } };
const goblin = { id: 'goblin', name: 'Goblin', placement: { id: 'goblin', name: 'Goblin' } };

async function run(options) {
  const harness = await createAbilityAutomationHarness({});
  try {
    const result = await harness.runAutomation({ hero: { name: 'Cal', stats: { might: 2 }, level: 4 }, heroName: 'Cal', sourcePlacement: { id: 'cal', name: 'Cal', column: 3, row: 3, width: 1 },
      attributes: { Might: 2 }, targetSelections: [goblin], action: { id: 'a', name: 'Test Ability' }, ...options });
    return { result, chat: result.calls.postChat.map((c) => c.message).join('\n') };
  } finally { harness.close(); }
}
async function reads(automation) {
  const harness = await createAbilityAutomationHarness({});
  try { return harness.validateAutomation(automation, { strict: false }); } finally { harness.close(); }
}
const tokenCard = (name, predicate = 'creature') => ({ type: 'target', name, mode: 'token', predicate, count: 1, distance: { form: 'ranged', value: 10 } });

// ---------- 1. who a condition is "of" is picked when the ability is used ----------
test('"frightened of the ally": the condition is tied to the creature in the named group', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [tokenCard('friend', 'ally'), tokenCard('foe', 'enemy'),
    { type: 'effect', target: 'foe', effects: [{ kind: 'condition', name: 'frightened', duration: 'saveEnds', source: 'friend' }] }] };
  assert.deepEqual((await reads(automation)).issues, []);
  const { result } = await run({ automation, targetSelections: [sharon, goblin] });
  const put = result.calls.applyCondition.map((c) => JSON.stringify(c));
  assert.equal(put.length, 1);
  assert.match(put[0], /"placementId":"goblin"/);
  assert.match(put[0], /"sourceId":"sharon"/);
  assert.match(put[0], /"sourceName":"Sharon"/);
});

// ---------- 2. one save ends both ----------
test('effects with the same link carry the same link, different from another use', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [tokenCard('foe', 'enemy'),
    { type: 'effect', target: 'foe', effects: [
      { kind: 'condition', name: 'slowed', duration: 'saveEnds', link: 'both' },
      { kind: 'buff', label: 'Sapped', modifier: 'bane', duration: 'saveEnds', consume: 'duration', link: 'both' },
      { kind: 'condition', name: 'weakened', duration: 'saveEnds' }] }] };
  assert.deepEqual((await reads(automation)).issues, []);
  const { result } = await run({ automation });
  const links = result.calls.applyCondition.map((c) => (JSON.stringify(c).match(/"link":"([^"]+)"/) || [])[1] || '');
  assert.equal(links.length, 3);
  assert.ok(links[0] && links[0].endsWith(':both'));
  assert.equal(links[1], links[0], 'the buff ends with the condition');
  assert.equal(links[2], '', 'an effect with no link stands alone');
});

// ---------- 3. a number only the table knows ----------
test('askNumber: asked once; its effects run that many times, or once with the number as an amount', async () => {
  const repeat = { schema: 'ability-automation/v3', cards: [tokenCard('foe', 'enemy'),
    { type: 'effect', target: 'foe', effects: [{ kind: 'askNumber', question: 'How many opportunity attacks did {target} set off?', max: 5, repeat: true, then: [{ kind: 'damage', amount: 2 }] }] }] };
  assert.deepEqual((await reads(repeat)).issues, []);
  const asked = [];
  const first = await run({ automation: repeat, contextOverrides: { askActionNumber: async (question) => { asked.push(question); return '3'; } } });
  assert.deepEqual(asked, ['How many opportunity attacks did Goblin set off? (0 to 5)']);
  assert.deepEqual(first.result.calls.applyDamage.map((c) => [c.placementId, c.amount]), [['goblin', 2], ['goblin', 2], ['goblin', 2]]);

  const once = { schema: 'ability-automation/v3', cards: [tokenCard('foe', 'enemy'),
    { type: 'effect', target: 'foe', effects: [{ kind: 'askNumber', question: 'How many Recoveries?', then: [{ kind: 'damage', amount: 0, amountFrom: { source: 'asked', multiplier: 2 } }] }] }] };
  assert.deepEqual((await reads(once)).issues, []);
  const second = await run({ automation: once, contextOverrides: { askActionNumber: async () => '4' } });
  assert.deepEqual(second.result.calls.applyDamage.map((c) => c.amount), [8]);
  const none = await run({ automation: once, contextOverrides: { askActionNumber: async () => '0' } });
  assert.equal((none.result.calls.applyDamage || []).length, 0, 'zero: nothing runs');
  const closed = await run({ automation: once, contextOverrides: { askActionNumber: async () => null } });
  assert.equal((closed.result.calls.applyDamage || []).length, 0, 'closed without an answer: nothing runs');
});

// ---------- 4. a standing rule for whoever is inside an aura ----------
test('an aura may hold only a rule for its occupants; what is not a rule is said', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [
    { kind: 'aura', radius: 3, affects: 'enemy', occupants: { modifier: 'bane', appliesTo: 'strikes' } },
    { kind: 'aura', id: 'allies', radius: 3, affects: 'ally', occupants: { concealed: true, ignoreDifficultTerrain: true, speedBonus: 2 } }] }] };
  const read = await reads(automation);
  assert.deepEqual(read.issues, []);
  const auras = read.normalized.cards[0].effects;
  assert.deepEqual(auras[0].occupants, { modifier: 'bane', appliesTo: 'strikes' });
  assert.deepEqual(auras[1].occupants, { concealed: true, ignoreDifficultTerrain: true, speedBonus: 2 });
  const { result } = await run({ automation });
  const all = JSON.stringify(result.calls);
  assert.match(all, /"occupants":\{"modifier":"bane","appliesTo":"strikes"\}/, 'the board is given the rule with the aura');
  const empty = await reads({ schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [{ kind: 'aura', radius: 2, occupants: { glow: true } }] }] });
  assert.ok(empty.issues.some((issue) => /occupants: nothing in it is a standing rule/.test(issue)));
});

// ---------- 5. what was summoned: targets for what follows, a lifetime, and taking it back ----------
test('the summoned tokens are a target group, and the lifetime goes to the board', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [
    { kind: 'summon', name: 'Faithful Friend', lasts: 'encounter', atZero: 'remove', withSummoner: true, replaces: true },
    { kind: 'temporaryStamina', amount: 10, target: 'summoned' }] }] };
  assert.deepEqual((await reads(automation)).issues, []);
  const asked = [];
  const { result } = await run({ automation, contextOverrides: {
    getPlacementById: (id) => (id === 'cal' ? { id: 'cal', name: 'Cal', column: 3, row: 3, width: 1, levelId: 'level-0' } : { id, name: 'Faithful Friend' }),
    summonToken: async (payload) => { asked.push(payload); return { placed: 1, name: 'Faithful Friend', ids: ['friend-1'] }; } } });
  assert.deepEqual(asked[0].life, { lasts: 'encounter', atZero: 'remove', withSummoner: true, replaces: true });
  assert.match(JSON.stringify(result.calls), /"placementId":"friend-1"/, 'the effect after it lands on the summoned token');
});

test('a summon lasts something the board does not know: said when the recipe is read', async () => {
  const read = await reads({ schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [{ kind: 'summon', name: 'Font of Wrath', lasts: 'forever' }] }] });
  assert.ok(read.issues.some((issue) => /lasts "forever" is not encounter, round or turn/.test(issue)));
});

test('dismissSummons asks the board to take back what the ability summoned; with no board, chat tells the Director', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [{ kind: 'dismissSummons', name: 'Faithful Friend' }] }] };
  assert.deepEqual((await reads(automation)).issues, []);
  const asked = [];
  const done = await run({ automation, contextOverrides: { dismissSummons: async (payload) => { asked.push(payload); return { removed: 1 }; } } });
  assert.deepEqual(asked, [{ summonerId: 'cal', abilityName: 'Test Ability', name: 'Faithful Friend', any: false, ids: [] }]);
  assert.equal(/Director: remove the token/.test(done.chat), false);
  const left = await run({ automation });
  assert.match(left.chat, /Faithful Friend leaves the map \(Director: remove the token if it is still there\)\./);
});

// ---------- 6. reacting to a roll before it is accepted ----------
const strike = { schema: 'ability-automation/v3', keywords: ['Melee', 'Strike', 'Weapon'], cards: [tokenCard('foe', 'enemy'),
  { type: 'powerRoll', attribute: 'Might', target: 'foe', tiers: { tier1: { effects: [{ kind: 'damage', amount: 3 }] }, tier2: { effects: [{ kind: 'damage', amount: 6 }] }, tier3: { effects: [{ kind: 'damage', amount: 9 }] } } }] };

test('rollMade is sent when the dice are rolled, before the accepted roll is', async () => {
  const { result } = await run({ automation: strike });
  const order = result.calls.fireTriggerEvent.map((c) => c.eventType).filter((type) => ['rollMade', 'powerRoll', 'abilityRoll'].includes(type));
  assert.deepEqual(order, ['rollMade', 'powerRoll', 'abilityRoll']);
  const made = result.calls.fireTriggerEvent.find((c) => c.eventType === 'rollMade').payload;
  assert.equal(made.actorId, 'cal');
  assert.deepEqual(made.targetIds, ['goblin']);
  assert.equal(made.rollEvent, 'powerRoll');
  assert.match(made.tier, /^tier[123]$/);
});

test('a trigger may wait for rollMade, with the filters of a power roll', async () => {
  const read = await reads({ schema: 'ability-automation/v3', cards: [{ type: 'trigger', id: 'lift', match: { event: 'rollMade', filter: { whose: 'ally', actionKind: 'main' } },
    effects: [{ kind: 'buff', target: 'eventActor', label: 'Inspired Strike', tierShift: 1, duration: 'endOfTurn' }] }] });
  assert.deepEqual(read.issues, []);
  assert.equal(read.normalized.cards[0].effects[0].tierShift, 1);
});

test('a "tier +1" chip moves the outcome one tier up; "tier -1" one down', async () => {
  const plain = await run({ automation: strike });
  const base = plain.result.calls.applyDamage[0].amount;
  const chip = (amount) => ({ getPowerRollSuggestions: () => [{ id: 'lift', kind: 'tiershift', label: 'Inspired Strike', active: true, amount }] });
  const up = await run({ automation: strike, contextOverrides: chip(1) });
  const down = await run({ automation: strike, contextOverrides: chip(-1) });
  assert.equal(up.result.calls.applyDamage[0].amount, Math.min(9, base + 3));
  assert.equal(down.result.calls.applyDamage[0].amount, Math.max(3, base - 3));
  assert.ok(up.result.calls.applyDamage[0].amount !== down.result.calls.applyDamage[0].amount);
});

test('a chip that arrives after the dice are rolled is taken in and the tier worked out again; the others stay', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const api = harness.window.AbilityAutomationRunner.__testing;
    let tick;
    harness.window.setTimeout = (callback) => { tick = callback; return 1; };
    harness.window.clearTimeout = () => {};
    let reacted = false;
    const said = [];
    const state = { sourcePlacement: { id: 'cal' }, action: { id: 'a', name: 'Strike' }, heroName: 'Cal', groups: {}, edgeCount: 0, baneCount: 0, manualBonus: 0,
      roll: { total: 10, rolls: [5, 5], notation: '2d10' }, baseTier: 'tier1', selectedTier: 'tier1',
      rollSuggestions: [{ id: 'old', kind: 'edge', label: 'High ground', active: false, count: 1, amount: 0 }],
      context: { postChat: async (entry) => { said.push(entry.message); },
        getPowerRollSuggestions: () => [{ id: 'old', kind: 'edge', label: 'High ground', active: true }, ...(reacted ? [{ id: 'lift', kind: 'tiershift', label: 'Inspired Strike', active: true, amount: 1 }] : [])] } };
    let paints = 0;
    const stop = api.watchPowerRollSuggestions({ isConnected: true }, state, { id: 'roll', target: 'self', flatBonus: 0 }, () => { paints += 1; });
    tick();
    assert.equal(paints, 0, 'nothing new: the rolled result is left alone');
    assert.equal(state.rollSuggestions[0].active, false, 'a chip the roller switched off stays off');
    reacted = true;
    tick();
    assert.equal(paints, 1);
    assert.deepEqual(state.rollSuggestions.map((s) => [s.label, s.active]), [['High ground', false], ['Inspired Strike', true]]);
    assert.equal(state.selectedTier, 'tier2', 'tier 1 becomes tier 2');
    assert.match(state.resultText, /Inspired Strike changed the roll: 10, .*\(it was /);
    assert.equal(said.length, 1);
    tick();
    assert.equal(paints, 1, 'taken in once');
    stop();
  } finally { harness.close(); }
});
