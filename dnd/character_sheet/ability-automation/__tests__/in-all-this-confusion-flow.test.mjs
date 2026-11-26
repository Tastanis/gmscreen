import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Sharon's In All This Confusion as it is pasted (ai-reference/characters/uploads). Brandon, November 25, 2026: it
// "requires like 5 popups". With the price of the longer teleport shown on the map, the enemy next to the teleport
// burned without a confirm step when there is only one, and Too Slow's free strike aimed at whoever damaged her, what
// is left to answer is what the book leaves to her: Too Slow or not, where to land, and the Recovery after.

const ability = JSON.parse(readFileSync(new URL('../../../ai-reference/characters/uploads/sharon-in-all-this-confusion.json', import.meta.url), 'utf8'));

async function run({ insight, tooSlow, recovery = false, enemies = ['gob'] }) {
  const tokens = {
    sharon: { id: 'sharon', name: 'Sharon', team: 'ally', column: 5, row: 5 },
    gob: { id: 'gob', name: 'Goblin', team: 'enemy', column: 4, row: 5 },
    orc: { id: 'orc', name: 'Orc', team: 'enemy', column: 5, row: 4 },
  };
  for (const id of ['gob', 'orc']) if (!enemies.includes(id)) delete tokens[id];
  const flags = new Set();
  const harness = await createAbilityAutomationHarness({ attributes: { Agility: 3, Might: 0 } });
  try {
    return await harness.runAutomation({
      automation: ability.automation,
      action: { id: 'iatc', name: ability.fields.name, target: 'Self' },
      heroName: 'Sharon',
      hero: { name: 'Sharon', resource: { title: 'Insight', value: insight } },
      sourcePlacement: { id: 'sharon', name: 'Sharon' },
      peekHeroicResourceResult: { resource: 'Insight', current: tooSlow ? insight - 5 : insight, capacity: tooSlow ? insight - 5 : insight },
      spendHeroicResourceResults: insight >= 5 ? [tooSlow ? { spent: 5, resource: 'Insight' } : { canceled: true }] : [{ skipped: true, reason: 'insufficient' }],
      promptAnswers: [recovery],
      randomValues: [0.5, 0.5, 0.5, 0.5],
      powerRollTiers: ['tier2'],
      targetSelections: [{ id: 'orc', name: 'Orc' }, { done: true }],
      triggerPayload: { placementId: 'sharon', targetId: 'sharon', sourceId: 'gob', sourceName: 'Goblin', amount: 6 },
      contextOverrides: {
        teleportPaysByDistance: true,
        getPlacementById: (id) => (tokens[id] ? { ...tokens[id] } : null),
        getActiveScenePlacements: () => Object.values(tokens).map((t) => ({ ...t })),
        getDistanceBetween: () => 1,
        checkScopedFlag: (payload) => ({ set: flags.has(`${payload.scope}:${payload.key}`) }),
        setScopedFlag: (payload) => { flags.add(`${payload.scope}:${payload.key}`); return { set: true }; },
        applyTeleport: (p) => { Object.assign(tokens[p.placementId], { column: 8, row: 1 }); return { name: 'Sharon', movedDistance: 4 }; },
      },
    });
  } finally { harness.close(); }
}
const asked = (result) => result.callLog.map((entry) => entry.name).filter((name) => ['spendHeroicResource', 'selectTarget', 'applyDamage', 'applyHeal'].includes(name));
const chat = (result) => result.calls.postChat.map((c) => c.message).join('\n');

test('no Insight for Too Slow, one enemy beside her: nothing is asked at all before the map', async () => {
  const result = await run({ insight: 2, tooSlow: false });
  assert.equal(result.calls.selectTarget.length, 0, 'no target to confirm: the one enemy beside the teleport burns');
  assert.deepEqual(result.calls.applyDamage.map((c) => [c.placementId, c.amount, c.damageType]), [['gob', 3, 'fire']]);
  assert.equal(result.calls.spendHeroicResource.filter((c) => !c.exact).length <= 1, true);
  assert.doesNotMatch(chat(result), /Recovery/);
});

test('Too Slow declined: one question (the 5 Insight), then the map; no Recovery question', async () => {
  const result = await run({ insight: 7, tooSlow: false });
  // (The first applyHeal is the half of the damage given back.)
  assert.deepEqual(asked(result), ['applyHeal', 'spendHeroicResource', 'applyDamage']);
  assert.equal(result.calls.selectTarget.length, 0);
});

test('Too Slow accepted: the free strike goes at whoever damaged her with no target pick, before the teleport; the Recovery is offered after it', async () => {
  const result = await run({ insight: 7, tooSlow: true, recovery: true });
  assert.equal(result.calls.selectTarget.length, 0, 'the goblin that damaged her is the free strike\'s target');
  const order = result.callLog.map((entry) => entry.name).filter((name) => ['applyDamage', 'applyHeal', 'spendHeroicResource'].includes(name));
  assert.deepEqual(order, ['applyHeal', 'spendHeroicResource', 'applyDamage', 'applyDamage', 'applyHeal'], 'half the damage back, spend, free strike, burning ash, then the Recovery');
  assert.equal(result.calls.applyDamage[0].placementId, 'gob');
  assert.equal(result.calls.spendHeroicResource.filter((c) => c.amount === 5).length, 1, 'the 5 Insight is asked for once');
});

test('two enemies beside the teleport: she picks which one burns', async () => {
  const result = await run({ insight: 0, tooSlow: false, enemies: ['gob', 'orc'] });
  assert.equal(result.calls.selectTarget.length >= 1, true);
  assert.deepEqual(result.calls.applyDamage.map((c) => c.placementId), ['orc']);
});
