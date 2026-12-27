import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';

// 'three' and its add-ons as the page's import map has them
const lib = new URL('../lib/three/', import.meta.url);
registerHooks({ resolve(id, ctx, next) { if (id === 'three') return { url: new URL('build/three.module.js', lib).href, shortCircuit: true }; if (id.startsWith('three/addons/')) return { url: new URL('examples/jsm/' + id.slice(13), lib).href, shortCircuit: true }; return next(id, ctx); } });
const T = await import('three'), here = new URL('../', import.meta.url), read = n => readFileSync(new URL(n, here), 'utf8');
const { ELEMENTS, WAY, HALL, LICH, PIT, GORGE, Route, spans, reach, archiveDescent } = await import('../archive-descent.js?v=1'), { outline, left, rest, RING, middle } = await import('../spell-circle.js?v=1'), { Walker, ROUND, roundsOf, FIGURES } = await import('../golems.js?v=1'), { opened, corners } = await import('./open-figures.mjs'), book = await opened(FIGURES);
const MINE = ['archive-kit.js', 'archive-descent.js', 'archive-chambers.js', 'lich-chambers.js', 'prism-doors.js', 'golems.js', 'figures.js', 'spell-circle.js'], way = new Route(WAY), along = (every, f) => { const p = {}; for (let s = 0; s <= way.length; s += every) f(way.at(s, p), s); };

