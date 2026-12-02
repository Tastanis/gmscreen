import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FADED_MINI_OPACITY, isMiniFaded, setMiniFaded } from '../../../../board3d/mini-fade.mjs';

// Brandon, December 1, 2026: "When I drag tokens that have a model onto the screen they are hidden from players, but
// they arent translucent at all. can hiden tokens have a lower opacity so i can tell they are hidden?"
// The flat token is faded by its class (vtt-token--hidden, opacity .5); a token with a 3D model has no picture to
// fade, and its model was drawn solid. The fading itself is run here on stand-ins for the model's parts (the 3D
// board needs a real canvas); the wiring is read as text.

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const board = read('../board-interactions.js');
const integration = read('../../../../board3d/integration.mjs');
const minis = read('../../../../board3d/minis.mjs');
const css = read('../../../css/board.css');

let disposed = [];
class Material {
  constructor(more = {}) { Object.assign(this, { opacity: 1, transparent: false, userData: {}, ...more }); }
  clone() { return new Material({ ...this, userData: JSON.parse(JSON.stringify(this.userData)), copyOf: this }); }
  dispose() { disposed.push(this); }
}
// A model: a body, a glow that adds its light, and sparks; a level of detail holds a second body.
const model = () => ({ body: new Material({ name: 'body' }), glow: new Material({ name: 'glow', transparent: true, opacity: 0.8, userData: { additive: true } }), far: new Material({ name: 'far' }), sparks: new Material({ name: 'sparks' }) });
// One standing copy of it: its own objects, the model's materials (as minis.mjs copies a model).
const copyOf = (shared) => {
  const parts = [
    { isMesh: true, name: 'body', material: shared.body, castShadow: true },
    { isMesh: true, name: 'hand-glow', material: shared.glow, castShadow: false },
    { isMesh: true, name: 'body_lod1', material: shared.far, castShadow: true },
    { isPoints: true, name: 'hero-fx-embers', material: shared.sparks, visible: true, castShadow: false },
    { isBone: true, name: 'spine' },
  ];
  return { parts, traverse(fn) { fn(this); parts.forEach(fn); } };
};

test('a faded mini is see-through in materials of its own; another copy of the model is not touched', () => {
  disposed = [];
  const shared = model(), goblin = copyOf(shared), other = copyOf(shared);
  assert.equal(setMiniFaded(goblin, true), true);
  assert.equal(isMiniFaded(goblin), true);
  const [body, glow, far, sparks] = goblin.parts;
  assert.notEqual(body.material, shared.body, 'its own copy');
  assert.equal(body.material.copyOf, shared.body);
  assert.equal(body.material.transparent, true);
  assert.equal(body.material.opacity, FADED_MINI_OPACITY);
  assert.ok(FADED_MINI_OPACITY > 0.2 && FADED_MINI_OPACITY <= 0.5, 'clearly see-through, still to be seen; no more solid than a flat hidden token');
  assert.equal(glow.material.opacity, 0.8 * FADED_MINI_OPACITY, 'a part already see-through is fainter still');
  assert.equal(glow.material.userData.additive, true, 'and stays what it was');
  assert.equal(far.material.opacity, FADED_MINI_OPACITY, 'every level of detail');
  assert.equal(body.material.userData.fade, FADED_MINI_OPACITY, 'the copy says how faded it is');
  assert.equal(body.castShadow, false, 'no solid shadow under a see-through model');
  assert.equal(sparks.visible, false, 'its sparks are put out');
  assert.equal(sparks.material, shared.sparks);
  // The model itself, and the other copy of it standing on the board.
  assert.deepEqual([shared.body.opacity, shared.body.transparent, shared.glow.opacity, shared.far.opacity], [1, false, 0.8, 1]);
  assert.equal(shared.body.userData.fade, undefined);
  assert.equal(other.parts[0].material, shared.body);
  assert.equal(other.parts[0].castShadow, true);
  assert.equal(isMiniFaded(other), false);
  // Asked again while faded: nothing more is copied.
  assert.equal(setMiniFaded(goblin, true), false);
  assert.equal(goblin.parts[0].material, body.material);
  assert.equal(disposed.length, 0);
});

test('shown again it is exactly as it was, and its copies are let go', () => {
  disposed = [];
  const shared = model(), goblin = copyOf(shared);
  setMiniFaded(goblin, true);
  const ghosts = goblin.parts.slice(0, 3).map((part) => part.material);
  assert.equal(setMiniFaded(goblin, false), true);
  assert.equal(isMiniFaded(goblin), false);
  assert.deepEqual(goblin.parts.slice(0, 4).map((part) => part.material), [shared.body, shared.glow, shared.far, shared.sparks], 'the very same materials');
  assert.deepEqual(goblin.parts.slice(0, 4).map((part) => part.castShadow), [true, false, true, false]);
  assert.equal(goblin.parts[3].visible, true, 'its sparks are lit again');
  assert.deepEqual(disposed, ghosts, 'each copy let go, and never the model\'s own');
  assert.deepEqual([shared.body.opacity, shared.body.transparent, shared.glow.opacity], [1, false, 0.8]);
  assert.equal(setMiniFaded(goblin, false), false, 'shown already: nothing to do');
  // Hidden and shown over and over: always one set of copies at most.
  setMiniFaded(goblin, true); setMiniFaded(goblin, false); setMiniFaded(goblin, true);
  assert.equal(disposed.length, 6);
  assert.equal(goblin.parts[0].material.copyOf, shared.body, 'a copy of the model\'s, not a copy of a copy');
  assert.equal(goblin.parts[0].material.opacity, FADED_MINI_OPACITY);
});

