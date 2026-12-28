// The undead who work in the Sanguine Sluice: how many, where, which way they go, and how they move. Their figures are in one file (tools/figures/sluice.py), their ways in the ruins' own (tools/sluice/crew.mjs)
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, statSync } from 'node:fs'; import { registerHooks } from 'node:module';
const three = new URL('../lib/three/build/three.module.js', import.meta.url).href;
registerHooks({ resolve(name, context, next) { return name === 'three' ? { url: three, shortCircuit: true } : next(name, context); } });
const ruinsFile = new URL('../models/sluice-ruins-1.bin.gz', import.meta.url), folkFile = new URL('../models/figures-sluice-1.bin', import.meta.url), text = f => readFileSync(new URL(f, import.meta.url), 'utf8'), page = text('../index.php');
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(v) {} }), createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) }; globalThis.fetch = async () => new Response(readFileSync(ruinsFile)); globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
const T = await import(three), R = await import('../sluice-ruins.js?v=1'), book = await R.ruins, C = await import('../sluice-crew.js'), { openFigures, fetchFigures } = await import('../figures.js?v=1'), { CREW, heads, wet } = await import('../tools/sluice/crew.mjs'), { PIT, POOLS, SLUICES } = await import('../tools/sluice/plan.mjs');
globalThis.fetch = async () => new Response(readFileSync(folkFile)); fetchFigures(C.FILE); const run = async g => { let r; for (;;) { r = g.next(); if (r.done) return r.value; if (r.value === 'wait') await new Promise(f => setTimeout(f, 5)); } };
const figures = await run(openFigures(C.FILE)), root = new T.Group(), crew = await run(C.crew(root, { clock: { value: 0 } })), { hypot, abs, max, min } = Math;

test('ten of them at the most, and no more than three at the body pit', () => {
  assert.ok(heads <= 10 && heads >= 8, heads + ' of them'); assert.equal(crew.heads, heads); assert.deepEqual(book.crew.map(c => c.id), CREW.map(c => c.id), 'the file is made from the list as it is now');
  const at = CREW.filter(c => c.where === 'pit').reduce((n, c) => n + c.who.length, 0); assert.ok(at >= 2 && at <= 3, at + ' at the pit'); assert.ok(CREW.every(c => c.job.length > 12)); assert.equal(new Set(CREW.map(c => c.where)).size, CREW.length - 1, 'every other one at a place of its own');
  const spots = book.crew.map(c => c.line ? c.line[0] : c.stops[0].way[0]); for (let i = 0; i < spots.length; i++) for (let j = 0; j < i; j++) if (![CREW[i], CREW[j]].every(c => c.where === 'pit')) assert.ok(hypot(spots[i][0] - spots[j][0], spots[i][2] - spots[j][2]) > 60, CREW[i].id + ' stands on ' + CREW[j].id);
});

test('nobody walks through the blood, up a wall or off an edge', () => {
  for (const c of book.crew) { if (c.line) { const [a, b] = c.line; assert.ok(abs(a[1] - b[1]) < .3 && a[1] > 3); assert.ok(hypot(b[0] - PIT.x, b[2] - PIT.z) < PIT.r + 3, 'they throw from the edge'); continue; }
    c.stops.forEach((s, i) => { const next = c.stops[(i + 1) % c.stops.length].way[0], end = s.way.at(-1); assert.ok(hypot(end[0] - next[0], end[2] - next[2]) < .1 && abs(end[1] - next[1]) < .6, c.id + ' jumps at stop ' + i);
      s.way.forEach((p, k) => { assert.ok(p.every(Number.isFinite)); assert.ok(p[1] > .2 && p[1] < 14, c.id + ' at height ' + p[1]); assert.ok(wet(p[0], p[2]) > .8, c.id + ' in the blood at ' + p); if (k) { const q = s.way[k - 1], d = hypot(p[0] - q[0], p[2] - q[2]); assert.ok(d < 2 && abs(p[1] - q[1]) / d < .72, c.id + ' climbs at ' + p); } }); }); }
});

test('their rounds have no gaps: from one moment to the next nobody jumps or spins', () => {
  for (const m of crew.people) { if (!m.way) continue; const w = m.way; assert.ok(w.all > 20 && w.all < 200, m.c.id + ': ' + w.all.toFixed(0) + ' s'); let was = null; for (let t = 0; t <= w.all + .5; t += .05) { const o = w.at(t), now = [...o.at, o.turn]; assert.ok(m.clips[m.c.id + ' ' + o.mv], m.c.id + ' has no movement ' + o.mv); assert.ok(o.p >= 0 && o.p <= 1);
    if (was) { const d = hypot(now[0] - was[0], now[1] - was[1], now[2] - was[2]), a = abs(Math.atan2(Math.sin(now[3] - was[3]), Math.cos(now[3] - was[3]))); assert.ok(d < .28, m.c.id + ' jumps ' + d.toFixed(2) + ' at ' + t.toFixed(2)); assert.ok(a < .42, m.c.id + ' spins ' + a.toFixed(2) + ' at ' + t.toFixed(2)); } was = now; } }
});

