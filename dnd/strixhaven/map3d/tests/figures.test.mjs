import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';

// every file of people and creatures (models/figures-*.bin) and the drawing they share (figures.js)
const lib = new URL('../lib/three/', import.meta.url);
registerHooks({ resolve(id, ctx, next) { if (id === 'three') return { url: new URL('build/three.module.js', lib).href, shortCircuit: true }; if (id.startsWith('three/addons/')) return { url: new URL('examples/jsm/' + id.slice(13), lib).href, shortCircuit: true }; return next(id, ctx); } });
const T = await import('three'), here = new URL('../', import.meta.url), { opened } = await import('./open-figures.mjs'), { Cast, roundLight } = await import('../figures.js?v=1');
const files = readdirSync(new URL('models/', here)).filter(f => /^figures-.*\.bin$/.test(f)), page = readFileSync(new URL('index.php', here), 'utf8');
const run = it => { let r, n = 0; do { r = it.next(); n++; } while (!r.done); return [r.value, n]; };
// width and height of a WebP picture, from its first bytes
const sizeOf = b => { const k = b.toString('latin1', 12, 16); if (k === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]; if (k === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 16383) + 1, (v >> 14 & 16383) + 1]; } return [b.readUInt16LE(26) & 16383, b.readUInt16LE(28) & 16383]; };

for (const file of files) test(file + ': every figure is whole, light, and has a lighter one for far off', async () => {
  const raw = readFileSync(new URL('models/' + file, here)), n = raw.readUInt32LE(4), at = 8 + n + JSON.parse(raw.toString('utf8', 8, 8 + n)).geo, book = await opened('./models/' + file); assert.ok(book, 'opens'); let onCard = 0;
  assert.ok(raw.length < 6.5e6, 'the file is small enough to ask for on the way down: ' + raw.length);
  for (const [name, both] of Object.entries(book.list.pics)) for (const [from, size] of both) { const [w, h] = sizeOf(raw.subarray(at + from, at + from + size)); assert.ok(w >= 128 && h >= 128 && w % 4 === 0 && h % 4 === 0, `${name} can be packed on the card: ${w} x ${h}`); onCard += w * h * 4 / 3; }
  assert.ok(onCard < 24e6, 'megabytes of pictures on the card once packed: ' + (onCard / 1e6).toFixed(1));
  for (const f of book.list.figs) {
    const c = new Cast(book, f.name, { many: 2, far: 100, clock: { value: 0 } }), root = new T.Group(); run(c.make(root)); const near = c.meshes[0].geometry, a = near.attributes, far = c.meshes[1]?.geometry, b = f.bones.length;
    assert.ok(book.list.pics[f.pic || f.name], f.name + ' has its pictures'); if (near.index.count > 6000) assert.ok(far && far.index.count < near.index.count * .6, f.name + ' has a lighter one');
    for (const g of [near, far]) if (g) for (const i of g.index.array) assert.ok(i < f.n);
    for (let i = 0; i < f.n; i++) { let w = 0; for (let j = 0; j < 4; j++) { const v = a.aWeight.array[4 * i + j]; w += v; if (v) assert.ok(a.aBone.array[4 * i + j] < b, f.name + ' hangs on bones it has'); } assert.ok(Math.abs(w - 255) <= 3, f.name + ' weights ' + w); for (let j = 0; j < 3; j++) assert.ok(Number.isFinite(a.position.array[3 * i + j])); }
    // until it is placed it is not there at all; once placed it is drawn once, near or far
    c.split(false, 0); assert.equal(c.stands.slice(0, 12).some(v => v), false); c.at(0, new T.Matrix4()); c.at(1, new T.Matrix4().makeTranslation(1e4, 0, 0)); c.eye.set(0, 0, 50); c.split(false, 10); if (!far) continue; const drawn = () => c.meshes.map(m => m.geometry.instanceCount), who = k => c.meshes[k].geometry.attributes.aWho.array[0]; assert.deepEqual(drawn(), [1, 1], f.name); assert.deepEqual([who(0), who(1)], [0, 1]);
    // looked at from far off, the near one goes over by and by, both drawn meanwhile and sharing the dots between them; then the light one alone
    c.eye.set(0, 0, 5e3); let last = 0; for (let t = 60; t < 330; t += 50) { c.split(false, t); assert.deepEqual(drawn(), [1, 2]); const g = who(0) / .45, h = 1 - (who(1) - .5) / .45; assert.ok(Math.abs(g - h) < 1e-5 && g > last && g < 1, `${g} ${h}`); last = g; } c.split(false, 400); assert.deepEqual(drawn(), [0, 2]); assert.deepEqual([...c.meshes[1].geometry.attributes.aWho.array], [0, 1]);
    c.split(true, 500); assert.deepEqual(drawn(), [0, 2]); c.eye.set(0, 0, 50); for (let t = 600; t < 1100; t += 100) c.split(true, t); assert.deepEqual(drawn(), [2, 0], 'all of a kind together');
  }
});

