import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';
import { runAbilityScenario } from './support/ability-scenario-runner.mjs';

// The recipes for Zepha, Sharon, Cal, Indigo and Pippa (ai-reference/characters/uploads/<profile>.manifest.json).
// Every recipe must normalize clean; the main behaviour of the larger ones is run through the runner.

const uploads = new URL('../../../ai-reference/characters/uploads/', import.meta.url);
const PROFILES = ['zepha', 'sharon', 'cal', 'indigo', 'player6'];
const readJson = async (file) => JSON.parse(await readFile(new URL(file, uploads), 'utf8'));

const recipes = new Map();
for (const profile of PROFILES) {
  const manifest = await readJson(`${profile}.manifest.json`);
  assert.equal(manifest.profile, profile);
  for (const item of manifest.items) recipes.set(`${profile}/${item.name}`, { ...item, profile, recipe: await readJson(item.file) });
}
const get = (key) => {
  const found = recipes.get(key);
  assert.ok(found, `${key} is in a manifest`);
  return found.recipe;
};

// The one warning the schema still gives a correct recipe: a zone that is only difficult terrain has no upkeep and no
// per-creature trigger, and schema.js (normalizePersistentBlock) warns of every such zone, terrain or not. The zone
// is registered and makes the ground difficult (tested below). Nothing else may warn.
const TERRAIN_ONLY_ZONE = /^cards\[2\]: persistent has cost 0 with no triggers/;
const KNOWN_ENGINE_WARNINGS = { 'zepha/Unquiet Ground': [TERRAIN_ONLY_ZONE] };

const caster = { id: 'caster', name: 'Hero', team: 'ally', column: 1, row: 1 };
const first = { id: 'first', name: 'First enemy', team: 'enemy', column: 2, row: 1 };
const second = { id: 'second', name: 'Second enemy', team: 'enemy', column: 7, row: 1 };
const friend = { id: 'friend', name: 'Friend', team: 'ally', column: 3, row: 1 };
const actors = [caster, first, second, friend];
const area = (targets, size = 3) => ({ targets, template: { column: 4, row: 1, width: size, height: size } });

async function run(t, key, options = {}) {
  const { fields, automation } = get(key);
  const harness = await createAbilityAutomationHarness({ targets: actors });
  t.after(() => harness.close());
  const { action: actionExtra, ...rest } = options;
  return harness.runAutomation({
    automation,
    action: { id: key, name: fields.name, actionLabel: fields.actionLabel, cost: fields.cost || '', target: fields.target || '', ...actionExtra },
    sourcePlacement: caster,
    heroName: 'Hero',
    hero: { name: 'Hero', stats: { reason: 3 }, resource: { value: 5 } },
    attributes: { Might: 3, Agility: 3, Reason: 3, Presence: 3 },
    targetSelections: [first, second],
    ...rest,
  });
}
const events = (result, type) => result.calls.fireTriggerEvent.filter((e) => e.eventType === type).map((e) => e.payload);
const hits = (result) => result.calls.applyDamage.map((d) => [d.placementId, d.amount, d.damageType || '']);
const chat = (result) => result.calls.postChat.map((c) => c.message).join('\n');
const acolyteOfFire = [{ title: 'Fire: Acolyte of Fire', automation: { schema: 'ability-automation/v3', cards: [], modifiers: [
  { label: 'Acolyte of Fire', match: { keywordsAll: ['Fire', 'Magic'] }, apply: { damageBonus: 1 } }] } }];

test('every manifest item is a wrapper for the stored ability and normalizes with zero warnings', async (t) => {
  const harness = await createAbilityAutomationHarness();
  t.after(() => harness.close());
  assert.equal(recipes.size, 22);
  for (const [key, { name, file, kind, profile, recipe }] of recipes) {
    assert.equal(kind, 'action', key);
    assert.ok(file.startsWith(`${profile}-`) && file.endsWith('.json'), key);
    assert.equal(recipe.fields.name.trim(), name, `${key}: the manifest names the ability`);
    assert.equal(recipe.automation.schema, 'ability-automation/v3', key);
    const { issues } = harness.validateAutomation(recipe.automation, { strict: false });
    const known = KNOWN_ENGINE_WARNINGS[key] || [];
    assert.deepEqual(issues.filter((issue) => !known.some((pattern) => pattern.test(issue))), [], `${key} normalizes with no warning and no unknown field`);
  }
  // Stored with a trailing space on Zepha's sheet; the manifest name is trimmed.
  assert.equal(get('zepha/Heal').fields.name, 'Heal ');
  // A heroic resource is named as on the hero's bar.
  for (const [key, bar] of [['zepha/The Flesh, a Crucible', 'Essence'], ['sharon/Shadowstrike', 'Insight'], ['cal/Judgment - Wrath: Stop Shift', 'Wrath'], ['indigo/Smolder', 'Clarity']]) {
    assert.match(get(key).fields.cost, new RegExp(`^\\d+ ${bar}$`), key);
  }
});

