// The golems of the Archive (December 2026). Four are finished, polished and grand, and walk their rounds in the hall that leads nowhere.
// One was never finished. Part of its head is gone, and a shoulder, and pieces out of its side; one arm stops at the elbow, and one shin is a post. It limps down the true way with a lantern,
// stopping to look back for whoever is behind it. The forearm it lacks still lies on the anvil in the forge.
// Each golem is one light model (figures.js) hung on the bones below. A foot that is down stays where it was put while the body passes over it, so nothing slides.
import * as T from 'three';
import { halos } from './deep-relief.js';
import { clamp, lerp, sstep, hypot, sin, cos, pi, TAU } from './archive-kit.js?v=1';
import { Cast, openFigures, roundLight } from './figures.js?v=1';

export const FIGURES = './models/figures-archive-1.bin';   // the golems and the sleeper, cut down from the full sculpts (tools/figures/)

const HIPS = 0, CHEST = 1, HEAD = 2, ARM = [3, 5], FORE = [4, 6], THIGH = [7, 10], SHIN = [8, 11], FOOT = [9, 12], LANTERN = 13;
const HIP_Y = 23.4, HIP_X = 6, L1 = 11.4, L2 = 10.8, ANKLE = 2.95, SOLE = 2.95, STANCE = .62;

