import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { breakableThings, breakThingsAtHeight, thingAt, toggleBreak } from '../break-tool.mjs';
import { moveQuestionText } from '../move-question.js';

// Brandon, November 10, 2026, two things:
// 1. "Dont ever ... tell me i cant go somewhere ... do not stop the gm from making this move ever! i need to se the
//    monster there, so let me set it there." A walk that does not reach the picked spot is put there as a teleport:
//    the Director is not asked, a player is asked "Put it there / Cancel".
// 2. "in the map edits tools, i need a new button ... that allows me to break or unbreak a square. So i can see
//    breakable squares outlined, and i can click to break one or unbreak one."

const ring = (id, x, y, material, extra = {}) => {
  const nodes = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]].map(([a, b], i) => ({ id: `${id}:p${i}`, x: a, y: b }));
  const segments = nodes.map((n, i) => ({ id: `${id}:${i}`, a: n.id, b: nodes[(i + 1) % 4].id, material, object: id, ...extra }));
  return { nodes, segments };
};

test('breakable things: an object is one thing, a lone wall piece another; walls with no material are not listed', () => {
  const crate = ring('crate', 4, 4, 'wood'), rock = ring('rock', 8, 8, undefined);
  const model = { nodes: [...crate.nodes, ...rock.nodes, { id: 'w1', x: 0, y: 0 }, { id: 'w2', x: 2, y: 0 }],
    segments: [...crate.segments, ...rock.segments.map(({ material, ...e }) => e), { id: 'wall-a', a: 'w1', b: 'w2', material: 'stone' }] };
  const things = breakableThings(model);
  assert.deepEqual(things.map((t) => t.key).sort(), ['object:crate', 'wall:wall-a']);
  const crateThing = things.find((t) => t.key === 'object:crate');
  assert.equal(crateThing.edges.length, 4); assert.equal(crateThing.closed, true); assert.equal(crateThing.broken, false);
  assert.equal(thingAt(things, { x: 4.5, y: 4.5 })?.key, 'object:crate', 'a click inside the crate');
  assert.equal(thingAt(things, { x: 1, y: 0.2 })?.key, 'wall:wall-a', 'a click by the wall');
  assert.equal(thingAt(things, { x: 20, y: 20 }), null, 'nothing there');
});

test('Break shows and picks just the floors between Height (inclusive) and the board cutaway', () => {
  const points = [{x:1,y:1},{x:2,y:1},{x:2,y:2},{x:1,y:2}];
  const roofs = [-2, 0, 3, 6].map(height => ({kind:'floor', id:'floor'+height, material:'wood', height, points,
    broken: height === 0 ? ['1,1'] : []}));
  const all = breakableThings({roofs});
  const visible = breakThingsAtHeight(all, 3, undefined, 6);
  assert.deepEqual(visible.map(t => t.heights), [[3]], 'one line per flat edge at the exact threshold');
  assert.equal(thingAt(visible, {x:1.5,y:1.5,z:3}).plate, 'floor3');
  assert.deepEqual(breakThingsAtHeight(all, 3.01).map(t => t.height), [6]);
  assert.equal(breakThingsAtHeight(all, 7).length, 0);
  assert.equal(breakThingsAtHeight(all, -2).length, 4);
  assert.equal(breakThingsAtHeight(all, 0)[0].broken, true, 'lower repair targets come back when Height is lowered');
});

test('Break hides lower wall and cube edges without cutting up the saved object', () => {
  const crate = ring('crate', 1, 1, 'wood', {base:0, height:2, baseMode:'ground', topMode:'follow'});
  const wall = { id:'stack', type:'wall', wallColor:'gray', squares:[{column:3,row:1},{column:3,row:1,elevation:2,broken:true}] };
  const ground = () => 4, all = breakableThings(crate, [wall], {}, ground);
  const [visible, cube, hole] = breakThingsAtHeight(all, 5, ground);
  assert.deepEqual(visible.lines.map(line => line[2]), [[6],[6],[6],[6]]);
  assert.deepEqual(cube.heights, [5]);
  assert.deepEqual(hole.heights, [6]);
  assert.equal(breakThingsAtHeight(all, 6.1, ground).length, 0);
  assert.equal(toggleBreak(crate, visible), true);
  assert.ok(crate.segments.every(edge => edge.broken));
});

