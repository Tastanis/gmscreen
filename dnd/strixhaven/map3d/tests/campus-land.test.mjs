import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { registerHooks } from 'node:module';

const here = new URL('../', import.meta.url), three = new URL('lib/three/build/three.module.js', here).href;
const loader = registerHooks({ resolve(id, ctx, next) { if (id === 'three') return { url: three, shortCircuit: true }; if (id.startsWith('three/addons/')) return { url: new URL('lib/three/examples/jsm/' + id.slice(13), here).href, shortCircuit: true }; return next(id, ctx); } });
globalThis.location ??= { search: '' };
const blank = () => ({ style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getContext: () => null }); globalThis.document ??= { createElement: blank, createElementNS: blank };
globalThis.fetch = async url => { const f = new URL(url); return new Response(fs.readFileSync(f), { status: 200 }); };
const T = await import('three'), lore = await import('../lorehold-canyons.js?v=1'), land = await import('../campus-land.js?v=1'), silver = await import('../silver-land.js?v=1'), { crown, crowned } = await import('../silver-crowns.js?v=1'), { inWard } = await import('../civic-plan.js');
await lore.canyons; await land.campusLand; await silver.silverLand;
// a second reading of Silverquill's land, on a day its file cannot be had
const line = globalThis.fetch; globalThis.fetch = async () => { throw new Error('no line'); }; const lost = await import('../silver-land.js?lost'), nothing = await lost.silverLand; globalThis.fetch = line;
const NX = 880, NZ = 1016, W = 3780, D = 4364.772;
const flat = () => { const dx = W / (NX - 1), dz = D / (NZ - 1), H = new Float32Array(NX * NZ).fill(20), pos = new Float32Array(NX * NZ * 3), nor = new Float32Array(NX * NZ * 3); for (let j = 0, k = 0; j < NZ; j++) for (let i = 0; i < NX; i++, k++) { pos.set([-W / 2 + i * dx, 20, -D / 2 + j * dz], k * 3); nor[k * 3 + 1] = 1; } return { H, pos, nor, nx: NX, nz: NZ, dx, dz }; };
const read = (g, x, z) => g.H[Math.round((z + D / 2) / g.dz) * NX + Math.round((x + W / 2) / g.dx)] - 20;

// the land is laid once and then let go of, so both tests look at the same ground
const ground = flat(); lore.sculptLorehold(ground); land.sculptCampus(ground); silver.sculptSilver(ground);

test('the packed land opens, and every height it adds is a sensible one', () => {
  const g = ground; let lo = 9e9, hi = -9e9, n = 0; for (const h of g.H) { assert.ok(Number.isFinite(h)); lo = Math.min(lo, h); hi = Math.max(hi, h); if (h !== 20) n++; }
  assert.ok(n > 60000, 'the land is there'); assert.ok(hi - 20 < 420 && lo - 20 > -200, `${lo} to ${hi}`);
  for (let k = 0; k < g.nor.length; k += 3001 * 3) assert.ok(Math.abs(Math.hypot(g.nor[k], g.nor[k + 1], g.nor[k + 2]) - 1) < 1e-4);
});

test('Central Campus stands where it stood: the plaza, its pool and the great road round it are not moved', () => {
  const g = ground; for (let r = 0; r <= 430; r += 43) for (let a = 0; a < 6.28; a += .31) assert.ok(Math.abs(read(g, r * Math.cos(a), -242.5 + r * Math.sin(a))) < .3, 'plaza ' + r);
});