// the hexes the Archive takes up below ground, and the little of the page's kit that its builder uses
const R = 70, SQ = Math.sqrt(3), OX = 1890, OZ = R * SQ * 43 - 606, hexes = new Map();
for (const [a, b] of [[0, 0], [2, -1], [4, -2], [6, -3], [8, -4], [1, 1], [3, 0], [5, -1], [7, -2], [1, -2], [3, -3], [5, -4], [7, -5]]) for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) { const Q = 2 + a + q, S = 42 + b + r, x = R * 1.5 * Q - OX; if ((Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2 <= 2 && x > -1830) hexes.set(Q + ',' + S, { x, z: R * SQ * (Q / 2 + S) - OZ }); }
const inHex = (x, z) => { const q = (x + OX) / (R * 1.5), r = (z + OZ) / (R * SQ) - q / 2; let a = Math.round(q), b = Math.round(r); const c = Math.round(-q - r), da = Math.abs(a - q), db = Math.abs(b - r), dc = Math.abs(c + q + r); if (da > db && da > dc) a = -b - c; else if (db > dc) b = -a - c; return hexes.has(a + ',' + b); };
const inA = (x, z, m = 0) => inHex(x, z) && (!m || [0, 1, 2, 3, 4, 5, 6, 7].every(i => inHex(x + Math.cos(i * Math.PI / 4) * m, z + Math.sin(i * Math.PI / 4) * m)));
function build(prism = { on: false }) {
  const list = [...hexes.values()], xs = list.map(h => h.x), zs = list.map(h => h.z), edges = [], marks = {}, spots = [], animate = [], root = new T.Group(), area = { sink: 100 };
  for (const h of list) for (let i = 0; i < 6; i++) { const th = i * Math.PI / 3 + Math.PI / 6; if (!inHex(h.x + Math.cos(th) * R * SQ, h.z + Math.sin(th) * R * SQ)) edges.push({ x: h.x + Math.cos(th) * R * .87, z: h.z + Math.sin(th) * R * .87, th, nx: Math.cos(th), nz: Math.sin(th) }); }
  prism.ready = s => { prism.state = s; }; const K = { inHex, inA, edges, x0: Math.min(...xs) - R, x1: Math.max(...xs) + R, z0: Math.min(...zs) - R, z1: Math.max(...zs) + R, light() {}, mark: (n, ...p) => { marks[n] = p; } };
  const steps = [...archiveDescent(root, area, { K, U: { uTime: { value: 0 }, uNoise: { value: new T.Texture() } }, fx: { value: 1 }, animate, running: () => true, spots, prism })].length; return { root, area, marks, spots, animate, prism, steps };
}
const place = build(), named = n => { const l = []; place.root.traverse(o => { if (o.name === n) l.push(o); }); return l; };

test('one way down: it winds, it never climbs, and it passes the seven elements in order', () => {
  let low = 1e9, turned = 0, last = null; const met = [];
  along(4, p => { assert.ok(p.y <= low + .3, 'it never climbs'); low = Math.min(low, p.y); assert.ok(inHex(p.x, p.z)); if (last) turned += Math.abs(Math.atan2(last[0] * p.tz - last[1] * p.tx, last[0] * p.tx + last[1] * p.tz)); last = [p.tx, p.tz]; const e = ELEMENTS.find(q => reach(q, p.x, p.z) < .85); if (e && met[met.length - 1] !== e.key) met.push(e.key); });
  assert.deepEqual(met, ['air', 'earth', 'rot', 'fire', 'green', 'water', 'void']); assert.ok(turned > 6 * Math.PI, 'far from straight'); assert.ok(way.at(0).y - way.at(way.length).y > 80);
});

test('where the way passes over itself there is room under it for the golem, and it is a bridge there', () => {
  const bridges = spans(way), p = {}, q = {}; let crossings = 0;
  for (let s = 0; s < way.length; s += 8) for (let u = s + 130; u < way.length; u += 8) { way.at(s, p); way.at(u, q); if (Math.hypot(p.x - q.x, p.z - q.z) > 17 || p.y - q.y < 12) continue; crossings++; assert.ok(p.y - q.y > 45, `${p.y - q.y} at ${p.x}, ${p.z}`); assert.ok(bridges.some(([a, b]) => s >= a - 4 && s <= b + 4)); }
  assert.ok(crossings > 2); assert.ok(bridges.length >= 2);
});

test('the pieces of the circle fill its gaps: nothing overlaps and nothing is left out', () => {
  const area = l => Math.abs(l.reduce((a, [x, y], i) => { const [u, v] = l[(i + 1) % l.length]; return a + x * v - u * y; }, 0)) / 2, whole = Math.PI * (RING[1] ** 2 - RING[0] ** 2), sum = [0, 1, 2, 3, 4, 5, 6].reduce((a, i) => a + area(outline(i)), 0) + left().reduce((a, p) => a + area(rest(p)), 0);
  assert.ok(Math.abs(sum / whole - 1) < .02, sum / whole); assert.equal(named('Archive pieces of the circle, moves').length, 1);
  for (let i = 0; i < 7; i++) { const [x, y] = middle(i); assert.ok(Math.hypot(x, y) > RING[0] && Math.hypot(x, y) < RING[1]); }
});

test('the prism sleeps without colour and without cost, wakes in about three seconds, and may be woken before the place is built', () => {
  const { prism, animate, spots } = place, glow = named('Archive prism, awake')[0], lamps = spots.length; for (let i = 0; i < 60; i++) for (const a of animate) a(i / 60, 1 / 60);
  assert.equal(glow.visible, false, 'nothing of it is drawn while it sleeps'); assert.equal(prism.state.k, 0);
  prism.on = true; prism.state.set(false); let last = 0, n = 0; while (prism.state.k < 1 && n++ < 400) { for (const a of animate) a(n / 60, 1 / 60); assert.ok(prism.state.k - last < .02, 'no jump'); last = prism.state.k; } assert.ok(n > 170 && n < 190, n); assert.equal(glow.visible, true); assert.ok(spots.length > lamps);
  const clock = performance.now; try { const t = clock.call(performance) + 60000; performance.now = () => t; prism.on = false; prism.state.set(false); for (const a of animate) a(9, 1 / 60); assert.equal(prism.state.k, 0, 'changed while nobody was there: no change is played on coming back'); prism.on = true; prism.state.set(true); } finally { performance.now = clock; }
  prism.on = false; prism.state.set(true); assert.equal(prism.state.k, 0); assert.equal(glow.visible, false); assert.equal(spots.length, lamps);
  assert.equal(prism.state.doors.length, 7); const early = build({ on: true }); assert.equal(early.prism.state.k, 1);
  const page = read('index.php'); assert.match(page, /UNDER\.prism = \(on, now\) =>/); assert.ok(page.indexOf('UNDER.prism = (on') < page.indexOf("UNDER_BUILD['Archive of Unfinished Spells']"));
});

test('a foot that is down stays where it was put, whatever the way does', () => {
  const k = new Walker(new T.Group(), way, { scale: .92, pace: 24, speed: 11, at: 400, limp: 1, back: .26 }); let held = 0, was = [null, null];
  for (let i = 0; i < 1200; i++) { k.s = 400 + i * .2; k.pose(i / 60); k.feet.forEach((f, n) => { if (f.on === 0 && was[n]?.on === 0 && f.u > was[n].u) { held++; assert.ok(Math.hypot(f.world[0] - was[n].world[0], f.world[2] - was[n].world[2]) < .01, 'it slid'); } was[n] = f; }); } assert.ok(held > 1000);
});

test('the finished golems turn without a jerk, roll off toes that stay put, and pass one another and the columns without touching', () => {
  const rounds = roundsOf(HALL, Route), ways = [0, 1, 2, 3].map(i => new Walker(new T.Group(), rounds, { ...ROUND, at: rounds.length * i / 4 + ROUND.at })), v = new T.Vector3(), M = new T.Matrix4(), dt = 1 / 30, dx = HALL.to[0] - HALL.from[0], dz = HALL.to[1] - HALL.from[1], L = Math.hypot(dx, dz), side = p => ((p.z - HALL.from[1]) * dx - (p.x - HALL.from[0]) * dz) / L;
  const w = corners(book, 'golem2'), pts = Array.from({ length: 16 }, () => []); for (let i = 0; i < w.f.n; i += 12) pts[w.bone[i]].push(new T.Vector3(...w.p.slice(i * 3, i * 3 + 3)));
  const toe = (k, n) => v.set(0, -2.95, 8.6).applyMatrix4(M.multiplyMatrices(k.group.matrixWorld, k.bones[[9, 12][n]])).clone(); let turn = 0, slid = 0, out = 0, inner = 99, held = 0; const was = ways.map(() => [null, null]), yaw = [];
  for (let n = 0; n < rounds.length / 4 / ROUND.speed / dt; n++) ways.forEach((k, i) => { k.walk(dt); k.pose(n * dt); k.group.updateMatrixWorld(true); const y = k.group.rotation.y; if (n) turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(y - yaw[i]), Math.cos(y - yaw[i]))) / dt); yaw[i] = y;
    k.feet.forEach((f, q) => { const at = toe(k, q), b = was[i][q]; if (b && f.on === 0 && b.on === 0 && f.u > b.u) { held++; slid = Math.max(slid, at.distanceTo(b.at)); } was[i][q] = { on: f.on, u: f.u, at }; });
    if (n % 6 === 0) { const mid = side(k.group.position), far = Math.abs(mid) > ROUND.lane - .6; for (let b = 0; b < 13; b++) for (const p of pts[b]) { const d = side(v.copy(p).applyMatrix4(M.multiplyMatrices(k.group.matrixWorld, k.bones[b]))) * Math.sign(mid); out = Math.max(out, d); if (far) inner = Math.min(inner, d); } } });
  assert.ok(turn < 1, 'a jerk of ' + turn); assert.ok(held > 1000 && slid < .02, 'a toe slid ' + slid); assert.ok(out < 42, 'into a column: ' + out); assert.ok(inner > 0, 'into one another: ' + inner);
});

