import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';
import { runAbilityScenario } from './support/ability-scenario-runner.mjs';
import { buildAutomationTriggerPredicate } from '../../../vtt/assets/js/ui/automation-trigger-predicate.js';
import { normalizeHeroicResourceAutomation } from '../../../vtt/assets/js/ui/heroic-resource-automation.js';

// Frunk ("Frunkle"): Fury / Reaver 3, Warrior Priest kit. His recipes live in ai-reference/characters/uploads, one
// file for each ability, listed in frunk.manifest.json. The stored ability names are his own; the rules are the
// book's ("It should follow the book's ruling"). Damage is written as the book's number + characteristic, and the
// kit's +1 comes from the kit feature's modifier, so every total here is checked against his stored card.

const uploads = new URL('../../../ai-reference/characters/uploads/', import.meta.url);
const load = (file) => JSON.parse(readFileSync(new URL(file, uploads), 'utf8'));
const manifest = load('frunk.manifest.json');
const byName = (name) => {
  const item = manifest.items.find((entry) => entry.name === name);
  assert.ok(item, `the manifest lists ${name}`);
  return { item, ...load(item.file) };
};

const kit = byName('Kit- warrior Priest');
const wrath = byName('Inescapable Wrath');
const features = [
  { title: kit.featureTitle, automation: kit.automation },
  { title: wrath.featureTitle, automation: wrath.automation },
];
const attributes = { Might: 2, Agility: 2, Reason: -1, Intuition: 2, Presence: -1 };
const hero = () => ({
  name: 'Frunkle', level: 3, resource: { title: 'Fury', value: 6 }, surges: 0,
  stats: { might: 2, agility: 2, reason: -1, intuition: 2, presence: -1 },
  vitals: { speed: 8, stability: 1 },
});
const frunk = { id: 'frunk', name: 'Frunkle' };
const enemy = (n) => ({ id: `enemy-${n}`, name: `Enemy ${n}`, placement: { id: `enemy-${n}`, name: `Enemy ${n}` } });

async function use(name, options = {}) {
  const { fields, automation } = byName(name);
  const harness = await createAbilityAutomationHarness({});
  try {
    return await harness.runAutomation({
      automation,
      action: { id: `frunk-${name}`, name: fields.name, actionLabel: fields.actionLabel, cost: fields.cost || '' },
      hero: hero(),
      heroName: 'Frunkle',
      sourcePlacement: frunk,
      attributes,
      features,
      targetSelections: [enemy(1)],
      ...options,
    });
  } finally { harness.close(); }
}
const chat = (result) => result.calls.postChat.map((entry) => entry.message).join('\n');
const damages = (result) => result.calls.applyDamage.map((entry) => entry.amount);
const conditions = (result) => result.calls.applyCondition.map((entry) => entry.condition);
const order = (result, ...names) => names.map((name) => result.callLog.findIndex((entry) => entry.name === name));
const strikeTiers = async (name, extra = {}) => {
  const totals = [];
  for (const tier of ['tier1', 'tier2', 'tier3']) totals.push(damages(await use(name, { powerRollTiers: [tier], ...extra }))[0]);
  return totals;
};

// ---------------------------------------------------------------- the files

test('the manifest: every file is there, with the fields a new ability needs', () => {
  assert.equal(manifest.profile, 'frunk');
  const names = manifest.items.map((item) => item.name);
  assert.deepEqual(names, [
    'Stick and Move', 'Weakening Brand', 'There Will Be Blood!', 'Frenzied Charge', 'Shadowmeld', 'Perfection!',
    'Fueled by Vengeance', 'Gum Up the Works', 'Reactive Tumble', 'Unearthly Reflexes', 'Free Melee', 'Range Free Strike',
    'Knockback', 'Primordial Cunning: surge', 'Kit- warrior Priest', 'Inescapable Wrath', 'Fury',
  ]);
  for (const item of manifest.items) {
    assert.ok(['action', 'newAction', 'feature', 'resource'].includes(item.kind), `${item.name}: kind`);
    assert.match(item.file, /^frunk-[a-z-]+(\.feature)?\.json$/);
    assert.ok(existsSync(new URL(item.file, uploads)), `${item.file} exists`);
    const file = load(item.file);
    if (item.kind === 'action' || item.kind === 'newAction') {
      assert.equal(file.fields.name, item.name, `${item.file}: the stored name`);
      assert.equal(file.automation.schema, 'ability-automation/v3');
    }
    if (item.kind === 'newAction') {
      assert.ok(['mains', 'maneuvers', 'triggers', 'freeStrikes'].includes(item.list), `${item.name}: list`);
      for (const key of ['name', 'actionLabel', 'range', 'target', 'description']) assert.ok(file.fields[key], `${item.file}: fields.${key}`);
      if (item.list === 'triggers') assert.ok(file.fields.trigger, `${item.file}: fields.trigger`);
    }
    if (item.kind === 'feature') assert.equal(file.featureTitle, item.name);
    if (item.kind === 'resource') assert.equal(file.profile, 'frunk');
  }
  assert.deepEqual(manifest.items.filter((item) => item.kind === 'newAction').map((item) => [item.name, item.list]),
    [['Knockback', 'maneuvers'], ['Primordial Cunning: surge', 'triggers']]);
});

