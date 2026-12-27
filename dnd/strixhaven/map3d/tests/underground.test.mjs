import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';

// 'three' and its add-ons as the page's import map has them
const lib = new URL('../lib/three/', import.meta.url);
registerHooks({ resolve(id, ctx, next) { if (id === 'three') return { url: new URL('build/three.module.js', lib).href, shortCircuit: true }; if (id.startsWith('three/addons/')) return { url: new URL('examples/jsm/' + id.slice(13), lib).href, shortCircuit: true }; return next(id, ctx); } });
const T = await import('three'), { onlyBelow, patientCompile } = await import('../lean.js'), { hood } = await import('../deep-scene.js');
const here = new URL('../', import.meta.url), read = n => readFileSync(new URL(n, here), 'utf8');

test('underground the campus above is not walked through, and it is all there again afterwards', () => {
  const scene = new T.Scene(), above = new T.Mesh(), below = new T.Group(), inside = new T.Mesh(), other = new T.Scene(); inside.layers.set(3); below.add(inside); scene.add(above, below); const drawn = [];
  const renderer = { render(root) { drawn.push(root.children.slice()); }, compile(root, camera, target) { drawn.push((target || root).children.slice()); } }, it = onlyBelow({ renderer, scene });
  renderer.render(scene); assert.deepEqual(drawn.pop(), [above, below]); it.away = true; renderer.render(scene); assert.deepEqual(drawn.pop(), [below]); assert.deepEqual(scene.children, [above, below], 'nothing is really taken out');
  other.add(above); scene.add(above); renderer.render(other); assert.deepEqual(drawn.pop(), other.children, 'another scene is drawn whole'); it.away = false; renderer.render(scene); assert.equal(drawn.pop().length, 2);
  renderer.render = () => { throw Error('lost'); }; const again = onlyBelow({ renderer, scene }); again.away = true; assert.throws(() => renderer.render(scene)); assert.equal(scene.children.length, 2, 'a picture that fails gives everything back');
});

test('waiting for shaders ends, also when one of the surfaces has been thrown away meanwhile', async () => {
  const kept = {}, gone = {}, props = new Map([[kept, { currentProgram: { n: 0, isReady() { return ++this.n > 3; } } }], [gone, { currentProgram: { isReady: () => false } }]]), root = {};
  const renderer = { compileAsync() {}, compile: () => new Set([kept, gone]), properties: { get: m => props.get(m) || {} } }; patientCompile(renderer);
  setTimeout(() => props.delete(gone), 25); let slow; const late = new Promise((_, no) => { slow = setTimeout(() => no(Error('still waiting')), 1500); }); assert.equal(await Promise.race([renderer.compileAsync(root, null), late]), root); clearTimeout(slow); assert.equal(props.get(kept).currentProgram.n, 4, 'the other one was waited for');
});

test('the dark over a pit thins evenly and then leaves nothing behind', () => {
  const g = new T.Group(), h = hood([[0, 0, 0, 40], [30, 0, 0, 40]]); g.add(h); assert.ok(h.layers.isEnabled(3)); let n = 0, last = 1; while (!h.userData.off(1 / 60)) { const k = h.material.uniforms.k.value; assert.ok(last - k < .02, 'no jump'); last = k; if (++n > 400) break; } assert.ok(n > 60 && n < 200, 'between one and three seconds'); assert.equal(g.children.length, 0);
});

