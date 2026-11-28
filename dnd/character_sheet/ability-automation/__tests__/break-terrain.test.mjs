import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';
import { offerThings, pickLimit, togglePick, breakIds, thingName, brokenSummary, overlayLines } from '../../../vtt/assets/js/ui/ability-break-picker.mjs';
import { thingAt } from '../../../vtt/assets/js/ui/break-tool.mjs';

// An ability destroys pieces of the map (Brandon, November 26, 2026: "expose all the breakable walls that are visible
// around him and he can click x amount to destroy"). The recipe says how many, how far and what kind; the board
// outlines what can break and breaks what is picked.

async function run(effects, { answer = { broke: true, count: 2, summary: '2 floor squares' }, areas = false } = {}) {
  const asked = [];
  const harness = await createAbilityAutomationHarness({});
  try {
    const cards = areas
      ? [{ type: 'target', name: 'pit', mode: 'area', shape: 'cube', size: 3, distance: { form: 'cube', value: 3, within: 10 }, predicate: 'enemy' }, { type: 'effect', effects }]
      : [{ type: 'effect', target: 'self', effects }];
    const automation = { schema: 'ability-automation/v3', keywords: ['Earth', 'Magic'], cards };
    const validation = harness.validateAutomation(automation, { strict: false });
    const result = await harness.runAutomation({
      automation, action: { id: 'a', name: 'Instantaneous Excavation' }, hero: { name: 'Zepha', resource: { value: 0 } }, heroName: 'Zepha',
      sourcePlacement: { id: 'zepha', name: 'Zepha' },
      ...(areas ? { areaSelections: [{ template: { column: 4, row: 6, width: 3, height: 3 }, targets: [] }] } : {}),
      contextOverrides: { breakTerrain: async (payload) => { asked.push(payload); return answer; } },
    });
    return { asked, issues: validation.issues, normalized: validation.normalized, chat: result.calls.postChat.map((entry) => entry.message) };
  } finally { harness.close(); }
}

test('the recipe says how many, how far and what kind; the board is asked once', async () => {
  const { asked, issues, normalized, chat } = await run([{ kind: 'breakTerrain', count: 2, within: 10, what: 'floor', label: 'Open the ground' }]);
  assert.deepEqual(issues, []);
  assert.deepEqual(normalized.cards[0].effects[0], { kind: 'breakTerrain', count: 2, within: 10, what: 'floor', label: 'Open the ground' });
  assert.deepEqual(asked, [{ sourceId: 'zepha', count: 2, within: 10, what: 'floor', title: 'Open the ground' }]);
  assert.ok(chat.some((line) => line === 'Zepha - Instantaneous Excavation: destroys 2 floor squares.'), chat.join(' | '));
});

test('defaults: one piece of any kind beside the user; odd words are tidied', async () => {
  const { normalized, asked } = await run([{ kind: 'breakTerrain' }, { kind: 'breakTerrain', count: 'ALL', within: -4, what: 'ceiling' }]);
  assert.deepEqual(normalized.cards[0].effects, [{ kind: 'breakTerrain', count: 1, within: 1, what: 'any' }, { kind: 'breakTerrain', count: 'all', within: 0, what: 'any' }]);
  assert.equal(asked[0].title, 'Instantaneous Excavation', 'the window is named for the ability when the recipe gives no label');
});

test('nothing in reach, a cancel and a failed save are said in chat, never an error', async () => {
  assert.ok((await run([{ kind: 'breakTerrain' }], { answer: { none: true } })).chat.some((line) => /nothing in reach can be destroyed\.$/.test(line)));
  assert.ok((await run([{ kind: 'breakTerrain' }], { answer: { cancelled: true } })).chat.some((line) => /nothing was destroyed\.$/.test(line)));
  assert.ok((await run([{ kind: 'breakTerrain' }], { answer: { broke: false } })).chat.some((line) => /nothing was destroyed\.$/.test(line)));
});

test('with an area, everything breakable in the placed area goes and nothing is picked', async () => {
  const { asked, issues, normalized } = await run([{ kind: 'breakTerrain', area: 'pit', what: 'floor' }], { areas: true, answer: { broke: true, summary: '9 floor squares' } });
  assert.deepEqual(issues, []);
  assert.deepEqual(normalized.cards[1].effects[0], { kind: 'breakTerrain', count: 'all', within: 0, what: 'floor', area: 'pit' });
  assert.equal(asked.length, 1);
  assert.deepEqual([asked[0].area.column, asked[0].area.row, asked[0].area.width, asked[0].area.height], [4, 6, 3, 3]);
});

