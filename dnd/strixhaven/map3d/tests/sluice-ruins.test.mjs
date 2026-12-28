// The Sanguine Sluice as ruins in the swamp: the packed file, the blood that runs through it, the ground and the water round it, and what grows there
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, statSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { registerHooks } from 'node:module';
const three = new URL('../lib/three/build/three.module.js', import.meta.url).href;
registerHooks({ resolve(name, context, next) { return name === 'three' ? { url: three, shortCircuit: true } : next(name, context); } });
const file = new URL('../models/sluice-ruins-1.bin.gz', import.meta.url), raw = gunzipSync(readFileSync(file)), buffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), page = readFileSync(new URL('../index.php', import.meta.url), 'utf8');
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(v) {} }) }; globalThis.fetch = async () => new Response(readFileSync(file)); const R = await import('../sluice-ruins.js'), book = await R.ruins, { POOLS, SLUICES, HOUSES, DOCK, PIT, YARD, SQUARES, within, bloodAt, near, outside, housed } = await import('../tools/sluice/plan.mjs');
const { land, x: X, z: Z, fine } = book, W = book.take(Uint8Array, land.W), stones = book.stones.map(s => ({ n: s.n, P: R.unroll(book.take(Uint8Array, s.P), s.n, 3, Int16Array), K: R.unroll(book.take(Uint8Array, s.K), s.n, 4, Uint8Array), I: R.corners(book.take(Uint8Array, s.I), s.c) }));
const eachStone = f => { for (const { P, K, n } of stones) for (let i = 0; i < n; i++) f(P[4 * i] / fine + X, P[4 * i + 1] / fine, P[4 * i + 2] / fine + Z, K[4 * i]); };
// the ground as the page has it after the ruins' share, on a stretch of swamp that lay 3 deep everywhere
const N = 280, G = { nx: N, nz: 200, dx: 4, dz: 4 }, n = G.nx * G.nz; Object.assign(G, { H: new Float32Array(n).fill(-3), pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), col: new Float32Array(n * 3), mat: new Float32Array(n * 4) });
for (let j = 0; j < G.nz; j++) for (let i = 0; i < N; i++) { const k = j * N + i; G.pos[3 * k] = 600 + 4 * i; G.pos[3 * k + 1] = -3; G.pos[3 * k + 2] = 1360 + 4 * j; G.nor[3 * k + 1] = 1; } R.sculptRuins(G);
const height = (x, z) => { const u = (x - 600) / 4, v = (z - 1360) / 4, a = Math.floor(u), b = Math.floor(v), p = u - a, q = v - b, h = (i, j) => G.H[j * N + i]; return (h(a, b) * (1 - p) + h(a + 1, b) * p) * (1 - q) + (h(a, b + 1) * (1 - p) + h(a + 1, b + 1) * p) * q; };

test('the file is whole, light, and has no bad numbers in it', () => {
  assert.ok(statSync(file).size < 3e6); assert.equal(R.contents(new ArrayBuffer(64)), null, 'something else is not taken for it');
  let tris = 0; for (const s of stones) { const { P, I } = s; tris += I.length / 3; assert.ok(s.n <= 65535 && P.length === s.n * 4); for (const i of I) if (i >= s.n) assert.fail('a corner past the last point'); for (let i = 0; i < s.n; i++) { const y = P[4 * i + 1] / fine; if (y < -20 || y > 104) assert.fail('a stone at ' + y); } }
  assert.ok(tris > 1e5 && tris < 1.8e5, tris + ' triangles; the one before it had 544,043'); for (const l of [book.trees.map(t => t.slice(1)), book.splashes, book.boxes, book.lamps, book.fallen, book.smokes, book.sparks]) for (const r of l) for (const v of r) assert.ok(Number.isFinite(v));
});

test('several sluices, one running into the next, and none of them uphill', () => {
  assert.ok(SLUICES.length >= 6 && POOLS.length >= 6); for (const s of SLUICES) { const a = bloodAt(s, 0), b = bloodAt(s, s.len); assert.ok(a >= b - 1e-6, s.id + ' runs from ' + a.toFixed(2) + ' to ' + b.toFixed(2)); }
  const I = book.take(Uint16Array, book.blood.I), P = book.take(Int16Array, book.blood.P); for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i], I[i + 1], I[i + 2]].map(k => [P[4 * k], P[4 * k + 2]]), up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]); if (up < 0) assert.fail('blood that looks down cannot be seen'); }
});

