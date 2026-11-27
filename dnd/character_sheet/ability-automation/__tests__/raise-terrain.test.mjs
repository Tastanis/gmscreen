import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// "A pillar of earth rises out of the ground in that square, with a height in squares up to your Reason score"
// (Ripples in the Earth). November 26, 2026 (Brandon: "we could make it build walls which we already have"): the
// pillar is made of the blocks a summoned wall is made of, and whoever stands in the square is lifted onto it.

const ally = { id: 'sharon', name: 'Sharon', placement: { id: 'sharon', name: 'Sharon' } };

async function run(effects, { cards = null, attributes = { Reason: 3 }, answer = { raised: true, lifted: ['Sharon'] }, selections = {} } = {}) {
  const asked = [];
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = { schema: 'ability-automation/v3', keywords: ['Earth', 'Magic'], cards: cards || [{ type: 'effect', target: 'self', effects }] };
    const validation = harness.validateAutomation(automation, { strict: false });
    const result = await harness.runAutomation({
      automation, action: { id: 'a', name: 'Ripples in the Earth' }, hero: { name: 'Zepha', resource: { value: 0 } }, heroName: 'Zepha',
      sourcePlacement: { id: 'zepha', name: 'Zepha' }, attributes, ...selections,
      contextOverrides: { raiseTerrain: async (payload) => { asked.push(payload); return answer; } },
    });
    return { asked, issues: validation.issues, normalized: validation.normalized, chat: result.calls.postChat.map((entry) => entry.message) };
  } finally { harness.close(); }
}

test('under the user: so many blocks, of what it is made of', async () => {
  const { asked, issues, normalized, chat } = await run([{ kind: 'raiseTerrain', height: 2, at: 'self', material: 'dirt' }], { answer: { raised: true, lifted: ['Zepha'] } });
  assert.deepEqual(issues, []);
  assert.deepEqual(normalized.cards[0].effects[0], { kind: 'raiseTerrain', height: 2, at: 'self', material: 'dirt' });
  assert.deepEqual(asked, [{ sourceId: 'zepha', height: 2, material: 'dirt', placementIds: ['zepha'] }]);
  assert.ok(chat.includes('Zepha - Ripples in the Earth: a pillar 2 high rises. Zepha rises with it.'), chat.join(' | '));
});

test('a height equal to a characteristic is the user\'s score now; the default is one block of stone under the user', async () => {
  const reason = await run([{ kind: 'raiseTerrain', attribute: 'Reason', at: 'self' }]);
  assert.deepEqual(reason.issues, []);
  assert.equal(reason.asked[0].height, 3, '0 + Reason 3');
  assert.equal((await run([{ kind: 'raiseTerrain', height: 1, attribute: 'R' }], { attributes: { Reason: 2 } })).asked[0].height, 3, '1 + Reason');
  assert.equal((await run([{ kind: 'raiseTerrain', height: 40 }])).asked[0].height, 10, 'never taller than ten');
  assert.deepEqual((await run([{ kind: 'raiseTerrain' }])).normalized.cards[0].effects[0], { kind: 'raiseTerrain', height: 1, at: 'self', material: 'stone' });
});

test('under each target, or in every square of a placed area', async () => {
  const under = await run(null, {
    cards: [{ type: 'target', name: 'friend', predicate: 'ally', count: { value: 1, mode: 'exact' }, distance: { form: 'ranged', value: 10 } },
      { type: 'effect', target: 'friend', effects: [{ kind: 'raiseTerrain', height: 2, at: 'target' }] }],
    selections: { targetSelections: [ally] },
  });
  assert.deepEqual(under.asked[0].placementIds, ['sharon']);
  assert.ok(under.chat.some((line) => /a pillar 2 high rises\. Sharon rises with it\.$/.test(line)));

  const placed = await run(null, {
    cards: [{ type: 'target', name: 'pillar', mode: 'area', shape: 'cube', size: 1, distance: { form: 'cube', value: 1, within: 2 }, predicate: 'creature' },
      { type: 'effect', effects: [{ kind: 'raiseTerrain', attribute: 'Reason', at: 'pillar' }] }],
    selections: { areaSelections: [{ template: { column: 7, row: 3, width: 1, height: 1 }, targets: [] }] },
    answer: { raised: true, lifted: [] },
  });
  assert.deepEqual(placed.issues, []);
  assert.deepEqual([placed.asked[0].area.column, placed.asked[0].area.row, placed.asked[0].height], [7, 3, 3]);
  assert.equal(placed.asked[0].placementIds, undefined);
  assert.ok(placed.chat.some((line) => /a pillar 3 high rises\.$/.test(line)), 'nobody stood there: nothing more is said');
});

test('nowhere to rise is said in chat', async () => {
  assert.ok((await run([{ kind: 'raiseTerrain' }], { answer: { raised: false } })).chat.some((line) => /no pillar could rise there\.$/.test(line)));
  const noSquare = await run([{ kind: 'raiseTerrain', at: 'pillar' }]);
  assert.equal(noSquare.asked.length, 0);
  assert.ok(noSquare.chat.some((line) => /no square was chosen, so no pillar rose\.$/.test(line)));
});

test('the board builds it of wall blocks and lifts who stands there', () => {
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /raiseTerrain: function \(payload\) \{ return raiseTerrainForAbility\(payload\); \},/);
  assert.match(board, /const cubes = squares\.flatMap\(\(square\) => Array\.from\(\{ length: height \}, \(_, elevation\) => \(\{ \.\.\.square, \.\.\.\(elevation \? \{ elevation \} : \{\}\) \}\)\)\);/, 'one block for each square of height');
  assert.match(board, /createWallOfCubes: createPermanentWallFromSquares,/);
  assert.match(board, /patch: \{ movementMode: 'hover', flightHeight: tops\.get\(placement\.id\) \} \}\]\);\s*await tokenMovementRuntime\.submitPlacementOps\(\[\{ type: 'placement\.update', sceneId, placementId: placement\.id, patch: \{ movementMode: 'ground', flightHeight: null \} \}\]\);/, 'set on top, then landed');
});