// ---- the picker's own arithmetic ----
const fromServer = [
  { key: 'wall:stone-wall', kind: 'wall', ids: ['stone-wall'], lines: [[[3, 0], [3, 1]]], baseMode: 'terrain', base: 0, height: 2, box: [3, 0, 3, 1] },
  { key: 'object:crate', kind: 'wall', ids: ['c1', 'c2', 'c3', 'c4'], lines: [[[6, 6], [7, 6]], [[7, 6], [7, 7]], [[7, 7], [6, 7]], [[6, 7], [6, 6]]], baseMode: 'fixed', base: 0, height: 1, box: [6, 6, 7, 7] },
  { key: 'square:deck@6,1', kind: 'floor', ids: ['deck@6,1'], lines: [], baseMode: 'fixed', base: 4, height: 0, box: [6, 1, 7, 2] },
  { key: 'group:template-cube:summoned:10,5,0', kind: 'cube', ids: ['template-cube:summoned:10,5,0:edge:0', 'template-cube:summoned:10,5,0:edge:1'], lines: [], baseMode: 'fixed', base: 0, height: 1, box: [10, 5, 11, 6] },
  { key: 'bad', ids: [] },
];

test('the server\'s pieces become things the board can outline and click', () => {
  const things = offerThings(fromServer);
  assert.equal(things.length, 4, 'a piece with nothing to break is dropped');
  const [wall, crate, deck, cube] = things;
  assert.equal(wall.closed, false, 'a lone wall is clicked near its line');
  assert.equal(crate.closed, true, 'an object closes round on itself');
  assert.deepEqual([deck.plate, deck.lines.length, deck.height], [true, 4, 4], 'a floor square is outlined at its plate\'s height');
  assert.deepEqual([cube.templateId, cube.cubeKey], ['summoned', '10,5,0']);
  // The Break tool's own hit test reads them.
  assert.equal(thingAt(things.filter((t) => !t.templateId), { x: 6.5, y: 1.5, z: 4 })?.key, 'square:deck@6,1');
  assert.equal(thingAt(things.filter((t) => !t.templateId), { x: 3.1, y: 0.5 })?.key, 'wall:stone-wall');
  assert.equal(thingAt(things.filter((t) => !t.templateId), { x: 20, y: 20 }), null);
  assert.equal(thingName(deck), 'Floor square at 6, 1');
  assert.equal(thingName(cube), 'Wall block at 10, 5');
});

test('picking: up to the count, a second click lets go, one replaces one', () => {
  const things = offerThings(fromServer);
  assert.equal(pickLimit(2, things), 2);
  assert.equal(pickLimit('all', things), 4);
  assert.equal(pickLimit(9, things), 4, 'never more than there is');
  let picked = togglePick([], 'a', 2);
  picked = togglePick(picked, 'b', 2);
  assert.deepEqual(togglePick(picked, 'c', 2), ['a', 'b'], 'full: a third is not taken');
  assert.deepEqual(togglePick(picked, 'a', 2), ['b'], 'a second click lets go');
  assert.deepEqual(togglePick(['a'], 'b', 1), ['b'], 'with room for one, the new pick replaces it');
  const chosen = ['object:crate', 'square:deck@6,1'];
  assert.deepEqual(breakIds(things, chosen), ['c1', 'c2', 'c3', 'c4', 'deck@6,1']);
  assert.equal(brokenSummary(things, chosen), '1 wall and 1 floor square');
  assert.equal(brokenSummary(things, ['square:deck@6,1']), '1 floor square');
  const lines = overlayLines(things, ['square:deck@6,1'], 'wall:stone-wall', () => 2);
  assert.ok(lines.some((line) => line.color === '#4ade80' && line.points[0].z > 4), 'picked: green, at the floor\'s height');
  assert.ok(lines.some((line) => line.color === '#ffffff' && Math.abs(line.points[0].z - 4.03) < 1e-9), 'a wall that follows the ground is outlined on the ground under it (2) plus its height (2)');
});

test('wired from the recipe to the server, and the Director\'s page drops who stood on a broken floor', () => {
  const read = (relative) => readFileSync(new URL(relative, import.meta.url), 'utf8');
  const board = read('../../../vtt/assets/js/ui/board-interactions.js');
  assert.match(board, /breakTerrain: function \(payload\) \{ return breakTerrainForAbility\(payload\); \},/);
  assert.match(board, /const picked = area \? things\.map\(\(thing\) => thing\.key\) : await openBreakPicker\(/);
  assert.match(read('../../../vtt/assets/js/ui/character-summary-panel.js'), /window\.VTTBoardCallbacks\.breakTerrain\(payload\)/);
  assert.match(read('../../../vtt/assets/js/ui/monster-ability-runner-glue.js'), /breakTerrain: board\.breakTerrain,/);
  // As each confirmed map change is applied, not from the drawing loop (which stops while the window is hidden).
  assert.match(board, /if \(changeSet\.environment\) dropOnNewlyBrokenFloor\(\{ noteOnly: true \}\);[\s\S]{0,400}if \(changeSet\.environment\) dropOnNewlyBrokenFloor\(\);/, 'as each confirmed map change is applied');
  assert.match(board, /const fresh = \[\.\.\.now\]\.filter\(\(name\) => !before\.has\(name\)\);\s*if \(fresh\.length\) window\.vttDropFromBrokenFloor\(fresh, sceneId\)/);
  assert.match(board, /if \(droppingThroughFloor\.has\(dropKey\)\) continue;/, 'told twice, dropped once');
  assert.match(read('../../../vtt/api/v2/ability-break.php'), /abilityBreakOffer\(/);
});
