// Lord Droxen on his throne: he sits where the seat is, nothing that must stay put moves, and every movement ends where it began
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, statSync } from 'node:fs'; import { registerHooks } from 'node:module';
const three = new URL('../lib/three/build/three.module.js', import.meta.url).href;
registerHooks({ resolve(name, context, next) { return name === 'three' ? { url: three, shortCircuit: true } : next(name, context); } });
const { opened, corners } = await import('./open-figures.mjs'), { droxen, Lord, gaze, flare, DROXEN_FOLK, SEAT, ROUND } = await import('../droxen.js'), T = await import('three');
const book = await opened(DROXEN_FOLK), { f, p, bone } = corners(book, 'droxen'), lord = new Lord(f), name = i => f.bones[i][0], source = readFileSync(new URL('../droxen.js', import.meta.url), 'utf8');
const through = (t, n, at, you) => new T.Vector3(...at).applyMatrix4(lord.pose(t, you)[lord.body.names.get(n)]), LOOK = [[0, 0], [.4, -.3], [-.46, .16]];
// how a corner hangs on its bones, all four of them
const weights = (() => { const B = new Uint8Array(book.geo, f.at), n = f.n, o = 14 * n; return i => [0, 1, 2, 3].map(j => [B[o + j * n + i], B[o + (4 + j) * n + i] / 255]).filter(q => q[1]); })();
const spot = (i, m) => { const a = new T.Vector3(p[3 * i], p[3 * i + 1], p[3 * i + 2]), out = new T.Vector3(), v = new T.Vector3(); for (const [b, w] of weights(i)) out.addScaledVector(v.copy(a).applyMatrix4(m[b]), w); return out; };

