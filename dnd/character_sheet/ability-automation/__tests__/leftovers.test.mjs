import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';
import { ONGOING_EFFECT_KINDS } from '../../../vtt/assets/js/state/normalize/automation-words.js';
import { normalizeStoredConditionRiders } from '../../../vtt/assets/js/state/normalize/condition-riders.js';

// The audit's last group: a menu of several effects to pick from, surge damage of another type, and an effect that
// goes off later.

const onTarget = (effects, extra = {}) => ({ schema: 'ability-automation/v3', keywords: ['Melee', 'Strike', 'Weapon'], ...extra, cards: [
  { type: 'target', name: 'target', mode: 'token', predicate: 'creature', count: 1, distance: { form: 'melee', value: 1 } },
  { type: 'effect', target: 'target', effects }] });

async function run({ automation, choiceSelections = [], tokens = {}, hero = { name: 'Cal', stats: { might: 30 }, surges: 0 }, powerRollSurges = [], board = {} }) {
  const harness = await createAbilityAutomationHarness({});
  try {
    const result = await harness.runAutomation({ automation, action: { id: 'a', name: 'Healing Grace' }, hero, heroName: hero.name, sourcePlacement: { id: 'cal', name: hero.name }, attributes: { Might: 30 },
      targetSelections: [{ id: 'sharon', name: 'Sharon', placement: { id: 'sharon', name: 'Sharon' } }], choiceSelections, powerRollSurges,
      contextOverrides: { getPlacementById: (id) => tokens[id] || { id, name: id }, ...board } });
    return { result, chat: result.calls.postChat.map((c) => c.message).join('\n'), damage: (result.calls.applyDamage || []).map((c) => [c.placementId, c.amount, c.damageType || '']),
      heals: (result.calls.applyHeal || []).map((c) => [c.placementId, c.amount]), put: (result.calls.applyCondition || []).map((c) => [c.placementId, c.condition.name]) };
  } finally { harness.close(); }
}

const menu = { kind: 'choose', prompt: 'Choose one for {target}.', options: [
  { id: 'heal', label: 'Regain Stamina', effects: [{ kind: 'heal', amount: 5 }] },
  { id: 'stand', label: 'Stand up', effects: [{ kind: 'note', text: 'stands' }] },
  { id: 'shield', label: 'Shield', effects: [{ kind: 'temporaryStamina', amount: 4 }] },
  { id: 'burn', label: 'Burn', effects: [{ kind: 'damage', amount: 2, damageType: 'fire' }, { kind: 'condition', name: 'weakened', duration: 'saveEnds' }] }] };

test('"choose one of the following": the option picked runs its effects on the effect\'s target, and only that one', async () => {
  const healed = await run({ automation: onTarget([menu]), choiceSelections: ['heal'] });
  assert.deepEqual(healed.heals, [['sharon', 5]]);
  assert.deepEqual(healed.damage, []);
  assert.match(healed.chat, /Cal - Healing Grace: Regain Stamina\./);
  const burned = await run({ automation: onTarget([menu]), choiceSelections: ['burn'] });
  assert.deepEqual(burned.damage, [['sharon', 2, 'fire']]);
  assert.deepEqual(burned.put, [['sharon', 'weakened']]);
  assert.deepEqual(burned.heals, []);
});

test('a menu inside a tier of a power roll', async () => {
  const automation = { schema: 'ability-automation/v3', keywords: ['Melee', 'Strike'], cards: [
    { type: 'target', name: 'target', mode: 'token', predicate: 'creature', count: 1, distance: { form: 'melee', value: 1 } },
    { type: 'powerRoll', attribute: 'Might', target: 'target', tiers: { tier1: { effects: [] }, tier2: { effects: [] }, tier3: { effects: [{ kind: 'damage', amount: 4 }, menu] } } }] };
  const { damage, heals } = await run({ automation, choiceSelections: ['shield'] });
  assert.deepEqual(damage, [['sharon', 4, '']]);
  assert.deepEqual(heals, [['sharon', 4]], 'temporary Stamina goes through the heal call');
});

test('"your surges deal poison damage": the surge part of a hit is a hit of its own, of that type', async () => {
  const strike = { schema: 'ability-automation/v3', keywords: ['Melee', 'Strike', 'Weapon'], cards: [
    { type: 'target', name: 'target', mode: 'token', predicate: 'creature', count: 1, distance: { form: 'melee', value: 1 } },
    { type: 'powerRoll', attribute: 'Might', target: 'target', tiers: { tier1: { effects: [{ kind: 'damage', amount: 3 }] }, tier2: { effects: [{ kind: 'damage', amount: 5 }] }, tier3: { effects: [{ kind: 'damage', amount: 8 }] } } }] };
  const coated = { cal: { id: 'cal', name: 'Cal', conditions: [{ name: 'hiddenEffect', label: 'Coat the Blade', rider: { type: 'rollBuff', surgeDamageType: 'poison' } }] } };
  const hero = () => ({ name: 'Cal', stats: { might: 30 }, surges: 2 });
  const plain = await run({ automation: strike, hero: hero(), powerRollSurges: [1] });
  assert.equal(plain.damage.length, 1, 'without the buff the surge is part of the one hit');
  const surge = plain.damage[0][1] - 8;
  assert.ok(surge > 0, 'the surge added damage');
  const typed = await run({ automation: strike, hero: hero(), powerRollSurges: [1], tokens: coated });
  assert.deepEqual(typed.damage, [['sharon', 8, ''], ['sharon', surge, 'poison']]);
  assert.match(typed.chat, new RegExp(`sharon takes 8 damage[^\\n]*\\nsharon takes ${surge} poison damage from a surge\\.`, 'i'), 'said after the hit itself');
  const none = await run({ automation: strike, hero: hero(), tokens: coated });
  assert.deepEqual(none.damage, [['sharon', 8, '']], 'no surge spent: nothing extra');
});

test('an effect that goes off later: a kill can ride a condition to the end of the target\'s turn', async () => {
  assert.ok(ONGOING_EFFECT_KINDS.includes('kill') && ONGOING_EFFECT_KINDS.includes('setStamina'));
  const kept = normalizeStoredConditionRiders([{ id: 'doom', when: 'turnEnd', effects: [{ kind: 'kill', ifStaminaAtMost: 10 }] }]);
  assert.deepEqual(kept[0].effects, [{ kind: 'kill', ifStaminaAtMost: 10 }]);
  const automation = onTarget([{ kind: 'condition', name: 'other', text: 'Already dead', duration: 'endOfTurn',
    riders: [{ id: 'doom', when: 'turnEnd', effects: [{ kind: 'kill', ifStaminaAtMost: 'winded' }] }] }]);
  const harness = await createAbilityAutomationHarness({});
  try { assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []); } finally { harness.close(); }
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /if \(effect\.kind === 'kill' \|\| effect\.kind === 'setStamina'\) \{/);
  assert.match(board, /detailLines\.push\(result\.hero \? `\$\{name\} is dying` : `\$\{name\} dies`\);/);
});

test('the schema reads a menu and a surge type clean', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    assert.deepEqual(harness.validateAutomation(onTarget([menu, { kind: 'buff', label: 'Coat the Blade', surgeDamageType: 'Poison', duration: 'endOfEncounter' }]), { strict: false }).issues, []);
  } finally { harness.close(); }
});
