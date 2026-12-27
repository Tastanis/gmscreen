import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';

const lib = new URL('../lib/three/', import.meta.url);
registerHooks({ resolve(id, ctx, next) { return id === 'three' ? { url: new URL('build/three.module.js', lib).href, shortCircuit: true } : next(id, ctx); } });
const T = await import('three'), L = await import('../labyrinth.js'), { opened } = await import('./open-figures.mjs'), book = await opened(L.FIGURES), read = n => readFileSync(new URL('../' + n, import.meta.url), 'utf8');

// the pit as the page cuts it: the outline of the hexes under the Hedgemaze
const outline = [[[-490, -1818.65], [-455, -1879.28], [-385, -1879.28], [-350, -1939.9], [-280, -1939.9], [-245, -2000.52], [-175, -2000.52], [-140, -1939.9], [-70, -1939.9], [-35, -1879.28], [35, -1879.28], [70, -1818.65], [140, -1818.65], [175, -1758.03], [140, -1697.41], [175, -1636.79], [140, -1576.17], [175, -1515.54], [140, -1454.92], [70, -1454.92], [35, -1394.3], [-35, -1394.3], [-70, -1333.68], [-140, -1333.68], [-175, -1273.06], [-245, -1273.06], [-280, -1333.68], [-350, -1333.68], [-385, -1394.3], [-455, -1394.3], [-490, -1454.92], [-455, -1515.54], [-490, -1576.17], [-455, -1636.79], [-490, -1697.41], [-455, -1758.03]]];
const clock = { value: 0 }, marks = {}, ticks = [], home = new T.Group(); let below = true;
const make = (g, list) => { book.shapes.clear(); const it = L.labyrinth(g, { mark: (n, ...p) => { marks[n] = p; } }, { area: { x: -184.8, z: -1626.99, outline }, clock, grain: { value: null }, fx: { value: 1000 }, animate: list, running: () => below }), took = []; for (;;) { const t = performance.now(), { done } = it.next(); took.push(performance.now() - t); if (done) return took; } };
// made three times: a slice's true length is its shortest, whatever else the computer was doing
const runs = [make(home, ticks), make(new T.Group(), []), make(new T.Group(), [])], slices = runs[0].length, longest = Math.max(...runs[0].map((_, i) => Math.min(...runs.map(r => r[i]))));
const root = home.children[0], { step, table, parts, folk: { casts } } = root.userData, at = t => { step(t); return table.slice(0, parts * 12); }, place = (a, p) => [a[p * 12 + 3], a[p * 12 + 7], a[p * 12 + 11]], gone = (a, p) => a[p * 12 + 7] < -500;

test('the labyrinth is made in short slices and drawn in a handful of pieces', () => {
  assert.ok(slices > 60, 'it stops often'); assert.ok(runs.every(r => r.length === slices), 'the same every time'); assert.ok(longest < 150, `the longest slice took ${longest | 0} ms`); let drawn = 0, tris = 0, people = 0; const folk = new Set(casts.flatMap(c => c.meshes)); root.traverse(o => { if (folk.has(o)) people++; else if (o.isMesh || o.isPoints) { drawn++; tris += (o.geometry.index?.count || 0) / 3; } }); assert.ok(drawn <= 5, drawn + ' pieces'); assert.ok(tris < 420000, tris + ' triangles'); assert.ok(people <= 2 * casts.length && casts.length <= 17, people + ' pieces for the figures, one for near and one for far of each kind'); assert.ok(parts <= 512, 'every part has its row in the table');
  root.traverse(o => { for (const a of Object.values(o.geometry?.attributes || {})) for (let i = 0; i < a.array.length; i += 7) assert.ok(Number.isFinite(a.array[i])); });
});