test('every ability and feature automation normalizes with no warning and no unknown field', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const { normalizeAutomation } = harness.window.AbilityAutomationSchema;
    for (const item of manifest.items.filter((entry) => entry.kind !== 'resource')) {
      const { automation } = load(item.file);
      assert.deepEqual([...normalizeAutomation(automation).warnings], [], `${item.file}: warnings`);
      // The harness check adds the fields the schema did not know (kept under _extra).
      assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, [], `${item.file}: issues`);
    }
  } finally { harness.close(); }
});

test('a resource name in a recipe is the bar title, Fury', () => {
  const found = [];
  const walk = (value) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (typeof value.resource === 'string' && value.resource) found.push(value.resource);
    Object.values(value).forEach(walk);
  };
  manifest.items.filter((item) => item.kind === 'action' || item.kind === 'newAction').forEach((item) => {
    const file = load(item.file);
    walk(file.automation);
    if (file.fields.cost) assert.match(file.fields.cost, /^\d+ Fury$/, `${item.file}: cost`);
  });
  assert.deepEqual([...new Set(found)], ['Fury']);
});

// ---------------------------------------------------------------- kit

test('the kit: +1 on Melee and Weapon abilities, from the feature modifier, and only there', async () => {
  const modifier = kit.automation.modifiers[0];
  assert.deepEqual(modifier.match, { keywordsAll: ['Melee', 'Weapon'] }, 'by keywords, as the book has it: no reach');
  assert.equal(modifier.apply.damageBonus, 1);
  // The stored cards: Stick and Move 5/8/10, Free Melee 5/8/10, Range Free Strike 4/6/8.
  assert.deepEqual(await strikeTiers('Stick and Move'), [5, 8, 10]);
  assert.deepEqual(await strikeTiers('Stick and Move', { features: [] }), [4, 7, 9], 'without the kit card: the book number + Might');
  assert.deepEqual(await strikeTiers('Free Melee'), [5, 8, 10]);
  assert.deepEqual(await strikeTiers('Range Free Strike'), [4, 6, 8], 'a ranged strike gets no melee bonus');
  assert.match(chat(await use('Stick and Move', { powerRollTiers: ['tier1'] })), /applied 1 feature modifier \(Kit- warrior Priest\)/);
});

test('Inescapable Wrath: a movement passive that ignores difficult terrain', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const normalized = harness.window.AbilityAutomationSchema.normalizeAutomation(wrath.automation);
    assert.equal(normalized.passives.length, 1);
    assert.equal(normalized.passives[0].kind, 'movement');
    assert.equal(normalized.passives[0].ignoreDifficultTerrain, true);
    assert.equal(normalized.passives[0].speedBonus, undefined, 'the Agility bonus is already in his Speed 8');
  } finally { harness.close(); }
});

// ---------------------------------------------------------------- main actions

