import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { teleportDistance } from '../teleport-choice.js';
import { straightWords } from '../measure-straight.mjs';
import {
  MAX_HEIGHT_STEPS, sameMeasuredSpot, pixelsPerSquare, heightSteps, startHeightLeg, moveHeightLeg, heightLegPoint,
  lockHeightLeg, cancelHeightLeg, atLevel, heightWords, measureLegs, heightLegWords, legLabel,
} from '../measure-height.mjs';

// Brandon, December 1, 2026: "For the measuring tool, if while using the measuring tool, you press z, it creates a
// waypoint and toggles on the z axis until another waypoint is made with the right click. then it begins moving
// horizontally again."
// The arithmetic is in measure-height.mjs and is run here; the Measure tool itself (drag-ruler.js) is run on a page
// stand-in with the 3D view's answers supplied; the 3D view's own wiring is read as text.

const GRID = 64;
const point = (column, row, surfaceElevation = 0, more = {}) => ({ column, row, mapX: (column + 0.5) * GRID, mapY: (row + 0.5) * GRID, surfaceElevation, ...more });
const z = (p) => ({ ...p, z: p.surfaceElevation });

test('a square of height on screen, and the hand and the wheel counted in whole squares', () => {
  assert.equal(pixelsPerSquare({ y: 300 }, { y: 270 }), 30);
  assert.equal(pixelsPerSquare({ y: 300 }, { y: 299 }), 8, 'looking straight down a square of height is hardly any way on screen: 8 pixels a square');
  assert.equal(pixelsPerSquare(null, null), 24, 'no 3D view to ask');
  assert.equal(heightSteps({ startY: 300, pointerY: 210, perSquare: 30 }), 3, 'up the screen is up');
  assert.equal(heightSteps({ startY: 300, pointerY: 360, perSquare: 30 }), -2, 'down the screen is down');
  assert.equal(heightSteps({ startY: 300, pointerY: 290, perSquare: 30 }), 0, 'less than half a square is none');
  assert.equal(heightSteps({ startY: 300, pointerY: 240, perSquare: 30, wheel: 2 }), 4, 'the wheel adds to the hand');
  assert.equal(heightSteps({ startY: 300, pointerY: -90000, perSquare: 30 }), MAX_HEIGHT_STEPS);
  assert.equal(heightSteps({ startY: undefined, pointerY: 100, perSquare: 30, wheel: 1 }), 1, 'the hand not yet seen: the wheel alone');
});

test('Z: a corner where the line has reached, and the leg stands over it', () => {
  const start = point(2, 5), reached = point(6, 5);
  const begun = startHeightLeg({ points: [start], hover: reached, pointerY: 300, maxPoints: 21 });
  assert.deepEqual(begun.points, [start, reached], 'the corner is dropped');
  assert.equal(begun.vertical.dropped, true);
  assert.equal(heightLegPoint(begun.vertical), begun.vertical.anchor, 'nothing raised yet: the corner itself');

  const up = moveHeightLeg(begun.vertical, { pointerY: 210, perSquare: 30 });
  assert.equal(up.steps, 3);
  const end = heightLegPoint(up);
  assert.deepEqual([end.column, end.row, end.surfaceElevation, end.raisedBy, end.air], [6, 5, 3, 3, true]);
  assert.equal(sameMeasuredSpot(end, reached), false, 'the same square higher up is another spot');

  // Pressed where the last corner already is (at the start, or just after a right click): no second corner there.
  const atStart = startHeightLeg({ points: [start], hover: start, pointerY: 300, maxPoints: 21 });
  assert.equal(atStart.points.length, 1);
  assert.equal(atStart.vertical.dropped, false);
  // A point that carries no height takes the ground's.
  assert.equal(startHeightLeg({ points: [], hover: { column: 1, row: 1, mapX: 96, mapY: 96 }, pointerY: 0, ground: () => 4 }).vertical.anchor.surfaceElevation, 4);
  // No room for the corner and the one at the height: Z does nothing.
  const full = Array.from({ length: 20 }, (_, index) => point(index, 0));
  assert.equal(startHeightLeg({ points: full, hover: point(30, 0), pointerY: 0, maxPoints: 21 }), null);
  assert.ok(startHeightLeg({ points: full, hover: full.at(-1), pointerY: 0, maxPoints: 21 }), 'the corner is there already: one more fits');
  assert.equal(startHeightLeg({ points: [], hover: null, pointerY: 0 }), null, 'no line: nothing to do');
});