test('a part with several materials: each is copied and each is given back', () => {
  disposed = [];
  const a = new Material(), b = new Material({ opacity: 0.5, transparent: true });
  const part = { isMesh: true, material: [a, b], castShadow: true };
  const mini = { traverse(fn) { fn(part); } };
  const list = part.material;
  setMiniFaded(mini, true, 0.5);
  assert.deepEqual(part.material.map((m) => [m.opacity, m.transparent]), [[0.5, true], [0.25, true]]);
  setMiniFaded(mini, false);
  assert.equal(part.material, list);
  assert.equal(disposed.length, 2);
});

test('the minis: faded from the record, before the glow breathes, and let go with the mini', () => {
  assert.match(minis, /import \{setMiniFaded\} from '\.\/mini-fade\.mjs';/);
  assert.match(minis, /if\(setMiniFaded\(mini,!!r\.faded\)\)changed=true;/, 'each frame, from the record; a change redraws the shadows');
  // The glow's breathing sets its material's opacity every frame: on a faded mini that is its own copy, and stays faded.
  assert.match(minis, /o\.material\.opacity=\(\.75\+\.25\*Math\.sin\(time\*5\.3\+x\)\)\*\(o\.material\.userData\.fade\?\?1\);/);
  assert.ok(minis.indexOf('if(setMiniFaded(mini,!!r.faded))changed=true;') < minis.indexOf('o.material.opacity=(.75+'), 'faded first');
  // A mini taken off the board (its token gone, its model changed, the scene closed) lets its copies go.
  assert.match(minis, /if\(mini\)\{setMiniFaded\(mini,false\);root\.remove\(mini\);\}/);
  assert.match(minis, /if\(!seen\.has\(id\)\)\{animated\.get\(id\)\?\.dispose\(\);animated\.delete\(id\);setMiniFaded\(mini,false\);root\.remove\(mini\);/);
  assert.match(minis, /for\(const mini of standing\.values\(\)\)setMiniFaded\(mini,false\);standing\.clear\(\);/);
  // Copies of a model do share its materials, which is why a faded one needs its own.
  assert.match(minis, /else mini=entry\.template\.clone\(\);/);
  assert.doesNotMatch(read('../../../../board3d/mini-fade.mjs'), /from 'three'/, 'nothing of the 3D library is needed to fade one');
});

test('which tokens: the ones the board draws faded, by the same mark as the flat picture', () => {
  // The flat token: hidden from the players, an off player's token, or invisible in the wide sense.
  assert.match(board, /token\.classList\.toggle\('vtt-token--hidden', Boolean\(normalized\.hidden\) \|\| isOffPlayerToken\(normalized\) \|\| hasInvisibleCondition\(placement\)\);/);
  assert.match(css, /\.vtt-token\.vtt-token--hidden \{\s+opacity: 0\.5;/);
  // ...which is a hidden monster, a banished creature, or the invisible condition. One mark for all of them.
  const invisible = board.slice(board.indexOf('  function hasInvisibleCondition(placement) {'), board.indexOf('  function isOutOfSightForViewer(placement) {'));
  assert.match(invisible, /if \(hasHiddenCondition\(placement\) && !isPlayerCharacterPlacement\(placement\)\) return true;/);
  assert.match(invisible, /if \(isBanished\(placement\)\) return true;/);
  assert.match(invisible, /=== 'invisible'\);/);
  // The 3D board reads that mark off the token and tells the minis.
  assert.match(integration, /const fadedIds=new Set\(\);for\(const node of tokenLayer\.querySelectorAll\('\.vtt-token--hidden\[data-placement-id\]'\)\)fadedIds\.add\(node\.dataset\.placementId\);/);
  assert.match(integration, /const shaking=fallShakes\.has\(r\.id\),faded=fadedIds\.has\(r\.id\);return shaking\|\|faded\?\{\.\.\.r,faded,/);
  // A token with a mini shows no picture of its own, so the class alone faded only its bars and badges.
  assert.match(read('../../../../board3d/integration.css'), /#vtt-board3d-token-host \.vtt-token\.vtt3d-mini > \.vtt-token__image \{ opacity: 0; \}/);
});

test('players are given no model of a token hidden from them', () => {
  // The board hands the 3D view no hidden or invisible token on a player's page, and the 3D view drops any all the same.
  assert.match(board, /getPlacementsForActiveScene\(\)\.filter\(p => \(isGmUser\(\) \|\| \(!isAutomationPlacementHidden\(p\) && !isInvisibleToViewer\(p\)\)\) && !isOutOfSightForViewer\(p\)\)/);
  assert.match(integration, /records:\(context\.placements\|\|\[\]\)\.filter\(p=>context\.isGM\|\|!p\.hidden\)\.map\(world\)/);
  // A mini is made only for a record it is given (minis.mjs), and fading only ever changes one that stands.
  assert.match(minis, /if\(config\)for\(const r of records\)\{/);
  assert.doesNotMatch(read('../../../../board3d/mini-fade.mjs'), /visible=true/, 'fading shows nothing that was not shown');
});
