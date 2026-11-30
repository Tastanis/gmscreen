import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Brandon, November 30, 2026, after every ability in the game had been given a recipe: "So we need some more code.
// Fix those 5 things": the gaps the recipe writers kept running into.

async function run(options) {
  const harness = await createAbilityAutomationHarness({});
  try {
    const result = await harness.runAutomation({ hero: { name: 'Cal', stats: { might: 2, presence: 3 }, level: 4 }, heroName: 'Cal', sourcePlacement: { id: 'cal', name: 'Cal' }, attributes: { Might: 2, Presence: 3 },
      targetSelections: [{ id: 'sharon', name: 'Sharon', placement: { id: 'sharon', name: 'Sharon' } }], ...options });
    return { result, chat: result.calls.postChat.map((c) => c.message).join('\n') };
  } finally { harness.close(); }
}

// ---------- 1. a trigger a main action left behind is not paid for twice ----------
const lingering = { schema: 'ability-automation/v3', keywords: ['Magic', 'Ranged'], cards: [
  { type: 'target', name: 'target', mode: 'token', predicate: 'enemy', count: 1, distance: { form: 'ranged', value: 10 } },
  { type: 'effect', target: 'target', effects: [{ kind: 'damage', amount: 3 }] },
  { type: 'trigger', id: 'later', match: { event: 'move', filter: { whose: 'any' } }, effects: [{ kind: 'damage', amount: 2, target: 'eventActor' }] }] };

test('casting a main action that leaves a trigger behind pays once; resolving the trigger pays nothing and uses no action', async () => {
  const cast = await run({ automation: lingering, action: { id: 'a', name: 'Lingering Hex', type: 'Main Action', cost: '3 Wrath' } });
  assert.equal((cast.result.calls.spendResource || []).length, 1, 'the cast is paid for');
  const resolved = await run({ automation: lingering, action: { id: 'a', name: 'Lingering Hex', type: 'Main Action', cost: '3 Wrath' },
    triggerPayload: { eventType: 'move', payload: { placementId: 'goblin', sourceId: 'goblin', actorId: 'goblin' } },
    contextOverrides: { getPlacementById: (id) => ({ id, name: id, mainActionUsedThisTurn: true }), isTurnOf: () => true } });
  assert.equal((resolved.result.calls.spendResource || []).length, 0, 'the trigger it left behind is not paid for again');
  assert.equal(/already used your main action/i.test(resolved.chat), false);
  assert.deepEqual((resolved.result.calls.applyDamage || []).map((c) => [c.placementId, c.amount]), [['goblin', 2]], 'only the trigger\'s own effects ran');
});

test('an ability that is itself a triggered action still pays when it is resolved', async () => {
  const reaction = { schema: 'ability-automation/v3', cards: [{ type: 'trigger', id: 't', match: { event: 'damage', filter: { whose: 'self' } }, effects: [{ kind: 'note', text: 'x' }] }] };
  const resolved = await run({ automation: reaction, action: { id: 'r', name: 'Parry', type: 'Triggered Action', cost: '1 Focus' }, actionType: 'triggers',
    triggerPayload: { eventType: 'damage', payload: { placementId: 'cal', sourceId: 'goblin', amount: 4 } } });
  assert.equal((resolved.result.calls.spendResource || []).length, 1);
});

// ---------- 2. another hero gains some of their own heroic resource ----------
test('"each target gains 2 of their Heroic Resource": each target\'s own bar, by the board', async () => {
  const given = [];
  const automation = { schema: 'ability-automation/v3', cards: [
    { type: 'target', name: 'ally', mode: 'token', predicate: 'ally', count: 1, distance: { form: 'ranged', value: 10 } },
    { type: 'effect', target: 'ally', effects: [{ kind: 'resourceGain', who: 'target', amount: 2 }] }] };
  const harness = await createAbilityAutomationHarness({});
  try { assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []); } finally { harness.close(); }
  const { chat, result } = await run({ automation, action: { id: 'a', name: 'Lauded by God' },
    contextOverrides: { giveHeroicResource: async (payload) => { given.push(payload); return { applied: 2, current: 5, resource: 'Insight', name: 'Sharon' }; } } });
  assert.deepEqual(given, [{ placementId: 'sharon', amount: 2, abilityName: 'Lauded by God' }]);
  assert.match(chat, /Sharon gains 2 Insight \(now 5\)\./);
  assert.equal((result.calls.applyResourceGain || []).length, 0, 'the user\'s own bar is left alone');
});

test('a monster has no Heroic Resource, and chat says so', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'target', name: 'ally', mode: 'token', predicate: 'ally', count: 1, distance: { form: 'ranged', value: 10 } },
    { type: 'effect', target: 'ally', effects: [{ kind: 'resourceGain', who: 'target', amount: 1 }] }] };
  const { chat } = await run({ automation, action: { id: 'a', name: 'Rally' }, contextOverrides: { giveHeroicResource: async () => ({ skipped: true, reason: 'not-pc' }) } });
  assert.match(chat, /Sharon has no Heroic Resource\./);
});