test('Stick and Move: tier 3 deals 7 + 2 + 1, slows only through the potency, then shifts 1', async () => {
  const failed = await use('Stick and Move', { powerRollTiers: ['tier3'], checkPotencyResults: [{ passes: true }] });
  assert.deepEqual(damages(failed), [10]);
  assert.equal(failed.calls.checkPotency.length, 1);
  assert.equal(failed.calls.checkPotency[0].attribute, 'Agility');
  assert.equal(failed.calls.checkPotency[0].threshold, 'strong', 'the level by name; the board works out the number');
  assert.deepEqual(conditions(failed), [{ name: 'slowed', duration: 'save-ends' }]);
  assert.equal(failed.calls.applyCondition[0].placementId, 'enemy-1');
  const shifts = failed.calls.forceMove;
  assert.equal(shifts.length, 1);
  assert.deepEqual([shifts[0].verbLabel, shifts[0].distance, shifts[0].upTo, shifts[0].targetId], ['Shift', 1, true, 'frunk']);
  const [damageAt, conditionAt, shiftAt] = order(failed, 'applyDamage', 'applyCondition', 'forceMove');
  assert.ok(damageAt < conditionAt && conditionAt < shiftAt, 'damage, then the potency, then the shift');

  const resisted = await use('Stick and Move', { powerRollTiers: ['tier3'], checkPotencyResults: [{ passes: false }] });
  assert.deepEqual(damages(resisted), [10]);
  assert.deepEqual(conditions(resisted), [], 'a target that resists is not slowed');
  assert.equal(resisted.calls.forceMove.length, 1);

  const tier2 = await use('Stick and Move', { powerRollTiers: ['tier2'] });
  assert.equal(tier2.calls.checkPotency.length, 0, 'the potency is on tier 3 only');
  assert.deepEqual(conditions(tier2), []);
  assert.equal(tier2.calls.forceMove.length, 1, 'the shift is on every tier');
});

test('Weakening Brand: 5/7/10 holy with no second kit bonus, and weakness 2 until the end of the target\'s next turn', async () => {
  assert.deepEqual(await strikeTiers('Weakening Brand'), [5, 7, 10], '3/5/8 + Might: the kit bonus is already in the book numbers');
  const result = await use('Weakening Brand', { powerRollTiers: ['tier2'] });
  assert.equal(result.calls.applyDamage[0].damageType, 'holy');
  assert.deepEqual(result.calls.applyCondition.map((entry) => [entry.placementId, entry.condition]), [
    // end-of-turn on a condition is the bearer's own turn (board-interactions: "the bearer's own turn ends it").
    ['enemy-1', { name: 'damageWeakness', duration: 'end-of-turn', amount: 2 }],
  ]);
  const [damageAt, weaknessAt] = order(result, 'applyDamage', 'applyCondition');
  assert.ok(damageAt < weaknessAt, 'the strike lands before the weakness');
});

test('There Will Be Blood!: 6/8/11, bleeding through the Might potency, with the end-of-turn damage rider', async () => {
  assert.deepEqual(await strikeTiers('There Will Be Blood!'), [6, 8, 11]);
  const levels = [];
  for (const tier of ['tier1', 'tier2', 'tier3']) {
    const result = await use('There Will Be Blood!', { powerRollTiers: [tier], checkPotencyResults: [{ passes: true }] });
    levels.push([result.calls.checkPotency[0].attribute, result.calls.checkPotency[0].threshold]);
    const [bleeding] = conditions(result);
    assert.equal(bleeding.name, 'bleeding');
    assert.equal(bleeding.duration, 'save-ends');
    assert.equal(bleeding.sourceName, 'Frunkle');
    assert.equal(bleeding.sourceAbility, 'There Will Be Blood!');
    assert.equal(bleeding.riders.length, 1);
    const [rider] = bleeding.riders;
    assert.deepEqual([rider.id, rider.when, rider.target], ['there-will-be-blood', 'turnEnd', 'bearer']);
    assert.deepEqual(rider.effects.map((effect) => [effect.kind, effect.amount, effect.damageType]), [['damage', 2, 'untyped']], 'his Might score');
    assert.equal(rider.whose, 'source', 'the book: at the end of each of HIS turns, not the bleeder\'s');
  }
  assert.deepEqual(levels, [['Might', 'weak'], ['Might', 'average'], ['Might', 'strong']]);
  const resisted = await use('There Will Be Blood!', { powerRollTiers: ['tier3'], checkPotencyResults: [{ passes: false }] });
  assert.deepEqual(conditions(resisted), []);
});

