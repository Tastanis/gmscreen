import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// the Underloft under Grandloft Hall: underloft-plan.js, underloft.js, underloft-places.js, underloft-trade.js
const lib = new URL('../lib/three/', import.meta.url);
registerHooks({ resolve(id, ctx, next) { if (id === 'three') return { url: new URL('build/three.module.js', lib).href, shortCircuit: true }; if (id.startsWith('three/addons/')) return { url: new URL('examples/jsm/' + id.slice(13), lib).href, shortCircuit: true }; return next(id, ctx); } });
const T = await import('three'), { opened } = await import('./open-figures.mjs'), plan = await import('../underloft-plan.js?v=1'); await opened('./models/figures-underloft-1.bin'); await opened('./models/figures-underloft-deep-1.bin');
const { underloft } = await import('../underloft.js?v=1'), { loftShape } = await import('../underloft-shore.js?v=1'), { sailsAt, routes } = await import('../underloft-lake.js?v=1');

// the hexes the page gives it, column by column
const R = 70, H = [[5,7,9,11,13],[4,6,8,10,12,14],[3,5,7,9,11,13,15],[2,4,6,8,10,12,14,16],[1,3,5,7,9,11,13,15,17],[0,2,4,6,8,10,12,14,16],[1,3,5,7,9,11,13,15],[2,4,6,8,10,12,14],[3,5,7,9,11,13],[4,6,8,10,12]].flatMap((c, i) => c.map(j => [735 + 105 * i, -1454.92 + 60.6218 * j]));
// ... and the outline worked out from them, with the lake along its east side. The rock floor reaches 2100 by 2392 from the middle of the map
const shape = loftShape(H.map(([x, z]) => ({ x, z })), R, [2100, 2392.4]), inHex = shape.inside, edges = shape.edges;
const inA = (x, z, m = 0) => inHex(x, z) && (!m || [0, 1, 2, 3, 4, 5, 6, 7].every(i => inHex(x + Math.cos(i * Math.PI / 4) * m, z + Math.sin(i * Math.PI / 4) * m)));
const root = new T.Group(), area = {}, moves = [], lights = [], marks = {}, water = []; let on = true, slices = 0, ground = null;
const kit = () => ({ B() {}, C() {}, light: (...a) => lights.push(a), mark: (n, ...p) => { marks[n] = p; }, *flush() {} }), K = { ...kit(), inHex, inA, edges, lake: shape.lake }, stone = new T.MeshStandardMaterial();
{ const it = underloft(root, area, { K, kit, U: { uTime: { value: 0 }, uNoise: { value: null } }, fx: { value: 1000 }, animate: moves, running: () => on, mist() {}, brick: stone, stone, curb: stone }); for (let r; !(r = it.next()).done;) { slices++; if (r.value === 'wait') await new Promise(q => setTimeout(q, 5)); } }
const parts = []; root.updateMatrixWorld(true); root.traverse(o => { if (o.geometry) parts.push(o); }); const part = n => { const o = root.getObjectByName(n); assert.ok(o, n); return o; }, count = o => (o.geometry.isInstancedBufferGeometry ? o.geometry.instanceCount : 1);