test('every sluice runs from somewhere to somewhere, for a reason', () => {
  for (const e of [...POOLS, ...SLUICES]) assert.ok(e.job?.length > 8, e.id + ' has no work to do');
  const inside = (p, x, z, room) => outside(p, x, z) < room, ends = s => [s.line[0], s.line.at(-1)], met = (s, e) => POOLS.find(p => inside(p, e.x, e.z, 6)) || HOUSES.find(h => !h.thin && inside(h, e.x, e.z, 6)) || SLUICES.find(o => o !== s && near(o, e.x, e.z).d < o.w + 4);
  for (const s of SLUICES) { const [a, b] = ends(s); assert.ok(met(s, a), s.id + ' begins at nothing'); assert.ok(met(s, b), s.id + ' ends at nothing'); }
  // from the rendering house all of it can be reached, and what is not used up ends in the shaft, the crypts, the chapel or the body pit
  const next = new Map(); for (const s of SLUICES) { const [a, b] = ends(s).map(e => met(s, e).id); if (!next.has(a)) next.set(a, []); next.get(a).push([b, s.id]); } next.set('upper', [...next.get('upper') || [], ['high', 'the great wheel']]); const seen = new Set(['render', 'salt']), todo = ['render', 'salt']; while (todo.length) for (const [b, id] of next.get(todo.pop()) || []) { if (!seen.has(id)) { seen.add(id); todo.push(id); } if (!seen.has(b)) { seen.add(b); todo.push(b); } }
  for (const id of ['drain', 'lost', 'east', 'pit', 'tree', 'nave', 'cistern', 'plunge']) assert.ok(seen.has(id), 'no blood gets to ' + id); for (const s of SLUICES) assert.ok(seen.has(s.id), s.id + ' carries nothing');
  assert.equal(book.gates.length + 1, 9, 'nine gates, the last one between two towers');
});

test('on the sluices stand houses, with walls, roofs and lit windows, high enough to be seen from far off', () => {
  const of = new Map(HOUSES.map(h => [h.id, { high: 0, slate: 0, lit: 0, n: 0 }])); let boat = 0; eachStone((x, y, z, kind) => { const h = housed(x, z); if (h.d < 5) { const o = of.get(h.who.id); o.n++; o.high = Math.max(o.high, y); if (kind === 6) o.slate++; if (kind === 7) o.lit++; } if (outside(DOCK, x, z) < 0 && kind === 3) boat++; });
  for (const [id, least, slate] of [['render', 90, 1000], ['salt', 34, 500], ['hall', 52, 800], ['mill', 50, 400], ['store', 40, 150], ['waking', 36, 200], ['crypt', 40, 0], ['chapel', 36, 60]]) { const o = of.get(id); assert.ok(o.high > least, id + ' is only ' + o.high.toFixed(0) + ' high'); assert.ok(o.slate >= slate, id + ' has too little roof: ' + o.slate); assert.ok(o.n > 1200, id); if (!['store', 'chapel'].includes(id)) assert.ok(o.lit > 20, id + ' is dark'); }
  assert.ok(boat > 100, 'boats at the landing'); assert.equal(book.wheels.length, 2); for (const w of book.wheels) assert.ok(w.turn && w.n > 1000); assert.ok(book.smokes.length >= 4); assert.match(page, /raiseRuins\(g, \[c\[0\], y0, c\[1\]\], U, \{ spots: lanternPts, anim, smoke: chimneys \}\)/);
  // the page keeps the floor out of the blood and the trees out of the houses
  for (const t of book.trees) assert.ok(housed(t[1], t[3]).d > 3 || t[4] > 4, 'a tree in ' + housed(t[1], t[3]).who.id);
});

test('the ground stays under the blood, and changes nothing at the edge of the place', () => {
  let most = -99, where = ''; for (const s of SLUICES) if (!s.high) for (const l of s.line) for (const k of [-.7, 0, .7]) { const d = height(l.x - l.tz * s.w * k, l.z + l.tx * s.w * k) - bloodAt(s, l.s); if (d > most) { most = d; where = s.id; } } assert.ok(most < 0, 'ground through the blood of ' + where + ' by ' + most.toFixed(2));
  for (let i = 0; i < land.ni; i++) assert.equal(W[i] + W[(land.nj - 1) * land.ni + i], 0); for (let j = 0; j < land.nj; j++) assert.equal(W[j * land.ni] + W[j * land.ni + land.ni - 1], 0);
  for (const v of [...G.H, ...G.nor, ...G.col, ...G.mat]) if (!Number.isFinite(v)) assert.fail('a bad number in the ground');
});