// ---------------------------------------------------------------------------------------------------------- Zepha

test('The Flesh, a Crucible: book damage, a Persistent 1 upkeep on the target, and the free re-roll', async (t) => {
  const harness = await createAbilityAutomationHarness();
  t.after(() => harness.close());
  const plan = harness.validateAutomation(get('zepha/The Flesh, a Crucible').automation).normalized.maintenance;
  assert.equal(plan.cost, 1);
  assert.equal(plan.mode, 'targets');
  assert.equal(plan.action, 'free');
  assert.deepEqual([plan.breakOnTurnDamage.source, plan.breakOnTurnDamage.name, plan.breakOnTurnDamage.multiply], ['attribute', 'Reason', 5]);

  const cast = await run(t, 'zepha/The Flesh, a Crucible', { targetSelections: [first], powerRollTiers: ['tier2'] });
  assert.deepEqual(hits(cast), [['first', 11, 'fire']], '8 + Reason 3');
  assert.equal(cast.calls.spendResource[0].cost, '3 Essence');
  const [kept] = events(cast, 'maintenanceCastResolved');
  assert.deepEqual([kept.persistent, kept.maintenance.mode, kept.damageThreshold, kept.targetIds], [1, 'targets', 15, ['first']]);

  // Her +1 is her feature's, not the recipe's.
  const withFeature = await run(t, 'zepha/The Flesh, a Crucible', { targetSelections: [first], powerRollTiers: ['tier1'], features: acolyteOfFire });
  assert.deepEqual(hits(withFeature), [['first', 9, 'fire']], '5 + Reason 3 + 1');

  // The start of her turn, the cast kept: the board hands the marked target to the pick, and the roll is made again.
  const again = await run(t, 'zepha/The Flesh, a Crucible', { action: { _maintainRerun: true }, powerRollTiers: ['tier3'], targetSelections: [second],
    contextOverrides: { presetTargetIds: ['second'], maintenanceCastId: 'kept-cast' } });
  assert.deepEqual(again.calls.selectTarget[0].autoPickTargetIds, ['second'], 'the marked target is picked for her');
  assert.deepEqual(hits(again), [['second', 14, 'fire']], '11 + Reason 3');
  assert.equal(events(again, 'powerRoll').length, 1);
  assert.equal(events(again, 'maintenanceCastResolved').length, 0, 'a re-roll is not a new cast to maintain');
});

test('Conflagration: one roll for the area, a Persistent 2 upkeep that uses a maneuver to repeat', async (t) => {
  const cast = await run(t, 'zepha/Conflagration', { areaSelections: [area([first, second])], rollRowClick: { row: 1, kind: 'edge' }, features: acolyteOfFire });
  assert.equal(events(cast, 'powerRoll').length, 1);
  assert.deepEqual(events(cast, 'powerRoll')[0].targetResults.map((row) => row.id), ['first', 'second']);
  assert.deepEqual(hits(cast), [['first', 7, 'fire'], ['second', 7, 'fire']], '6 + 1 for Acolyte of Fire, no characteristic');
  const [kept] = events(cast, 'maintenanceCastResolved');
  assert.deepEqual([kept.persistent, kept.maintenance.mode, kept.maintenance.action, kept.damageThreshold], [2, 'repeat', 'maneuver', 15]);
  assert.equal(cast.calls.selectAreaTarget[0].predicate, 'enemy');
});

