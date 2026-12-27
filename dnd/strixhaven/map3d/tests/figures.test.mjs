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
  const list = /const UNDER_FOLK = \{([^}]*)\}/.exec(page)[1], names = [...list.matchAll(/: '([a-z]+)'/g)].map(m => m[1]);
  for (const f of files) assert.ok(names.includes(/^figures-([a-z]+)-1\.bin$/.exec(f)?.[1]), f + ' is asked for early');
  assert.match(page, /area\.waits = step\?\.value === 'wait'/); assert.match(page, /if \(area\.waits\|\|performance\.now\(\)>=end\) break;/); assert.match(page, /function goUnder\(place\) \{[^\n]*fetchFigures\(/);
});