test('the swamp stands between the ruins again, and only the shaft at the lower end and the body pit are dry', () => {
  const M = 512, w = 3797, d = 4382, data = new Uint8Array(M * M * 4), at = (x, z) => data[(Math.floor((d / 2 - z) / d * M) * M + Math.floor((x + w / 2) / w * M)) * 4 + 3]; R.letWaterIn(data, M, w, d);
  assert.equal(at(1360, 1690), 255); assert.equal(at(1230, 1790), 255); assert.equal(at(book.drain[0], book.drain[1]), 0); assert.equal(at(book.pit[0], book.pit[1]), 0); assert.equal(at(0, 0), 0, 'nothing far from it is touched');
  let wet = 0, all = 0; for (let x = book.area.x0; x < book.area.x1; x += 9) for (let z = book.area.z0; z < book.area.z1; z += 9) if (housed(x, z).d > 2 && SLUICES.some(s => near(s, x, z).d < 40)) { all++; if (height(x, z) < 0) wet++; } assert.ok(wet / all > .3 && wet / all < .95, 'water and dry ground both, ' + (wet / all).toFixed(2));
});

test('green grows over the stones and round them, with only a tuft here and there in the blood that still runs', () => {
  for (const [k, least] of [['tuft', 2000], ['reed', 800], ['ivy', 800], ['drape', 200], ['pad', 60]]) assert.ok(book.plants[k].n >= least, k); assert.ok(R.ruinTrees('swamp').length && R.ruinTrees('bog').length); assert.ok(R.ruinTrees('swamp').every(t => t.tint.length === 3 && t.s > 0));
  let running = 0, pools = 0; for (const kind of ['tuft', 'tall', 'reed', 'fern', 'pad']) { const v = book.take(Int16Array, book.plants[kind].P); for (let i = 0; i < v.length; i += 10) { const x = v[i] / fine + X, y = v[i + 1] / fine, z = v[i + 2] / fine + Z; for (const s of SLUICES) if (!s.high) { const q = near(s, x, z); if (q.d < s.w * .4 && q.s > 1 && q.s < s.len - 1 && y < bloodAt(s, q.s) + 1) running++; } for (const p of POOLS) if (!p.high && y < p.y + .5 && outside(p, x, z) < -3) { pools++; assert.ok(kind === 'reed' && outside(p, x, z) > -9.5, kind + ' in the middle of the pool ' + p.id); } } }
  assert.ok(running < 20, running + ' in what runs'); assert.ok(pools > 0 && pools < 60, 'reeds along the shallow side of the old pools, ' + pools);
});