test('the Archive is made in slices, in few drawings, with one tag for every file of it', () => {
  let meshes = 0, tris = 0; const far = new Set(); place.root.traverse(o => { if (o.name.includes(', far off')) far.add(o.name.replace(', far off', '')); }); assert.ok(far.size >= 6, 'golems and sleeper have a lighter model for far off');
  place.root.traverse(o => { if (!o.geometry) return; meshes++; const g = o.geometry; if (!far.has(o.name)) tris += (g.index ? g.index.count : g.attributes.position.count) / 3; for (const v of [0, 1, 2]) assert.ok(Number.isFinite(g.attributes.position.array[v])); });
  assert.ok(place.steps > 200); assert.ok(meshes < 90, meshes); assert.ok(tris < 813000, tris); assert.ok(place.area.view > 1000);
  for (const n of ['door', 'golems', 'lich', 'prism', ...ELEMENTS.map(e => e.key)]) assert.ok(place.marks[n], n);
  const all = [read('index.php'), ...readdirSync(here).filter(f => f.endsWith('.js')).map(read)].join('\n'); for (const f of MINE) { const tags = new Set([...all.matchAll(new RegExp(`['"]\\./${f.replace('.', '\\.')}(\\?v=\\d+)?['"]`, 'g'))].map(m => m[1])); assert.equal(tags.size, 1, f); assert.ok([...tags][0], f); }
  for (const f of MINE) assert.doesNotMatch(read(f), /\b(song|sing|harp|melody|stave|music)/i, f);
});
