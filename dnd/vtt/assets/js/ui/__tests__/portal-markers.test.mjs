import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readFile } from 'node:fs/promises';
import { portalVisible, portalAnchorVisible } from '../portal-visibility.mjs';

globalThis.indexedDB = { open: () => ({}) };
const { createWallEditor } = await import('../wall-editor.mjs');

function fixture(isGM = false) {
  const dom = new JSDOM('<html class="height-vision-active"><body><div id="map"></div><aside hidden><footer></footer></aside></body></html>');
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  const model = {
    nodes: [{ id: 'a', x: 2, y: 0 }, { id: 'b', x: 2, y: 3 }, { id: 'c', x: 4, y: 0 }, { id: 'd', x: 4, y: 3 }],
    segments: [{ id: 'near-door', a: 'a', b: 'b', interaction: 'door' }, { id: 'far-window', a: 'c', b: 'd', interaction: 'window' }], roofs: [],
  };
  window.vtt3d = { active: true, overlayHost: document.querySelector('#map') };
  const context = { isGM, view: { gridSize: 50, scale: 1, gridOffsets: {} } };
  const editor = createWallEditor({ panel: document.querySelector('aside'), transform: document.querySelector('#map'), selected: () => [], model: () => model,
    context: () => context, projected: p => ({ x: p.x * 50, y: p.y * 50 }), groundAt: () => 0, change() {}, render() {}, copyWalls: value => structuredClone(value) });
  return { editor, model, context };
}

test('door and window controls attach to the 3D doorways with role-specific permissions', () => {
  const {editor, model, context} = fixture();
  editor.portals();
  const door = window.vtt3d.overlayHost.querySelector('[data-portal-id="near-door"]');
  const pane = window.vtt3d.overlayHost.querySelector('[data-portal-id="far-window"]');
  assert.equal(door.disabled, false);
  assert.equal(pane.disabled, true);
  assert.equal(door.dataset.vtt3dAnchor.split(',').length, 3);
  assert.equal(door.style.visibility, 'hidden');
  model.segments[1].secret = true;
  editor.portals();
  assert.equal(document.querySelector('[data-portal-id="far-window"]'), null);
  context.isGM = true;
  editor.portals();
  assert.match(document.querySelector('[data-portal-id="far-window"]').dataset.portalKind, /^secret-/);
});

test('camera-projected door markers follow native player sight, including startup and whole-map view', () => {
  const visible = (sight, active = true) => portalAnchorVisible(false, sight, active, 2, 1.5);
  assert.equal(visible(undefined), false);
  assert.equal(visible(() => null), false);
  assert.equal(visible(() => null, false), true);
  assert.equal(visible(() => false), false);
  assert.equal(visible((x, y) => x === 2 && y === 1.5), true);
  assert.equal(portalAnchorVisible(true, () => false, true, 2, 1.5), true);
});

test('portal markers require matching vertical range even when their face is unobstructed', () => {
  const geometry = { a: { x: 2, y: 0 }, b: { x: 2, y: 3 }, base: 2, top: 4, viewer: { x: .5, y: 1.5 }, eye: 1, sight: () => true };
  assert.equal(portalVisible({ ...geometry, ground: 0 }), false);
  assert.equal(portalVisible({ ...geometry, ground: 1.75, eye: 2.75 }), true, 'A visible raised doorway is not hidden by a small exterior height gap.');
  assert.equal(portalVisible({ ...geometry, ground: 2, eye: 3 }), true);
  assert.equal(portalVisible({ ...geometry, ground: 4, eye: 5 }), false);
});