test('Frenzied Charge: shifts up to his speed, then one roll against up to three enemies', async () => {
  const result = await use('Frenzied Charge', {
    powerRollTiers: ['tier3'],
    targetSelections: [enemy(1), enemy(2), enemy(3)],
    checkPotencyResults: [{ passes: true }, { passes: false }, { passes: true }],
  });
  const [shift] = result.calls.forceMove;
  assert.deepEqual([shift.verbLabel, shift.distance, shift.upTo, shift.targetId], ['Shift', 8, true, 'frunk'], 'his Speed 8');
  const picks = result.calls.selectTarget;
  assert.equal(picks.length, 3, 'three picks and no fourth');
  assert.deepEqual(picks[0].count, { value: 3, mode: 'upTo' });
  assert.equal(picks[0].predicate, 'enemy');
  assert.equal(picks[0].allowDone, true, 'up to: Done before the first pick too');
  assert.match(picks[0].promptText, /moved adjacent to during this shift/);
  const [shiftAt, pickAt, damageAt] = order(result, 'forceMove', 'selectTarget', 'applyDamage');
  assert.ok(shiftAt < pickAt && pickAt < damageAt, 'the shift comes first');
  assert.equal(result.calls.postChat.filter((entry) => entry.type === 'dice_roll').length, 1, 'one power roll');
  assert.deepEqual(result.calls.applyDamage.map((entry) => [entry.placementId, entry.amount]),
    [['enemy-1', 7], ['enemy-2', 7], ['enemy-3', 7]], '6 + 1 for the kit, with no characteristic');
  assert.deepEqual(result.calls.checkPotency.map((entry) => [entry.attribute, entry.threshold]),
    [['Agility', 'strong'], ['Agility', 'strong'], ['Agility', 'strong']]);
  assert.deepEqual(result.calls.applyCondition.map((entry) => [entry.placementId, entry.condition.name, entry.condition.duration]),
    [['enemy-1', 'dazed', 'save-ends'], ['enemy-3', 'dazed', 'save-ends']]);

  const two = await use('Frenzied Charge', { powerRollTiers: ['tier1'], targetSelections: [enemy(1), enemy(2), { done: true }] });
  assert.deepEqual(two.calls.applyDamage.map((entry) => [entry.placementId, entry.amount]), [['enemy-1', 3], ['enemy-2', 3]]);
  assert.deepEqual(two.calls.checkPotency.map((entry) => entry.threshold), ['weak', 'weak']);
  assert.deepEqual(await strikeTiers('Frenzied Charge'), [3, 5, 7], 'his stored card');
});

// ---------------------------------------------------------------- maneuvers

test('Fueled by Vengeance: 20 temporary Stamina on himself', async () => {
  const heals = [];
  const result = await use('Fueled by Vengeance', {
    contextOverrides: { applyHeal: (payload) => { heals.push(payload); return { name: 'Frunkle', change: payload.amount, current: 48, max: 48, temp: payload.amount }; } },
  });
  assert.deepEqual(heals, [{ placementId: 'frunk', amount: 20, allowTempHp: true, abilityName: 'Fueled by Vengeance' }]);
  assert.match(chat(result), /Frunkle gains 20 temporary stamina/);
  assert.equal(result.calls.selectTarget.length, 0, 'nothing to pick');
  assert.equal(result.calls.spendResource[0].cost, '7 Fury', 'the cost is the card\'s, in Fury');
});

test('Perfection!: 1 surge, and his next ability roll this turn is tier 3', async () => {
  const result = await use('Perfection!');
  assert.deepEqual(result.calls.applySurgeGain.map((entry) => [entry.placementId, entry.amount]), [['frunk', 1]]);
  const [[who, buff]] = result.calls.applyCondition.map((entry) => [entry.placementId, entry.condition]);
  assert.equal(who, 'frunk');
  assert.deepEqual([buff.name, buff.label, buff.duration, buff.rider.tier, buff.rider.consume, buff.rider.appliesTo.rollEvent],
    ['hiddenEffect', 'Perfection!', 'end-of-turn', 3, 'nextMatchingRoll', 'powerRoll'], 'the roll window takes tier 3 for the next roll, once');
  assert.equal(byName('Perfection!').fields.actionLabel, 'Free Maneuver', 'the book: a free maneuver');
});