test('no foot slides: each way is as long as the paces that go into it', () => {
  for (const m of crew.people) if (m.way) for (const g of m.way.segs) if (g.k === 'go') { const pace = (m.job.paceOf?.[g.mv] ?? m.job.pace) * C.SIZE, off = g.l.len / g.n / pace; assert.ok(off > .92 && off < 1.08, m.c.id + ' takes ' + g.n + ' paces for ' + g.l.len.toFixed(1) + ': ' + off.toFixed(2) + ' of a pace each'); }
});

test('each movement begins and ends where the ones beside it do', () => {
  const bones = (cast, row) => cast.poses.subarray(row * cast.wide * 12, (row + 1) * cast.wide * 12), far = (cast, a, b) => { const p = bones(cast, a), q = bones(cast, b); let d = 0; cast.f.bones.forEach(([, , at], i) => { let e = 0; for (let r = 0; r < 3; r++) { const o = i * 12 + 4 * r, on = v => v[o] * at[0] + v[o + 1] * at[1] + v[o + 2] * at[2] + v[o + 3]; e += (on(p) - on(q)) ** 2; } d = max(d, Math.sqrt(e)); }); return d; };
  for (const m of crew.people) { if (!m.way) continue; const c = m.clips, id = m.c.id + ' ', { cast } = m; for (const s of m.way.segs) if (s.k === 'once' && s.mv.endsWith(' in')) { const does = s.mv.slice(0, -3), a = c[id + s.mv], b = c[id + does]; assert.ok(far(cast, a.row + a.steps - 1, b.row) < .03, id + does + ' does not follow, by ' + far(cast, a.row + a.steps - 1, b.row).toFixed(3)); const o = c[id + does + ' out'], last = m.job.once[does] ? b.row + b.steps - 1 : b.row; assert.ok(far(cast, last, o.row) < .03, id + does + ' ends elsewhere, by ' + far(cast, last, o.row).toFixed(3)); } }
  for (const cast of Object.values(crew.casts)) for (const v of cast.poses) if (!Number.isFinite(v)) assert.fail('a bad number in a pose');
});

test('the two at the cart: hand to wrist and hand to ankle, and what they throw comes down on the heap', () => {
  const { duo, casts } = crew, cast = casts.heap, STEP = 12, m = new T.Matrix4(), v = new T.Vector3(); let most = 0;
  const boneAt = (c, row, name) => { const i = c.names.get(name), o = (row * c.wide + i) * 12, P = c.poses, at = c.f.bones[i][2]; return v.clone().set(...at).applyMatrix4(m.set(P[o], P[o + 1], P[o + 2], P[o + 3], P[o + 4], P[o + 5], P[o + 6], P[o + 7], P[o + 8], P[o + 9], P[o + 10], P[o + 11], 0, 0, 0, 1)); };
  for (let i = 3 * STEP; i < 13 * STEP; i += 5) { const t = i / STEP; for (const [who, e, end] of [['hauler', 1, 'hand'], ['worker', -1, 'foot']]) { const pal = crew.people.find(q => q.kind === who && q.c.line), at = new T.Matrix4().makeRotationY(duo.turned(t, e)).setPosition(e * 1.05, 0, duo.along(t)); for (const s of ['.L', '.R']) { const h = boneAt(pal.cast, pal.clip.row + i, 'hand' + s).applyMatrix4(at); let d = 9; for (const o of ['.L', '.R']) d = min(d, h.distanceTo(boneAt(cast, duo.fly.row + i, end + o).applyMatrix4(duo.at[i]))); most = max(most, d); } } }
  assert.ok(most < .42, 'a hand ' + most.toFixed(2) + ' m from what it carries'); const p = new T.Vector3(0, .93, 0).applyMatrix4(duo.at.at(-1)).applyMatrix4(duo.frame), land = book.crew.find(c => c.line).land; assert.ok(p.distanceTo(new T.Vector3(...land)) < 2.2, 'it comes down ' + p.distanceTo(new T.Vector3(...land)).toFixed(1) + ' from where it should');
  let was = null; for (const a of duo.at) { const q = new T.Vector3(0, .93, 0).applyMatrix4(a); if (was) assert.ok(q.distanceTo(was) < .75, 'the body jumps'); was = q; }
});

test('it costs little, comes late and never pops in', () => {
  assert.ok(statSync(folkFile).size < 7e6, 'the file is ' + (statSync(folkFile).size / 1e6).toFixed(1) + ' MB'); assert.doesNotMatch(text('../opening-files.txt'), /figures-sluice|sluice-crew/, 'not among what the map opens with'); assert.doesNotMatch(page, /from '\.\/sluice-crew/); assert.match(page, /import\('\.\/sluice-crew\.js\?v=1'\)/);
  const drawn = root.children.filter(o => o.isMesh || o.isSprite); assert.ok(drawn.length <= 20, drawn.length + ' drawings'); for (const o of drawn) assert.ok(o.userData.noShadow && o.userData.keepSep, o.name); assert.equal(root.getObjectsByProperty('isLight', true).length, 0, 'no lamp of its own: one more and every surface is built anew');
  const src = text('../sluice-crew.js'); assert.match(src, /arrivals\.whole\(root\)/); assert.match(src, /c\.fade\(1 - it\.there\)/);
});
