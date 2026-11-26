import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';
import * as words from '../../../vtt/assets/js/state/normalize/automation-words.js';
import { normalizeStoredConditionRiders, getPendingConditionRiders } from '../../../vtt/assets/js/state/normalize/condition-riders.js';
import { normalizeTriggerLifetime } from '../../../vtt/assets/js/ui/automation-trigger-lifetime.js';
import { normalizeHeroicResourceAutomation } from '../../../vtt/assets/js/ui/heroic-resource-automation.js';

// One vocabulary (November 26, 2026). The same idea had several spellings across the format: an area said
// "startOfTurn" where a trigger said "turnStart", "onEnter" where an aura said "enter", "endOfEncounter" where a
// lifetime said "combatEnd". Each idea has one name; every older spelling is still read wherever that idea is written.

async function withHarness(run) {
  const harness = await createAbilityAutomationHarness({});
  try { return await run(harness, harness.window.AbilityAutomationPrimitives); } finally { harness.close(); }
}
const normalize = (harness, automation) => harness.window.AbilityAutomationSchema.normalizeAutomation({ schema: 'ability-automation/v3', ...automation });

test('the format\'s files and the board\'s modules hold the same lists', async () => {
  await withHarness((harness, P) => {
    for (const name of ['ONGOING_EFFECT_KINDS', 'MOMENTS', 'AREA_HOOKS', 'LIMIT_SCOPES']) {
      assert.deepEqual([...P[name]], [...words[name]], name);
    }
    for (const name of ['MOMENT_ALIASES', 'AREA_HOOK_ALIASES', 'LIMIT_SCOPE_ALIASES']) {
      assert.deepEqual({ ...P[name] }, { ...words[name] }, name);
    }
    for (const word of ['startOfTurn', 'turn-start', 'End of Turn', 'endOfEncounter', 'encounter', 'roundEnd', 'nonsense', '']) {
      assert.equal(P.normalizeMoment(word), words.normalizeMoment(word), word);
    }
    assert.equal(P.normalizeMoment('startOfTurn'), 'turnStart');
    assert.equal(P.normalizeMoment('endOfEncounter'), 'combatEnd');
    assert.equal(P.normalizeAreaHook('onEnter'), 'enter');
    assert.equal(P.normalizeLimitScope('combat'), 'encounter');
  });
});

test('a moment is read by any of its spellings, wherever it is written', async () => {
  await withHarness((harness) => {
    const zone = (extra) => normalize(harness, { cards: [
      { type: 'target', name: 'area', mode: 'area', predicate: 'enemy', distance: { form: 'cube', value: 3, within: 10 } },
      { type: 'persistent', target: 'area', effects: [{ kind: 'damage', amount: 2 }], ...extra },
    ] });
    // An area written with an aura's and a trigger's words.
    const written = zone({ tickAt: 'turnEnd', expiresAt: 'turnStart', triggers: ['enter', 'occupantTurnStart', 'onOccupantTurnEnd'] });
    const card = written.cards[1];
    assert.deepEqual([card.tickAt, card.expiresAt, card.triggers], ['endOfTurn', 'startOfTurn', ['onEnter', 'onOccupantTurnStart', 'onOccupantTurnEnd']]);
    assert.deepEqual(written.warnings, []);
    // And the other way: an area's words on a trigger, a lifetime and a condition rider.
    const trigger = normalize(harness, { cards: [{ type: 'trigger', match: { event: 'startOfTurn', filter: { whose: 'self' } },
      expires: { event: 'endOfEncounter' }, effects: [{ kind: 'note', text: 'x' }] }] });
    assert.equal(trigger.cards[0].match.event, 'turnStart');
    assert.equal(trigger.cards[0].expires.event, 'combatEnd');
    const rider = normalize(harness, { cards: [{ type: 'effect', effects: [{ kind: 'condition', name: 'bleeding', duration: 'saveEnds',
      riders: [{ id: 'bleed', when: 'endOfTurn', target: 'bearer', effects: [{ kind: 'damage', amount: 2 }] }] }] }] });
    assert.equal(rider.cards[0].effects[0].riders[0].when, 'turnEnd');
    assert.deepEqual(rider.warnings, []);
    const lasting = zone({ triggers: ['onEnter'], expires: 'end of combat' });
    assert.equal(lasting.cards[1].expires.event, 'combatEnd');
  });
  // The board's own readers take the same spellings.
  assert.equal(normalizeTriggerLifetime({ event: 'endOfRound' }).event, 'roundEnd');
  assert.equal(normalizeStoredConditionRiders([{ id: 'r', when: 'startOfTurn', target: 'bearer', effects: [{ kind: 'damage', amount: 1 }] }])[0].when, 'turnStart');
  const rules = normalizeHeroicResourceAutomation({ schema: 'heroic-resource/v1', rules: [
    { id: 'a', event: 'startOfTurn', filter: { whose: 'self' }, effect: { kind: 'gain', amount: 1 } },
    { id: 'b', event: 'damage', filter: { whose: 'self' }, limit: { scope: 'combat', key: 'b' }, effect: { kind: 'gain', amount: 1 } },
  ] });
  assert.equal(rules.rules[0].event, 'turnStart');
  assert.equal(rules.rules[1].limit.scope, 'encounter');
});