test('the rock leaves the pits open, stays low at their edges, comes in short slices and is the same every time', async () => {
  const ctx = new Proxy({}, { get: () => () => {}, set: () => true }); globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  const { underRock } = await import('../under-rock.js'), hole = (x, z) => Math.hypot(x, z) < 190, mouths = [[193, 0, 1, 0, 0x7ff6ff], [-193, 0, -1, 0, 0x7ff6ff], [0, 193, 0, 1, 0xff8844]], tints = [[0, 0, 500, 0x7ff6ff]];
  const make = () => { let s = 9; const seed = () => (s = s * 16807 % 2147483647) / 2147483647, g = new T.Group(), it = underRock(g, { hole, mouths, tints, width: 1500, depth: 1300, seed }); let r, n = 0, longest = 0; do { const t = performance.now(); r = it.next(); longest = Math.max(longest, performance.now() - t); n++; } while (!r.done); return { g, n, longest, out: r.value }; };
  const a = make(), b = make(); assert.ok(a.n > 40, 'in slices'); assert.ok(b.longest < 120, 'none of them long: ' + b.longest.toFixed(0) + ' ms'); assert.ok(a.out.roads >= 2, 'old roads lead off');
  let tall = 0; const v = new T.Vector3(); for (const m of a.g.children) { assert.ok(m.isMesh); if (m.name !== 'Rock between') continue; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const d = Math.hypot(v.x, v.z); assert.ok(d > 176, 'nothing hangs over the pit'); if (d < 200) assert.ok(v.y < 9, 'low at the edge'); tall = Math.max(tall, v.y); } }
  assert.ok(tall > 25 && tall < 80); const sum = r => r.g.children.map(m => { const p = m.geometry.attributes.position; let s = p.count; for (let i = 0; i < p.count; i += 7) s = (s * 31 + p.getY(i)) % 1e9; return s; }); assert.deepEqual(sum(a), sum(b)); for (const m of a.g.children) assert.ok(m.geometry.attributes.position.count < 60000); delete globalThis.document;
});