test('it is made in many slices, of whole numbers, and is light enough', () => {
  assert.ok(slices > 300, slices + ' slices'); let tris = 0, meshes = 0, folk = 0;
  for (const o of parts) { for (const n in o.geometry.attributes) assert.ok(o.geometry.attributes[n].array.every(Number.isFinite), o.name + ' ' + n); if (!o.visible) continue; meshes++; if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * count(o); if (o.geometry.isInstancedBufferGeometry) folk += count(o); }
  assert.ok(meshes <= 145, meshes + ' shapes'); assert.ok(tris < 1.7e6, Math.round(tris) + ' triangles'); assert.ok(folk > 150, folk + ' people and creatures'); assert.ok(lights.length <= 70, lights.length + ' places for a lamp');
});
test('only two sewers run through it, and there is dry ground between', () => {
  let wet = 0, all = 0; for (let x = 680; x < 1740; x += 9) for (let z = -1510; z < -370; z += 9) { if (!inA(x, z, 10) || shape.lake(x, z) < 20) continue; all++;   // the great lake on its east side is not counted
    const y = area.ground(x, z), sewer = Math.abs(z - plan.TRUNK.z) < plan.TRUNK.half && x < plan.TRUNK.to || Math.hypot(x - plan.CISTERN.x, z - plan.CISTERN.z) < plan.CISTERN.pool || plan.INK.some(s => s.some(([a, , b], i) => i && nearSeg(x, z, s[i - 1][0], s[i - 1][2], a, b) < 8)); if (sewer || y < plan.LAKE.y) wet++; }
  assert.ok(wet / all < .16, 'a sixth at most is water: ' + (wet / all).toFixed(3));
  let low = 99, high = 0; for (let x = 700; x < 1720; x += 12) for (let z = -1490; z < -390; z += 12) if (inA(x, z, 20) && shape.lake(x, z) > 20) { const y = area.ground(x, z); low = Math.min(low, y); high = Math.max(high, y); } assert.ok(low < 4 && high > 78, 'and it goes up and down: ' + low.toFixed(0) + ' to ' + high.toFixed(0)); assert.ok(high < plan.SINK + 6, 'under the roof');
});
const nearSeg = (x, z, a, b, c, d) => { const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); return Math.hypot(x - a - t * (c - a), z - b - t * (d - b)); };
test('every place has a name, lies inside, and is found where it is pointed at', () => {
  for (const [name, x, z, r] of plan.SPOTS) { assert.ok(inA(x, z), name + ' lies outside'); assert.ok(r > 10 && name.length > 5 && name.length < 60, name); const s = area.spotAt(x, z); assert.ok(s, name); assert.ok(Math.hypot(s.x - x, s.z - z) < 90, name + ' is taken for ' + s.name); assert.ok(s.view >= 150); }
  for (const n of ['The Stacks', 'gorge', 'crypts', 'vault', 'Pipe Town', 'Redaction', 'fighting pit', 'stills', 'dock', 'tunnel', 'Long Drop', 'toadstool', 'buried street', 'beast-seller', 'floating market', 'toll gate', 'lantern rock', 'rafts', 'great arch']) assert.ok(plan.SPOTS.some(s => s[0].includes(n)), n);
  const own = plan.SPOTS.map(s => s[0]).join(' ').toLowerCase(); for (const n of ['judge', 'chain', 'secret', 'hidden']) assert.ok(!own.includes(n), 'nothing here is for the game master alone: ' + n);
});
test('the roads can be walked: no step on them is a cliff, and they lie where they were drawn', () => {
  for (const [, , pts] of plan.ROADS) { const line = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p)), false, 'centripetal').getSpacedPoints(60); let last = null; line.forEach((p, i) => { const y = area.ground(p.x, p.z); if (last !== null) assert.ok(Math.abs(y - last) < 7, `a step of ${(y - last).toFixed(1)} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`); last = y; if (i > 3 && i < 57) assert.ok(Math.abs(y - p.y) < 6.5, `${(y - p.y).toFixed(1)} off at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`); }); }
});
test('the skiffs go under the toll gate only while it is up, and nothing moves while nobody is below', () => {
  const gate = part('Scrap gate'), toll = part('Toll skiff that moves'), sold = part('Skiff that moves'); let low = 99, high = 0, last = null;
  for (let t = 0; t < 200; t += .1) { for (const f of moves) f(t); const y = gate.position.y; low = Math.min(low, y); high = Math.max(high, y); if (Math.abs(toll.position.x - gate.position.x) < 9) assert.ok(y > 13, 'the gate is up while the skiff is under it, ' + t.toFixed(1));
    assert.ok(sold.position.x > plan.MARKET.x0 + 7 && sold.position.x < plan.MARKET.x1 - 5 && Math.abs(sold.position.z - plan.MARKET.z - 16.6) < 1, `the other keeps to the open side: ${sold.position.x.toFixed(1)}, ${sold.position.z.toFixed(1)}`); if (last) assert.ok(toll.position.distanceTo(last) < 1.2, 'no jump at ' + t.toFixed(1)); last = toll.position.clone(); }
  assert.ok(low < 1 && high > 14); on = false; const y = gate.position.y, x = sold.position.x; for (const f of moves) f(330.5); assert.ok(gate.position.y === y && sold.position.x === x); on = true;
});
test('the lake is huge, runs past two sides of the map, and is water wherever a boat or an isle is', () => {
  let wet = 0; for (let x = 900; x < 2090; x += 20) for (let z = -2380; z < 400; z += 20) if (shape.lake(x, z) < 0) wet += 400; const town = H.length * 2.598 * R * R; assert.ok(wet > town * 1.1, `more water than town: ${(wet / town).toFixed(2)}`);
  for (const [x, z] of [[2095, -2300], [2095, -1500], [2095, -700], [2095, 0], [1500, -2385], [1200, -2385]]) assert.ok(shape.lake(x, z) < -60, `open water at the edge of the map: ${x}, ${z}`); assert.ok(shape.loops.length === 1, 'one outline'); assert.equal(area.spotAt(2000, -1800)?.name, plan.OPEN_WATER);
  for (const [n, { at: [x, z], r }] of Object.entries(plan.ISLES)) if (n !== 'arch') assert.ok(shape.lake(x, z) < -r * .7, n + ' stands in the water: ' + shape.lake(x, z).toFixed(0));
  for (const [i, path] of routes().entries()) { const { name, takes, make } = plan.ROUTES[i], wide = make === 'cutter' ? 17 : 11; for (const [x, z] of path) { assert.ok(shape.lake(x, z) < -wide, `${name} runs aground at ${x.toFixed(0)}, ${z.toFixed(0)}: ${shape.lake(x, z).toFixed(0)}`); for (const [n, s] of Object.entries(plan.ISLES)) if (n !== 'arch') assert.ok(Math.hypot(s.at[0] - x, s.at[1] - z) > s.r + wide, `${name} runs into the ${n} at ${x.toFixed(0)}, ${z.toFixed(0)}`); }
    let last = null; for (let t = 0; t <= takes * 2; t += .5) { const [x, z, a] = sailsAt(path, t / takes); if (last) { assert.ok(Math.hypot(x - last[0], z - last[1]) < 7, name + ' jumps'); assert.ok(Math.abs(Math.atan2(Math.sin(a - last[2]), Math.cos(a - last[2]))) < .12, name + ' turns on the spot'); } last = [x, z, a]; } }
});
test('what stands in the water is seen in it upside down, and the boats with their mirror', () => {
  const glass = part('Underloft lake, what it mirrors'); assert.equal(glass.scale.y, -1); assert.ok(glass.children.length >= 6); for (const n of ['black cutter', 'ferryman', 'fisher']) { const b = part(`Underloft ${n} that moves`); for (const f of moves) f(77); const twin = part('Underloft boats that mirror').children[plan.ROUTES.findIndex(r => r.name === n)]; b.updateWorldMatrix(true, false); twin.updateWorldMatrix(true, false); const p = b.getWorldPosition(new T.Vector3()), q = twin.getWorldPosition(new T.Vector3()); assert.ok(Math.abs(p.x - q.x) + Math.abs(p.z - q.z) < 1e-6 && Math.abs(p.y + q.y - 2 * plan.LAKE.y) < 1e-6, n); }
});