test('a token as the corner: the leg stands over its space, and is no longer the token', () => {
  const ogre = point(4, 4, 2, { width: 2, height: 2, tokenId: 'ogre', tokenName: 'Ogre' });
  const begun = startHeightLeg({ points: [point(0, 4)], hover: ogre, pointerY: 100 });
  const end = heightLegPoint(moveHeightLeg(begun.vertical, { pointerY: 40, perSquare: 20 }));
  assert.deepEqual([end.width, end.height, end.surfaceElevation, end.tokenId, end.tokenName], [2, 2, 5, undefined, undefined]);
  assert.deepEqual(measureLegs([z(ogre), z(end)]).legs, [{ across: 0, rise: 3, distance: 3 }], 'straight up from its own space');
});

test('the up-and-down leg is counted as a teleport is priced: whichever is more, across or up and down', () => {
  const a = point(2, 5), b = point(6, 5), up = point(6, 5, 3), across = point(9, 7, 3);
  const { legs, total } = measureLegs([a, b, up, across].map(z));
  assert.deepEqual(legs.map((leg) => leg.distance), [4, 3, 3]);
  assert.equal(total, 10, 'the total is the legs added up, the height leg with them');
  assert.equal(legs[1].distance, teleportDistance(b, up, 0, 3), 'straight up 3 is 3');
  assert.equal(legs[2].distance, teleportDistance(up, across, 3, 3));
  assert.deepEqual(legs.map(legLabel), ['4', '3 up', '3'], 'the upright leg says which way');
  assert.equal(legLabel({ across: 0, rise: -2, distance: 2 }), '2 down');
  assert.equal(legLabel({ across: 0, rise: 0, distance: 0 }), '0');
  assert.equal(heightWords(3), '3 up'); assert.equal(heightWords(-1), '1 down'); assert.equal(heightWords(0), '0 up');
  assert.equal(heightLegWords([a, b, up].map(z), 3).text, '7 squares · 3 up', 'the running total, then the height');
  assert.equal(heightLegWords([a, b].map(z), 0).text, '4 squares · 0 up', 'on the Z axis, nothing raised yet');
  assert.equal(heightLegWords([z(a)], 0).text, '0 squares · 0 up', 'Z at the very start');
  assert.equal(heightLegWords([z(a), z(point(2, 5, -1))], -1).text, '1 square · 1 down');
});

test('a right click keeps the height, and the line goes on across level at it', () => {
  const start = point(2, 5), reached = point(6, 5);
  const begun = startHeightLeg({ points: [start], hover: reached, pointerY: 300 });
  const raised = moveHeightLeg(begun.vertical, { pointerY: 210, perSquare: 30 });
  const kept = lockHeightLeg({ points: begun.points, vertical: raised, ground: () => 0 });
  assert.equal(kept.points.length, 3);
  assert.equal(kept.level, 3);
  assert.equal(kept.hover, kept.points.at(-1));

  // Across again: the square under the pointer at that height, a point in the air on no floor.
  const on = atLevel(point(9, 7, 0, { levelId: 'level-0', surfaceId: 'roof-1' }), kept.level, { ground: () => 0, last: kept.points.at(-1) });
  assert.deepEqual([on.column, on.row, on.surfaceElevation, on.raisedBy, on.air, on.levelId, on.surfaceId], [9, 7, 3, 3, true, undefined, undefined]);
  assert.equal(measureLegs([...kept.points, on].map(z)).total, 4 + 3 + 3);
  // Over ground that rises, the line stays level: it is the height that is kept, not the gap above the ground.
  assert.equal(atLevel(point(9, 7, 2), 3, { ground: () => 2 }).surfaceElevation, 3);
  // Back over the corner's own square it is that corner, so no leg of nought is drawn.
  assert.equal(atLevel(point(6, 5), kept.level, { ground: () => 0, last: kept.points.at(-1) }), kept.points.at(-1));
  // A token under the pointer is measured to as it stands.
  const goblin = point(9, 7, 0, { tokenId: 'goblin' });
  assert.equal(atLevel(goblin, 3, { ground: () => 0 }), goblin);
  assert.equal(atLevel(reached, null), reached, 'no height kept: what the pointer is over');

  // Nothing raised: no new corner, and the level stays as it was.
  const flat = lockHeightLeg({ points: begun.points, vertical: begun.vertical, level: 5 });
  assert.equal(flat.points, begun.points); assert.equal(flat.level, 5);
  // Brought back down to the ground: the line follows what the pointer is over again.
  const again = startHeightLeg({ points: kept.points, hover: on, pointerY: 300 });
  const down = lockHeightLeg({ points: again.points, vertical: moveHeightLeg(again.vertical, { pointerY: 390, perSquare: 30 }), level: 3, ground: () => 0 });
  assert.equal(down.points.at(-1).surfaceElevation, 0);
  assert.equal(down.level, null);
  assert.equal(straightWords([z(point(0, 0, 3)), z(heightLegPoint(moveHeightLeg(again.vertical, { pointerY: 360, perSquare: 30 })))]).text, '9 squares · 9 across · 2 down', 'down to a point in the air is not a fall');
});