test('Shadowmeld: hidden, and a lasting bane on strikes against him; the rest is said', async () => {
  const result = await use('Shadowmeld');
  const [hidden, bane] = conditions(result);
  assert.deepEqual(result.calls.applyCondition.map((entry) => entry.placementId), ['frunk', 'frunk']);
  assert.deepEqual(hidden, { name: 'hidden', duration: 'end-of-encounter' });
  assert.equal(bane.name, 'hiddenEffect');
  assert.equal(bane.label, 'Shadowmeld');
  assert.equal(bane.duration, 'end-of-encounter');
  assert.equal(bane.rider.modifier, 'bane');
  assert.equal(bane.rider.side, 'against');
  assert.deepEqual(bane.rider.appliesTo, { keywordsAll: ['Strike'] });
  assert.equal(bane.rider.consume, 'manual', 'it stays for every strike while he is in the form');
  assert.match(chat(result), /can't move or be force moved/);
  assert.equal(result.calls.selectTarget.length, 0);
});

test('Knockback: his own, a slide; + Agility at 2 Fury, and the edge at 6', async () => {
  const at = async (level) => {
    const result = await use('Knockback', { powerRollTiers: ['tier2'], contextOverrides: { getResourceLevel: () => level } });
    const roll = result.calls.postChat.find((entry) => entry.type === 'dice_roll');
    const [move] = result.calls.forceMove;
    return [move.verb, move.distance, move.targetId, roll.payload.expression];
  };
  assert.deepEqual(await at(0), ['slide', 2, 'enemy-1', '2d10 + 2'], 'the book: Might, 1/2/3');
  assert.deepEqual(await at(2), ['slide', 4, 'enemy-1', '2d10 + 2'], '+ Agility 2');
  assert.deepEqual(await at(5), ['slide', 4, 'enemy-1', '2d10 + 2']);
  assert.deepEqual(await at(6), ['slide', 4, 'enemy-1', '2d10 + 2 + 2'], 'the edge, as +2');
  const tiers = [];
  for (const tier of ['tier1', 'tier2', 'tier3']) {
    tiers.push((await use('Knockback', { powerRollTiers: [tier], contextOverrides: { getResourceLevel: () => 0 } })).calls.forceMove[0].distance);
  }
  assert.deepEqual(tiers, [1, 2, 3]);
  assert.equal((await use('Knockback', { powerRollTiers: ['tier1'] })).calls.applyDamage.length, 0, 'no damage for the kit to add to');
});

// ---------------------------------------------------------------- triggered actions

const board = {
  caster: 'frunk',
  tokens: [
    { id: 'frunk', name: 'Frunkle', team: 'heroes', column: 5, row: 5 },
    { id: 'ally-1', name: 'Sharon', team: 'heroes', column: 6, row: 5 },
    { id: 'enemy-1', name: 'Goblin', team: 'monsters', column: 4, row: 5 },
  ],
};
const react = (name, event, extra = {}) => runAbilityScenario({ ability: byName(name), scenario: { ...board, attributes, hero: hero(), heroName: 'Frunkle', event, ...extra } });

test('Unearthly Reflexes: halves the damage that set it off, offers the Fury spend, then the shift', async () => {
  const result = await react('Unearthly Reflexes', { type: 'damage', payload: { placementId: 'frunk', targetId: 'frunk', sourceId: 'enemy-1', amount: 9, damagePools: { placementId: 'frunk', regular: 9, temporary: 0 } } });
  assert.deepEqual(result.registeredTriggers.map((entry) => entry.match), [{ event: 'damage', filter: { whose: 'self', minAmount: 1 } }]);
  assert.equal(result.ready.length, 1);
  const calls = result.resolved.calls;
  // Half of 9, rounded down (Always Round Down): he takes 4, so 5 comes back.
  assert.deepEqual(calls.applyHeal.map((entry) => [entry.placementId, entry.amount, entry.allowTempHp]), [['frunk', 5, false]]);
  assert.deepEqual(calls.spendHeroicResource.map((entry) => [entry.resource, entry.amount]), [['Fury', 1]]);
  assert.match(calls.spendHeroicResource[0].prompt, /potency .* reduced by 1 for you/);
  const [shift] = calls.forceMove;
  assert.deepEqual([shift.verbLabel, shift.distance, shift.upTo, shift.targetId], ['Shift', 2, true, 'frunk'], 'up to his Agility: he may stay');
  const messages = calls.postChat.map((entry) => entry.message).join('\n');
  assert.deepEqual(JSON.parse(JSON.stringify(calls.applyHeal[0].damageRefund)), { pools: { placementId: 'frunk', regular: 9, temporary: 0 }, take: 4 });
  assert.match(messages, /takes 4 of 9 \(refunded 5 Stamina/);
  assert.match(messages, /potency of the effects that came with this damage is 1 lower for you/);

  const trigger = byName('Unearthly Reflexes').automation.cards[0];
  assert.equal(trigger.resolve, 'popup');
  assert.equal(trigger.usesTriggeredAction, true, 'it is his triggered action for the round');

  const other = await react('Unearthly Reflexes', { type: 'damage', payload: { placementId: 'ally-1', targetId: 'ally-1', sourceId: 'enemy-1', amount: 9 } });
  assert.equal(other.ready.length, 0, 'damage to somebody else does not set it off');
});

test('Unearthly Reflexes: the spend refused, he still halves and shifts, with nothing said about potency', async () => {
  const result = await use('Unearthly Reflexes', {
    actionType: 'triggered',
    triggerPayload: { eventType: 'damage', payload: { placementId: 'frunk', targetId: 'frunk', sourceId: 'enemy-1', amount: 8 } },
    spendHeroicResourceResults: [{ canceled: true }],
  });
  assert.deepEqual(result.calls.applyHeal.map((entry) => entry.amount), [4]);
  assert.equal(result.calls.forceMove.length, 1);
  assert.doesNotMatch(chat(result), /1 lower for you/);
});

test('Reactive Tumble: force moved, he shifts 1', async () => {
  const result = await react('Reactive Tumble', { type: 'forcedMovement', payload: { placementId: 'frunk', targetId: 'frunk', sourceId: 'enemy-1', distance: 2, movedDistance: 2, verb: 'push' } });
  assert.deepEqual(result.registeredTriggers.map((entry) => entry.match), [{ event: 'forcedMovement', filter: { whose: 'self', minDistance: 1 } }]);
  assert.equal(result.ready.length, 1);
  const [shift] = result.resolved.calls.forceMove;
  assert.deepEqual([shift.verbLabel, shift.distance, shift.upTo, shift.targetId], ['Shift', 1, true, 'frunk']);
  assert.equal(byName('Reactive Tumble').fields.actionLabel, 'Free Triggered Action', 'free: it does not use his triggered action');

  const other = await react('Reactive Tumble', { type: 'forcedMovement', payload: { placementId: 'enemy-1', targetId: 'enemy-1', sourceId: 'frunk', distance: 2, verb: 'slide' } });
  assert.equal(other.ready.length, 0, 'his own slide of an enemy is not him being moved');
  const resisted = await react('Reactive Tumble', { type: 'forcedMovement', payload: { placementId: 'frunk', targetId: 'frunk', sourceId: 'enemy-1', distance: 0, movedDistance: 0, verb: 'push', resisted: true } });
  assert.equal(resisted.ready.length, 0, 'a push his Stability took all of moved him nowhere');
});

test('Primordial Cunning: the first slide on a turn with 4 or more Fury gives 1 surge', async () => {
  const { automation, fields } = byName('Primordial Cunning: surge');
  const harness = await createAbilityAutomationHarness({});
  let match;
  try { match = harness.window.AbilityAutomationSchema.normalizeAutomation(automation).cards[0].match; } finally { harness.close(); }
  assert.deepEqual(JSON.parse(JSON.stringify(match)), { event: 'forcedMovementDealt', filter: { whose: 'self', resourceMin: 4, minDistance: 1, verb: 'slide' } });
  const ready = (fury, payload) => buildAutomationTriggerPredicate(
    { casterId: 'frunk', casterTeam: 'heroes', match, targetIds: [], freeTriggered: true },
    { getTeamForPlacementId: (id) => (id.startsWith('enemy') ? 'monsters' : 'heroes'), getResourceLevel: () => fury },
  )(payload);
  const slid = { sourceId: 'frunk', actorId: 'frunk', placementId: 'enemy-1', targetId: 'enemy-1', distance: 2, movedDistance: 2, verb: 'slide' };
  assert.equal(ready(4, slid), true);
  assert.equal(ready(3, slid), false, 'below 4 Fury');
  assert.equal(ready(6, { ...slid, verb: 'push' }), false, 'a push is not a slide');
  assert.equal(ready(6, { ...slid, sourceId: 'ally-1', actorId: 'ally-1' }), false, 'somebody else\'s slide');
  assert.equal(ready(6, { ...slid, distance: 0, movedDistance: 0, resisted: true }), false, 'a slide Stability took all of');

  const flags = [];
  const result = await use('Primordial Cunning: surge', {
    actionType: 'triggered',
    triggerPayload: { eventType: 'forcedMovementDealt', payload: slid },
    contextOverrides: { setScopedFlag: (payload) => { flags.push(payload); return { set: true }; } },
  });
  assert.deepEqual(result.calls.applySurgeGain.map((entry) => [entry.placementId, entry.amount]), [['frunk', 1]]);
  assert.deepEqual(flags.map((flag) => [flag.scope, flag.key, flag.sourceId]), [['turn', 'primordial-cunning-surge', 'frunk']], 'once a turn');
  assert.equal(fields.actionLabel, 'Free Triggered Action');

  // Used already this turn: nothing more.
  const again = await use('Primordial Cunning: surge', {
    actionType: 'triggered',
    triggerPayload: { eventType: 'forcedMovementDealt', payload: slid },
    checkScopedFlagResults: [{ set: true }],
  });
  assert.equal(again.calls.applySurgeGain.length, 0);
});

test('Gum Up the Works: a move of up to 3, and the jam is said', async () => {
  const result = await use('Gum Up the Works', { actionType: 'triggered' });
  const [move] = result.calls.forceMove;
  assert.deepEqual([move.verbLabel, move.walkKind, move.distance, move.upTo, move.targetId], ['Move', 'walk', 3, true, 'frunk'], 'a move, not a shift');
  assert.match(chat(result), /When: A mundane trap activates within 3 squares of you\./);
  assert.match(chat(result), /you can jam it, preventing it from activating/);
  assert.equal(result.calls.registerTrigger.length, 0, 'the board has no event for a trap going off: it is used by hand');
});

// ---------------------------------------------------------------- heroic resource

test('the Fury rules at level 3, as the sheet builder writes them', () => {
  const { profile, automation } = byName('Fury');
  assert.equal(profile, 'frunk');
  assert.equal(automation.schema, 'heroic-resource/v1');
  const round = { scope: 'round', key: 'fury-first-damage', target: 'self', markOn: 'offered' };
  const encounter = { scope: 'encounter', key: 'fury-first-winded-or-dying', target: 'self', markOn: 'offered' };
  // build-sheet.mjs resourceAutomation(), classId "fury", level 3.
  // Each rule also says in words what it is for (the popup read "fury-turn?" without one).
  assert.ok(automation.rules.every((rule) => /\{resource\}/.test(rule.prompt)));
  assert.deepEqual(automation.rules.map(({ prompt, ...rule }) => rule), [
    { id: 'fury-combat-start', event: 'combatStart', filter: {}, effect: { kind: 'set', amount: { from: 'victories' } }, limit: null, autoApply: true, enabled: true },
    { id: 'fury-turn', event: 'turnStart', filter: { whose: 'self' }, effect: { kind: 'gain', amount: { dice: '1d3', bonus: 0 } }, limit: null, autoApply: false, enabled: true },
    { id: 'fury-first-damage', event: 'damage', filter: { whose: 'self', minAmount: 1 }, effect: { kind: 'gain', amount: { amount: 1 } }, limit: round, autoApply: false, enabled: true },
    { id: 'fury-winded', event: 'winded', filter: { whose: 'self' }, effect: { kind: 'gain', amount: { dice: '1d3' } }, limit: encounter, autoApply: false, enabled: true },
    { id: 'fury-dying', event: 'dying', filter: { whose: 'self' }, effect: { kind: 'gain', amount: { dice: '1d3' } }, limit: encounter, autoApply: false, enabled: true },
    { id: 'fury-combat-end', event: 'combatEnd', filter: {}, effect: { kind: 'set', amount: { amount: 0 } }, limit: null, autoApply: true, enabled: true },
  ]);
  const normalized = normalizeHeroicResourceAutomation(automation);
  assert.deepEqual(normalized.warnings, []);
  assert.deepEqual(normalized.rules.map((rule) => [rule.id, rule.event, rule.effect.kind, rule.autoApply]), [
    ['fury-combat-start', 'combatStart', 'set', true],
    ['fury-turn', 'turnStart', 'gain', false],
    ['fury-first-damage', 'damage', 'gain', false],
    ['fury-winded', 'winded', 'gain', false],
    ['fury-dying', 'dying', 'gain', false],
    ['fury-combat-end', 'combatEnd', 'set', true],
  ]);
  const rules = Object.fromEntries(normalized.rules.map((rule) => [rule.id, rule]));
  assert.deepEqual(rules['fury-turn'].limit, { scope: 'round', key: 'fury-turn', target: 'self', markOn: 'offered' }, 'a turn start is offered once a round');
  assert.equal(rules['fury-winded'].limit.key, rules['fury-dying'].limit.key, 'winded or dying: one gain an encounter between them');
});