test('"once a ..." scopes are one set of words', async () => {
  await withHarness((harness) => {
    const limited = normalize(harness, { usageLimit: { scope: 'fight', key: 'k' }, cards: [
      { type: 'effect', effects: [{ kind: 'setScopedFlag', scope: 'combat', key: 'a' }, { kind: 'ifScopedFlag', scope: 'per round', key: 'a', then: [{ kind: 'note', text: 'x' }] }] }] });
    assert.equal(limited.usageLimit.scope, 'encounter');
    assert.equal(limited.cards[0].effects[0].scope, 'encounter');
    assert.equal(limited.cards[0].effects[1].scope, 'round');
  });
});

test('the effects that run by themselves are one list: riders, areas, auras, self-resolving triggers', async () => {
  await withHarness((harness, P) => {
    // A rider can now do what an aura's effect can (it runs through the same board code).
    const rider = normalize(harness, { cards: [{ type: 'effect', effects: [{ kind: 'condition', name: 'grabbed', duration: 'endOfEncounter',
      riders: [{ id: 'crush', when: 'turnStart', target: 'bearer', effects: [{ kind: 'counter', name: 'crush', amount: 1 }, { kind: 'teleport', distance: 2 }] }] }] }] });
    assert.deepEqual(rider.cards[0].effects[0].riders[0].effects.map((effect) => effect.kind), ['counter']);
    assert.ok(rider.warnings.some((warning) => /"teleport" is not supported in a condition rider/.test(warning)));
    // An aura says so when an effect will not run (it used to be skipped in silence).
    const aura = normalize(harness, { cards: [{ type: 'effect', effects: [{ kind: 'aura', radius: 2, triggers: [{ event: 'turnEnd', whose: 'self' }],
      effects: [{ kind: 'damage', amount: 2 }, { kind: 'teleport', distance: 2 }] }] }] });
    assert.ok(aura.warnings.some((warning) => /an aura cannot run "teleport" by itself/.test(warning)));
    assert.ok(P.ONGOING_EFFECT_KINDS.every((kind) => P.EFFECT_KINDS.includes(kind)));
  });
  assert.deepEqual(normalizeStoredConditionRiders([{ id: 'r', when: 'turnEnd', target: 'bearer', effects: [{ kind: 'counter', name: 'x' }, { kind: 'teleport' }] }])[0].effects.map((effect) => effect.kind), ['counter']);
});

test('winded, dying and Malice spent can be watched by a trigger card (the board has always sent them)', async () => {
  await withHarness((harness) => {
    for (const event of ['winded', 'dying', 'maliceSpent']) {
      const made = normalize(harness, { cards: [{ type: 'trigger', match: { event, filter: { whose: 'ally' } }, effects: [{ kind: 'note', text: 'x' }] }] });
      assert.equal(made.cards[0].match.event, event);
      assert.deepEqual(made.warnings, []);
    }
  });
});

// ---- a bonus inside a roll that depends on the target ----
const strike = (roll) => ({ schema: 'ability-automation/v3', keywords: ['Melee', 'Strike', 'Weapon'], cards: [
  { type: 'target', name: 'foe', predicate: 'enemy', count: { value: 1, mode: 'exact' }, distance: { form: 'melee', value: 1 } },
  { type: 'powerRoll', id: 'roll', attribute: 'Might', target: 'foe', ...roll,
    tiers: { tier1: { effects: [{ kind: 'damage', amount: 3 }] }, tier2: { effects: [{ kind: 'damage', amount: 5 }] }, tier3: { effects: [{ kind: 'damage', amount: 8 }] } } },
] });

test('a power roll keeps its own edge and bane, and its bonuses', async () => {
  await withHarness((harness) => {
    const made = normalize(harness, strike({ edge: 1, bane: 5, bonuses: [
      { label: 'Kick them when they are down', when: { condition: 'prone' }, modifier: 'double edge', damage: 2 },
      { label: 'Nothing given' },
    ] }));
    const roll = made.cards[1];
    assert.equal(roll.edge, 1);
    assert.equal(roll.bane, 2, 'never more than a double bane');
    assert.equal(roll._extra, undefined, 'they used to be put aside as unknown and never read');
    assert.deepEqual(roll.bonuses, [{ label: 'Kick them when they are down', modifier: 'doubleEdge', damage: 2, when: { who: 'target', condition: ['prone'] } }]);
    assert.ok(made.warnings.some((warning) => /bonuses\[1\]: give "modifier"/.test(warning)));
  });
});