test('O Flower Aid, O Earth Defend: a maintained zone of difficult terrain that hurts enemies, and the start-of-turn Recoveries', async (t) => {
  let zone = null;
  const cast = await run(t, 'zepha/O Flower Aid, O Earth Defend', { areaSelections: [area([first, second])],
    contextOverrides: { registerPersistentZone: (record) => { zone = JSON.parse(JSON.stringify(record)); return { registered: true, zoneId: 'flower' }; } } });
  assert.ok(zone, 'the zone is registered');
  assert.equal(zone.terrainCost, 2, 'difficult terrain');
  assert.equal(zone.area.predicate, 'enemy', 'its damage is for enemies');
  assert.deepEqual(zone.triggers, ['onEnter', 'onOccupantTurnStart']);
  assert.deepEqual(zone.effects.map((effect) => [effect.kind, effect.amount, effect.attribute]), [['damage', 0, 'Reason']], 'damage equal to her Reason score');
  assert.equal(zone.attributeBonuses.Reason, 3, 'read when the area is made');
  assert.deepEqual([zone.upkeep.cost, zone.tickAt, zone.expiresAt], [0, 'never', 'startOfTurn'], 'it ends at the start of her turn unless she keeps it');
  assert.equal(cast.calls.applyDamage.length, 0, 'nobody is hurt by the cast itself');
  const [kept] = events(cast, 'maintenanceCastResolved');
  assert.deepEqual([kept.persistent, kept.maintenance.action, kept.damageThreshold], [1, 'free', 15]);
  assert.equal(kept.castId, zone.castId, 'keeping the cast keeps this zone');
  assert.ok(kept.bindings.areas.area, 'the area is remembered for the upkeep step');
  assert.equal(cast.calls.spendResource[0].cost, '5 Essence');

  // The start of her turn, the cast kept: herself and each ally in the area, each asked on their own screen.
  const asked = [];
  const upkeep = await run(t, 'zepha/O Flower Aid, O Earth Defend', { action: { _maintainRerun: true },
    targetSelections: [caster, friend, { done: true }],
    contextOverrides: { maintenanceCastId: kept.castId, maintenanceBindings: kept.bindings,
      registerPersistentZone: () => { throw new Error('the zone is not placed again'); },
      askTokenOwner: async (question) => { asked.push(question.placementId); return { routed: true, answer: question.placementId === 'friend', by: question.placementId }; } } });
  assert.deepEqual(asked, ['caster', 'friend']);
  assert.equal(upkeep.calls.selectTarget[0].predicate, 'selfAndAlly');
  assert.deepEqual(upkeep.calls.spendRecoveryForTarget.map((spent) => [spent.placementId, spent.recoveries]), [['friend', 1]], 'only who said yes');
  assert.equal(upkeep.calls.selectAreaTarget.length, 0);
});

test('Practical Magic: each of the three options', async (t) => {
  const hurlElement = { getAbility: () => ({ name: 'Hurl Element', range: 'Ranged 10' }) };
  const knockback = await run(t, 'zepha/Practical Magic', { choiceSelections: ['knockback'], targetSelections: [first], powerRollTiers: ['tier3'], contextOverrides: hurlElement });
  assert.equal(knockback.calls.selectTarget[0].distance.value, 10, 'at the range of Hurl Element');
  assert.equal(events(knockback, 'powerRoll')[0].attribute, 'Reason');
  assert.deepEqual(knockback.calls.forceMove.map((move) => [move.targetId, move.verb, move.distance]), [['first', 'push', 3]]);

  const damage = await run(t, 'zepha/Practical Magic', { choiceSelections: ['damage'], damageTypeChoices: ['cold'], targetSelections: [second], contextOverrides: hurlElement });
  assert.equal(damage.calls.chooseDamageType[0].options.length, 7);
  assert.deepEqual(hits(damage), [['second', 3, 'cold']], 'her Reason score, of the chosen type');

  const teleport = await run(t, 'zepha/Practical Magic', { choiceSelections: ['teleport'], peekHeroicResourceResult: { resource: 'Essence', current: 2, capacity: 2 },
    contextOverrides: { ...hurlElement, teleportPaysByDistance: true } });
  assert.deepEqual(teleport.calls.applyTeleport.map((move) => [move.placementId, move.distance, move.paid.resource, move.paid.maxSpend]), [['caster', 3, 'Essence', 2]]);
  assert.equal(teleport.calls.spendHeroicResource.length, 0, 'the price is on the map: nothing is asked before it');
});