test('manual healing/damage token selection bypasses portals and cancel restores their normal hit area', async () => {
  const { editor } = fixture(true);
  editor.portals();
  const surface = document.querySelector('#map');
  const portal = document.querySelector('[data-portal-id="near-door"]');
  assert.equal(window.getComputedStyle(portal).pointerEvents, 'auto');
  const source = await readFile(new URL('../board-interactions.js', import.meta.url), 'utf8');
  // Exercise the production picker lifecycle without mounting the whole board.
  const begin = source.slice(source.indexOf('  function beginDamageHealTargeting('), source.indexOf('  function updateDamageHealTargetingStatus('));
  const cancel = source.slice(source.indexOf('  function cancelDamageHealTargeting('), source.indexOf('  function clearDamageHealStatusTimeout('));
  const lifecycle = new Function('board', `
    let pendingDamageHeal = null;
    const status = {textContent:'Ready'}, defaultStatusText = 'Ready';
    const normalizeAutomationDamageType = value => value;
    const clearDamageHealStatusTimeout = () => {}, updateDamageHealTargetingStatus = () => {}, setDamageHealMode = () => {}, restoreStatus = () => {};
    ${begin}\n${cancel}
    return {begin:beginDamageHealTargeting,cancel:cancelDamageHealTargeting};
  `)(surface);
  lifecycle.begin('heal', 0);
  assert.equal(window.getComputedStyle(portal).pointerEvents, 'auto', 'Invalid selection does not disable portals.');
  for (const mode of ['heal', 'damage']) {
    lifecycle.begin(mode, 3);
    assert.equal(window.getComputedStyle(portal).pointerEvents, 'none', 'The visible portal no longer captures token-targeting clicks.');
    assert.equal(portal.disabled, false, 'GM portal permission stays unchanged.');
    lifecycle.cancel();
    assert.equal(window.getComputedStyle(portal).pointerEvents, 'auto', 'Normal door/window interaction returns when targeting ends.');
  }
});

// Brandon, December 4, 2026: "as the gm im seeing every single door in the entire mansion ... ones that I can see
// without a wall between me and the thing. So if im like high on the map, i shouldnt see a door thats inside the
// building". The 3D board takes a small picture of how far the nearest solid thing is from the camera
// (board3d/camera-cover.mjs); these are the parts of the rule that need no drawing.
test('the Director sees a door or window only where the camera sees its doorway', async () => {
  const { coverDistance, coverSeen, parsePortalSpan, portalFacePoints, directorSeesPortal, COVER_FAR } = await import('../portal-visibility.mjs');
  // The distance in the picture: three bytes, a share of the farthest distance.
  assert.equal(coverDistance(0, 0, 0), 0);
  assert.equal(coverDistance(255, 255, 255), COVER_FAR);
  assert.ok(Math.abs(coverDistance(2, 128, 0) - 40) < .001, '40 squares');
  // A spot 40 squares off: seen when the nearest thing along its line is the spot itself or beyond it.
  const nine = (near, far, count) => Array.from({ length: 9 }, (_, i) => (i < count ? far : near));
  assert.equal(coverSeen(40, nine(12, 40.2, 9)), true, 'its own frame, a hair nearer or farther, does not cover it');
  assert.equal(coverSeen(40, nine(12, 41, 0)), false, 'a roof 28 squares nearer covers it');
  assert.equal(coverSeen(40, nine(39.5, 41, 0)), false, 'so does a wall half a square in front');
  assert.equal(coverSeen(40, nine(12, 41, 4)), true, 'half behind a corner: seen');
  assert.equal(coverSeen(40, nine(12, 41, 3)), false, 'a sliver beside a wall\'s edge: not seen');
  assert.equal(coverSeen(40, []), false);

  const span = parsePortalSpan('36,22,36,24,3,6');
  assert.deepEqual(span, { a: { x: 36, y: 22 }, b: { x: 36, y: 24 }, base: 3, top: 6 });
  assert.equal(parsePortalSpan('36,22,36,24'), null);
  assert.equal(parsePortalSpan(undefined), null);
  // The doorway's spots: out from each face of the wall, low and high, never on the wall line itself.
  const points = portalFacePoints(span);
  assert.equal(points.length, 4);
  assert.deepEqual([...new Set(points.map((p) => p.x))].sort(), [35.6, 36.4]);
  assert.ok(points.every((p) => p.y === 23 && p.z > 3 && p.z < 6));
  // Any spot seen: the door shows. Every spot covered: it does not. A spot off the picture says nothing.
  const east = (p) => p.x > 36;
  assert.equal(directorSeesPortal(span, null, east), true, 'seen from one side is seen');
  assert.equal(directorSeesPortal(span, null, () => false), false, 'under a roof: every spot covered');
  assert.equal(directorSeesPortal(span, null, (p) => (p.x > 36 ? null : false)), false, 'covered where it can be judged');
  assert.equal(directorSeesPortal(span, null, () => null), true, 'not on the picture at all: not hidden on a guess');
  assert.equal(directorSeesPortal(null, { x: 1, y: 2, z: 3 }, (p) => p.x === 1), true, 'an old button with no wall written on it: its own spot');
});

