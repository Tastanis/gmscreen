import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const catalog = read('../../builder/ability-catalog.json').abilities['shadow-night-watch'];
const original = read('../../builder/recipes/_from-sheets.json')['shadow-night-watch'];
const legacy = structuredClone(catalog.automation);
const branch = legacy.cards[1];
branch.effects = [{ kind: 'ifPrompt', ...legacy.confirmTrigger, target: 'self', then: branch.effects, else: [] }];
delete legacy.confirmTrigger;
delete legacy.keepsHidden;
const damage = { eventType: 'damage', payload: { amount: 11, placementId: 'ally', sourceId: 'attacker' } };

async function use(automation, yes, triggerPayload = damage) {
  const harness = await createAbilityAutomationHarness({});
  const used = [];
  const caster = { id: 'watcher', conditions: [{ name: 'hidden' }] };
  try {
    const result = await harness.runAutomation({
      automation, action: { name: 'Night Watch', actionLabel: 'Triggered Action' }, actionType: 'triggers',
      hero: { name: 'Watcher' }, sourcePlacement: caster, triggerPayload, promptAnswers: [yes], timeoutMs: 3000,
      contextOverrides: {
        manualTriggerResolution: !triggerPayload,
        getPlacementById: id => id === caster.id ? caster : { id, name: 'Ally' },
        consumeTriggeredAction: () => { used.push('reaction'); return { consumed: true }; },
        recordAbilityUse: () => used.push('record'),
        removeCondition: () => used.push('reveal'),
      },
    });
    return { used, calls: result.calls };
  } finally {
    harness.close();
  }
}

test('Night Watch catalog, source, and existing inline card normalize alike without mutating the sheet', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const { normalizeAutomation } = harness.window.AbilityAutomationSchema;
    assert.deepEqual(catalog, original);
    const old = structuredClone(legacy);
    const fixed = normalizeAutomation(old);
    assert.deepEqual(old, legacy);
    assert.equal(fixed.keepsHidden, true);
    assert.ok(fixed.confirmTrigger.question.includes('hidden'));
    assert.deepEqual(fixed, normalizeAutomation(catalog.automation));
    assert.deepEqual(fixed, normalizeAutomation(fixed));
    old.cards[1].id = 'another-question';
    assert.equal(normalizeAutomation(old).confirmTrigger, undefined);
  } finally { harness.close(); }
});

for (const [form, automation] of [['catalog', catalog.automation], ['existing sheet', legacy]]) {
  test('Night Watch ' + form + ' — decline before action, cost or visibility changes', async () => {
    const { used, calls } = await use(automation, false);
    assert.deepEqual(used, []);
    for (const hook of ['spendResource', 'applyHeal', 'fireTriggerEvent', 'postChat']) assert.equal(calls[hook].length, 0, hook);
  });
  test('Night Watch ' + form + ' — accept once, protect the ally, remain hidden', async () => {
    const { used, calls } = await use(automation, true);
    assert.equal(used.filter(x => x === 'reaction').length, 1);
    assert.equal(used.includes('reveal'), false);
    assert.equal(calls.applyHeal.length, 1);
    assert.equal(calls.applyHeal[0].placementId, 'ally');
    assert.equal(calls.applyHeal[0].amount, 6);
    assert.equal(calls.applyHeal[0].damageRefund.take, 5);
  });
}
test('A confirmed board claim never asks twice and a manual click cannot spend without a hit', async () => {
  const { used, calls } = await use(catalog.automation, false, { ...damage, confirmedQuestion: catalog.automation.confirmTrigger.question });
  assert.ok(used.includes('reaction'));
  assert.equal(calls.applyHeal.length, 1);
  const manual = await use(catalog.automation, true, null);
  assert.deepEqual(manual.used, []);
  assert.equal(manual.calls.applyHeal.length, 0);
});