test('the city of Silverquill stays on its own paving: no new ground rises inside its wall, and outside it the land stays flat', () => {
  for (let x = 620; x < 1860; x += 9) for (let z = -1560; z < -300; z += 9) if (inWard(x, z, 8)) assert.ok(Math.abs(read(ground, x, z)) < .1, `inside ${x} ${z}`);
  const b = zlib.gunzipSync(fs.readFileSync(new URL('terrain/silverquill-land-1.bin.gz', here))), u = new Uint8Array(b.buffer, b.byteOffset + 20), ni = b.readUInt16LE(4), nj = b.readUInt16LE(6), step = b.readFloatLE(8), x0 = b.readFloatLE(12), z0 = b.readFloatLE(16), rise = lore.heights(u, ni, nj); let n = 0, moved = 0;
  for (let j = 0, k = 0; j < nj; j++) for (let i = 0; i < ni; i++, k++) { if (inWard(x0 + i * step, z0 + j * step, 12)) { n++; assert.equal(rise[k], 0); } else if (rise[k]) { moved++; assert.ok(Math.abs(rise[k]) < 2, 'flat'); } }
  assert.ok(n > 20000 && moved > 3000 && moved < 15000, n + ' ' + moved);
});

test('Silverquill\'s scrubland comes with the map for everyone, and if its file cannot be had the map opens with the land as it was', async () => {
  assert.ok(await silver.silverLand, 'loaded with nothing on the address'); assert.equal(nothing, null); const g = flat(); lost.sculptSilver(g); assert.ok(g.H.every(h => h === 20)); const wood = [['inkdark', [{ x: 900, y: 20, z: -400, s: 1 }]]]; assert.equal(lost.wild(wood), wood); assert.equal(lost.dressSilver({}), null); assert.equal(lost.silverMap(T, {}).z, 0);
});

test('the six Silverquill buildings get whole shapes, within a budget, and their moving parts keep still when nobody is near', () => {
  for (const name of ['Arbitration Steps', 'Ashgrave Mannor', 'Whispertube Tenements', 'Rose Stage', 'Dramatorium', 'Meterworks Stage']) {
    assert.ok(crowned(name) > 60); const group = new T.Group(), anim = [], camera = new T.PerspectiveCamera(); camera.position.set(0, 60, 300); crown(name, { group, scale: 5, depth: 1.1, time: { value: 2 }, camera, anim }); let tri = 0, draws = 0;
    group.traverse(o => { if (!o.isMesh && !o.isPoints) return; draws++; const p = o.geometry.attributes.position; for (let i = 0; i < p.count * 3; i += 7) assert.ok(Number.isFinite(p.getComponent(Math.floor(i / 3), i % 3)), name + ' ' + o.name); if (o.isInstancedMesh) assert.ok(o.instanceMatrix.array.every(Number.isFinite), name); if (o.isMesh) tri += (o.geometry.index ? o.geometry.index.count : p.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
    assert.ok(tri < 60000 && draws < 24, `${name}: ${tri} triangles in ${draws}`); for (const f of anim) f(1, .016); const whole = group.getObjectByName(name + ' • crown'); assert.equal(whole.visible, false, 'waits for its building'); group.userData.pickTier = whole; for (const f of anim) f(1, .016); assert.equal(whole.visible, true); const moving = group.getObjectByName(name + ' • moving'); assert.equal(moving.visible, true); camera.position.set(0, 60, 9000); for (const f of anim) f(2, .016); assert.equal(moving.visible, false);
  }
  assert.equal(crown('Grandloft Hall', {}), null);
});

test('one file, one tag: every page and module asks for the same edition of each of these, so none is loaded twice', () => {
  const seen = new Map(); for (const f of fs.readdirSync(here).filter(f => /\.(js|php)$/.test(f))) for (const [, name, tag] of fs.readFileSync(new URL(f, here), 'utf8').matchAll(/from\s*['"]\.\/([\w-]+\.js)(\?[^'"]*)?['"]/g)) { if (!seen.has(name)) seen.set(name, new Map()); const t = seen.get(name); t.set(tag || '', [...(t.get(tag || '') || []), f]); }
  for (const name of ['lorehold-canyons.js', 'lorehold-mesas.js', 'woods.js', 'campus-land.js', 'cover.js', 'quandrix-stones.js', 'silver-land.js', 'silver-crowns.js', 'silver-exterior.js', 'grove.js', 'mage-match.js', 'mage-puppet.js', 'broom-duel.js', 'tower-mascots.js']) assert.equal(seen.get(name)?.size, 1, name + ' ' + JSON.stringify([...(seen.get(name) || [])]));
});
loader.deregister?.();