test('Unquiet Ground leaves difficult terrain; Maw of Earth says what the Director does with the ground', async (t) => {
  let zone = null;
  const unquiet = await run(t, 'zepha/Unquiet Ground', { strictValidation: false, areaSelections: [area([first], 2)], powerRollTiers: ['tier2'],
    contextOverrides: { registerPersistentZone: (record) => { zone = JSON.parse(JSON.stringify(record)); return { registered: true, zoneId: 'unquiet' }; } } });
  assert.deepEqual(hits(unquiet), [['first', 5, '']]);
  assert.deepEqual([zone.terrainCost, zone.label, zone.expires.event, zone.effects.length, zone.triggers.length], [2, 'Unquiet ground', 'combatEnd', 0, 0]);

  const maw = await run(t, 'zepha/Maw of Earth', { areaSelections: [area([first, second])], powerRollTiers: ['tier1'],
    contextOverrides: { registerPersistentZone: () => { throw new Error('the pit is not a zone'); } } });
  assert.deepEqual(hits(maw), [['first', 5, ''], ['second', 5, '']]);
  assert.match(chat(maw), /drops 3 squares/);
});

test('Zepha\'s own Defend, Heal, Charge, Free Strike and Push run like the universal actions', async (t) => {
  const defend = await run(t, 'zepha/Defend');
  assert.deepEqual(defend.calls.applyCondition.map((c) => [c.placementId, c.condition.rider.modifier, c.condition.rider.side]), [['caster', 'doubleBane', 'against']]);

  const asked = [];
  const heal = await run(t, 'zepha/Heal', { targetSelections: [friend],
    contextOverrides: { askTokenOwner: async (question) => { asked.push(question.placementId); return { routed: true, answer: true, by: 'friend' }; } } });
  assert.deepEqual(asked, ['friend'], 'the Recovery is the target\'s own choice');
  assert.deepEqual(heal.calls.spendRecoveryForTarget.map((spent) => spent.placementId), ['friend']);

  const charge = await run(t, 'zepha/Charge', { targetSelections: [first], powerRollTiers: ['tier2'], attributes: { Might: -1, Agility: 0 }, contextOverrides: { getSpeed: () => 5 } });
  assert.deepEqual(charge.calls.forceMove.map((move) => [move.targetId, move.distance, move.walkKind]), [['caster', 5, 'walk']], 'she moves up to her speed');
  assert.deepEqual(hits(charge), [['first', 5, '']], 'then a melee free strike: 5 + Agility 0');

  const melee = await run(t, 'zepha/Free Strike', { choiceSelections: ['melee'], targetSelections: [first], powerRollTiers: ['tier3'], attributes: { Might: -1, Agility: 0 } });
  assert.deepEqual([melee.calls.selectTarget[0].distance.form, melee.calls.selectTarget[0].distance.value, ...hits(melee)[0]], ['melee', 1, 'first', 7, '']);
  const ranged = await run(t, 'zepha/Free Strike', { choiceSelections: ['ranged'], targetSelections: [second], powerRollTiers: ['tier3'], attributes: { Might: -1, Agility: 0 } });
  assert.deepEqual([ranged.calls.selectTarget[0].distance.form, ranged.calls.selectTarget[0].distance.value, ...hits(ranged)[0]], ['ranged', 5, 'second', 6, '']);

  const push = await run(t, 'zepha/Push', { targetSelections: [first], powerRollTiers: ['tier2'] });
  assert.equal(events(push, 'powerRoll')[0].attribute, 'Might');
  assert.deepEqual(push.calls.forceMove.map((move) => [move.targetId, move.verb, move.distance]), [['first', 'push', 2]]);
});

// --------------------------------------------------------------------------------------------------------- Sharon

const strikeTiers = (attribute, extra = () => []) => Object.fromEntries([3, 6, 9].map((amount, index) => [`tier${index + 1}`,
  { effects: [{ kind: 'damage', amount, attribute }, ...extra(index)] }]));