// ---- the walk. s is how far it has come; everything about the pose follows from that, and from how much it is turning to look back
const A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3(), X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), M = new T.Matrix4(), E = new T.Euler(), P = {}, F = {};
const limb = (m, from, to, ahead) => { Y.subVectors(from, to).normalize(); X.crossVectors(Y, ahead).normalize(); Z.crossVectors(X, Y); return m.makeBasis(X, Y, Z).setPosition(from); };
const turnAt = (m, parent, x, y, z, rx, ry, rz) => { m.makeRotationFromEuler(E.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z); return parent ? m.premultiply(parent) : m; };
export function step(phase) {   // where a foot is in its step: how far along (0 to 1 of a whole pace), how high, how tipped
  const u = phase - Math.floor(phase); if (u < STANCE) return { on: 0, up: 0, tip: .42 * sstep(STANCE - .16, STANCE, u), u };
  const v = (u - STANCE) / (1 - STANCE); return { on: v * v * (3 - 2 * v), up: sin(v * pi), tip: lerp(.42, -.3, sstep(0, .8, v)) * (1 - sstep(.88, 1, v)), u };
}
export class Walker {
  constructor(group, route, { scale, pace, speed, at, limp = 0, back = 0, toe = [8.6, 8.6] }) { Object.assign(this, { group, route, scale, pace, speed, limp, back, toe, s: at, look: 0, still: 0, wave: 0, nod: 0, duck: 0 }); group.scale.setScalar(scale); this.bones = Array.from({ length: 16 }, () => new T.Matrix4()); }
  foot(k, side, yaw, base) {   // where foot k stands, in the golem's own measure
    const { pace, scale, s, route } = this, st = step(s / pace + k * .5), from = s - st.u * pace + STANCE * pace / 2, d = from + st.on * pace; route.at(d, F); const wide = HIP_X * scale * side * 1.02, wx = F.x + F.tz * wide, wz = F.z - F.tx * wide, c = cos(yaw), n = sin(yaw), dx = (wx - base.x) / scale, dz = (wz - base.z) / scale;
    return { x: dx * c - dz * n, y: (F.y - base.y) / scale + st.up * 3.6, z: dx * n + dz * c, tip: st.tip, turn: Math.atan2(F.tx, F.tz) - yaw, on: st.on, u: st.u, toe: this.toe[k], world: [wx, F.y, wz] };
  }
  walk(dt) { this.s += this.speed * dt * (1 + .12 * cos(TAU * 2 * this.s / this.pace)); }
  pose(t) {
    const { bones: b, route, pace, s, limp, look, wave, duck } = this, ph = s / pace; route.at(s, P); route.at(s + pace * .3, F); const yaw = Math.atan2(P.tx + F.tx, P.tz + F.tz), base = { x: P.x, y: P.y, z: P.z }; this.group.position.set(P.x, P.y, P.z); this.group.rotation.y = yaw;
    route.at(s + pace * .55, F); let bend = Math.atan2(F.tx, F.tz) - yaw; bend = Math.atan2(sin(bend), cos(bend)) * (1 - this.still) * (limp ? .5 : 1);
    const feet = this.feet = [this.foot(0, 1, yaw, base), this.foot(1, -1, yaw, base)], go = 1 - this.still, w = TAU * ph, lean = cos(w - TAU * .31), bad = limp * Math.max(0, -lean) ** 1.5, breath = sin(t * 1.3) * .22 * this.still, back = this.back + duck * .2;
    // the hips ride over the foot that is down, dropping on the bad leg
    const low = Math.min(...feet.map(f => f.on ? 9 : f.y)), hx = lean * (1.15 + limp * .85), hy = HIP_Y + .55 * cos(2 * w - TAU * .62) - .5 + (low < 9 ? low * .8 : 0) - bad * 1.9 + breath - duck * 1.6, hz = -.4 + back * .4;
    turnAt(b[HIPS], null, hx, hy, hz, .02 + back * .06, .1 * sin(w) * go, -lean * .045 - bad * .09);
    turnAt(b[CHEST], b[HIPS], 0, 3.4, 0, .05 + back + .02 * cos(2 * w) + breath * .04, -.17 * sin(w) * go - look * .72 + bend * .22, lean * .04 + bad * .16 - bend * .09);
    turnAt(b[HEAD], b[CHEST], 0, 17.6, 1.2 + back * 6, -back * .75 + .03 * sin(2 * w) + this.nod + duck * .3, .1 * sin(w) * go - look * .95 + bend * .5, -lean * .03 - look * .12);
    for (const [k, side] of [[0, 1], [1, -1]]) { const f = feet[k], hip = A.set(side * HIP_X, -.6, 0).applyMatrix4(b[HIPS]).clone(), n = f.turn, up = f.tip > 0 ? f.toe : -4.4, c = cos(f.tip), q = sin(f.tip), roll = f.tip > 0 ? up * (1 - c) + SOLE * q : 0, ankle = B.set(f.x + sin(n) * roll, f.y + ANKLE + up * q + SOLE * (c - 1), f.z + cos(n) * roll).clone(), most = (L1 + L2) * .998; let d = ankle.distanceTo(hip); if (d > most) { ankle.y += (d - most) * .9; d = Math.min(most, ankle.distanceTo(hip)); }
      const along = C.subVectors(ankle, hip).normalize().clone(), a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a)), ahead = new T.Vector3(sin(n) + side * .12, 0, cos(n)), out = ahead.addScaledVector(along, -ahead.dot(along)).normalize(), knee = hip.clone().addScaledVector(along, a).addScaledVector(out, h);
      limb(b[THIGH[k]], hip, knee, out); limb(b[SHIN[k]], knee, ankle, out); b[FOOT[k]].makeRotationFromEuler(E.set(f.tip, n, 0, 'YXZ')).setPosition(ankle); }
    // the arms swing against the legs. The broken one holds its lantern up instead, and waves what it has of the other
    const swing = cos(w) * go;
    if (!limp) for (const [k, side] of [[0, 1], [1, -1]]) { const q = swing * side; turnAt(b[ARM[k]], b[CHEST], side * 13.6, 13.4, 0, .34 * q - .04, 0, side * .1); turnAt(b[FORE[k]], b[ARM[k]], 0, -10.6, 0, -.26 - .2 * Math.max(0, -q), 0, -side * .05); }
    else { const up = look, sway = sin(t * 2.1) * .12;
      turnAt(b[ARM[1]], b[CHEST], -13.2, 13, 0, -.5 - up * .95 + swing * .1 + duck * .3, -.1 - up * .35, -.2 - up * .5); turnAt(b[FORE[1]], b[ARM[1]], 0, -10.6, 0, -1.02 + up * .35 + swing * .07, 0, .1);
      turnAt(b[ARM[0]], b[CHEST], 12.4, 11.6, 0, .36 * swing + .1 - wave * (1 + .5 * sin(t * 5.2)), 0, .16 + wave * .9);
      A.set(0, -13.4, .8).applyMatrix4(b[FORE[1]]); turnAt(b[LANTERN], null, A.x, A.y, A.z, .16 * sin(w * 2 + 1) * go + sway * (.4 + up * 1.6), 0, .14 * cos(w + .6) * go + sway * up); }
  }
}