test('one small file with him alone in it, and a much lighter model for far off', () => {
  assert.equal(f.k, 4); assert.deepEqual(book.list.figs.map(q => q.name), ['droxen']); assert.ok(statSync(new URL('../' + DROXEN_FOLK, import.meta.url)).size < 2e6);
  assert.ok(f.t / 3 > 13000 && f.t / 3 < 19000, 'faces near: ' + f.t / 3); assert.ok(f.f / 3 > 3000 && f.f / 3 < 5600, 'faces far: ' + f.f / 3);
});
test('he sits on the seat as it stands in dead-city.js', () => {
  assert.equal(f.units, SEAT.scale); assert.equal(f.floor, SEAT.step); const y = m => (m - SEAT.step) / SEAT.scale, city = readFileSync(new URL('../dead-city.js', import.meta.url), 'utf8'); assert.match(city, /export function throne/);
  // his hips just over the cushion, his boots on the step, his right hand above the skull of that arm, the staff's foot on the step
  const at = n => f.bones.find(b => b[0] === n)[2]; assert.ok(at('arm.R')[1] > y(47) && at('hand.R')[1] > y(48.7), 'the hand clears the skull'); assert.ok(at('head')[1] > y(50) && at('head')[1] < y(54)); assert.ok(Math.abs(f.staff[0][1]) < .01); assert.ok(f.lo[1] > y(34.9), 'the cloak lies on the platform the throne stands on, at 35, and not in it'); assert.ok(f.hi[1] < y(58), 'the staff stays under the great skull');
});
test('everything begins again after one round, and nothing jumps on the way', () => {
  for (const you of LOOK) { const a = lord.pose(0, you).map(m => m.clone()), b = lord.pose(ROUND, you); a.forEach((m, i) => m.elements.forEach((v, k) => assert.ok(Math.abs(v - b[i].elements[k]) < 1e-9, name(i)))); }
  const ends = [['head', f.chin], ['f1.R', f.tips[0]], ['f4.R', f.tips[3]], ['r6', f.bones.find(b => b[0] === 'r6')[2]], ['r11', f.bones.find(b => b[0] === 'r11')[2]], ['fore.R', f.bones.find(b => b[0] === 'hand.R')[2]]], was = ends.map(([n, at]) => through(0, n, at)); let most = 0;
  for (let k = 1; k <= ROUND * 30; k++) { const m = lord.pose(k / 30); ends.forEach(([n, at], i) => { const v = new T.Vector3(...at).applyMatrix4(m[lord.body.names.get(n)]); most = Math.max(most, v.distanceTo(was[i])); was[i] = v; }); }
  assert.ok(most < .012, 'the furthest anything goes in a thirtieth of a second, in metres: ' + most.toFixed(4)); assert.deepEqual(gaze(0), gaze(ROUND)); assert.equal(flare(0), 0); assert.ok(flare(51) > .99);
});
test('staff, boots, lap and cloak lie still, and his left hand never slides on the staff', () => {
  const grip = new T.Vector3(...f.staff[0]).lerp(new T.Vector3(...f.staff[1]), .653);
  for (let t = 0; t < ROUND; t += .7) for (const you of LOOK) { const m = lord.pose(t, you); assert.ok(m[0].equals(new T.Matrix4()), 'the root'); assert.ok(grip.clone().applyMatrix4(m[lord.body.names.get('hand.L')]).distanceTo(grip) < 1e-6, 'the hand'); }
  let low = 0; for (let i = 0; i < f.n; i++) if (p[3 * i + 1] < .55 && !/^r\d/.test(name(bone[i]))) { low++; assert.equal(name(bone[i]), 'root'); } assert.ok(low > 1500);
});
test('the ribbon hangs on his fingertips, waves, and never tears or thickens', () => {
  const strip = []; for (let i = 0; i < f.n; i++) if (/^r\d/.test(name(bone[i]))) strip.push(i); assert.ok(strip.length > 100); const rest = strip.map(i => new T.Vector3(p[3 * i], p[3 * i + 1], p[3 * i + 2])), tip = new T.Vector3(...f.tips[0]).add(new T.Vector3(...f.tips[1])).multiplyScalar(.5);
  const top = strip.filter((_, n) => rest[n].distanceTo(tip) < .05); assert.ok(top.length > 5, 'its head is at his fingers'); let waved = 0; const pairs = []; rest.forEach((a, i) => { for (let j = i + 1; j < rest.length; j++) { const d = a.distanceTo(rest[j]); if (d > .004 && d < .03) pairs.push([i, j, d]); } }); assert.ok(pairs.length > 200);
  for (let t = 0; t < ROUND; t += 1.3) { const m = lord.pose(t), now = strip.map(i => spot(i, m)), off = new T.Vector3(); f.tips.slice(0, 2).forEach((q, i) => off.addScaledVector(new T.Vector3(...q).applyMatrix4(m[lord.body.names.get(`f${i + 1}.R`)]).sub(new T.Vector3(...q)), .5));
    for (const i of top) assert.ok(spot(i, m).sub(new T.Vector3(p[3 * i], p[3 * i + 1], p[3 * i + 2])).distanceTo(off) < .008, 'it leaves the fingers'); now.forEach((v, n) => { waved = Math.max(waved, v.distanceTo(rest[n])); }); for (const [i, j, d] of pairs) assert.ok(Math.abs(now[i].distanceTo(now[j]) - d) < .5 * d + .001, 'it is pulled apart'); }
  assert.ok(waved > .025 && waved < .12, 'how far it waves: ' + waved.toFixed(3));
});
test('his head turns far enough to see and not further than a neck goes, and looks at the watcher only when it should', () => {
  let left = 0, right = 0; for (let t = 0; t < ROUND; t += .5) { const [side, down, on] = gaze(t); left = Math.max(left, side); right = Math.min(right, side); assert.ok(Math.abs(side) <= .35 && Math.abs(down) <= .11 && on >= 0 && on <= 1); } assert.ok(left > .25 && right < -.25);
  const chin = [0, 14].map(t => LOOK.map(you => through(t, 'head', f.chin, you))); assert.ok(chin[0][1].distanceTo(chin[0][0]) > .02); assert.ok(chin[1][1].distanceTo(chin[1][0]) < 1e-9);
});
test('droxen() works in slices, stands him where it is told, and needs no lamp of its own', () => {
  const root = new T.Group(), animate = [], clock = { value: 0 }, place = new T.Matrix4().makeRotationY(.8).setPosition(300, 0, -120); let on = true;
  for (const light of [undefined, [[300, 60, -120, new T.Color(0x60ff90), 2, 190]], () => [.3, .3, .3], new Float32Array(12).fill(.2)]) {
    root.clear(); animate.length = 0; const g = droxen(root, { place, light, clock, animate, running: () => on }); let r, slices = 0; do { r = g.next(); slices++; } while (!r.done && slices < 500); const cast = r.value; assert.ok(cast && slices > 2); assert.equal(animate.length, 1); assert.ok(root.children.length === 2 && root.children.every(m => m.isMesh && m.layers.mask === 8 && m.userData.noShadow));
    const s = cast.stands, foot = new T.Vector3(...f.staff[0]), at = [0, 1, 2].map(j => s[4 * j] * foot.x + s[4 * j + 1] * foot.y + s[4 * j + 2] * foot.z + s[4 * j + 3]), want = foot.clone().multiplyScalar(SEAT.scale).add(new T.Vector3(0, SEAT.step, 0)).applyMatrix4(place); at.forEach((v, j) => assert.ok(Math.abs(v - want.getComponent(j)) < 1e-3));
    assert.ok([...s.slice(20, 32)].every(Number.isFinite) && s[20] > .05); cast.eye.set(300, 90, 0); root.updateMatrixWorld(true); const v0 = cast.pose.version; for (const go of animate) go(51); assert.ok(cast.pose.version > v0 && s[19] > 1, 'his eyes burn'); on = false; const v1 = cast.pose.version; for (const go of animate) go(52); assert.equal(cast.pose.version, v1); on = true;
  }
  assert.doesNotMatch(source, /flat varying|PointLight|SpotLight/);
});