const signatures = [
  { name: 'I Work Better Alone', tags: ['Melee', 'Ranged', 'Strike', 'Weapon'], automation: { schema: 'ability-automation/v3', cards: [
    { type: 'choice', name: 'range', prompt: 'Use at melee or ranged?', options: [
      { id: 'melee', label: 'Melee 2', keywords: ['Melee', 'Strike', 'Weapon'], cards: [{ type: 'target', name: 'target', mode: 'token', predicate: 'enemy', distance: { form: 'melee', value: 2 } }] },
      { id: 'ranged', label: 'Ranged 5', keywords: ['Ranged', 'Strike', 'Weapon'], cards: [{ type: 'target', name: 'target', mode: 'token', predicate: 'enemy', distance: { form: 'ranged', value: 5 } }] }] },
    { type: 'powerRoll', attribute: 'Agility', target: 'target', tiers: strikeTiers('Agility') }] } },
  { name: 'Extension of My Arm', tags: ['Melee', 'Strike', 'Weapon'], automation: { schema: 'ability-automation/v3', cards: [
    { type: 'target', name: 'target', mode: 'token', predicate: 'enemy', distance: { form: 'melee', value: 3 } },
    { type: 'powerRoll', attribute: ['Might', 'Agility'], target: 'target',
      tiers: strikeTiers(['Might', 'Agility'], (index) => [{ kind: 'forcedMovement', verb: 'verticalPull', distance: index + 1 }]) }] } },
];
const sharonsSheet = { getAbility: ({ name }) => signatures.find((ability) => ability.name === name) || null };

for (const [option, name, pulls] of [['i-work-better-alone', 'I Work Better Alone', 0], ['extension-of-my-arm', 'Extension of My Arm', 2]]) {
  test(`Shadowstrike: one question (which signature strike), then ${name} runs twice for 5 Insight`, async (t) => {
    const result = await run(t, 'sharon/Shadowstrike', { choiceSelections: [option, 'melee'], targetSelections: [first, second],
      powerRollTiers: ['tier1', 'tier2'], attributes: { Might: 0, Agility: 3 }, contextOverrides: sharonsSheet });
    assert.match(chat(result), new RegExp(`Shadowstrike: uses ${name} \\(1 of 2\\)`));
    assert.match(chat(result), new RegExp(`Shadowstrike: uses ${name} \\(2 of 2\\)`));
    assert.equal(events(result, 'powerRoll').length, 2, 'each use has its own roll');
    assert.deepEqual(hits(result), [['first', 6, ''], ['second', 9, '']], 'and its own target: 3 + Agility, then 6 + Agility');
    assert.equal(result.calls.forceMove.length, pulls);
    assert.deepEqual(result.calls.spendResource.map((action) => action.cost), ['5 Insight'], 'the cost is taken once');
    assert.equal(chat(result).split('Shadowstrike: chose').length - 1, 1, 'one question of Shadowstrike\'s own');
    assert.ok(events(result, 'powerRoll').every((roll) => roll.keywords.includes('Strike')), 'the strikes roll as strikes');
  });
}

// ------------------------------------------------------------------------------------------------------------ Cal

const cal = { id: 'cal', name: 'Cal', team: 'heroes', column: 1, row: 1 };
const goblin = { id: 'gob', name: 'Goblin', team: 'monsters', column: 3, row: 1 };
const orc = { id: 'orc', name: 'Orc', team: 'monsters', column: 1, row: 2 };
const judged = { caster: 'cal', tokens: [cal, goblin, orc], marks: [{ sourceId: 'cal', targetId: 'gob' }], resolve: false };
const moved = (id, kind, leaves) => ({ type: 'move', payload: { placementId: id, sourceId: id, kind, distance: 1, perWatcher: { cal: { leaves, enters: false } } } });

test('Stop Shift readies when the judged creature shifts away, not when it walks and not for another creature', async () => {
  const ability = get('cal/Judgment - Wrath: Stop Shift');
  const ready = async (event) => (await runAbilityScenario({ ability, scenario: { ...judged, events: [event] } })).ready.length;
  assert.equal(await ready(moved('gob', 'shift', true)), 1);
  assert.equal(await ready(moved('gob', 'normal', true)), 0, 'a walk is an opportunity attack, not this');
  assert.equal(await ready(moved('gob', 'shift', false)), 0, 'it was not next to Cal');
  assert.equal(await ready(moved('orc', 'shift', true)), 0, 'not judged');
});