test('after sixty seconds everything is back where it was, and nothing leaps in between', () => {
  assert.equal(L.LOOP, 60); assert.deepEqual(at(60), at(0)); const end = at(59.999), start = at(0); for (let p = 0; p < parts; p++) for (let i = 0; i < 12; i++) assert.ok(Math.abs(end[p * 12 + i] - start[p * 12 + i]) < .2 || inHouse(end, start, p), `part ${p} at the turn of the minute`);
  let was = at(0); for (let f = 1; f < 3600; f++) { const now = at(f / 60); for (let p = 0; p < parts; p++) { if (gone(was, p) || gone(now, p)) continue; const a = place(was, p), b = place(now, p), d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); assert.ok(d < 3 || inHouse(was, now, p), `part ${p} leaps ${d.toFixed(1)} at ${(f / 60).toFixed(2)} s`); } was = now; }
});
// whoever walks the great stairs goes in at one gatehouse and comes out of another, out of sight; or in at the foot and the head of a stair against a wall
function inHouse(a, b, p) { return [a, b].every(m => { const q = place(m, p); return L.gatehouses().some(g => q.every((v, i) => Math.abs(v - g.at[i]) <= g.h + .5)) || L.flights().slice(12).some(F => [0, 1].some(e => { const o = F.o.map((v, i) => v + (F.u[i] + F.v[i]) * F.D * e); return Math.hypot(...q.map((v, i) => v - o[i])) < 12; })); }); }

test('on every flight four ways are down, and whoever takes one keeps their feet on it', () => {
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0); for (const F of L.flights()) { const ups = [0, 1, 2, 3].map(w => L.onFlight(F, w, .5)); assert.equal(new Set(ups.map(a => a.up.join())).size, 4); for (const a of ups) { assert.equal(Math.round(dot(a.up, a.up)), 1); assert.equal(Math.round(dot(a.go, a.go)), 1); assert.equal(Math.abs(Math.round(dot(a.up, a.go))), 0); } }
  for (let q = 0; q < L.LANE_LONG; q += 1) { const a = L.onLane(q), b = L.onLane(q + 1), d = Math.hypot(...a.p.map((v, i) => v - b.p[i])); assert.ok(d > .5 && d < 1.6, 'the boulder\'s road is all in one piece'); assert.ok(Math.abs(dot(a.up, a.up) - 1) < 1e-9); }
});

test('nothing down there moves while nobody is down there', () => {
  clock.value = 20; ticks.forEach(f => f()); const was = table.slice(); below = false; clock.value = 33; ticks.forEach(f => f()); assert.deepEqual(table, was); below = true; ticks.forEach(f => f()); assert.notDeepEqual(table, was);
});