test('+2 damage against a prone target is part of the one hit, and only against a prone target', async () => {
  const hit = async (conditions) => withHarness(async (harness) => {
    const result = await harness.runAutomation({
      automation: strike({ bonuses: [{ label: 'Prone target', when: { condition: 'prone' }, damage: 2 }] }),
      action: { id: 'stomp', name: 'Stomp' }, hero: { name: 'Frunkle', resource: { value: 0 } }, heroName: 'Frunkle',
      sourcePlacement: { id: 'frunk', name: 'Frunkle' },
      targetSelections: [{ id: 'guard', name: 'Guard', placement: { id: 'guard', name: 'Guard', conditions } }],
      powerRollTiers: ['tier1'],
      contextOverrides: { getPlacementById: (id) => (id === 'guard' ? { id: 'guard', name: 'Guard', conditions } : null) },
    });
    return result.calls.applyDamage.map((call) => call.amount);
  });
  assert.deepEqual(await hit([{ name: 'prone' }]), [5], 'one damage instance: 3 + 2');
  assert.deepEqual(await hit([]), [3]);
});

test('"the next ability roll automatically obtains a tier 3 outcome" can be written', async () => {
  await withHarness((harness) => {
    const made = normalize(harness, { cards: [{ type: 'effect', target: 'self', effects: [
      { kind: 'buff', label: 'Perfection!', tier: 3, appliesTo: 'abilityRolls', duration: 'endOfTurn' }] }] });
    assert.equal(made.cards[0].effects[0].tier, 3);
    assert.equal(made.cards[0].effects[0].consume, 'nextRoll');
    assert.deepEqual(made.warnings, []);
    const card = normalize(harness, strike({ bonuses: [{ label: 'Sure thing', tier: 7 }, { label: 'Sure thing', tier: 2 }] }));
    assert.deepEqual(card.cards[1].bonuses, [{ label: 'Sure thing', tier: 2 }]);
  });
  // In the roll window the outcome is at least that tier, whatever the dice say.
  const damage = async (bonuses) => withHarness(async (harness) => {
    const result = await harness.runAutomation({
      automation: strike({ bonuses }), action: { id: 'stomp', name: 'Stomp' }, hero: { name: 'Frunkle', resource: { value: 0 } }, heroName: 'Frunkle',
      sourcePlacement: { id: 'frunk', name: 'Frunkle' }, attributes: { might: -5 },
      targetSelections: [{ id: 'guard', name: 'Guard', placement: { id: 'guard', name: 'Guard' } }],
    });
    return result.calls.applyDamage.map((call) => call.amount);
  });
  const plain = await damage([]);
  const sure = await damage([{ label: 'Perfection!', tier: 3 }]);
  assert.deepEqual(sure, [8], 'tier 3');
  assert.notDeepEqual(plain, sure, 'the dice alone gave less');
});

test('a condition’s rider can run on the turns of whoever applied it ("at the end of each of your turns")', async () => {
  await withHarness((harness) => {
    const made = normalize(harness, { cards: [{ type: 'effect', effects: [{ kind: 'condition', name: 'bleeding', duration: 'saveEnds',
      riders: [{ id: 'blood', when: 'turnEnd', whose: 'source', effects: [{ kind: 'damage', amount: 2 }] },
        { id: 'own', when: 'turnEnd', whose: 'bearer', effects: [{ kind: 'damage', amount: 1 }] }] }] }] });
    const riders = made.cards[0].effects[0].riders;
    assert.equal(riders[0].whose, 'source');
    assert.equal(riders[1].whose, undefined, 'the bearer’s own turns are the default and are not written');
    assert.deepEqual(made.warnings, []);
  });
  const condition = { name: 'bleeding', instanceId: 'c1', sourceId: 'frunk', riders: [
    { id: 'blood', when: 'turnEnd', whose: 'source', target: 'bearer', effects: [{ kind: 'damage', amount: 2 }] },
    { id: 'own', when: 'turnEnd', target: 'bearer', effects: [{ kind: 'damage', amount: 1 }] }] };
  const due = (turnOf) => getPendingConditionRiders(condition, 'turnEnd', 'key', { bearerId: 'guard', turnOf }).map((rider) => rider.id);
  assert.deepEqual(due('guard'), ['own'], 'the bleeding creature’s turn ends: its own rider');
  assert.deepEqual(due('frunk'), ['blood'], 'Frunk’s turn ends: the one that waits for his');
  assert.deepEqual(due('sharon'), [], 'anybody else’s: neither');
  assert.deepEqual(getPendingConditionRiders(condition, 'turnEnd', 'key').map((rider) => rider.id), ['own'], 'asked the old way: the bearer’s, as before');
});

test('a trigger keeps the filters the guide promises: teleports as moves, damage with a surge in it', async () => {
  await withHarness((harness) => {
    const made = normalize(harness, { cards: [
      { type: 'trigger', match: { event: 'move', filter: { whose: 'enemy', teleport: true } }, effects: [{ kind: 'note', text: 'x' }] },
      { type: 'trigger', match: { event: 'damageDealt', filter: { whose: 'self', includesSurge: true } }, effects: [{ kind: 'note', text: 'x' }] }] });
    assert.equal(made.cards[0].match.filter.teleport, true);
    assert.equal(made.cards[1].match.filter.includesSurge, true);
    assert.deepEqual(made.warnings, []);
  });
});