test('Z again before the right click puts the leg away, with the corner Z dropped', () => {
  const start = point(2, 5), reached = point(6, 5);
  const begun = startHeightLeg({ points: [start], hover: reached, pointerY: 300 });
  const back = cancelHeightLeg({ points: begun.points, vertical: moveHeightLeg(begun.vertical, { pointerY: 100, perSquare: 30 }) });
  assert.deepEqual(back.points, [start]);
  assert.deepEqual(back.hover, reached, 'the line is back where it was');
  // A corner that was there before Z stays.
  const atStart = startHeightLeg({ points: [start], hover: start, pointerY: 300 });
  assert.equal(cancelHeightLeg({ points: atStart.points, vertical: atStart.vertical }).points.length, 1);
});

test('the wheel adds to the hand, and turning or pulling the view changes no height', () => {
  const begun = startHeightLeg({ points: [point(2, 5)], hover: point(6, 5), pointerY: 300 });
  let leg = moveHeightLeg(begun.vertical, { pointerY: 240, perSquare: 30 });
  leg = moveHeightLeg(leg, { perSquare: 30, wheel: 2 });
  assert.equal(leg.steps, 4, 'two by hand, two notches');
  leg = moveHeightLeg(leg, { perSquare: 30, wheel: -1 });
  assert.equal(leg.steps, 3);
  // The view is pulled with the right button: the hand goes a long way, the height stays, and carries on from there.
  leg = moveHeightLeg(leg, { pointerY: 500, perSquare: 30, gesture: true });
  assert.equal(leg.steps, 3);
  leg = moveHeightLeg(leg, { pointerY: 470, perSquare: 30 });
  assert.equal(leg.steps, 4, 'one more square up from where the pull left the hand');
});

// The Measure tool itself, on a page stand-in. The 3D view answers a pointer with the square under it (ten pixels a
// square here), has no ground above the top of the page, and draws a square of height twenty pixels tall.
const dom = new JSDOM(`<div id="vtt-distance-ruler" hidden><span class="vtt-board__ruler-value"></span></div>
 <button data-action="measure-distance"></button><input id="chat">
 <div id="vtt-board-canvas"><div id="vtt-map-surface"><div id="vtt-map-transform"></div></div></div>`);
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.getComputedStyle = dom.window.getComputedStyle;
globalThis.requestAnimationFrame = () => 0;
document.elementsFromPoint = () => [];
const planes = [];
window.vtt3dActive = true;
window.terrainContext = () => ({ view: { gridSize: GRID, gridOffsets: { left: 0, right: 0, top: 0, bottom: 0 }, mapPixelSize: { width: GRID * 40, height: GRID * 40 } } });
window.terrainPrototype = { heightAt: () => 0 };
window.vtt3d = {
  active: true,
  clientToMap(clientX, clientY, { plane = null } = {}) {
    if (plane !== null) planes.push(plane);
    if (clientY < 0) return null;
    return { x: clientX / 10 * GRID, y: clientY / 10 * GRID, height: plane ?? 0, levelId: plane === null ? 'level-0' : null, surfaceId: null, rampId: null };
  },
  helpers: { project: (p) => ({ x: p.x * 10, y: 500 - p.z * 20 }) },
};
const ruler = await import('../drag-ruler.js');
ruler.mountDragRuler();
const surface = document.getElementById('vtt-map-surface');
const pointer = (type, clientX, clientY, more = {}) => {
  const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: 0, clientX, clientY, ...more });
  Object.defineProperty(event, 'pointerId', { value: 1 });
  surface.dispatchEvent(event);
  return event;
};
const key = (name, more = {}, target = document.body) => {
  const event = new window.KeyboardEvent('keydown', { key: name, code: name.length === 1 ? `Key${name.toUpperCase()}` : name, bubbles: true, cancelable: true, ...more });
  target.dispatchEvent(event);
  return event;
};
const shown = () => ruler.getCurrentMeasurementPresentation();
const words = () => document.querySelector('.vtt-board__ruler-value').textContent;
const nodes = () => shown().nodes.map((node) => [node.x, node.y, node.z]);
// A click on (2,5), and the line follows the pointer.
const beginLine = () => { pointer('pointerdown', 25, 55, { buttons: 1 }); pointer('pointerup', 25, 55); };

