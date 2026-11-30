import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { wardAgainst, withoutWardsFor, conditionsFromAbility, isWard } from '../ability-ward.js';
import { ensurePlacementCondition } from '../token-conditions.js';
import { createAbilityAutomationHarness } from '../../../../../character_sheet/ability-automation/__tests__/support/automation-harness.mjs';

// Changing the ability that triggered (the audit's eighth system): "you take no damage from the triggering ability
// and ignore its effects", and "your ally's ability also targets one more creature".

const ward = (sourceId = 'ogre', abilityName = 'Club') => ({ name: 'hiddenEffect', hidden: true, label: `Ignores ${abilityName}`, sourceId, rider: { type: 'ignoreAbility', sourceId, abilityName } });

test('a ward names the creature and the ability it is against', () => {
  assert.equal(wardAgainst([ward()], { sourceId: 'ogre', abilityName: 'club' }), 'Ignores Club');
  assert.equal(wardAgainst([ward()], { sourceId: 'ogre', abilityName: 'Stomp' }), '', 'another of its abilities lands');
  assert.equal(wardAgainst([ward()], { sourceId: 'goblin', abilityName: 'Club' }), '', 'another creature\'s lands');
  assert.equal(wardAgainst([ward()], { sourceId: 'ogre', abilityName: '' }), 'Ignores Club', 'a condition that does not say its ability: by the creature');
  assert.equal(wardAgainst([{ name: 'slowed' }], { sourceId: 'ogre', abilityName: 'Club' }), '');
  assert.equal(isWard(ensurePlacementCondition({ ...ward(), duration: { type: 'end-of-turn' } })), true, 'it stays whole when kept on a token');
});

test('the ward goes when that ability has finished, and takes nothing else with it', () => {
  const conditions = [ward(), { name: 'slowed' }, ward('goblin', 'Stab')];
  assert.deepEqual(withoutWardsFor(conditions, { sourceId: 'ogre', abilityName: 'Club' }).map((c) => c.label || c.name), ['slowed', 'Ignores Stab']);
  assert.equal(withoutWardsFor(conditions, { sourceId: 'ogre', abilityName: 'Stomp' }), null);
  assert.equal(withoutWardsFor([{ name: 'slowed' }], { sourceId: 'ogre', abilityName: 'Club' }), null);
});

test('what that ability already put on the creature is found by its source and name', () => {
  const conditions = [{ name: 'slowed', sourceId: 'ogre', sourceAbility: 'Club' }, { name: 'prone', sourceId: 'ogre', sourceAbility: 'Stomp' }, { name: 'dazed', sourceId: 'goblin', sourceAbility: 'Club' }, ward()];
  assert.deepEqual(conditionsFromAbility(conditions, { sourceId: 'ogre', abilityName: 'club' }).map((c) => c.name), ['slowed']);
  assert.deepEqual(conditionsFromAbility(conditions, { sourceId: 'ogre', abilityName: '' }), []);
});

const reaction = (effect = { kind: 'negateTriggering' }) => ({ schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [effect] }] });
async function react({ automation = reaction(), payload, board = {} }) {
  const harness = await createAbilityAutomationHarness({});
  try {
    const result = await harness.runAutomation({ automation, action: { id: 'a', name: 'Stasis Shield' }, hero: { name: 'Indigo', stats: {} }, heroName: 'Indigo', sourcePlacement: { id: 'indigo', name: 'Indigo' },
      triggerPayload: payload, contextOverrides: board });
    return { result, chat: result.calls.postChat.map((c) => c.message).join('\n'), heals: (result.calls.applyHeal || []).map((c) => [c.placementId, c.amount]), put: (result.calls.applyCondition || []).map((c) => c.condition) };
  } finally { harness.close(); }
}
const hit = { eventType: 'damage', payload: { placementId: 'indigo', targetId: 'indigo', sourceId: 'ogre', sourceName: 'Ogre', amount: 9, abilityName: 'Club' } };

test('the reaction gives the damage back, takes off what the ability already did, and wards the reactor', async () => {
  const dropped = [];
  const { heals, put, chat } = await react({ payload: hit, board: { removeConditionsFromAbility: async (p) => { dropped.push(p); return { removed: 1 }; } } });
  assert.deepEqual(heals, [['indigo', 9]]);
  assert.deepEqual(dropped, [{ placementId: 'indigo', sourceId: 'ogre', abilityName: 'Club' }]);
  assert.deepEqual([put[0].name, put[0].label, put[0].rider], ['hiddenEffect', 'Ignores Club', { type: 'ignoreAbility', sourceId: 'ogre', abilityName: 'Club' }]);
  assert.match(chat, /Indigo takes none of the 9 damage and ignores Club's effects \(1 taken off\)\./);
});

test('"effects": false keeps the conditions and only gives the damage back; nothing to cancel says so', async () => {
  const only = await react({ automation: reaction({ kind: 'negateTriggering', effects: false }), payload: hit });
  assert.deepEqual(only.heals, [['indigo', 9]]);
  assert.deepEqual(only.put, []);
  const none = await react({ payload: null });
  assert.match(none.chat, /nothing set this off/);
  assert.deepEqual(none.heals, []);
});

test('"your ally\'s ability also targets one more creature": the ally is offered that same ability again', async () => {
  const seen = [];
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'eventSource', effects: [{ kind: 'grantAbility', ability: 'triggering', free: true }] }] };
  const harness = await createAbilityAutomationHarness({});
  try {
    assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []);
    await harness.runAutomation({ automation, action: { id: 'a', name: 'Harmonize' }, hero: { name: 'Pippa', stats: {} }, heroName: 'Pippa', sourcePlacement: { id: 'pippa', name: 'Pippa' },
      triggerPayload: { eventType: 'actionUsed', payload: { sourceId: 'cal', sourceName: 'Cal', actorId: 'cal', abilityName: 'Judgment Strike' } },
      contextOverrides: { grantAbility: async (payload) => { seen.push(payload); return { used: true, name: payload.ability }; }, getPlacementById: (id) => ({ id, name: id === 'cal' ? 'Cal' : id }) } });
  } finally { harness.close(); }
  assert.equal(seen.length, 1);
  assert.deepEqual([seen[0].placementId, seen[0].ability, seen[0].free], ['cal', 'Judgment Strike', true]);
});

test('the board: nothing more of a warded-off ability lands, and the ward goes when the ability is done', () => {
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /resolve\?\.\(\{ applied: false, negated: true, name \}\);/, 'its conditions');
  assert.match(board, /resolve\?\.\(\{ \.\.\.untouched, originalAmount: askedAmount, amount: 0, damageType: payload\.damageType \|\| '', negated: true \}\);/, 'its later damage');
  assert.match(board, /resolve\?\.\(\{ skipped: true, reason: 'negated', name: tokenLabel\(targetPlacement\) \}\);/, 'its forced movement');
  assert.match(board, /try \{ clearWardsAgainst\(String\(payload\?\.sourceId \|\| ''\), String\(payload\?\.name \|\| ''\)\); \}/);
  assert.match(board, /condition\.sourceAbility = String\(conditionPayload\.sourceAbility \|\| payload\.abilityName\);/, 'every condition says which ability it came from');
});