// ---- setting them going
// the round of the finished ones: down one side of the hall, a wide turn before the carved door, back up the other side, a turn before the steps. Two go down while two come back, far enough apart to pass
export const ROUND = { scale: .92, pace: 28, speed: 10.5, at: 60, lane: 20.6 };
export function roundsOf(HALL, Route) {
  const dx = HALL.to[0] - HALL.from[0], dz = HALL.to[1] - HALL.from[1], L = hypot(dx, dz), ux = dx / L, uz = dz / L, at = (u, v) => [HALL.from[0] + ux * u - uz * v, HALL.y + .1, HALL.from[1] + uz * u + ux * v], pts = [], { lane } = ROUND, u0 = 53, u1 = L - 69, turn = (u, from) => { for (let i = 1; i < 10; i++) { const a = from + pi * i / 10; pts.push(at(u + cos(a) * lane, sin(a) * lane)); } };
  for (let i = 0; i <= 6; i++) pts.push(at(lerp(u0, u1, i / 6), -lane)); turn(u1, -pi / 2); for (let i = 6; i >= 0; i--) pts.push(at(lerp(u0, u1, i / 6), lane)); turn(u0, pi / 2);
  return new Route(pts, true, 1.5);
}
export function* golems(root, c, way, HALL, PLAZA, lampMap) {
  const Route = way.constructor, crowd = [], book = yield* openFigures(FIGURES); if (!book) return;
  const stand = function* (name, figure, opts) { const g = new T.Group(); g.name = name + ' moves'; root.add(g); const k = new Walker(g, opts.route, opts); k.name = name; k.cast = new Cast(book, figure, { clock: c.U.uTime, sphere: [0, 28, 0, 48], far: 420, glow: opts.glow ? 2.2 : 1.5, label: 'Archive, ' + name.toLowerCase() }); yield* k.cast.make(g); k.cast.at(0, M.identity());
    // the dark it stands in, and the light it carries with it
    const pad = new T.Mesh(new T.PlaneGeometry(2, 2).rotateX(-pi / 2), new T.ShaderMaterial({ name: 'Archive golem ground', transparent: true, depthWrite: false, fog: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12, uniforms: { uTone: { value: new T.Color(opts.glow || 0).multiplyScalar(opts.glow ? .5 : 0) } }, vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vAt; uniform vec3 uTone; void main() { float d = length(vAt), l = max(0.0, 1.0 - d); gl_FragColor = vec4(uTone * l * l, .62 * (1.0 - smoothstep(.12, .42, d))); }' })); pad.scale.setScalar(opts.glow ? 42 : 34); pad.position.y = .9; pad.name = name + ', light on the ground, moves'; pad.renderOrder = 2; pad.raycast = () => {}; pad.userData.keepSep = pad.userData.noShadow = true; g.add(pad); crowd.push(k); k.pose(0); yield; return k; };
  // the four in the hall
  const rounds = roundsOf(HALL, Route); for (let i = 0; i < 4; i++) yield* stand('Finished golem ' + (i + 1), 'golem' + i, { ...ROUND, route: rounds, at: rounds.length * (i / 4) + ROUND.at });
  // the broken one: from the plaza down to the mouth of the last passage, keeping to one side, and back up along the other
  const a = 46, b = way.nearest(-845, 784), p = {}, trail = [], under = [way.nearLow(-968, 398)]; for (let s = a; s <= b; s += 12) { way.at(s, p); trail.push([p.x - p.tz * 4, p.y + .1, p.z + p.tx * 4]); } way.at(b + 8, p); trail.push([p.x, p.y + .1, p.z]); for (let s = b; s >= a; s -= 12) { way.at(s, p); trail.push([p.x + p.tz * 4.4, p.y + .1, p.z - p.tx * 4.4]); } way.at(a - 11, p); trail.push([p.x, p.y + .1, p.z]);
  const road = new Route(trail, true, 1.5), down = b - a, friend = yield* stand('Unfinished golem', 'half', { route: road, scale: .92, pace: 24, speed: 11, at: 40, limp: 1, back: .26, toe: [8.2, 5.2], glow: 0xffb050 }); friend.halt = 0; friend.next = 90; friend.road = road; friend.down = down;
  const lantern = halos(friend.group, 'Unfinished golem, lantern, moves', [[0, 0, 0, 46, 0xffb050, 1.2], [0, 0, 0, 16, 0xffe0a0, 1]], c.fx, 1), heart = halos(friend.group, 'Unfinished golem, heart, moves', [[0, 0, 0, 30, 0xff9a3a, .9]], c.fx, 1), spot = { x: 0, y: 0, z: 0, col: new T.Color(0xffb458), k: 105, dist: 120, fl: .12, ph: 1 }; for (const h of [lantern, heart]) { h.frustumCulled = false; h.userData.keepSep = true; } c.spots?.push(spot); const v = new T.Vector3();
  // the light round each, from the lamps near it; one of them looks again each frame
  const here = new Float32Array(3), probe = new Float32Array(12), tell = k => { const p = k.group.position, up = k === friend ? .5 : .36; roundLight((x, y, z) => { here.fill(0); lampMap.fall(p.x, p.y + 24, p.z, x, y, z, here, 0); return here; }, up, probe); probe[0] += .2; probe[4] += .2; probe[8] += .22; probe[2] += .1; probe[6] += .1; probe[10] += .11; k.cast.lit(0, probe); };
  // and what was thrown away: a head, a hand, half a chest and an arm in the pit, and in the forge the forearm the broken one still wants
  const spares = []; for (const [figure, list] of [['golem0', c.spare.filter(q => q.of !== 'half')], ['half', c.spare.filter(q => q.of === 'half')]]) { if (!list.length) continue; const cast = new Cast(book, figure, { many: list.length, clock: c.U.uTime, glow: figure === 'half' ? 1 : 0, far: 340, label: 'Archive, spare pieces of ' + figure }); spares.push(cast); yield* cast.make(root); const none = new T.Matrix4().makeScale(0, 0, 0), as = new T.Matrix4(); list.forEach((q, i) => { cast.set(i, cast.f.bones.map(b => q.show[b[0]] || none)); cast.at(i, q.at); cast.tint(i, new T.Color(q.tint)); const e = as.copy(q.at).elements; roundLight((x, y, z) => { here.fill(0); lampMap.fall(e[12], e[13] + 8, e[14], x, y, z, here, 0); return here; }, .4, probe); probe[0] += .14; probe[4] += .14; probe[8] += .16; cast.lit(i, probe); }); }
  // the sleeper at the bottom of it all
  const lich = c.sleeper && new Cast(book, 'lich', { clock: c.U.uTime, glow: 1.3, far: 620, label: 'Archive, the lich on its throne' }); if (lich) { yield* lich.make(root); const e = c.sleeper.at.elements; lich.at(0, c.sleeper.at); roundLight((x, y, z) => { here.fill(0); lampMap.fall(e[12] + x * 6, e[13] + 20, e[14] + 6 + z * 6, x, y, z, here, 0); return here; }, .6, probe); probe[0] += .13; probe[4] += .12; probe[8] += .16; probe[2] += .05; probe[6] += .05; probe[10] += .07; lich.lit(0, probe); for (const m of lich.meshes) { m.geometry.boundingSphere.set(new T.Vector3(e[12], e[13] + 20, e[14]), 34); m.frustumCulled = true; } c.sleeper.breathe(lich, 0); }
  let turn = 0;
  const move = (t, dt) => { dt = Math.min(dt || 0, .1);
    for (const k of crowd) { if (k === friend) { // walk on a while, stop with both feet down, look round, hold the lantern up, beckon, and go on. Under the bridge it stoops
        const far = Math.min(...under.map(q => hypot(k.group.position.x - q.x, k.group.position.z - q.z) + (Math.abs(k.group.position.y - q.y) > 20 ? 999 : 0))); k.duck = 1 - sstep(26, 60, far);
        if (k.halt > 0) { k.halt -= dt; const e = 8.2 - k.halt; k.look = sstep(.5, 2, e) * (1 - sstep(6.6, 8, e)); k.wave = sstep(2.4, 3.2, e) * (1 - sstep(5.4, 6.2, e)); k.nod = .16 * (e > 5 && e < 6.6 ? sin((e - 5) / 1.6 * TAU) : 0); k.still = clamp(Math.min(e * 1.6, k.halt * 1.6)); if (k.halt <= 0) { k.look = k.wave = k.nod = k.still = 0; k.next = k.s + (k.s < down ? 170 : 460); } }
        else { const u = k.s / k.pace, f = u - Math.floor(u); k.s += k.speed * dt * (1 + .42 * cos(TAU * (f - .12)) + (k.s > down ? .15 : 0)); if (k.s >= k.next && f > .02 && f < .1 && far > 110) k.halt = 8.2; if (k.s > road.length) { k.s -= road.length; k.next = 90; } } }
      else k.walk(dt); k.pose(t); k.cast.set(0, k.bones); k.cast.split(); }
    tell(crowd[turn = (turn + 1) % crowd.length]);
    if (lich) { c.sleeper.breathe(lich, t); lich.split(); } for (const q of spares) q.split(); v.set(0, -9, 0).applyMatrix4(friend.bones[LANTERN]); lantern.position.copy(v); friend.group.updateMatrixWorld(); v.applyMatrix4(friend.group.matrixWorld); spot.x = v.x; spot.y = v.y; spot.z = v.z; heart.position.set(1, 9.4, 4).applyMatrix4(friend.bones[CHEST]); };
  for (const k of crowd) tell(k); move(0, 0); c.golems = { crowd, friend, move }; root.userData.golems = c.golems; c.animate.push((t, dt) => { if (c.running()) move(t, dt); });
  c.mark('golems', crowd[0].group.position.x, crowd[0].group.position.y + 28, crowd[0].group.position.z); yield;
}