test('each door button carries its wall, and the 3D board asks the camera for the Director', async () => {
  const { editor } = fixture(true);
  editor.portals();
  const { parsePortalSpan } = await import('../portal-visibility.mjs');
  const buttons = [...document.querySelectorAll('[data-portal-id]')];
  assert.ok(buttons.length > 0);
  for (const button of buttons) {
    const span = parsePortalSpan(button.dataset.portalSpan), [x, y] = button.dataset.vtt3dAnchor.split(',').map(Number);
    assert.ok(span, 'the wall\'s ends and heights are on the button');
    assert.ok(Math.abs((span.a.x + span.b.x) / 2 - x) < 1e-9 && Math.abs((span.a.y + span.b.y) / 2 - y) < 1e-9 && span.top > span.base);
  }
  const board = await readFile(new URL('../../../../board3d/integration.mjs', import.meta.url), 'utf8');
  assert.match(board, /context\.isGM \? !coverOn\|\|portalSeen\.get\(el\)!==false : portalAnchorVisible\(false, window\.vttSightSees, window\.vttSightTest\?\.on, x, y\)/, 'the Director by the camera, a player by their hero\'s sight as before');
  assert.match(board, /context\.isGM&&document\.querySelector\('#wall-panel'\)\?\.hidden!==false\?overlayHost\.querySelectorAll\('\[data-portal-id\]\[data-vtt3d-anchor\]'\):\[\]/, 'not while the walls panel is open: they are being edited');
  assert.match(board, /if\(!portalSeen\.has\(el\)\)\{fresh=true;break;\}/, 'buttons made again are judged before they are first shown');
  const cover = await readFile(new URL('../../../../board3d/camera-cover.mjs', import.meta.url), 'utf8');
  assert.match(cover, /window\.vtt3dPlainPass = true;[\s\S]*?finally \{\s*window\.vtt3dPlainPass = false;/, 'the Vision test\'s own pass is stepped around, and always put back');
  assert.match(cover, /hidden\.forEach\(\(object\) => \{ object\.visible = true; \}\);\s*info\.calls = calls; info\.triangles = triangles;/, 'what was hidden for the picture is shown again, and the frame\'s counts are the board\'s');
  const sight = await readFile(new URL('../../../../board3d/sight-test.mjs', import.meta.url), 'utf8');
  assert.match(sight, /if \(!on \|\| state\.capturing \|\| window\.vtt3dPlainPass \|\| scene !== view\.scene/);
});

// Brandon, December 6, 2026, on Ashgrave Manor with the Height control low: "look how many floating doors i see";
// and "when I mouse over the door icons, the mouse doesn't change".
test('a door on a floor the Height control has cut away is not shown, and a door button shows it can be clicked', async () => {
  const { portalFloorDrawn } = await import('../portal-visibility.mjs');
  assert.equal(portalFloorDrawn(3, -1), true, 'every floor drawn');
  assert.equal(portalFloorDrawn(0, 0), true);
  assert.equal(portalFloorDrawn(1, 0), false, 'the ground floor\'s doors, with only the cellars drawn');
  assert.equal(portalFloorDrawn(2, 2), true);
  assert.equal(portalFloorDrawn(1, null), true, 'no cut known: not hidden');
  const board = await readFile(new URL('../../../../board3d/integration.mjs', import.meta.url), 'utf8');
  assert.match(board, /sees=portalFloorDrawn\(floorOf\(span\?span\.base:z\),shownLevel\)&&directorSeesPortal\(span,\{x,y,z\},cover\.seen\)/);
  const editor = await readFile(new URL('../wall-editor.mjs', import.meta.url), 'utf8');
  assert.match(editor, /\.wall-portal\{[^}]*cursor:pointer\}\.wall-portal:hover:not\(:disabled\)\{[^}]*\}\.wall-portal:disabled\{cursor:default\}/);
});