test('the Measure tool: Z, up and down by hand, a right click, and across again', () => {
  ruler.setMeasureModeActive(true);
  assert.equal(key('z').defaultPrevented, false, 'no line being measured: Z is left alone');
  assert.equal(shown(), null);

  beginLine();
  pointer('pointermove', 65, 55);
  assert.equal(words(), '4 squares');

  const press = key('z');
  assert.equal(press.defaultPrevented, true, 'the key is the tool\'s own while it measures');
  assert.equal(words(), '4 squares · 0 up', 'on the Z axis: said at once');
  assert.deepEqual(nodes(), [[2.5, 5.5, 0], [6.5, 5.5, 0]], 'a corner where the line had reached');

  // Up the screen, off the top of the map where there is no ground: the height still follows the hand.
  pointer('pointermove', 300, -5);
  assert.equal(words(), '7 squares · 3 up');
  assert.deepEqual(nodes(), [[2.5, 5.5, 0], [6.5, 5.5, 0], [6.5, 5.5, 3]], 'an upright line over the corner');
  assert.deepEqual(shown().pieces[0].points.at(-1), { x: 6.5, y: 5.5, z: 3 });
  assert.deepEqual(shown().legs.map((leg) => leg.text), ['4', '3 up'], 'its length is written beside it');
  assert.equal(shown().total.text, '7 squares · 3 up');
  assert.equal(ruler.getCurrentMeasurementCost().distance, 7);

  // A key held down repeats: it does not toggle the axis off and on.
  assert.equal(key('z', { repeat: true }).defaultPrevented, true);
  assert.equal(words(), '7 squares · 3 up');
  // Z and the wheel: a square a notch, on top of the hand.
  assert.equal(ruler.nudgeMeasureHeight(1), true);
  assert.equal(words(), '8 squares · 4 up');
  ruler.nudgeMeasureHeight(-1);
  // The view pulled with the right button changes no height.
  pointer('pointermove', 300, 200, { buttons: 2 });
  assert.equal(words(), '7 squares · 3 up');

  // Ctrl+Z is undo, not the tool's.
  assert.equal(key('z', { ctrlKey: true }).defaultPrevented, false);
  assert.equal(words(), '7 squares · 3 up');

  assert.equal(ruler.addMeasureToolNode(), true, 'the right click is taken');
  assert.deepEqual(nodes(), [[2.5, 5.5, 0], [6.5, 5.5, 0], [6.5, 5.5, 3]], 'a corner at that height');
  planes.length = 0;
  pointer('pointermove', 95, 75);
  assert.deepEqual(planes, [3], 'the square is taken from a flat sheet at that height');
  assert.equal(words(), '10 squares · 3 up', 'across again, level, the height leg in the total');
  assert.deepEqual(nodes().at(-1), [9.5, 7.5, 3]);
  assert.deepEqual(shown().legs.map((leg) => leg.text), ['4', '3 up', '3']);

  // The next click ends it there.
  pointer('pointerdown', 95, 75, { buttons: 1 });
  assert.equal(ruler.isMeasureToolMeasuring(), false);
  assert.equal(words(), '10 squares · 3 up');
  assert.equal(key('z').defaultPrevented, false, 'the line is finished: Z is left alone again');
});

