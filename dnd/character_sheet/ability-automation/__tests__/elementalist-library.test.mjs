import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Recipes for Elementalist abilities of levels 1 to 3 that had none (ai-reference/vtt-json/elementalist-levels-1-3.json,
// November 26, 2026). Every one must read clean, and read the same when read twice (what a sheet saves is read again
// each time it is used). A few are run, the ones that lean on what was built for them.

const library = JSON.parse(readFileSync(new URL('../../../ai-reference/vtt-json/elementalist-levels-1-3.json', import.meta.url), 'utf8'));
const guard = (id) => ({ id, name: id, placement: { id, name: id } });

test('every recipe reads clean, and the same the second time', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const names = Object.keys(library);
    assert.ok(names.length >= 15, `${names.length} recipes`);
    for (const name of names) {
      const first = harness.validateAutomation(library[name], { strict: false });
      assert.deepEqual(first.issues, [], `${name}: ${first.issues.join(' | ')}`);
      const second = harness.validateAutomation(first.normalized, { strict: false });
      assert.deepEqual(second.issues, [], `${name}, read again: ${second.issues.join(' | ')}`);
      assert.deepEqual(second.normalized, first.normalized, `${name} changes when read again`);
    }
  } finally { harness.close(); }
});

async function run(name, options = {}) {
  const asked = { breakTerrain: [], raiseTerrain: [] };
  const harness = await createAbilityAutomationHarness({});
  try {
    const result = await harness.runAutomation({
      automation: library[name], action: { id: 'a', name }, hero: { name: 'Zepha', resource: { value: 9 }, stats: { reason: 2 } }, heroName: 'Zepha',
      sourcePlacement: { id: 'zepha', name: 'Zepha' }, attributes: { Reason: 2 }, ...options,
      contextOverrides: {
        breakTerrain: async (payload) => { asked.breakTerrain.push(payload); return { broke: true, summary: '2 floor squares' }; },
        raiseTerrain: async (payload) => { asked.raiseTerrain.push(payload); return { raised: true, lifted: [] }; },
      },
    });
    return { result, asked, chat: result.calls.postChat.map((entry) => entry.message) };
  } finally { harness.close(); }
}

test('Meteoric Introduction: damage with Reason, and the push for the tier', async () => {
  const { result } = await run('Meteoric Introduction', { targetSelections: [guard('guard')], powerRollTiers: ['tier3'] });
  assert.equal(result.calls.applyDamage[0].amount, 10, '8 + Reason 2');
  assert.equal(result.calls.forceMove[0].distance, 4);
});

test('Ripples in the Earth: the burst is rolled, then a pillar as high as Reason rises in the chosen square', async () => {
  const { result, asked } = await run('Ripples in the Earth', {
    areaSelections: [{ template: { column: 3, row: 3, width: 5, height: 5 }, targets: [guard('guard')] }, { template: { column: 6, row: 5, width: 1, height: 1 }, targets: [] }],
    powerRollTiers: ['tier2'],
  });
  assert.equal(result.calls.applyDamage[0].amount, 5);
  assert.equal(asked.raiseTerrain.length, 1);
  assert.deepEqual([asked.raiseTerrain[0].height, asked.raiseTerrain[0].area.column, asked.raiseTerrain[0].area.row], [2, 6, 5]);
});

test('Instantaneous Excavation opens two squares of floor within 10; Maw of Earth breaks the floor in its area', async () => {
  const holes = await run('Instantaneous Excavation');
  assert.deepEqual(holes.asked.breakTerrain, [{ sourceId: 'zepha', count: 2, within: 10, what: 'floor', title: 'Open the ground' }]);
  const maw = await run('Maw of Earth', { areaSelections: [{ template: { column: 8, row: 8, width: 3, height: 3 }, targets: [guard('guard')] }], powerRollTiers: ['tier1'] });
  assert.equal(maw.result.calls.applyDamage[0].amount, 5);
  assert.deepEqual([maw.asked.breakTerrain[0].count, maw.asked.breakTerrain[0].what, maw.asked.breakTerrain[0].area.column], ['all', 'floor', 8]);
});

test('No More Than a Breeze: the three movement rules on the target until the start of the user\'s next turn', async () => {
  const { result } = await run('No More Than a Breeze', { targetSelections: [guard('sharon')] });
  const { condition, placementId } = result.calls.applyCondition[0];
  assert.equal(placementId, 'sharon');
  assert.deepEqual([condition.rider.moveThroughWalls, condition.rider.ignoreDifficultTerrain, condition.rider.noOpportunityAttacks], [true, true, true]);
  assert.deepEqual([condition.durationAt, condition.turnOf], ['start', 'source']);
});

test('Wall of Fire: fire damage equal to Reason for each square, on entering or starting a turn there', () => {
  const zone = library['Wall of Fire'].cards.find((card) => card.type === 'persistent');
  assert.deepEqual(zone.triggers, ['onEnter', 'onOccupantTurnStart']);
  assert.deepEqual(zone.effects, [{ kind: 'damage', amount: 0, attribute: 'Reason', damageType: 'fire', perSquare: true }]);
});

test('Acolyte of Earth: Stability +1 until the start of the user\'s next turn, by itself, each time an Earth ability is used', () => {
  const [card] = library['Acolyte of Earth (feature)'].cards;
  assert.deepEqual(card.match, { event: 'actionUsed', filter: { whose: 'self', keywordsAny: ['Earth'] } });
  assert.equal(card.resolve, 'auto');
  assert.equal(card.effectTarget, 'self');
  assert.deepEqual(card.effects[0], { kind: 'buff', label: 'Acolyte of Earth', stabilityBonus: 1, stacks: true, duration: 'startOfTurn' }, 'cumulative');
});