// ---------- 3. "your level" as a number, and bonuses the size of a characteristic ----------
test('"5 + your level" damage reads the hero\'s level', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'target', name: 't', mode: 'token', predicate: 'creature', count: 1, distance: { form: 'melee', value: 1 } },
    { type: 'effect', target: 't', effects: [{ kind: 'damage', amount: 5, attribute: 'level', damageType: 'fire' }] }] };
  const harness = await createAbilityAutomationHarness({});
  try { assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []); } finally { harness.close(); }
  const { result } = await run({ automation, action: { id: 'a', name: 'War Dog Collar' } });
  assert.deepEqual(result.calls.applyDamage.map((c) => c.amount), [9], '5 and level 4');
});

test('"temporary Stamina equal to three times your Presence", and a move "up to your Might"', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [
    { kind: 'temporaryStamina', amount: 0, attribute: 'Presence', multiplier: 3 }, { kind: 'move', verb: 'shift', distance: 0, attribute: 'Might' }] }] };
  const harness = await createAbilityAutomationHarness({});
  try { assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []); } finally { harness.close(); }
  const moves = [];
  const { result } = await run({ automation, action: { id: 'a', name: 'Awe' }, contextOverrides: { forceMove: async (payload) => { moves.push(payload.distance); return { movedDistance: payload.distance }; } } });
  assert.deepEqual(result.calls.applyHeal.map((c) => c.amount), [9]);
  assert.deepEqual(moves, [2]);
});

test('a buff\'s extra damage or speed the size of the user\'s characteristic, doubled or as a penalty', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [
    { kind: 'buff', label: 'Morning Light', damageBonus: 0, attribute: 'Presence', duration: 'endOfTurn' },
    { kind: 'buff', label: 'Exothermic Shield', damageBonus: 0, attribute: 'Might', multiplier: 2, duration: 'endOfEncounter', consume: 'duration' },
    { kind: 'buff', label: 'Stage Fright', speedBonus: 0, attribute: 'Presence', multiplier: -1, duration: 'endOfTurn' }] }] };
  const harness = await createAbilityAutomationHarness({});
  try { assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []); } finally { harness.close(); }
  const { result } = await run({ automation, action: { id: 'a', name: 'Buffs' } });
  const riders = result.calls.applyCondition.map((c) => [c.condition.label, c.condition.rider.damageBonus, c.condition.rider.speedBonus]);
  assert.deepEqual(riders, [['Morning Light', 3, undefined], ['Exothermic Shield', 4, undefined], ['Stage Fright', undefined, -3]]);
});

// ---------- 5. two auras for one ability, and a potency inside an aura ----------
test('one ability carries two auras, each with a place of its own; a potency may run inside one', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [
    { kind: 'aura', id: 'enemies', radius: 2, affects: 'enemy', triggers: [{ event: 'turnEnd', whose: 'self' }],
      effects: [{ kind: 'potency', attribute: 'Presence', level: 'strong', onFail: [{ kind: 'condition', name: 'frightened', duration: 'saveEnds' }] }] },
    { kind: 'aura', id: 'allies', radius: 2, affects: 'ally', triggers: [{ event: 'occupantTurnStart' }], effects: [{ kind: 'surgeGain', amount: 1 }] }] }] };
  const harness = await createAbilityAutomationHarness({});
  try { assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []); } finally { harness.close(); }
  const { result } = await run({ automation, action: { id: 'demon', name: 'Demon Unleashed' } });
  const ids = result.calls.setAura.map((call) => call.auraId);
  assert.deepEqual(ids, ['cal:demon:enemies', 'cal:demon:allies']);
  assert.equal(result.calls.setAura[0].automation.effects[0].kind, 'potency');
});

// ---------- 6. "until the end of the round" and "until you are dying" ----------
test('the two new durations last the encounter at most, and say on the condition what ends them sooner', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [
    { type: 'target', name: 't', mode: 'token', predicate: 'creature', count: 1, distance: { form: 'ranged', value: 10 } },
    { type: 'effect', target: 't', effects: [
      { kind: 'buff', label: 'Shower of Blood', modifier: 'edge', duration: 'endOfRound', consume: 'duration' },
      { kind: 'condition', name: 'other', text: 'Blessing of Insight', duration: 'untilSourceDying' }] }] };
  const harness = await createAbilityAutomationHarness({});
  try { assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []); } finally { harness.close(); }
  const { result } = await run({ automation, action: { id: 'a', name: 'Blessings' } });
  const put = result.calls.applyCondition.map((call) => call.condition);
  assert.deepEqual([put[0].duration, put[0].rider.endsAt, put[0].rider.modifier], ['end-of-encounter', 'roundEnd', 'edge']);
  assert.deepEqual([put[1].duration, put[1].rider, put[1].sourceId], ['end-of-encounter', { untilSourceDying: true }, 'cal']);
});
