// The Wanderer and Nanny Sugarmire's hut: a planted foot stays exactly where it was set, no leg is ever asked to reach further than it can, and the body never jumps.
import test from 'node:test';import assert from 'node:assert/strict';import { readFileSync } from 'node:fs';
const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const L = await import('data:text/javascript;base64,' + Buffer.from(src('long-walk.js')).toString('base64'));
// a hilly round, a leg at each corner, much like the Wanderer's
const ground = (x, z) => 30 * Math.sin(x / 170) * Math.cos(z / 210) + 9 * Math.sin((x + z) / 60);
const points = Array.from({ length: 24 }, (_, i) => { const a = i / 24 * 2 * Math.PI; return [Math.cos(a) * 520, Math.sin(a) * 430]; });
const leg = (n, phase, side, fore, bend) => ({ n, phase, a: fore, b: side, fa: fore, fb: side * 1.08, upper: 67, lower: 67, bend: [bend, .12] });
const o = { ground, points, base: 112, legs: [leg('FL', .75, 28, 57, 1), leg('FR', .25, -28, 57, 1), leg('HL', 0, 28, -55, -1), leg('HR', .5, -28, -55, -1)], foot: { ankle: [9, 22.6], toe: 14 }, stride: 128, period: 6.4, duty: .66, stand: .93, lift: 26, sole: 11, bob: 1.8, sway: 3.2, roll: .022, soften: 30, belly: 48, steepSlow: 1.3 };
test('a planted foot never slides, legs always reach, and the body moves without a jump', () => {
  const w = L.planWalk(o), dt = 1 / 60, P = {}, A = new Float64Array(9), f = {}, last = []; let slip = 0, miss = 0, under = 0, acc = 0, planted = 0; const y = [];
  for (let t = 0; t < Math.min(w.seconds, 90); t += dt) { const c = w.cycle(t); w.body(c, P); w.axes(P, A); y.push(P.y); if (y.length > 3) y.shift(); if (y.length === 3) acc = Math.max(acc, Math.abs(y[2] - 2 * y[1] + y[0]) / dt / dt);
    let down = 0; w.legs.forEach((l, i) => { w.legAt(l, c, P, A, f); const q = last[i]; if (f.u === 0) { down++; miss = Math.max(miss, f.miss); if (q && q.u === 0 && q.k === f.k) slip = Math.max(slip, Math.hypot(q.x - f.x, q.y - f.y, q.z - f.z)); } last[i] = { x: f.x, y: f.y, z: f.z, u: f.u, k: f.k }; }); assert.ok(down >= 2, 'at least two feet down at ' + t); planted += down; }
  assert.ok(planted > 1000); assert.ok(slip < 1e-6, 'slip ' + slip); assert.ok(miss < .5, 'reach ' + miss); assert.ok(acc < 20, 'jolt ' + acc); });
test('the page, the walkers and the great halls point at files that are here', () => {
  const page = src('index.php') + src('big-walkers.js'), want = [...page.matchAll(/models\/[\w\-/]+\.glb/g)].map(m => m[0]); assert.ok(want.length >= 2);
  const halls = [...src('index.php').matchAll(/(?:file|lo): '([\w-]+\.glb)/g)].map(m => 'models/halls/' + m[1]).concat([...src('index.php').matchAll(/'(witherbloom-[\w-]+\.glb)/g)].map(m => 'models/halls/' + m[1])); assert.ok(halls.length >= 8, halls.join());
  for (const f of halls) assert.equal(readFileSync(new URL('../' + f, import.meta.url)).subarray(0, 4).toString(), 'glTF', f); });
test('every picture the grove and the stonework ask for is here', () => { const names = ['bark', 'bark-n', 'bone', 'bone-n', 'plank', 'leaf', 'moss', 'glass', 'marble', 'marble-n', 'tile', 'tile-n', 'seat', 'pitch', ...['lorehold', 'prismari', 'quandrix', 'silverquill', 'witherbloom'].map(c => 'flag-' + c)];
  for (const n of names) assert.equal(readFileSync(new URL('../images/grove-' + n + '.webp', import.meta.url)).subarray(8, 12).toString(), 'WEBP', n); });
test('one copy of the grove module is shared', () => { const a = src('index.php').match(/grove\.js\?v=[\w-]+/)[0], b = src('stonework.js').match(/grove\.js\?v=[\w-]+/)[0]; assert.equal(a, b); });