test('the Measure tool: Z again takes the leg back, Escape drops the line, a click ends it at the height shown', () => {
  beginLine();
  pointer('pointermove', 65, 55);
  key('z');
  pointer('pointermove', 65, 15);
  assert.equal(words(), '6 squares · 2 up');
  key('Z');
  assert.equal(words(), '4 squares', 'back as it was before Z');
  assert.deepEqual(nodes(), [[2.5, 5.5, 0], [6.5, 5.5, 0]]);
  assert.equal(shown().legs.length, 0, 'the corner Z dropped is gone with it');
  pointer('pointermove', 75, 55);
  assert.equal(words(), '5 squares', 'and the line follows the pointer across again');

  // Z, raised, then a click with the pointer over no ground: the line ends at the height it shows.
  key('z');
  pointer('pointermove', 75, -5);
  assert.equal(words(), '8 squares · 3 up');
  pointer('pointerdown', 75, -5, { buttons: 1 });
  assert.equal(ruler.isMeasureToolMeasuring(), false);
  assert.deepEqual(nodes().at(-1), [7.5, 5.5, 3]);
  assert.equal(words(), '8 squares · 3 up');

  // Escape while on the Z axis drops the whole line, as it does any line being measured; the next one starts across.
  beginLine();
  key('z');
  assert.equal(words(), '0 squares · 0 up');
  pointer('pointermove', 25, 15);
  assert.equal(words(), '2 squares · 2 up', 'straight up from the start');
  key('Escape');
  assert.equal(shown(), null);
  assert.equal(ruler.isMeasureModeActive(), true, 'the tool stays out');
  beginLine();
  pointer('pointermove', 55, 55);
  assert.equal(words(), '3 squares');
  key('Escape');

  // Typing a z in a text box is typing.
  beginLine();
  assert.equal(key('z', {}, document.getElementById('chat')).defaultPrevented, false);
  assert.equal(shown(), null, 'no leg was started');
  // Shift drops a corner as a right click does: on the Z axis, the height.
  key('z');
  pointer('pointermove', 25, 35);
  key('Shift');
  pointer('pointermove', 45, 55);
  assert.equal(words(), '3 squares · 1 up');
  ruler.setMeasureModeActive(false);
});

test('the 3D view: Z and the wheel, the right click, and nothing left to do when Z is let go', () => {
  const integration = readFileSync(new URL('../../../../board3d/integration.mjs', import.meta.url), 'utf8');
  const source = readFileSync(new URL('../drag-ruler.js', import.meta.url), 'utf8');
  assert.match(integration, /if\(!zHeld\|\|!\(lift\|\|isMeasureToolMeasuring\(\)\)\)return false;[\s\S]{0,400}return nudgeMeasureHeight\(notches\);/, 'Z held and the wheel is the height');
  assert.match(integration, /if\(!drag\?\.moved&&!clickMoveTokenId\)return addMeasureToolNode\(\);/, 'the right click is the tool\'s corner');
  assert.match(integration, /if\(e\.key==='z'\|\|e\.key==='Z'\)\{zHeld=false;if\(zTap\)\{clearTimeout\(zTap\);zTap=null;aimHigher\(\);\}else if\(lift\?\.from\)endLift\(true,true\);\}/, 'letting Z go leaves the line on the Z axis');
  assert.doesNotMatch(integration + source, /endMeasureHeightNudge|heightOffset|heightNodeDropped/);
  // The key: plain Z only, only while a line is being measured, and never passed on.
  assert.match(source, /if \(\(event\.key === 'z' \|\| event\.key === 'Z'\) && !event\.ctrlKey && !event\.metaKey && !event\.altKey\s+&& state\.measuring && state\.mode === 'pointer'\s+&& !event\.target\?\.closest\?\.\('input,textarea,select,\[contenteditable\],dialog,\[role="dialog"\]'\)\) \{\s+event\.preventDefault\(\);\s+event\.stopPropagation\(\);\s+if \(!event\.repeat\) toggleHeightLeg\(state\);/);
  // The key reaches the board only when the board has the keyboard. The tool's press goes no further, so it gives the
  // board the keyboard itself: pressed from the Table's side rail, the keyboard was still with that button
  // (December 2, 2026: Z, Shift and Escape did nothing to the line).
  assert.match(source, /function pressMeasure\(state, event, snapPoint\) \{\s+event\.preventDefault\(\);\s+event\.stopPropagation\(\);\s+giveBoardTheKeyboard\(\);/);
  assert.match(source, /function giveBoardTheKeyboard\(\) \{\s+const board = document\.getElementById\('vtt-board-canvas'\);\s+if \(!board \|\| document\.activeElement === board\) return;\s+try \{\s+board\.focus\(\{ preventScroll: true \}\);/);
  // The upright line is drawn by the same route drawing as any leg: a piece through the corners, each with its height.
  assert.match(source, /pieces: \[\{ points: nodes, color: '#111111' \}\],/);
  assert.match(source, /legs: nodes\.length > 2 \? words\.legs\.map\(\(leg, index\) => \(\{ text: legLabel\(leg\), at: middle\(nodes\[index\], nodes\[index \+ 1\]\) \}\)\) : \[\],/);
  // Only the one measuring sees it: nothing here is sent anywhere.
  assert.doesNotMatch(readFileSync(new URL('../measure-height.mjs', import.meta.url), 'utf8'), /sync|publish|boardState|window|document/);
});