test('Stop Shift: 1 Wrath, a melee free strike against the judged creature, and its speed is 0 for the turn', async (t) => {
  const { fields, automation } = get('cal/Judgment - Wrath: Stop Shift');
  const harness = await createAbilityAutomationHarness({ targets: [cal, goblin, orc], attributes: { Might: 3, Agility: -1 } });
  t.after(() => harness.close());
  const result = await harness.runAutomation({
    automation,
    action: { id: 'stop-shift', name: fields.name, actionLabel: fields.actionLabel, cost: fields.cost },
    actionType: 'triggers',
    heroName: 'Cal',
    hero: { name: 'Cal', resource: { title: 'Wrath', value: 2 } },
    sourcePlacement: cal,
    // As the board hands it over when the ready trigger is clicked.
    triggerPayload: { eventType: 'move', payload: moved('gob', 'shift', true).payload },
    suggestedTargetId: 'gob',
    targetSelections: [goblin],
    powerRollTiers: ['tier2'],
  });
  // The 1 Wrath is the ability's cost: the sheet takes it when the trigger is resolved. A spend card as well would
  // take it twice.
  assert.deepEqual(result.calls.spendResource.map((action) => action.cost), ['1 Wrath']);
  assert.equal(result.calls.spendHeroicResource.length, 0);
  assert.equal(events(result, 'powerRoll').length, 1, 'the free strike is rolled');
  assert.deepEqual(hits(result), [['gob', 8, '']], '5 + Might 3 on the creature that shifted');
  assert.ok(result.calls.selectTarget.length <= 1, 'at most one pick, the judged creature suggested');
  assert.deepEqual(result.calls.applyCondition.map((c) => [c.placementId, c.condition.name, c.condition.duration]), [['gob', 'Speed 0 (Stop Shift)', 'end-of-turn']]);
  assert.match(chat(result), /Put it back where it started/);
});

test('the other Judgment options ready on their events; the taunt lands on the judged creature', async () => {
  const scenario = (event) => ({ ...judged, resolve: true, events: [event] });
  const bane = await runAbilityScenario({ ability: get('cal/Judgment - Wrath: Bane Power Roll'),
    scenario: scenario({ type: 'powerRoll', payload: { actorId: 'gob', sourceId: 'gob', targetIds: ['cal'], rollTotal: 13, tier: 'tier2' } }) });
  assert.equal(bane.ready.length, 1);
  assert.match(bane.calls.postChat.map((c) => c.message).join('\n'), /takes a bane on the power roll that set this off/);
  assert.deepEqual(bane.calls.spendResource.map((action) => action.cost), ['1 Wrath']);

  const potency = await runAbilityScenario({ ability: get('cal/Judgment - Wrath: Reduce Potency'),
    scenario: scenario({ type: 'potency', payload: { actorId: 'gob', sourceId: 'gob', targetId: 'cal', targetIds: ['cal'], targetCount: 1, attribute: 'Might', level: 'weak' } }) });
  assert.equal(potency.ready.length, 1);
  assert.match(potency.calls.postChat.map((c) => c.message).join('\n'), /1 lower for its one target/);
  const wide = await runAbilityScenario({ ability: get('cal/Judgment - Wrath: Reduce Potency'),
    scenario: scenario({ type: 'potency', payload: { actorId: 'gob', sourceId: 'gob', targetIds: ['cal', 'orc'], targetCount: 2 } }) });
  assert.equal(wide.ready.length, 0, 'only an ability that targets one creature');

  const taunt = await runAbilityScenario({ ability: get('cal/Judgment - Wrath: Melee Damage Taunt'),
    scenario: scenario({ type: 'damageDealt', payload: { sourceId: 'cal', placementId: 'gob', targetId: 'gob', amount: 7, keywords: ['Melee', 'Strike', 'Weapon'] } }) });
  assert.equal(taunt.ready.length, 1);
  assert.deepEqual(taunt.calls.applyCondition.map((c) => [c.placementId, c.condition.name, c.condition.duration]), [['gob', 'taunted', 'end-of-turn']]);
  assert.deepEqual(taunt.calls.spendResource.map((action) => action.cost), ['1 Wrath']);
});