test('a file of the underground is asked for under one tag everywhere, so it is never loaded twice', () => {
  const tags = new Map(); for (const f of ['index.php', ...readdirSync(here).filter(n => n.endsWith('.js'))]) for (const [, n, v] of read(f).matchAll(/['"]\.\/([\w-]+\.js)(\?v=[\w-]+)?['"]/g)) if (/^(lean|deep-scene|deep-house|medpilis|sluice|excavation|dead-city|foot-shade|under-rock|underways|underloft-trade)\.js$/.test(n)) (tags.get(n) || tags.set(n, new Set()).get(n)).add(v || 'none');
  assert.ok(tags.size >= 9); for (const [n, s] of tags) assert.equal(s.size, 1, n + ' ' + [...s]);
});

test('the sky up the Pillardrop, and the light it sends down, follow the hour of the campus above', async () => {
  const { skyShine, openSky } = await import('../deep-scene.js'), { night, twilight } = await import('../campus-craft.js');
  const at = (dark, warm) => { night.value = dark; twilight.value = warm; return skyShine().clone(); };
  const noon = at(0, 0), evening = at(.61, 1), late = at(1, 0); at(0, 0);
  assert.ok(noon.r === 1 && noon.g === 1 && noon.b === 1, 'midday is left as it was');
  assert.ok(evening.r > evening.g && evening.r < 1, 'evening is warmer and weaker');
  assert.ok(late.b > late.r && late.b < .4, 'night is faint and blue');
  const sky = openSky({ value: 0 });
  assert.equal(sky.uniforms.uDark, night); assert.equal(sky.uniforms.uWarm, twilight);
  const daylight = read('campus-daylight.js');
  assert.ok(daylight.indexOf('paint(smooth(progress))') < daylight.indexOf('if(under)return;'), 'the hour goes on while you are below');
});

test('the market and the toll gate of the Underloft: built in slices, out of the way of what was there, and no skiff goes under a gate that is down', async () => {
  const { opened } = await import('./open-figures.mjs'); assert.ok(await opened('./models/figures-underloft-1.bin'), 'the figures open');
  const { tradePlan, trade } = await import('../underloft-trade.js'), u = 22, ci = 29, cj = 21, open = new Map(), at = (i, j) => [588 + (i + .5) * u, -1393 + (j + .5) * u];
  for (let i = 4; i < 52; i++) for (let j = cj - 1; j <= cj + 1; j++) open.set(i * 1000 + j, Math.abs(i - ci) <= 3 ? 'cistern' : 'trunk');
  const plan = tradePlan({ u, at, ci, cj, open }), g = new T.Group(), moves = [], seen = [], lights = []; let on = true;
  assert.ok(plan.market.x0 > at(ci + 3, cj)[0] && plan.gate.x < at(ci - 8, cj)[0], 'one beside the cistern, the other well away'); assert.ok(plan.clear(plan.market.x0 + 5, 1) && !plan.clear(at(ci - 5, cj)[0], 1), 'only their own kerbs give way');
  const K = { B() {}, light: (...a) => lights.push(a), mark: n => seen.push(n) }, stone = new T.MeshStandardMaterial(), it = trade(g, K, { plan, u, water: stone, materials: [stone, stone, stone], U: { uTime: { value: 0 }, uNoise: { value: null } }, fx: { value: 1000 }, animate: moves, running: () => on, mist() {} });
  let slices = 0; while (!it.next().done) slices++; assert.ok(slices > 50, 'in slices'); assert.deepEqual(seen, ['floating-market', 'toll-gate']); assert.ok(lights.length <= 12);
  let meshes = 0, tris = 0, folk = 0; g.traverse(o => { if (!o.geometry) return; for (const n in o.geometry.attributes) assert.ok(o.geometry.attributes[n].array.every(Number.isFinite), o.name + ' ' + n); if (!o.visible) return; const some = o.geometry.isInstancedBufferGeometry ? o.geometry.instanceCount : 1; meshes++; if (some > 1 || o.geometry.isInstancedBufferGeometry) folk += some; if (o.isMesh) tris += o.geometry.index.count / 3 * some; }); assert.ok(meshes <= 32 && tris < 230000, meshes + ' shapes, ' + tris + ' triangles'); assert.ok(folk >= 65, folk + ' people, rats and beasts are there');
  const part = n => { let r; g.traverse(o => { if (o.name === n) r ??= o; }); assert.ok(r, n); return r; }, gate = part('Scrap gate'), toll = part('Toll skiff that moves'), sold = part('Skiff that moves'); let low = 99, high = 0, last = null;
  for (let t = 0; t < 200; t += .1) { for (const f of moves) f(t); const y = gate.position.y; low = Math.min(low, y); high = Math.max(high, y); if (Math.abs(toll.position.x - gate.position.x) < 9) assert.ok(y > 13, 'the gate is up while the skiff is under it, ' + t.toFixed(1));
    assert.ok(sold.position.x > plan.market.x0 + 7 && sold.position.x < plan.market.x1 - 5 && Math.abs(sold.position.z - plan.market.z - 16.6) < 1, 'the other keeps to the open side'); if (last) assert.ok(toll.position.distanceTo(last) < 1.2, 'no jump at ' + t.toFixed(1)); last = toll.position.clone(); }
  assert.ok(low < 1 && high > 14); on = false; const y = gate.position.y, x = sold.position.x; for (const f of moves) f(330.5); assert.ok(gate.position.y === y && sold.position.x === x, 'nothing moves while nobody is below');
});

test('the number of lamps never changes below: one lamp more or less and every lit surface is built anew, which stands the map still for seconds', () => {
  const page = readFileSync(new URL('../index.php', import.meta.url), 'utf8'), from = page.indexOf('const UNDER_SPOTS = []'), to = page.indexOf('function finishUnderArea(');
  assert.ok(from > 0 && to > from); const below = page.slice(from, to), made = [...below.matchAll(/new THREE\.(Point|Spot|Directional)Light\(/g)].map(m => below.slice(m.index - 90, m.index + 60));
  // the pool of twelve; the others stand in the worlds behind the Pillardrop's doors, which are scenes of their own
  assert.equal(made.filter(m => m.includes('UNDER_POOL')).length, 1); for (const m of made) assert.doesNotMatch(m, /flash/); assert.match(below, /flash = \{[^}]*first: true/); assert.match(below, /s\.first\?!zone\|\|!\(s\.k>0\)/);
});
