import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

// Silverquill's scrubland, built whole as the map builds it
const here = new URL('../', import.meta.url), three = new URL('lib/three/build/three.module.js', here).href;
registerHooks({ resolve(id, ctx, next) { if (id === 'three') return { url: three, shortCircuit: true }; return next(id, ctx); } });
globalThis.location = { search: '' };
const blank = () => ({ style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getContext: () => null }); globalThis.document = { createElement: blank, createElementNS: blank };
globalThis.fetch = async url => new Response(fs.readFileSync(new URL(url)), { status: 200 });
const T = await import('three'), silver = await import('../silver-land.js?v=1'), { inWard } = await import('../civic-plan.js'); await silver.silverLand;
const noise = (x, z) => .5 * Math.sin(x * 1.7 + 2 * Math.sin(z * .9)) * Math.cos(z * 1.3), heightAt = () => 20;
const wood = (n, k) => Array.from({ length: n }, (_, i) => ({ x: 620 + (i * 37) % 1230, y: 20, z: -2100 + (i * 91) % 2050, s: 1.5, ry: 0, k }));
const before = [['inkdark', wood(300)], ['bare', wood(200)], ['swamp', [{ x: 300, y: 1, z: 1400, s: 2 }]]], groups = silver.wild(before.map(g => [...g]), { heightAt, noise });
const list = []; const fill = (m, l) => { m.name = ''; l.forEach((t, i) => { m.setMatrixAt(i, new T.Matrix4().compose(new T.Vector3(t.x, t.y, t.z), new T.Quaternion(), new T.Vector3(t.sx ?? t.s, t.sy ?? t.s, t.sz ?? t.s))); }); list.push([m, l]); return m; };
const scene = new T.Scene(), camera = new T.PerspectiveCamera(), anim = [], made = silver.dressSilver({ scene, camera, anim, time: { value: 0 }, fill, heightAt, noise, stoneMat: new T.MeshStandardMaterial() });

test('the dark wood keeps its trees, but for the few that stood in the wash, and other colleges keep theirs', () => {
  const had = Object.fromEntries(before.map(([k, l]) => [k, l.length])); for (const [k, l] of groups) { assert.ok(l.length <= had[k] && l.length > had[k] * .93, `${k} ${l.length} of ${had[k]}`); for (const t of l) assert.ok([t.x, t.y, t.z, t.s].every(Number.isFinite), k); } assert.equal(groups.find(g => g[0] === 'swamp')[1].length, 1); assert.equal(groups.length, before.length);
});

test('scrub, dry grass and stones stand outside the city, whole and within a budget', () => {
  assert.ok(made.stands > 20); let tri = 0; const kinds = {};
  for (const [m, l] of list) { const k = m.name.split(' · ')[1]; kinds[k] = (kinds[k] || 0) + l.length; tri += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 * l.length; for (const v of m.geometry.attributes.position.array) assert.ok(Number.isFinite(v), k); for (const t of l) { assert.ok([t.x, t.y, t.z].every(Number.isFinite)); assert.ok(!inWard(t.x, t.z, 26), `${m.name} ${t.x} ${t.z}`); } }
  for (const k of ['sage', 'brush', 'thorn', 'tuft', 'tall', 'weed']) assert.ok(kinds[k] > 9, k + ' among ' + JSON.stringify(kinds)); for (const k of ['reed', 'pad', 'fern', 'flower', 'heather']) assert.ok(!kinds[k], 'nothing green and wet: ' + k); assert.ok(tri < 850000 && list.length < 230, `${tri} triangles in ${list.length}`);
  console.log(Math.round(tri), 'triangles in', list.length, 'lots;', JSON.stringify(kinds));
  camera.position.set(0, 9000, 0); for (const f of anim) f(1, .016); assert.ok(list.every(([m]) => !m.visible), 'nothing small is drawn from far off');
});

test('the land stays flat: one shallow wash and low drifts, and nothing moves in the city or on a road', async () => {
  const { openLand, heights } = await import('../lorehold-canyons.js?v=1'), d = await openLand('./terrain/silverquill-land-1.bin.gz'), v = new DataView(d), ni = v.getUint16(4, true), nj = v.getUint16(6, true), st = v.getFloat32(8, true), x0 = v.getFloat32(12, true), z0 = v.getFloat32(16, true), n = ni * nj, u = new Uint8Array(d, 20), rise = heights(u, ni, nj); let lo = 0, hi = 0, moved = 0;
  for (let k = 0; k < n; k++) { const h = rise[k]; lo = Math.min(lo, h); hi = Math.max(hi, h); if (!h) continue; moved++; assert.ok(!inWard(x0 + k % ni * st, z0 + Math.floor(k / ni) * st, 20), 'the city'); assert.ok(u[6 * n + k] > 3, 'a road or a place at ' + k); } assert.ok(lo > -1.8 && hi < 2 && moved < n * .06, `${lo} to ${hi}, ${moved} of ${n} spots moved`);
});

test('tumbleweeds roll along open ground, and never jump', () => {
  const roll = scene.children.find(c => /rolling/.test(c.name)); assert.ok(roll && made.rolling >= 3); const M = new T.Matrix4(), V = new T.Vector3(), S = new T.Vector3(), Q = new T.Quaternion(), was = [];
  roll.instanceMatrix.array.fill(0); for (let t = 0; t < 90; t += 1 / 20) { for (let i = 0; i < roll.count; i++) { camera.position.set(1200, 300, -700); anim.forEach(f => f(t, .05)); roll.getMatrixAt(i, M); M.decompose(V, Q, S); if (S.x < .02) { was[i] = null; continue; } assert.ok(!inWard(V.x, V.z, 26) && V.y > 19.9 && V.y < 24, `${V.x} ${V.y} ${V.z}`); if (was[i]) assert.ok(was[i].distanceTo(V) < 1.6, 'it jumped ' + was[i].distanceTo(V)); was[i] = V.clone(); } } assert.ok(was.some(Boolean));
});