test('Judgment: Improved Judgement is an optional 1 Wrath; the new target after a kill is frightened without it', async (t) => {
  const spent = await run(t, 'cal/Judgment', { targetSelections: [first], promptAnswers: [false],
    spendHeroicResourceResults: [{ spent: 1, resource: 'Wrath', current: 1 }], checkPotencyResults: [{ passes: true }] });
  assert.deepEqual(spent.calls.spendHeroicResource.map((ask) => [ask.resource, ask.amount]), [['Wrath', 1]]);
  assert.deepEqual(spent.calls.checkPotency.map((check) => [check.attribute, check.threshold]), [['Presence', 'average']]);
  assert.deepEqual(spent.calls.applyCondition.map((c) => [c.placementId, c.condition.name, c.condition.duration]), [['first', 'frightened', 'save-ends']]);
  assert.match(chat(spent), /mark First enemy/);

  const declined = await run(t, 'cal/Judgment', { targetSelections: [first], promptAnswers: [false], spendHeroicResourceResults: [{ canceled: true }] });
  assert.equal(declined.calls.checkPotency.length, 0);
  assert.equal(declined.calls.applyCondition.length, 0);

  // Already frightened of Cal: holy damage equal to twice his Presence instead.
  const afraid = await run(t, 'cal/Judgment', { targetSelections: [first], promptAnswers: [false], spendHeroicResourceResults: [{ spent: 1, resource: 'Wrath', current: 1 }],
    contextOverrides: { getPlacementById: (id) => ({ ...actors.find((token) => token.id === id), conditions: id === 'first' ? [{ name: 'frightened', sourceId: 'caster' }] : [] }) } });
  assert.deepEqual(hits(afraid), [['first', 6, 'holy']]);
  assert.equal(afraid.calls.checkPotency.length, 0);

  const next = await run(t, 'cal/Judgment - New Target', { action: { actionLabel: 'Free Triggered Action' }, actionType: 'triggers', targetSelections: [second],
    triggerPayload: { eventType: 'staminaZero', payload: { placementId: 'first', before: 3, after: 0 } }, checkPotencyResults: [{ passes: true }] });
  assert.equal(next.calls.spendHeroicResource.length, 0);
  assert.deepEqual(next.calls.checkPotency.map((check) => [check.placementId, check.threshold]), [['second', 'strong']]);
  assert.deepEqual(next.calls.applyCondition.map((c) => [c.placementId, c.condition.name]), [['second', 'frightened']]);
});

// --------------------------------------------------------------------------------------------------------- Indigo

test('Remote Assistance: an edge on the next roll against the target; 1 Clarity buys a second target', async (t) => {
  const flagged = () => {
    const flags = new Set();
    const key = (flag) => JSON.stringify([flag.scope, flag.key, flag.sourceId, flag.targetId]);
    return { checkScopedFlag: (flag) => ({ set: flags.has(key(flag)) }), setScopedFlag: (flag) => { flags.add(key(flag)); return { set: true }; } };
  };
  const one = await run(t, 'indigo/Remote Assistance', { spendHeroicResourceResults: [{ canceled: true }], contextOverrides: flagged() });
  assert.deepEqual(one.calls.spendHeroicResource.map((ask) => [ask.resource, ask.amount]), [['Clarity', 1]]);
  assert.deepEqual(one.calls.applyCondition.map((c) => [c.placementId, c.condition.rider.modifier, c.condition.rider.side, c.condition.rider.consume]),
    [['first', 'edge', 'against', 'nextMatchingRoll']]);
  assert.equal(one.calls.selectTarget[0].predicate, 'creatureOrObject');

  const two = await run(t, 'indigo/Remote Assistance', { spendHeroicResourceResults: [{ spent: 1, resource: 'Clarity', current: 0 }], contextOverrides: flagged() });
  assert.deepEqual(two.calls.applyCondition.map((c) => c.placementId), ['first', 'second']);
});

test('Smolder: the weakness is of the damage type chosen; Detect the Supernatural and Shadowmeld say what they do', async (t) => {
  const smolder = await run(t, 'indigo/Smolder', { targetSelections: [first], choiceSelections: ['corruption'], powerRollTiers: ['tier3'], checkPotencyResults: [{ passes: true }] });
  assert.deepEqual(hits(smolder), [['first', 12, 'corruption']], '9 + Reason 3');
  assert.deepEqual(smolder.calls.applyCondition.map((c) => [c.condition.name, c.condition.amount, c.condition.damageType, c.condition.duration]),
    [['damageWeakness', 8, 'corruption', 'save-ends']], '5 + Reason 3 at tier 3');
  assert.equal(smolder.calls.chooseDamageType.length, 0, 'one question for both');
  assert.equal(smolder.calls.spendResource[0].cost, '3 Clarity');

  const detect = await run(t, 'indigo/Detect the Supernatural');
  assert.match(chat(detect), /within 5 squares/);

  const meld = await run(t, 'player6/Shadowmeld');
  assert.deepEqual(meld.calls.applyCondition.map((c) => [c.placementId, c.condition.name]), [['caster', 'hidden'], ['caster', 'hiddenEffect']]);
  assert.deepEqual([meld.calls.applyCondition[1].condition.rider.modifier, meld.calls.applyCondition[1].condition.rider.side], ['bane', 'against']);
});