test('the place itself is where it was, for the pointer, the ready-made ground and the city below', () => {
  assert.match(page, /const HX = \[\[33, 34\], \[32, 35\], \[33, 35\], \[32, 36\], \[31, 37\], \[30, 38\], \[29, 39\], \[28, 40\], \[27, 41\], \[26, 41\], \[26, 42\], \[25, 42\]\], c = Wp\(SLUICE\.A\[4\]\), y0 = 2\.6 \* S;/); assert.match(page, /const SLUICE = \(\(\) => \{ const A = \[\[33, 34\], \[32, 35\], \[32, 36\], \[31, 37\], \[30, 38\], \[29, 39\], \[28, 40\], \[27, 41\], \[26, 42\], \[25, 42\]\]/);
  assert.match(page, /rel="preload"[^>]+models\/sluice-ruins-1\.bin\.gz/, 'on its way from the first moment'); assert.ok(page.indexOf('await ruins;') > 0 && page.indexOf('await ruins;') < page.indexOf('await woodsReady'), 'there before the trees are planted');
});

test('the squares that light up are the ones the ruins stand in', () => {
  assert.deepEqual(book.squares, SQUARES); assert.ok(SQUARES.length <= 40); assert.equal(new Set(SQUARES.map(String)).size, SQUARES.length); assert.deepEqual(SQUARES.slice(-3), [[30, 39], [31, 38], [33, 33]], 'the body pit, the tower by it and the rendering house');
  const mid = ([q, r]) => [1260 + (q - 30) * 105, 1818.6533 + ((q - 30) / 2 + r - 38) * 121.2436], had = new Map(SQUARES.map(s => [String(s), 0])); let out = 0, all = 0, tall = 0;
  for (const { P } of stones) { for (let i = 0; i < P.length; i += 4) { const x = P[i] / fine + X, y = P[i + 1] / fine, z = P[i + 2] / fine + Z; all++; if (within(x, z) > 0) { let best = null, d = 1e9; for (const q of SQUARES) { const [a, b] = mid(q), e = Math.hypot(a - x, b - z); if (e < d) { d = e; best = String(q); } } had.set(best, had.get(best) + 1); } else { out++; if (y > 8) tall++; } } }
  assert.ok(out / all < .02, (100 * out / all).toFixed(1) + '% of the stones lie outside the squares'); assert.ok(tall < 60, tall + ' points of something tall outside them'); for (const [q, n] of had) assert.ok(n > 1500, 'hardly anything stands in ' + q + ': ' + n);
  const b = book.blood, P = book.take(Int16Array, b.P); let red = 0; for (let i = 0; i < P.length; i += 4) if (within(P[i] / fine + X, P[i + 2] / fine + Z) < -1) red++; assert.ok(red < 12, red + ' points of blood outside them');
  assert.match(page, /st\.deep = st\.hexes\.slice\(\)/, 'the city below keeps its own'); assert.match(page, /const own = t\.deep \|\| t\.hexes, ctrs/); assert.match(page, /\(area\.src\.deep \|\| area\.src\.hexes\)/);
});

test('the campus is planted on the ground as it was, and only what stands in the way of the ruins is left out', () => {
  const now = G.H.slice(); R.swapRuins(); assert.ok(G.H.every(v => v === -3), 'the ground from before, to the bit'); R.swapRuins(); assert.ok(G.H.every((v, i) => v === now[i]), 'and the ruins\' own again');
  assert.equal(R.settle(0, 0, 5), 0, 'nothing far away is touched'); assert.equal(R.settle(PIT.x, PIT.z, 5), null); const drain = POOLS.find(p => p.id === 'drain'); assert.equal(R.settle(drain.x, drain.z, 5), null);
  const far = { x: 0, y: 1, z: 0, s: 1 }, kept = R.settleTrees([far, { x: PIT.x, y: 1, z: PIT.z, s: 1 }]); assert.deepEqual(kept, [far]);
  assert.match(page, /swapRuins\(\);[^\n]*\n  const TW/); assert.match(page, /swapRuins\(\); L\.mangrove = settleTrees/); assert.match(page, /swapRuins\(\); growCover\(.*settle: ruinLift \}\); swapRuins\(\);/);
});

test('where the skull was is a pit full of the dead, with a yard, a cart and two fires beside it', () => {
  for (const f of ['../index.php', '../sluice-ruins.js', '../tools/sluice/plan.mjs', '../tools/sluice/houses.mjs', '../tools/sluice/build.mjs']) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8').replace(/Brandon[^\n]*/g, ''), /skullOf|book\.eyes|bloodSkull/, f);
  let dead = 0, heap = 0, top = 0, wood = 0; eachStone((x, y, z, kind) => { const d = Math.hypot(x - PIT.x, z - PIT.z); if (kind === 9) { dead++; if (d < PIT.r) { heap++; top = Math.max(top, y); } } if (kind === 3 && Math.hypot(x - YARD.x, z - YARD.z) < YARD.r) wood++; });
  assert.ok(dead > 4000 && heap > dead * .8, dead + ' points of the dead, ' + heap + ' of them in the pit'); assert.ok(top > PIT.y + 3 && top < PIT.y + 9, 'the heap is ' + (top - PIT.y).toFixed(1) + ' high'); assert.ok(wood > 400, 'a cart'); assert.ok(book.sparks.filter(s => Math.hypot(s[0] - PIT.x, s[2] - PIT.z) < 80 && s[3] > 10).length === 2, 'two fires');
  assert.ok(SLUICES.find(s => s.id === 'sea').job.includes('pit')); assert.ok(book.fallen.length >= 24 && book.fallen.every(f => Math.hypot(f[0] - PIT.x, f[2] - PIT.z) < PIT.r), 'the bare ones lie in it too');
  assert.match(page, /\[x, z\] = offYard\(x, z\)/, 'no bog light hangs over it'); const [x, z] = R.offYard(PIT.x + 3, PIT.z); assert.ok(Math.hypot(x - PIT.x, z - PIT.z) > PIT.r); assert.deepEqual(R.offYard(0, 0), [0, 0]);
});