test('a click breaks a standing thing whole and mends a broken one', () => {
  const crate = ring('crate', 4, 4, 'wood'), model = { nodes: crate.nodes, segments: crate.segments };
  assert.equal(toggleBreak(model, breakableThings(model)[0]), true);
  assert.ok(model.segments.every((e) => e.broken === true));
  assert.equal(toggleBreak(model, breakableThings(model)[0]), false);
  assert.ok(model.segments.every((e) => !('broken' in e)));
  model.segments[0].broken = true; // one piece broken by a push: the click breaks the rest
  assert.equal(toggleBreak(model, breakableThings(model)[0]), true);
  assert.ok(model.segments.every((e) => e.broken === true));
});

test('the Break picker includes standing and broken wall cubes, preserving their template and elevation', () => {
  const wall = { id: 'practice-stone', type: 'wall', wallColor: 'gray', squares: [
    {column: 13, row: 7}, {column: 13, row: 7, elevation: 2, broken: true}, {column: 13, row: 8}
  ] };
  const fire = { ...wall, id: 'fire', wallColor: 'red' };
  const things = breakableThings({}, [wall, fire], {}, () => 4);
  assert.equal(things.length, 3);
  assert.equal(thingAt(things, {x: 13.5, y: 7.5, z: 5}).cubeKey, '13,7,0');
  const damaged = thingAt(things, {x: 13.5, y: 7.5, z: 6});
  assert.equal(damaged.templateId, wall.id);
  assert.equal(damaged.cubeKey, '13,7,2');
  assert.equal(damaged.broken, true);
  assert.equal(thingAt(things, {x: 13.5, y: 8, z: 5}).cubeKey, '13,8,0');
});

test('the Break button is in the Edits panel, for the Director, and draws in 2D and 3D', () => {
  const walls = readFileSync(new URL('../wall-prototype.js', import.meta.url), 'utf8');
  assert.match(walls, /breakButton\.dataset\.action='map-break'/);
  assert.match(walls, /board3d\(\)\?\.setOverlay\?\.\('break',list\);/);
  assert.match(walls, /if\(!breaking\|\|!context\?\.isGM\|\|storedError\|\|event\.button!==0\)return;consume\(event\);/);
  assert.match(walls, /toggleBreak\(model,thing\);change\(before\);/, 'saved like any wall edit, so Undo takes it back');
  assert.match(walls, /editor\.portals\(\);drawBreak\(\);/);
  const panel = readFileSync(new URL('../edit-tools.js', import.meta.url), 'utf8');
  assert.match(panel, /const breakTool=\$\('\[data-action="map-break"\]'\);if\(breakTool\)\{breakTool\.hidden=false;tools\.append\(breakTool\);/);
});

test('a walk that does not get there is never refused: the Director\'s token is put there; a player is asked', () => {
  assert.deepEqual(moveQuestionText({ kind: 'place' }), { title: "Can't walk there.", lines: [], answers: [['place', 'Put it there'], ['cancel', 'Cancel']] });
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  assert.doesNotMatch(board, /const reason='The walking route does not reach the picked surface\. Follow its stairs or vine, or choose teleport\.';/);
  assert.match(board, /if\(!isGmUser\(\)\)\{[\s\S]{0,300}askMoveQuestion\(\{kind:'place'\},\{anchor\}\);/);
  assert.match(board, /movementKind='teleport';waypoints=\[\];ruler\.splice\(1,ruler\.length-2\);/);
  assert.match(board, /blocked=isGmUser\(\)\?'Can’t walk there: let go and it is put there\.'/);
});