test('the page builds it from its own module, in a deep pit, and names nobody', () => {
  const page = read('index.php'), own = read('labyrinth.js'), from = page.indexOf("UNDER_BUILD['Crystal Pavilion Hedgemaze'] ="), body = page.slice(from, page.indexOf('\n};', from)); assert.match(body, /yield\* labyrinth\(g, K,/); assert.ok(body.length < 900, 'the old maze is gone from the page');
  const sink = +/UNDER_SINK = \{[^}]*'Crystal Pavilion Hedgemaze': (\d+)/.exec(page)[1]; assert.equal(sink, L.SINK); assert.ok(sink >= 110 && sink <= 150); assert.ok(!/UNDER_FLOOR = \{[^}]*Hedgemaze/.test(page), 'it has no one floor'); for (const n of ['hall', 'mimic', 'bull', 'sphinx', 'faces', 'axes', 'spikes', 'trap', 'tiles', 'liftN', 'swingW']) assert.ok(marks[n], n);
  const tags = new Set(); for (const f of ['index.php', ...readdirSync(new URL('../', import.meta.url)).filter(f => f.endsWith('.js'))]) for (const m of read(f).matchAll(/labyrinth\.js(\?v=\d+)/g)) tags.add(m[1]); assert.equal(tags.size, 1); assert.ok(!/gorgon|medusa|Zimone|Imbraham|Kianne/i.test(own));
});

// ---- the people and creatures
const cast = (n, k = 0) => casts.filter(c => c.name === n)[k], P = new T.Matrix4(), S = new T.Matrix4(), rows = (m, a, o) => m.set(...a.subarray(o, o + 12), 0, 0, 0, 1);
// where a bone of figure i is now, in the labyrinth: moved as its pose says, then stood where it stands
const bone = (c, i, n) => { const s = c.stands, o = i * 32, [row, steps, phase] = s.slice(o + 12, o + 15), u = phase * steps, k = Math.floor(u), b = c.bone(n), at = q => new T.Vector3(...c.f.bones[b][2]).applyMatrix4(rows(P, c.poses, ((row + q % steps) * c.wide + b) * 12)); return at(k).lerp(at(k + 1), u - k).applyMatrix4(rows(S, s, o)); };
const here = (c, i) => c.stands.subarray(i * 32, i * 32 + 12).some(v => v), stand = (c, i) => new T.Vector3(c.stands[i * 32 + 3], c.stands[i * 32 + 7], c.stands[i * 32 + 11]);

test('everybody down there is one of the sculpted figures, with a place and a pose of their own', () => {
  assert.deepEqual([...new Set(casts.map(c => c.name))].sort(), ['blade', 'face', 'guard', 'hand', 'lady', 'lamp', 'mage', 'mimic', 'minotaur', 'runner', 'skeleton', 'sphinx', 'wanderer']);
  const seen = new Map(casts.map(c => [c, 0])); for (let t = 0; t < 60; t += .5) { step(t); for (const c of casts) { for (let i = 0; i < c.many; i++) if (here(c, i)) seen.set(c, seen.get(c) + 1); assert.ok(c.poses.every(Number.isFinite) && c.stands.every(Number.isFinite), `${c.name} at ${t} s`); } } for (const [c, n] of seen) assert.ok(n > 4, c.name + ' is never there');
});

test('they too are back where they were after sixty seconds', () => {
  const now = () => casts.map(c => [Float32Array.from(c.stands), Float32Array.from(c.poses)]); step(0); const a = now(); step(60); const b = now(); casts.forEach((c, i) => { assert.deepEqual(b[i][0], a[i][0], c.name + ' stands elsewhere'); assert.deepEqual(b[i][1], a[i][1], c.name + ' stands otherwise'); });
});

test('a foot that is down stays where it was put', () => {
  // how far a foot goes that is as low as it gets, against how far its owner goes meanwhile. Somebody who runs has both in the air now and then
  const low = (c, i, n) => { const o = i * 32, s = c.stands, k = Math.hypot(s[o + 1], s[o + 5], s[o + 9]), p = bone(c, i, n), q = stand(c, i); return [p, ((p.x - q.x) * s[o + 1] + (p.y - q.y) * s[o + 5] + (p.z - q.z) * s[o + 9]) / k / k]; };
  const slide = (c, i, from, to, h = 1 / 120) => { let feet = 0, way = 0, was = null; const floor = c.f.bones[c.bone('toes.L')][2][1] + .02; for (let t = from; t < to; t += h) { step(t); if (!here(c, i)) { was = null; continue; } const me = stand(c, i), now = [low(c, i, 'toes.L'), low(c, i, 'toes.R')]; if (was) { const d = me.distanceTo(was[0]); if (d > .001 && d < 2) now.forEach(([p, up], k) => { if (up < floor && was[1][k][1] < floor) { way += d; feet += p.distanceTo(was[1][k][0]); } }); } was = [me, now]; } return [feet / way, way]; };
  for (const [n, k, i, a, b] of [...[0, 1, 5, 9, 25, 38, 45].map(i => ['wanderer', 0, i, 10, 14]), ['runner', 0, 0, 3, 5], ['guard', 0, 0, 20.4, 21.6], ['lamp', 0, 0, 21, 22.6], ['lady', 0, 0, 25.6, 28.4], ['runner', 1, 0, 31, 33], ['blade', 0, 0, 36.4, 37.4], ['minotaur', 0, 0, 31, 33]]) { const [q, way] = slide(cast(n, k), i, a, b); assert.ok(way > 4 && q < .17, `${n} ${i}: the feet slide ${q.toFixed(2)} of the way, over ${way.toFixed(1)}`); }
});