test('the light round a figure is the light it was given', () => {
  const q = Array.from(roundLight((x, y, z) => [1 + y, 2, 3 + x], 1, new Float32Array(12))), on = (k, n) => q[4 * k] + q[4 * k + 1] * n[0] + q[4 * k + 2] * n[1] + q[4 * k + 3] * n[2];
  for (const n of [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]]) { assert.ok(Math.abs(on(0, n) - 1 - n[1]) < .01); assert.ok(Math.abs(on(1, n) - 2) < .01); assert.ok(Math.abs(on(2, n) - 3 - n[0]) < .01); }
});

test('a place asks for its figures the moment somebody goes there, and waits for them without holding the page up', () => {
  const list = /const UNDER_FOLK = \{([^}]*)\}/.exec(page)[1], names = [...list.replace(/'[^']*':/g, '').matchAll(/'([a-z-]+)'/g)].map(m => m[1]);   // a place may have more than one file
  for (const f of files.filter(f => f !== 'figures-sluice-1.bin')) assert.ok(names.includes(/^figures-([a-z-]+)-1\.bin$/.exec(f)?.[1]), f + ' is asked for early');
  assert.doesNotMatch(page, /figures-sluice/, 'those who work above ground come after the map has opened'); assert.match(readFileSync(new URL('../sluice-crew.js', import.meta.url), 'utf8'), /figures-sluice-1\.bin/);
  assert.match(page, /area\.waits = step\?\.value === 'wait'/); assert.match(page, /if \(area\.waits\|\|performance\.now\(\)>=end\) break;/); assert.match(page, /const forBelow = place => \{[^\n]*fetchFigures\(/); assert.match(page, /function goUnder\(place\) \{[^\n]*forBelow\(place /); assert.match(page, /function readyBelow\(place\) \{[^\n]*forBelow\(place /);   // and already when its card is opened
  assert.match(page, /return false; forBelow\(area\.src\|\|area\);/);   // and the other places' as soon as their turn is near
});

// ---- the deep part of the Underloft: spider, brute, drinker (underloft-folk.js)
const { DEEP_FOLK, SPIDER, BRUTE, DRINKER, spiderMoves, bruteMoves, drinkerMoves } = await import('../underloft-folk.js?v=1'), deep = await opened(DEEP_FOLK), figure = n => deep.list.figs.find(f => f.name === n);
// a Cast with room for a kind's movements, and where a point of the figure, hung on one bone, is at a moment of one of them
const learnt = (name, rows, moves) => { const c = new Cast(deep, name, { many: 1, rows, clock: { value: 0 } }), go = moves(c); return { c, go, spot(clip, u, bone, p) { const q = u * clip.steps, k = Math.floor(q), w = c.wide, at = j => { const o = ((clip.row + (j % clip.steps)) * w + bone) * 12, m = c.poses; return [0, 1, 2].map(r => m[o + 4 * r] * p[0] + m[o + 4 * r + 1] * p[1] + m[o + 4 * r + 2] * p[2] + m[o + 4 * r + 3]); }, a = at(k), b = at(k + 1); return a.map((v, i) => v + (b[i] - v) * (q - k)); } }; };
// what is on the ground goes back exactly as fast as the walker goes on
function planted(k, clip, step, feet, floor, slip) { for (const [name, bone, p] of feet) { let down = 0; for (let i = 0; i < 96; i++) { const u = i / 96, a = k.spot(clip, u, bone, p), b = k.spot(clip, u + 1 / 96, bone, p); assert.ok(a[1] > -floor, `${name} is not under the ground: ${a[1]}`); if (a[1] < floor && b[1] < floor) { down++; const d = Math.hypot(b[0] - a[0], b[2] - a[2] + step / 96); assert.ok(d < slip, `${name} slides ${d.toFixed(4)} at ${u.toFixed(2)}`); } } assert.ok(down > 40, `${name} stands long enough: ${down}`); } }

test('the spider of the gorge walks without sliding, rears, and hangs from its thread', () => {
  const f = figure('spider'), k = learnt('spider', SPIDER.rows, spiderMoves), feet = f.tips.map((p, i) => ['leg ' + i, k.c.bone('foot' + (i % 4 + 1) + (i < 4 ? '.L' : '.R')), p]); assert.equal(f.tips.length, 8); assert.equal(k.c.used, SPIDER.rows);
  planted(k, k.go.creep, SPIDER.step, feet, .016, .004); for (const u of [0, .2, .5, .8]) { const up = feet.filter(([, b, p]) => k.spot(k.go.creep, u, b, p)[1] > .02).length; assert.ok(up <= 4, 'at least four legs stand: ' + up); }
  for (let u = 0; u < 1; u += .02) { const at = feet.map(([, b, p]) => k.spot(k.go.still, u, b, p)); assert.ok(at.filter(p => p[1] > .015).length <= 1, 'one leg at a time feels about'); const s = k.spot(k.go.hang, u, k.c.bone('abdomen'), f.spin); assert.ok(Math.hypot(...s) < .01, 'the thread stays where it is fixed: ' + s); }
  const high = k.spot(k.go.rear, .45, feet[0][1], f.tips[0]); assert.ok(high[1] > 1, 'the front legs go up: ' + high[1]); for (const i of [1, 2, 3, 5, 6, 7]) assert.ok(Math.hypot(...k.spot(k.go.rear, .45, feet[i][1], f.tips[i]).map((v, j) => v - f.tips[i][j])) < .14, 'the others stand');
});
test('the brute of the pit walks without sliding and keeps his feet when he fights', () => {
  const f = figure('brute'), k = learnt('brute', BRUTE.rows, bruteMoves); assert.equal(k.c.used, BRUTE.rows); const at = n => f.bones.find(b => b[0] === n)[2], feet = ['.L', '.R'].map(s => { const t = at('toes' + s); return ['foot' + s, k.c.bone('toes' + s), [t[0], .004, t[2]]]; });
  planted(k, k.go.walk, BRUTE.step, feet, .0075, .004); const [, bone, p] = feet[0], a = k.spot(k.go.fight, 0, bone, p); for (let u = 0; u < 1; u += .01) assert.ok(Math.hypot(...k.spot(k.go.fight, u, bone, p).map((v, i) => v - a[i])) < .012, 'the front foot stays put at ' + u);
  const fist = u => k.spot(k.go.fight, u, k.c.bone('hand.L'), at('hand.L')), jab = fist(.51 / 12); assert.ok(jab[2] > .33 && jab[1] > .7, 'the jab goes out: ' + jab);
});
test('the drinker brings the tankard to his mouth and never leaves his seat', () => {
  const f = figure('drinker'), k = learnt('drinker', DRINKER.rows, drinkerMoves); assert.equal(k.c.used, DRINKER.rows); const rim = u => k.spot(k.go.drink, u, k.c.bone('mug'), f.rim), mouth = u => k.spot(k.go.drink, u, k.c.bone('head'), f.mouth);
  for (const u of [.18, .25, .32]) assert.ok(Math.hypot(...rim(u).map((v, i) => v - mouth(u)[i])) < .02, 'rim to lips at ' + u); assert.ok(Math.hypot(...rim(0).map((v, i) => v - f.rim[i])) < .02, 'and back where it was');
  for (const go of Object.values(k.go)) for (let u = 0; u < 1; u += .05) assert.ok(Math.hypot(...k.spot(go, u, 0, [0, .3, 0]).map((v, i) => v - [0, .3, 0][i])) < 1e-6);
});
