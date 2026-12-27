// The Archive's depths (December 2026): one way down from the west door to the lich at the bottom of the east end, and it never runs straight. It strides out over a gorge on tall
// piers, doubles back, winds round a pit and passes under its own bridges, and by the end it has gone through seven chambers, one to an element: air, earth, rot, fire, green, water, void.
// In each chamber floats a piece of a broken spell circle. From each piece a thin line of light runs down the way, so that seven lines arrive at the seven gaps in the circle on the lich's floor.
// The grand bright hall by the door, where the finished golems walk their rounds, leads to a door that is only carved on a wall. The true way is the one the broken golem limps down.
// This file holds the plan, the ground, the way and what runs along it. archive-chambers.js fills the chambers and the hall, lich-chambers.js the bottom, prism-doors.js what lies behind the
// throne, golems.js makes what walks, spell-circle.js cuts the circle, archive-kit.js is what all of it is made with.
import * as T from 'three';
import { halos } from './deep-relief.js';
import { Works, LampMap, surfaces, mount, seeded, clamp, lerp, sstep, hypot, sin, cos, pi, TAU, two, cut, turned } from './archive-kit.js?v=1';
import { CHAMBERS, hallOfGolems } from './archive-chambers.js?v=1';
import { lichChambers } from './lich-chambers.js?v=1';
import { golems, FIGURES } from './golems.js?v=1';
import { fetchFigures } from './figures.js?v=1';
import { shard } from './spell-circle.js?v=1';

// ---- the plan, seen from above. r: how far a chamber reaches to the sides and up and down the map; y: how high its floor lies above the pit's own floor
export const ELEMENTS = [
  { key: 'air', at: [-1640, 345], r: [130, 108], y: 84, rise: 14, light: 0xa9c8ff, floor: 0xb4bbe6, wall: 0x7c7fb4, stand: [-1636, 86, 312] },
  { key: 'earth', at: [-1365, 262], r: [130, 104], y: 78.5, rise: 18, light: 0xffb040, floor: 0xa9713a, wall: 0x8a5a30, stand: [-1362, 79.5, 240] },
  { key: 'rot', at: [-1070, 300], r: [132, 110], y: 75, rise: 20, light: 0xdde23c, floor: 0x6d6030, wall: 0x5c4a34, stand: [-1066, 76, 280] },
  { key: 'fire', at: [-1075, 565], r: [130, 102], y: 24, rise: 26, light: 0xff5a1e, floor: 0x3a2824, wall: 0x44302a, stand: [-1062, 25, 542] },
  { key: 'green', at: [-1385, 575], r: [140, 110], y: 21.5, rise: 28, light: 0x4dff6a, floor: 0x4c8638, wall: 0x4a6236, stand: [-1382, 22.5, 562] },
  { key: 'water', at: [-1215, 860], r: [138, 108], y: 19, rise: 26, light: 0x2ff0e8, floor: 0x8fa294, wall: 0x7d9c98, stand: [-1206, 18, 820] },
  { key: 'void', at: [-915, 848], r: [124, 110], y: 12.5, rise: 26, light: 0xb050ff, floor: 0x40305e, wall: 0x32264e, stand: [-915, 17, 866] },
];
// the true way: x, how high, z
export const WAY = [[-1822, 92, 610], [-1790, 92, 610], [-1752, 91.5, 588], [-1706, 91, 566], [-1652, 90, 570], [-1606, 89, 548], [-1592, 88, 506], [-1622, 87, 474], [-1674, 86.4, 464], [-1714, 86, 440], [-1712, 85.6, 408], [-1668, 85.2, 398], [-1612, 85, 380], [-1580, 85, 330],
  [-1546, 84, 290], [-1506, 82.5, 292], [-1472, 81, 322], [-1428, 79.5, 322], [-1388, 79, 298], [-1336, 79, 302], [-1296, 78.5, 330], [-1252, 78, 322], [-1228, 77.5, 276], [-1202, 77, 236], [-1168, 76.5, 244], [-1158, 76, 294], [-1146, 75.5, 336], [-1112, 75.5, 360], [-1064, 75.5, 350], [-1018, 75.5, 350], [-984, 75, 376],
  [-965, 73.5, 418], [-960, 71, 446], [-944, 64, 478], [-912, 55.5, 490], [-878, 47, 476], [-862, 38.5, 442], [-876, 31, 406], [-910, 26.5, 390], [-956, 25, 397], [-1002, 24.5, 416], [-1030, 24.5, 456], [-1014, 24.5, 506], [-1008, 24.5, 560], [-1046, 24.5, 604], [-1110, 24.5, 618], [-1166, 24, 600], [-1206, 23.5, 570], [-1248, 23, 588],
  [-1292, 22.5, 616], [-1336, 22, 640], [-1388, 22, 630], [-1432, 22, 606], [-1474, 22, 622], [-1520, 21.7, 642], [-1566, 21.5, 624], [-1592, 21.4, 580], [-1618, 21.3, 534], [-1662, 21.2, 520], [-1696, 21, 550], [-1700, 20.8, 602], [-1674, 20.6, 648], [-1622, 20.4, 664], [-1562, 20.2, 668], [-1512, 20, 690], [-1478, 19.6, 728], [-1436, 19, 750], [-1392, 18.4, 768],
  [-1350, 18, 806], [-1312, 17.5, 850], [-1262, 17, 872], [-1205, 16.8, 888], [-1150, 16.6, 874], [-1105, 16.4, 890], [-1060, 15.6, 876], [-1020, 14.6, 836], [-985, 13.6, 786], [-935, 12.9, 754], [-880, 12.5, 758], [-838, 12, 790], [-800, 11, 814], [-765, 9.8, 792], [-756, 8.4, 748], [-738, 6.6, 712], [-738, 5.6, 690], [-738, 5.3, 672]];
export const GORGE = [-1640, 594, 86, 96, 20];   // the high way crosses it, and later the low way winds along its floor
export const PIT = [-922, 436, 90, 19];          // the way goes down round the middle of this one, on arches, and out under its own bridge
export const HALL = { from: [-1772, 692], to: [-1562, 980], half: 51, y: 82 };
export const LICH = { at: [-738, 602], r: 90, y: 5, platform: [-748, 420, 58, 12], study: [-640, 488, 44, 8], crypt: [-638, 742, 44, 6] };
export const PLAZA = [-1792, 616, 46, 92];
export const VOID_HOLE = [-915, 866, 52];

// a line that is walked: how far along it, and it says where that is
export class Route {
  constructor(points, closed = false, step = 2) {
    const line = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)), closed, 'centripetal'); line.arcLengthDivisions = points.length * 30; this.length = line.getLength(); this.closed = closed; const n = this.n = Math.ceil(this.length / step); this.P = new Float32Array((n + 1) * 3);
    const v = new T.Vector3(); for (let i = 0; i <= n; i++) { line.getPointAt(i / n, v); this.P.set([v.x, v.y, v.z], i * 3); }
  }
  at(s, out = {}) { const { P, n, length } = this; s = this.closed ? ((s % length) + length) % length : clamp(s, 0, length); const f = Math.min(s / length * n, n - 1e-6), i = Math.floor(f), t = f - i, a = i * 3, b = a + 3; out.x = lerp(P[a], P[b], t); out.y = lerp(P[a + 1], P[b + 1], t); out.z = lerp(P[a + 2], P[b + 2], t);
    const w = j => { if (this.closed) return ((j % n) + n) % n * 3; return clamp(j, 0, n) * 3; }, c = w(i - 2), d = w(i + 2), e = w(i - 1), g = w(i + 3), dx = lerp(P[d] - P[c], P[g] - P[e], t), dz = lerp(P[d + 2] - P[c + 2], P[g + 2] - P[e + 2], t), L = hypot(dx, dz) || 1; out.tx = dx / L; out.tz = dz / L; return out; }   // the heading changes evenly too, so whoever walks here turns without a jerk
  nearest(x, z) { let best = 0, bd = 1e18; for (let i = 0; i <= this.n; i++) { const d = (this.P[i * 3] - x) ** 2 + (this.P[i * 3 + 2] - z) ** 2; if (d < bd) { bd = d; best = i; } } return best / this.n * this.length; }
  nearLow(x, z) { let best = null; for (let i = 0; i <= this.n; i++) { const o = i * 3; if (hypot(this.P[o] - x, this.P[o + 2] - z) < 30 && (!best || this.P[o + 1] < best.y)) best = { x: this.P[o], y: this.P[o + 1], z: this.P[o + 2], s: i / this.n * this.length }; } return best; }   // where two stretches cross, the lower one
}
// the stretches where the way is a bridge: over the gorge, and wherever it passes over itself
export function spans(way) { const out = [], p = {}, q = {}; let run = null; for (let s = 0; s <= way.length; s += 4) { way.at(s, p); let over = p.y > 60 && hypot((p.x - GORGE[0]) / (GORGE[2] + 2), (p.z - GORGE[1]) / (GORGE[3] + 2)) < 1; for (let u = 0; !over && u < way.length; u += 8) { if (Math.abs(u - s) < 120) continue; way.at(u, q); over = p.y - q.y > 30 && hypot(p.x - q.x, p.z - q.z) < 40; } over ||= p.y > PIT[3] + 9 && hypot(p.x - PIT[0], p.z - PIT[1]) < PIT[2] - 2; if (over) { if (!run) out.push(run = [s, s]); run[1] = s; } else run = null; } return out; }
const wobble = seed => { const r = seeded(seed), g = Float32Array.from({ length: 4096 }, r); return (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = sstep(0, 1, x - i), v = sstep(0, 1, z - j), q = (a, b) => g[((a & 63) << 6) | (b & 63)]; return lerp(lerp(q(i, j), q(i + 1, j), u), lerp(q(i, j + 1), q(i + 1, j + 1), u), v) * 2 - 1; }; };
export const reach = (e, x, z) => hypot((x - e.at[0]) / e.r[0], (z - e.at[1]) / e.r[1]);

// ---- the ground: one sheet, its height worked out once on a grid and read back by everything that stands on it
export const STEP = 4;
export function* land(way, inside, box) {
  const [x0, z0, x1, z1] = box, NX = Math.ceil((x1 - x0) / STEP) + 1, NZ = Math.ceil((z1 - z0) / STEP) + 1, H = new Float32Array(NX * NZ), far = new Float32Array(NX * NZ).fill(99), wy = new Float32Array(NX * NZ), on = new Uint8Array(NX * NZ), tint = new Float32Array(NX * NZ * 3), n1 = wobble(11), n2 = wobble(23), n3 = wobble(37);
  // how far each spot is from the way, and how high the way runs there. The little paths to the stands count as part of it, only narrower
  const stamp = (x, y, z, less) => { const i0 = Math.max(0, Math.floor((x - 40 - x0) / STEP)), i1 = Math.min(NX - 1, Math.ceil((x + 40 - x0) / STEP)), j0 = Math.max(0, Math.floor((z - 40 - z0) / STEP)), j1 = Math.min(NZ - 1, Math.ceil((z + 40 - z0) / STEP)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = hypot(x0 + i * STEP - x, z0 + j * STEP - z) + less, k = j * NX + i; if (d < far[k]) { far[k] = d; wy[k] = y; } } };
  const bridges = spans(way); yield;
  for (let s = 0, p = {}; s < way.length; s += 3) { if (bridges.some(([a, b]) => s > a - 2 && s < b + 2)) continue; way.at(s, p); stamp(p.x, p.y, p.z, 0); } yield;
  const paths = ELEMENTS.map(e => { const s = way.nearest(e.stand[0], e.stand[2]), p = way.at(s); return { e, s, a: [p.x, p.y, p.z], b: e.stand }; });
  for (const { e, a, b } of paths) { if (e.key === 'air' || e.key === 'void') continue; for (let t = 0; t <= 1; t += .06) stamp(lerp(a[0], b[0], t), lerp(a[1], b[1], sstep(.2, .9, t)), lerp(a[2], b[2], t), 9.5); for (let a = 0; a < 6; a++) stamp(b[0] + cos(a) * 9, b[1], b[2] + sin(a) * 9, 6); }
  yield;
  const hx = HALL.to[0] - HALL.from[0], hz = HALL.to[1] - HALL.from[1], hl = hypot(hx, hz), ux = hx / hl, uz = hz / hl, rooms = [[-1782, 656, 34, 78, 8], [...PLAZA, 4], [-748, 512, 44, 7, 9], [...LICH.at, LICH.r, LICH.y, 13], [...LICH.platform, 9], [...LICH.study, 11], [...LICH.crypt, 11]], c = new T.Color(), rock = new T.Color(0x6f625f), rockE = new T.Color(0x453b57), black = new T.Color(0x1c1826), rotten = new T.Color(0x46303c), gorge = new T.Color(0x615663);
  const tf = ELEMENTS.map(e => new T.Color(e.floor)), tw = ELEMENTS.map(e => new T.Color(e.wall));
  for (let j = 0; j < NZ; j++) { if (j % 7 === 6) yield; for (let i = 0; i < NX; i++) { const x = x0 + i * STEP, z = z0 + j * STEP, k = j * NX + i; if (!inside(x, z)) { H[k] = 60; continue; } on[k] = 1;
    // the rock between: as high as the chambers round about it, and some more
    let W = 0, Y = 0, best = 9, bi = 0; for (let q = 0; q < 7; q++) { const e = ELEMENTS[q], d = reach(e, x, z), w = 1 / (.12 + Math.max(0, d - .9) ** 2 * 6) ** 5; W += w; Y += w * (e.y + e.rise * (1 - .62 * clamp((z - e.at[1]) / e.r[1]))); if (d < best) { best = d; bi = q; } }
    { const d = Math.max(0, hypot(x - LICH.at[0], z - LICH.at[1]) / LICH.r - .9), w = 1 / (.12 + d * d * 5) ** 5; W += w; Y += w * (LICH.y + 34 - 22 * clamp((z - LICH.at[1]) / LICH.r)); }
    { const a = (x - HALL.from[0]) * ux + (z - HALL.from[1]) * uz, b = Math.abs((x - HALL.from[0]) * uz - (z - HALL.from[1]) * ux), d = Math.max(0, b - HALL.half, -a, a - hl) / 90, w = 1 / (.12 + d * d * 6) ** 5; W += w; Y += w * (HALL.y - 3); }
    { const d = Math.max(0, hypot(x - PLAZA[0], z - PLAZA[1]) - PLAZA[2]) / 90, w = 1 / (.12 + d * d * 6) ** 5; W += w; Y += w * 97; }
    { const d = Math.max(0, hypot((x - GORGE[0]) / GORGE[2], (z - GORGE[1]) / GORGE[3]) - .9), w = 1 / (.12 + d * d * 6) ** 5; W += w; Y += w * 58; }
    let h = Y / W + n1(x / 46, z / 46) * 9 + n2(x / 17, z / 17) * 4; const shelf = 9, f = h / shelf, st = Math.floor(f); h = lerp(h, (st + sstep(.66, .94, f - st)) * shelf, .92) + n3(x / 7, z / 7) * .7; h = Math.min(h, 100);
    c.copy(rock).lerp(rockE, clamp((x + 1250) / 500)); const near = clamp(1.55 - best) * .75; c.lerp(tw[bi], near * near);
    // the chambers, let down into it
    const e = ELEMENTS[bi], d = best + n1(x / 31 + 9, z / 31) * .06 + n2(x / 12, z / 12 + 5) * .025, inn = 1 - sstep(.95, 1.07, d);
    if (inn > 0) { let y = e.y, m = inn; const u = n1(x / 26 + 40, z / 26), v = n2(x / 11, z / 11 + 30);
      if (e.key === 'air') y = lerp(e.y - 36, e.y, sstep(.8, .92, d + v * .03)); else if (e.key === 'earth') y += u * 2.4 + v * 1.2 + sstep(.7, 1, d) * 5; else if (e.key === 'rot') y += u * 3 + v * 1.4 - 7 * sstep(.12, .42, u) * (1 - sstep(.8, .95, d)); else if (e.key === 'fire') y = lerp(e.y - 11, e.y + 1.5 + v * 2, sstep(.7, .86, d + u * .08)); else if (e.key === 'green') y += u * 3.2 + v * 1.1 + sstep(.66, 1, d) * 6; else if (e.key === 'water') y = e.y - 9 + sstep(.76, .98, d + u * .05) * 12 + v * 1.2; else y += u * 1.6 + v * .8;
      h = lerp(h, y, m); c.lerp(tf[bi], m * (1 - .25 * sstep(.8, 1, d))); if (e.key === 'rot') c.lerp(rotten, m * .75 * sstep(.05, .5, v * .6 - u * .7)); }
    { const d = hypot((x - GORGE[0]) / GORGE[2], (z - GORGE[1]) / GORGE[3]) + n1(x / 27, z / 27) * .07, m = 1 - sstep(.92, 1.08, d); if (m > 0) { h = lerp(h, GORGE[4] + n1(x / 21, z / 21) * 2.6 + n2(x / 9, z / 9), m); c.lerp(gorge, m * .8); } }
    { const q = hypot(x - PIT[0], z - PIT[1]), m = 1 - sstep(PIT[2] - 6, PIT[2] + 6, q + n1(x / 24, z / 24) * 8); if (m > 0) { h = lerp(h, PIT[3] + n2(x / 10, z / 10) * 2, m); c.lerp(gorge, m * .6); } }
    for (const [cx, cz, r, y, soft] of rooms) { const q = hypot(x - cx, z - cz); if (q < r + soft) { const m = 1 - sstep(r, r + soft, q); h = lerp(h, y, m); c.lerp(cx < -1700 ? rock : black, m); } }
    { const a = (x - HALL.from[0]) * ux + (z - HALL.from[1]) * uz, b = Math.abs((x - HALL.from[0]) * uz - (z - HALL.from[1]) * ux), q = Math.max(b - HALL.half, -a, a - hl - 4), m = 1 - sstep(0, 9, q); if (m > 0) { h = lerp(h, HALL.y - .6, m); } }
    // the way itself, cut through or carried over whatever lies there. Over the cloud and at the lip of the hole it is built, not dug
    const over = e.key === 'air' && d < .86, m = over ? 0 : 1 - sstep(20.5, 29, far[k] + n2(x / 9, z / 9) * 1.2); if (m > 0) { h = lerp(h, wy[k], m); }
    { const q = hypot(x - VOID_HOLE[0], z - VOID_HOLE[1]) + v3(n2, x, z) * 3; if (q < VOID_HOLE[2] + 5) { h = lerp(-96, h, sstep(VOID_HOLE[2] - 5, VOID_HOLE[2] + 5, q) ** 2); c.multiplyScalar(sstep(VOID_HOLE[2] - 16, VOID_HOLE[2] + 5, q)); } }
    H[k] = h; tint[3 * k] = c.r; tint[3 * k + 1] = c.g; tint[3 * k + 2] = c.b; } }
  yield;
  const yAt = (x, z) => { const u = clamp((x - x0) / STEP, 0, NX - 1.001), v = clamp((z - z0) / STEP, 0, NZ - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * NX + i; return lerp(lerp(H[k], H[k + 1], a), lerp(H[k + NX], H[k + NX + 1], a), b); };
  const wayFar = (x, z) => { const i = Math.round((x - x0) / STEP), j = Math.round((z - z0) / STEP); return i < 0 || j < 0 || i >= NX || j >= NZ ? 99 : far[j * NX + i]; };
  return { H, far, on, tint, NX, NZ, x0, z0, yAt, wayFar, paths, bridges };
}
const v3 = (n, x, z) => n(x / 8, z / 8);

const HASH = 'vec2 h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }\n';
function* groundMesh(L, S, lampMap, U, dark) {
  const { H, on, tint, NX, NZ, x0, z0, far } = L, P = new Float32Array(NX * NZ * 3), N = new Float32Array(NX * NZ * 3), out = new Float32Array(NX * NZ * 3), ix = [];
  // the soft dark in every hollow: how much lower a spot lies than the ground round it
  const soft = Float32Array.from(H), row = new Float32Array(Math.max(NX, NZ)), blur = (n, m, a, b) => { const r = 5; for (let j = 0; j < m; j++) { let s = 0; for (let i = 0; i < n; i++) row[i] = soft[j * b + i * a]; for (let i = -r; i <= r; i++) s += row[clamp(i, 0, n - 1)]; for (let i = 0; i < n; i++) { soft[j * b + i * a] = s / (2 * r + 1); s += row[Math.min(n - 1, i + r + 1)] - row[Math.max(0, i - r)]; } } };
  for (let i = 0; i < 2; i++) { blur(NX, NZ, 1, NX); yield; blur(NZ, NX, NX, 1); yield; }
  for (let j = 0; j < NZ; j++) { if (j % 24 === 23) yield; for (let i = 0; i < NX; i++) { const k = j * NX + i, o = 3 * k, y = H[k], nx = H[Math.max(k - 1, j * NX)] - H[Math.min(k + 1, j * NX + NX - 1)], nz = H[j ? k - NX : k] - H[j < NZ - 1 ? k + NX : k], f = 1 / hypot(nx, 2 * STEP, nz); P[o] = x0 + i * STEP; P[o + 1] = y; P[o + 2] = z0 + j * STEP; N[o] = nx * f; N[o + 1] = 2 * STEP * f; N[o + 2] = nz * f; if (!on[k]) continue;
    lampMap.fall(P[o], y, P[o + 2], N[o], N[o + 1], N[o + 2], out, o); const d = (.3 + .7 * Math.exp(-clamp((soft[k] - y) / 11, 0, 3))) * (1 + .6 * clamp((y - soft[k] - .4) / 7)); tint[o] *= d; tint[o + 1] *= d; tint[o + 2] *= d;
    if (i < NX - 1 && j < NZ - 1 && on[k + 1] && on[k + NX] && on[k + NX + 1]) { const a = k, b = k + 1, c = k + NX, e = k + NX + 1; Math.abs(H[a] - H[e]) < Math.abs(H[b] - H[c]) ? ix.push(a, c, e, a, e, b) : ix.push(a, c, b, b, c, e); } } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setAttribute('color', new T.BufferAttribute(tint, 3)); g.setAttribute('aGlow', new T.BufferAttribute(out, 3)); g.setIndex(ix); yield;
  // a picture of the plan: how far from the way each spot is, and the soft dark under whatever stands there
  const w = 1024, h = Math.round(w * NZ / NX), D = new Uint8Array(w * h * 2), sx = (NX - 1) * STEP / w, sz = (NZ - 1) * STEP / h, V = new Float32Array(w * h).fill(1);
  for (const [x, z, r, k] of dark) { const R = r * 1.8, i0 = Math.max(0, Math.floor((x - R - x0) / sx)), i1 = Math.min(w - 1, Math.ceil((x + R - x0) / sx)), j0 = Math.max(0, Math.floor((z - R - z0) / sz)), j1 = Math.min(h - 1, Math.ceil((z + R - z0) / sz)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = hypot(x0 + (i + .5) * sx - x, z0 + (j + .5) * sz - z); if (d < R) V[j * w + i] *= 1 - k * (1 - sstep(r * .55, R, d)); } } yield;
  for (let j = 0; j < h; j++) { if (j % 128 === 127) yield; const v = j / (h - 1) * (NZ - 1), b = Math.min(NZ - 2, v | 0), t = v - b; for (let i = 0; i < w; i++) { const u = i / (w - 1) * (NX - 1), a = Math.min(NX - 2, u | 0), s = u - a, k = b * NX + a, d = lerp(lerp(far[k], far[k + 1], s), lerp(far[k + NX], far[k + NX + 1], s), t); D[2 * (j * w + i)] = V[j * w + i] * 255; D[2 * (j * w + i) + 1] = Math.min(255, d * 6); } }
  const plan = new T.DataTexture(D, w, h, T.RGFormat); plan.magFilter = plan.minFilter = T.LinearFilter; plan.needsUpdate = true;
  const m = S.solid(''), own = m.onBeforeCompile; m.name = 'Archive ground'; m.roughness = .93;
  m.onBeforeCompile = (sh, r) => { own(sh, r); Object.assign(sh.uniforms, { uPlan: { value: plan }, uSpan: { value: new T.Vector4(x0, z0, 1 / ((NX - 1) * STEP), 1 / ((NZ - 1) * STEP)) } });
    sh.fragmentShader = 'uniform sampler2D uPlan; uniform vec4 uSpan;\n' + HASH + `float slabs(vec2 p) { vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = h2(i + g) * .72 + .14, r = g + o - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else b = min(b, d); } return sqrt(b) - sqrt(a); }\n` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 plan = texture2D(uPlan, (vOwn.xz - uSpan.xy) * uSpan.zw).rg; float off = plan.g * 42.5; vec3 lie = normalize(cross(dFdx(vOwn), dFdy(vOwn))); float steep = 1.0 - abs(lie.y);
      { float bands = texture2D(uGrain, vec2(vOwn.x * .004 + vOwn.z * .003, vOwn.y * .052)).r, crag = texture2D(uGrain, vec2((vOwn.x + vOwn.z) * .021, vOwn.y * .017)).g; diffuseColor.rgb *= mix(1.0, (.36 + .8 * bands) * (.55 + .75 * crag), smoothstep(.2, .55, steep)); }
      { float road = (1.0 - smoothstep(13.4, 14.4, off)) * (1.0 - smoothstep(.3, .5, steep)), kerb = smoothstep(11.3, 11.9, off); vec3 stone = mix(vec3(.17, .14, .24), vec3(.47, .40, .31), .12 + .88 * smoothstep(5.0, 21.0, vOwn.y)) * (.8 + .5 * texture2D(uGrain, vOwn.xz * .03).b); if (road > .01) { float s = slabs(vOwn.xz * .19); stone *= mix(.45 + .55 * smoothstep(.02, .12, s), 1.25, kerb); diffuseColor.rgb = mix(diffuseColor.rgb, stone, road * .92); } }
      diffuseColor.rgb *= plan.r;`); };
  m.customProgramCacheKey = () => 'archive ground'; const mesh = new T.Mesh(g, m); mesh.name = 'Archive ground'; mesh.userData.keepSep = mesh.userData.noShadow = true; return mesh;
}

// ---- what is not stone: pools, falls, whirlwinds, drifting sparks, and the hole with stars in it. One mesh of each for the whole place
export const WATER = 0, LAVA = 1, BOG = 2, CLOUD = 3;
const FLOW = `uniform sampler2D uGrain; uniform float uClock; varying vec3 vAt; varying vec2 vUv; varying float vDeep, vKind; float n(vec2 p) { return texture2D(uGrain, p).r; } float m(vec2 p) { return texture2D(uGrain, p).g; }\n`;
function poolMesh(L, U, pools) {
  const { NX, x0, z0, H, NZ, on } = L, p = [], deep = [], kind = [], ix = [];
  for (const q of pools) if (q.disc) { const [x, z, lip] = q.disc, o = p.length / 3, n = 40; p.push(x, q.y, z); deep.push(6); kind.push(WATER); for (const [f, d] of [[.7, 4], [1, .25]]) for (let i = 0; i < n; i++) { const a = i / n * TAU, r = lip(a) * f; p.push(x + cos(a) * r, q.y, z + sin(a) * r); deep.push(d); kind.push(WATER); } for (let i = 0; i < n; i++) { const m = (i + 1) % n, a = o + 1 + i, b = o + 1 + m; ix.push(o, b, a, a, b, a + n, b, b + n, a + n); } }
  for (const { box, y, k, when } of pools) { if (!box) continue; const [a, b, c, d] = box; const at = new Map(), pt = (i, j) => { const key = j * NX + i; let v = at.get(key); if (v === undefined) { at.set(key, v = p.length / 3); p.push(x0 + i * STEP, y, z0 + j * STEP); deep.push(y - H[key]); kind.push(k); } return v; };
    const i0 = Math.max(0, Math.floor((a - x0) / STEP)), i1 = Math.min(NX - 2, Math.ceil((c - x0) / STEP)), j0 = Math.max(0, Math.floor((b - z0) / STEP)), j1 = Math.min(NZ - 2, Math.ceil((d - z0) / STEP));
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const q = j * NX + i; if (!on[q] || Math.min(H[q], H[q + 1], H[q + NX], H[q + NX + 1]) > y || (when && !when(x0 + (i + .5) * STEP, z0 + (j + .5) * STEP))) continue; const A = pt(i, j), B = pt(i + 1, j), C = pt(i, j + 1), D = pt(i + 1, j + 1); ix.push(A, C, B, B, C, D); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('aDeep', new T.Float32BufferAttribute(deep, 1)); g.setAttribute('aKind', new T.Float32BufferAttribute(kind, 1)); g.setIndex(ix);
  const mat = new T.ShaderMaterial({ name: 'Archive pools', transparent: true, depthWrite: false, fog: false, uniforms: { uGrain: U.uNoise, uClock: U.uTime }, vertexShader: 'attribute float aDeep, aKind; varying vec3 vAt; varying vec2 vUv; varying float vDeep, vKind; void main() { vAt = position; vUv = vec2(0.0); vDeep = aDeep; vKind = aKind; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: FLOW + `void main() { vec2 p = vAt.xz; float t = uClock, a, b; vec3 c; float al = 1.0;
      if (vKind < .5) { a = n(p * .016 + vec2(t * .010, t * .006)); b = m(p * .021 - vec2(t * .012, -t * .008)); float web = pow(clamp(1.0 - abs(a - b) * 5.5, 0.0, 1.0), 4.0), d = clamp(vDeep / 9.0, 0.0, 1.0); c = mix(vec3(.10, .70, .66), vec3(.01, .22, .36), sqrt(d)) + web * vec3(.14, .36, .34); float foam = 1.0 - smoothstep(.15, 1.0, vDeep + (n(p * .06 + t * .02) - .5) * 1.2); c = mix(c, vec3(.62, .92, .88), foam * .6); al = mix(.70, .96, d); }
      else if (vKind < 1.5) { vec2 w = vec2(n(p * .006 + t * .003), m(p * .006 - t * .003)) * .16; a = n(p * .011 + w + vec2(t * .004, 0.0)); b = m(p * .014 - w - vec2(0.0, t * .005)); float vein = pow(clamp(1.0 - abs(a - b) * 4.2, 0.0, 1.0), 3.0), crust = smoothstep(.40, .62, a * .6 + b * .45); c = mix(vec3(1.9, .55, .07), vec3(.30, .045, .02), crust) + vein * vec3(1.9, .85, .16); float edge = 1.0 - smoothstep(.0, 2.4, vDeep); c = mix(c, vec3(2.3, 1.15, .28), edge * .6); }
      else if (vKind < 2.5) { vec2 w = vec2(n(p * .008 + t * .004), m(p * .009 - t * .003)); a = n(p * .02 + w * .4); b = m(p * .035 - w * .3); float scum = smoothstep(.52, .62, a * .6 + b * .42); c = mix(vec3(.52, .52, .05), vec3(.20, .21, .03), smoothstep(.0, 5.0, vDeep)); c = mix(c, vec3(.52, .36, .30), scum * .6) + pow(clamp(1.0 - abs(a - b) * 6.0, 0.0, 1.0), 4.0) * vec3(.45, .5, .05); float rim = vDeep + (n(p * .05) - .5) * 1.6; c = mix(vec3(.16, .12, .06), c, smoothstep(.2, 1.1, rim)); al = smoothstep(.0, .7, rim) * .97; }
      else { vec2 w = vec2(n(p * .003 + t * .004), m(p * .003 - t * .003)) * .3; a = n(p * .0052 + w + vec2(t * .0045, 0.0)); b = m(p * .012 - w + vec2(t * .007, t * .002)); float puff = smoothstep(.36, .82, a * .66 + b * .42); c = mix(vec3(.05, .22, .74), vec3(.60, .66, 1.0), puff) * .92; al = smoothstep(.0, 9.0, vDeep + (a - .5) * 9.0) * .97; }
      gl_FragColor = vec4(c, al); }` });
  const m = new T.Mesh(g, mat); m.name = 'Archive pools'; m.renderOrder = 1; return m;
}
// a fall runs down a line of points, each [x, y, z], w wide
function fallMesh(U, falls) {
  const p = [], uv = [], kind = [], ix = []; for (const { line, w, k, spread = 1.15 } of falls) { let run = 0; const N = line.length, across = 6, o = p.length / 3; line.forEach((q, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(N - 1, i + 1)]; if (i) run += hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]); const s = q[3] ?? 0, dx = cos(s), dz = -sin(s), W = w * lerp(1, spread, i / (N - 1)); for (let j = 0; j <= across; j++) { const e = j / across * 2 - 1, c = (1 - e * e) * w * .1; p.push(q[0] + dx * e * W / 2 + sin(s) * c, q[1], q[2] + dz * e * W / 2 + cos(s) * c); uv.push(e, run); kind.push(k); } });
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < across; j++) { const a = o + i * (across + 1) + j, b = a + across + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('aKind', new T.Float32BufferAttribute(kind, 1)); g.setIndex(ix);
  const mat = new T.ShaderMaterial({ name: 'Archive falls', transparent: true, depthWrite: false, side: T.DoubleSide, fog: false, uniforms: { uGrain: U.uNoise, uClock: U.uTime }, vertexShader: 'attribute float aKind; varying vec3 vAt; varying vec2 vUv; varying float vDeep, vKind; void main() { vAt = position; vUv = uv; vDeep = 0.0; vKind = aKind; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: FLOW + `void main() { float t = uClock, slow = vKind > .5 && vKind < 1.5 ? .22 : 1.0, side = vAt.x * .031 + vAt.z * .023, a = n(vec2(side * 1.6, vUv.y * .006 - t * .20 * slow)), b = m(vec2(side * 3.4 + .4, vUv.y * .013 - t * .31 * slow)), s = a * .6 + b * .5, e = 1.0 - smoothstep(.55, 1.0, abs(vUv.x) + (b - .5) * .5); vec3 c; float al;
      if (vKind < .5) { c = mix(vec3(.12, .62, .68), vec3(.95, 1.1, 1.08), smoothstep(.42, .72, s)); al = e * (.55 + .45 * smoothstep(.35, .6, s)); } else if (vKind < 1.5) { c = mix(vec3(1.5, .32, .04), vec3(2.6, 1.35, .32), smoothstep(.38, .7, s)); al = e; } else if (vKind < 2.5) { c = mix(vec3(.4, .36, .05), vec3(.85, .8, .2), smoothstep(.4, .7, s)); al = e * .95; } else { c = mix(vec3(.55, .6, .98), vec3(1.05), smoothstep(.35, .7, s)); al = e * .8 * smoothstep(.3, .55, s); }
      gl_FragColor = vec4(c, al * smoothstep(0.0, 9.0, vUv.y)); }` });
  const m = new T.Mesh(g, mat); m.name = 'Archive falls'; m.renderOrder = 2; return m;
}
// each [x, y, z, foot radius, top radius, height, phase, colour]
function windMesh(U, winds) {
  const base = [], size = [], uv = [], tone = [], ix = [], c = new T.Color(), A = 22, B = 16; for (const [x, y, z, r0, r1, h, ph, col] of winds) for (const q of [1, .6]) { const o = uv.length / 2; c.set(col); for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { uv.push(i / A, j / B); base.push(x, y, z, ph + (q < 1 ? 3 : 0)); size.push(r0 * q, r1 * q, h); tone.push(c.r, c.g, c.b); } for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = o + j * (A + 1) + i, b = a + A + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(size, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('aBase', new T.Float32BufferAttribute(base, 4)); g.setAttribute('aTone', new T.Float32BufferAttribute(tone, 3)); g.setIndex(ix);
  const mat = new T.ShaderMaterial({ name: 'Archive whirlwinds', transparent: true, depthWrite: false, side: T.DoubleSide, fog: false, uniforms: { uGrain: U.uNoise, uClock: U.uTime }, vertexShader: `attribute vec4 aBase; attribute vec3 aTone; uniform float uClock; varying vec2 vUv; varying vec3 vTone; varying float vPh; void main() { vUv = uv; vTone = aTone; vPh = aBase.w; float h = uv.y, r = mix(position.x, position.y, pow(h, 1.7)) * (1.0 + .07 * sin(h * 17.0 - uClock * 3.0 + aBase.w)), a = uv.x * ${TAU}; vec2 lean = vec2(sin(uClock * .7 + h * 3.4 + aBase.w), cos(uClock * .55 + h * 2.7 + aBase.w)) * position.y * .42 * h; vec3 p = aBase.xyz + vec3(cos(a) * r + lean.x, h * position.z, sin(a) * r + lean.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D uGrain; uniform float uClock; varying vec2 vUv; varying vec3 vTone; varying float vPh; void main() { float h = vUv.y, a = vUv.x + h * 1.5 - uClock * .33, s = texture2D(uGrain, vec2(a, h * 2.4 - uClock * .08 + vPh)).r * .55 + .28 * (.5 + .5 * sin(a * 18.8496 + h * 3.0)) + texture2D(uGrain, vec2(a * 2.0, h * 5.0 + vPh)).g * .22, band = smoothstep(.40, .78, s); gl_FragColor = vec4(mix(vTone * .62, vec3(.86, .88, 1.05), band), (.16 + .44 * band) * smoothstep(0.0, .06, h) * (1.0 - smoothstep(.72, 1.0, h))); }` });
  const m = new T.Mesh(g, mat); m.name = 'Archive whirlwinds'; m.frustumCulled = false; m.renderOrder = 3; return m;
}
// sparks, spores, bubbles of light: each [x, y, z, colour, size, how far it travels, how fast, how wide it wanders]
function moteMesh(U, fx, motes) {
  const p = [], tone = [], go = [], c = new T.Color(), r = seeded(31); for (const [x, y, z, col, size, far, fast, wide] of motes) { p.push(x, y, z); c.set(col); tone.push(c.r, c.g, c.b, size); go.push(far, fast, wide, r()); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('aTone', new T.Float32BufferAttribute(tone, 4)); g.setAttribute('aGo', new T.Float32BufferAttribute(go, 4));
  const mat = new T.ShaderMaterial({ name: 'Archive sparks', transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, uniforms: { uClock: U.uTime, uScale: fx }, vertexShader: `attribute vec4 aTone, aGo; uniform float uClock, uScale; varying vec4 vTone; void main() { float k = fract(uClock * aGo.y + aGo.w), a = aGo.w * 40.0; vec3 p = position + vec3(sin(uClock * .5 + a) * aGo.z, k * aGo.x, cos(uClock * .43 + a * 1.3) * aGo.z); vec4 mv = modelViewMatrix * vec4(p, 1.0); float s = aTone.w * uScale / max(1.0, -mv.z); vTone = vec4(aTone.rgb, smoothstep(0.0, .15, k) * (1.0 - smoothstep(.7, 1.0, k)) * (.6 + .4 * sin(uClock * 3.0 + a)) * min(1.0, s / 1.6)); gl_PointSize = clamp(s, 1.6, 40.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec4 vTone; void main() { vec2 d = gl_PointCoord * 2.0 - 1.0; float f = max(0.0, 1.0 - dot(d, d)); gl_FragColor = vec4(vTone.rgb * 1.6, vTone.a * f * f); }' });
  const m = new T.Points(g, mat); m.name = 'Archive sparks'; m.frustumCulled = false; m.renderOrder = 4; return m;
}
function starMesh(U) {
  const [x, z, r] = VOID_HOLE, g = new T.CircleGeometry(r + 6, 56).rotateX(-pi / 2).translate(x, -8, z), mat = new T.ShaderMaterial({ name: 'Archive hole', fog: false, uniforms: { uGrain: U.uNoise, uClock: U.uTime, uMid: { value: new T.Vector3(x, r, z) } }, vertexShader: 'varying vec3 vAt, vEye; void main() { vAt = position; vEye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz - position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D uGrain; uniform float uClock; uniform vec3 uMid; varying vec3 vAt, vEye;\n' + HASH + `
      void main() { vec2 q = vAt.xz - uMid.xz; float d = length(q) / uMid.y, a = atan(q.y, q.x); vec2 v = vEye.xz / max(vEye.y, 1.0); vec3 c = vec3(.004, .002, .014);
        float tw = a + 2.6 / (d + .22) - uClock * .16; vec2 s = vec2(cos(tw), sin(tw)) * (d + .1); float arm = texture2D(uGrain, s * .21 + uClock * .004).r * .62 + texture2D(uGrain, s * .47).g * .46; c += vec3(.36, .10, .95) * pow(clamp(arm, 0.0, 1.0), 3.0) * 1.9 * smoothstep(.10, .55, d); c += vec3(.95, .35, 1.2) * pow(clamp(arm, 0.0, 1.0), 9.0) * 5.0 * smoothstep(.2, .7, d);
        for (int i = 0; i < 3; i++) { float deep = 26.0 + 46.0 * float(i), cell = 5.0 - float(i); vec2 p = (vAt.xz - v * deep) / cell, k = floor(p), h = h2(k + float(i) * 91.0), o = fract(p) - .2 - .6 * h2(k + 7.0); float on = step(.72, h.x), b = on * smoothstep(.13, .0, length(o)) * (.5 + .5 * sin(uClock * (1.0 + 2.0 * h.y) + h.x * 40.0)); c += b * mix(vec3(.75, .85, 1.5), vec3(1.5, .95, 1.3), h.y) * 1.7; }
        c *= 1.0 - .96 * (1.0 - smoothstep(.05, .24, d)); c += vec3(.62, .22, 1.35) * smoothstep(.80, 1.06, d) * 1.25; gl_FragColor = vec4(c, 1.0); }` });
  const m = new T.Mesh(g, mat); m.name = 'Archive hole'; return m;
}
// the seven lines of light. Each comes out of its own stand, joins the way, and keeps its own place across it all the way down to its socket
function threads(way, paths, sockets, end, U) {
  const p = [], uv = [], tone = [], ix = [], c = new T.Color(), out = {}; paths.forEach(({ e, s, b }, n) => { const off = d => (n - 3) * 2.8 + 2.3 * sin(d * .023 + n * 1.9), lane = off(s + 42), line = [], q0 = way.at(s + 42, {}), q1 = way.at(s, {}), A = [b[0], b[2]], B = [q0.x - q0.tz * lane, q0.z + q0.tx * lane], U0 = [(q1.x - b[0]) * 1.3, (q1.z - b[2]) * 1.3], V0 = [q0.tx * 74, q0.tz * 74], y0 = b[1] + (e.key === 'air' || e.key === 'void' ? 2.2 : 2.7); for (let i = 0; i <= 26; i++) { const t = i / 26, tt = t * t, ttt = tt * t, h = [2 * ttt - 3 * tt + 1, ttt - 2 * tt + t, 3 * tt - 2 * ttt, ttt - tt], P = [0, 1].map(k => h[0] * A[k] + h[1] * U0[k] + h[2] * B[k] + h[3] * V0[k]); line.push([P[0], lerp(y0, q0.y + .55, sstep(e.key === 'air' || e.key === 'void' ? .5 : .16, e.key === 'air' || e.key === 'void' ? 1 : .42, t)), P[1]]); }
    for (let d = s + 46; d < end; d += 4) { way.at(d, out); const l = off(d); line.push([out.x - out.tz * l, out.y + .55, out.z + out.tx * l]); } const last = line[line.length - 1], [sx, sy, sz] = sockets[n]; for (let i = 1; i <= 12; i++) { const t = i / 12; line.push([lerp(last[0], sx, sstep(0, 1, t)), lerp(last[1], sy, t), lerp(last[2], sz, t)]); }
    c.set(e.light); let run = 0; const o = p.length / 3; line.forEach((q, i) => { const a = line[Math.max(0, i - 1)], b2 = line[Math.min(line.length - 1, i + 1)], dx = b2[0] - a[0], dz = b2[2] - a[2], L = hypot(dx, dz) || 1; if (i) run += hypot(q[0] - a[0], q[2] - a[2]); for (const f of two) { p.push(q[0] - dz / L * f * .95, q[1], q[2] + dx / L * f * .95); uv.push(f, run + n * 31); tone.push(c.r, c.g, c.b); } if (i) { const k = o + i * 2; ix.push(k - 2, k - 1, k, k, k - 1, k + 1); } }); });
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('aTone', new T.Float32BufferAttribute(tone, 3)); g.setIndex(ix);
  const mat = new T.ShaderMaterial({ name: 'Archive lines of light', transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { uClock: U.uTime }, vertexShader: 'attribute vec3 aTone; varying vec3 vTone; varying vec2 vUv; void main() { vTone = aTone; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uClock; varying vec3 vTone; varying vec2 vUv; void main() { float e = 1.0 - abs(vUv.x), run = pow(fract(vUv.y / 150.0 - uClock * .22), 9.0), core = smoothstep(.45, .8, e); gl_FragColor = vec4((vTone * (.5 + 2.6 * run) + core * run * .5) * (core + .28 * e), 1.0); }' });
  const m = new T.Mesh(g, mat); m.name = 'Archive lines of light'; m.renderOrder = 2; return m;
}

// ---- all of it. ctx: { K: the page's building kit for this place, U: the page's clock and noise, fx: how large a point is drawn, animate: what runs every frame, running(): is anybody looking }
export function* archiveDescent(root, area, ctx) {
  area.x = -1215; area.z = 640; area.view = 1480;   // the first sight of it takes in the whole way, from the door to the lich
  fetchFigures(FIGURES); const { K, U } = ctx, rnd = seeded(20261226), S = surfaces(U), way = new Route(WAY); yield;
  const x0 = K.x0, x1 = K.x1, z0 = K.z0, z1 = K.z1, L = yield* land(way, (x, z) => K.inHex(x, z), [x0, z0, x1, z1]), dark = [], pools = [], falls = [], winds = [], motes = [], works = [], movers = [];
  const make = name => { const w = new Works(name); works.push(w); return w; }, moving = name => { const w = new Works(name); movers.push(w); return w; };
  const c = { ...ctx, rnd, S, way, spare: [], yAt: L.yAt, wayFar: L.wayFar, make, moving, light: K.light, mark: K.mark, sunk: -area.sink, inA: K.inA, foot: (x, z, r, k = .7) => dark.push([x, z, r, k]), pool: (box, y, k, when) => pools.push({ box, y, k, when }), fall: (line, w, k, spread) => falls.push({ line, w, k, spread }), wind: (...a) => winds.push(a), mote: (...a) => motes.push(a) }; c.pool.disc = (x, z, lip, y) => pools.push({ disc: [x, z, lip], y });

  // the walls round the outside, in columns of rock
  const walls = make('Archive walls'), wf = walls.at(0, 0, 0), t0 = new T.Color(), t1 = new T.Color(); let turn = 0;
  for (const e of K.edges) { if (++turn % 12 === 0) yield; const gate = e.x < -1790 && Math.abs(e.z - 610) < 44; let best = 9, bi = 0; ELEMENTS.forEach((q, i) => { const d = reach(q, e.x, e.z); if (d < best) { best = d; bi = i; } }); for (let k = -1.5; k <= 1.5; k++) { const x = e.x - sin(e.th) * k * 17.5 + e.nx * (3 + rnd() * 5), z = e.z + cos(e.th) * k * 17.5 + e.nz * (3 + rnd() * 5), top = 105 + rnd() * 5; if (gate && Math.abs(z - 610) < 27) continue; t0.set(e.x > -850 ? 0x2c2638 : 0x4b4450); t1.set(ELEMENTS[bi].wall); t0.lerp(t1, clamp(1.7 - best) * .7).multiplyScalar(.75 + rnd() * .5); wf.put(column(turn * 3 + k * 2 | 0), t0.getHex(), x, 0, z, 13.6 + rnd() * 3, top, 13.6 + rnd() * 3, 0, rnd() * 6); } }
  yield;
  // spires of the same rock wherever nothing else stands, low where they would hide something behind them, and the colour of each chamber on the cliffs round it
  { const put = [], hall = (x, z) => { const a = HALL.to[0] - HALL.from[0], b = HALL.to[1] - HALL.from[1], l = hypot(a, b); return Math.max(Math.abs((x - HALL.from[0]) * b - (z - HALL.from[1]) * a) / l - HALL.half, -((x - HALL.from[0]) * a + (z - HALL.from[1]) * b) / l, ((x - HALL.from[0]) * a + (z - HALL.from[1]) * b) / l - l); }, flat = [[...LICH.at, LICH.r], LICH.platform, LICH.study, LICH.crypt, [-748, 512, 50], PLAZA, PIT, [GORGE[0], GORGE[1], 92]];
    for (let i = 0; i < 1400 && put.length < 74; i++) { const x = lerp(x0, x1, rnd()), z = lerp(z0, z1, rnd()), s = 5 + rnd() * 5; if (!K.inA(x, z, 16) || L.wayFar(x, z) < 31 || ELEMENTS.some(e => reach(e, x, z) < 1.13) || hall(x, z) < 16 || flat.some(([a, b, r]) => hypot(a - x, b - z) < r + 17) || put.some(([a, b]) => hypot(a - x, b - z) < 25)) continue; put.push([x, z]); const y = L.yAt(x, z) - 5, n = 2 + rnd() * 3 | 0, back = clamp((640 - z) / 420); for (let k = 0; k < n; k++) { const a = k * 2.3 + i, d = k ? s * 1.25 : 0, h = Math.min((k ? .45 + rnd() * .3 : 1) * (15 + rnd() * 11 + back * 16), 112 - y); t0.set(x > -900 ? 0x453b57 : 0x7a6b68).multiplyScalar(.8 + rnd() * .4); wf.put(column(i + k), t0.getHex(), x + cos(a) * d, y, z + sin(a) * d, s * (k ? .75 : 1), h, s * (k ? .75 : 1), (rnd() - .5) * .1, rnd() * 6, (rnd() - .5) * .1); } dark.push([x, z, s * 2.2, .55]); if (i % 12 === 0) yield; } }
  for (const e of ELEMENTS) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; wf.lamp(e.at[0] + cos(a) * e.r[0] * .8, e.y + e.rise + 26, e.at[1] + sin(a) * e.r[1] * .8, e.light, .34, 118); } yield;
  yield* bridgeWork(c, L.bridges); yield* castOffs(c);
  // the stands, and over each its piece of the circle, turning a little as it floats
  const stands = make('Archive stands'), pieces = moving('Archive pieces of the circle');
  for (const [n, e] of ELEMENTS.entries()) { const [x, y, z] = e.stand, f = stands.at(x, y, z), metal = 0xb8955a; f.put(turned([[12.6, -3], [12.6, 0], [11.4, .4], [11.4, 1], [9.4, 1], [9.4, 1.8], [7.2, 1.8], [7.2, 2.5], [0, 2.5]], 32), 0x8d8794); f.hoop(metal, 0, 1.15, 0, 10.3, .045, pi / 2, 0, 40); f.l.hoop(e.light, 0, 2.6, 0, 6.2, .05, pi / 2, 0, 36); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + .22; f.post(0x6d6676, cos(a) * 11.4, 2, sin(a) * 11.4, .8, 4, 6, .8); f.l.gem(e.light, cos(a) * 11.4, 4.8, sin(a) * 11.4, .55, .9); }
    f.lamp(0, 18, 8, e.light, 1.15, 78, 0).halo(0, 19, 0, 70, e.light, .42); c.foot(x, z, 14, .5); pieces.as({ at: [x, y + 19, z], bob: 1.2, sway: .3, beat: rnd() * 9 }, () => shard(pieces.at(x, y + 19, z), n, e.light, new T.Color(e.light).multiplyScalar(.3).getHex())); for (let i = 0; i < 9; i++) c.mote(x + (rnd() - .5) * 16, y + 3, z + (rnd() - .5) * 16, e.light, .9, 24, .1 + rnd() * .08, 1.5); K.mark(e.key, x, y + 16, z); K.light(x, y + 18, z + 8, e.light, 1.1, 120, 0); }
  yield;
  for (const e of ELEMENTS) yield* CHAMBERS[e.key](c, e);
  yield* hallOfGolems(c, HALL, PLAZA); const { sockets } = yield* lichChambers(c, LICH, way, ELEMENTS, root); yield;

  // everything is in place: work the lamps into the paint, and hand the shapes over
  const all = [...works, ...movers], lampMap = new LampMap(all.flatMap(w => w.lamps)), halo = all.flatMap(w => w.halo); yield;
  for (const w of works) yield* mount(w, root, S, lampMap, { ground: L.yAt, ...w.skin });
  for (const w of movers) yield* mount(w, root, S, lampMap, { kind: 'moves' });
  root.add(yield* groundMesh(L, S, lampMap, U, dark)); yield;
  for (const m of [poolMesh(L, U, pools), fallMesh(U, falls), windMesh(U, winds), moteMesh(U, ctx.fx, motes), starMesh(U), threads(way, L.paths, sockets, way.nearest(-738, 690), U)]) { m.raycast = () => {}; m.userData.keepSep = m.userData.noShadow = true; root.add(m); yield; }
  halos(root, 'Archive glow', halo, ctx.fx, .8); yield;
  yield* golems(root, c, way, HALL, PLAZA, lampMap);
}
// ---- where the way is a bridge: a deck of slabs with low walls, on piers wherever there is room for one beside the road below, and ribs leaning out from the piers to carry it
function* bridgeWork(c, list) {
  const w = c.make('Archive bridges'), f = w.at(0, 0, 0), p = {}, stone = [0x9b8f86, 0x877b76, 0xaca094], { way, rnd } = c;
  for (const [a, b] of list) { const n = Math.round((b - a + 12) / 7.4), step = (b - a + 12) / n; let last = -99;
    for (let i = 0; i <= n; i++) { const s = a - 6 + i * step; way.at(s, p); const air = hypot((p.x - ELEMENTS[0].at[0]) / 130, (p.z - ELEMENTS[0].at[1]) / 108) < .93; if (air) continue; const g = f.in(p.x, p.y, p.z, Math.atan2(p.tx, p.tz)); g.chunk(stone[i % 3], 0, -1.3, 0, 31, 2.6, step + .5, .3); g.chunk(stone[1], 0, -3.4, 0, 22, 2, step + .3, .3); for (const q of two) { g.chunk(stone[(i + 1) % 3], q * 14.8, 1.2, 0, 2.2, 3.4, step + .3, .4); if (i % 4 === 0) { g.chunk(stone[2], q * 14.8, 3.4, 0, 3.4, 7, 3.4, .6); g.l.gem(0xffd890, q * 14.8, 8.4, 0, 1.2, 1.9); g.lamp(q * 14.8, 8.6, 0, 0xffd090, .85, 34, 9); } }
      const y0 = c.yAt(p.x, p.z), tall = p.y - y0 - 4; if (i > 0 && i < n && s - last > 40 && tall > 14 && c.wayFar(p.x, p.z) > 33) { last = s; for (let k = 0; k < Math.ceil(tall / 8); k++) { const h = tall / Math.ceil(tall / 8); g.chunk(stone[k % 3], 0, -4 - h * (k + .5), 0, 14 + k * .9, h - .3, 10 + k * .7, .9); } g.chunk(stone[0], 0, -5.4, 0, 24, 3, 13, .7); g.chunk(stone[1], 0, y0 - p.y + 2, 0, 26, 6, 21, 1.4); for (const q of two) for (const e of two) g.tube(stone[2], [[q * 6, -tall * .5, e * 4], [q * 9, -tall * .24, e * 9], [q * 10.6, -4.4, e * 20]], 2, 1.4, 10, 6); c.foot(p.x, p.z, 17, .55); g.lamp(0, -tall * .7, 14, 0x9a88c8, .5, 44); } } yield; }
  // the gorge under it: fallen blocks, pale toadstools of light, and a thin mist lying along the floor
  for (let i = 0; i < 60; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * .95, x = GORGE[0] + cos(a) * GORGE[2] * d, z = GORGE[1] + sin(a) * GORGE[3] * d; if (c.wayFar(x, z) < 21) continue; const y = c.yAt(x, z), s = 1.4 + rnd() * 3.6; if (i % 3) { f.rock([0x5f5868, 0x6d6474, 0x4e4858][i % 3], x, y + s * .2, z, s, s * .8, s * 1.1, i); c.foot(x, z, s * 1.3, .5); } else { for (let k = 0; k < 3; k++) { const h = 2 + rnd() * 3; f.rod(0xb9b0d0, [x + k * 2, y, z + (k % 2) * 2], [x + k * 2, y + h, z + (k % 2) * 2], .3, 5); f.l.put(turned([[1.5, 0], [1.2, .7], [0, 1.1]], 9), 0x7f8fe0, x + k * 2, y + h, z + (k % 2) * 2); } f.lamp(x + 2, y + 6, z + 1, 0x8090ff, .7, 34, 8); } }
  for (const [x, z] of [[-1640, 600], [-1600, 640], [-1680, 560], [-1640, 545]]) f.lamp(x, GORGE[4] + 22, z, 0x8f8ad0, .7, 70); c.light(GORGE[0], GORGE[4] + 30, GORGE[1] + 20, 0xa8a0ff, 1, 140, .05); c.mark('gorge', GORGE[0], GORGE[4] + 20, GORGE[1]); yield;
}
// ---- the pit the way winds round. What did not turn out was thrown down here: a head, a hand, half a chest
function* castOffs(c) {
  const w = c.make('Archive cast-offs'), [, , , y] = PIT, x = -912, z = 440, f = w.at(x, y, z, .3), a = 0xa79c8a, b = 0x8a8072, d = 0x5f574e;
  // the pieces themselves are the golems' own (golems.js puts them there): which piece, where, and how worn the stone has gone
  const old = 0x9c9184, by = (x, y, z, rx = 0, ry = 0, rz = 0) => new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z), spare = (show, tint, ...at) => c.spare.push({ at: f.in(...at).m, show, tint });
  spare({ chest: by(0, 0, 0), head: by(0, 17.6, 1.2, .5, .35, .12), arm1: by(-13.6, 13.4, 0, -.9, 0, -.3), fore1: by(-10.9, 7.4, 8.1, -1.9, 0, .1) }, old, -4, -9, -6, -.35, 1.3, -.42, .3); spare({ fore1: by(0, 0, 0) }, 0x8d8478, 20, 1, 12, .7, 1.7, pi - .4, .2); spare({ shin1: by(0, 0, 0) }, 0x8d8478, -26, 4, 14, 2.4, 1.4, 1.4, .3); spare({ foot0: by(0, 0, 0) }, old, 27, 3, -8, 2, 1.5, .3, .5);
  for (let i = 0; i < 44; i++) { const q = c.rnd() * TAU, r = i < 24 ? 8 + c.rnd() * 26 : 66 + c.rnd() * 14, s = 1 + c.rnd() * 2.6; if (c.wayFar(x + cos(q + .3) * r, z + sin(q + .3) * r) < 20) continue; f.rock([a, b, d][i % 3], cos(q) * r, s * .4, sin(q) * r, s, s * .8, s, i); } for (const [u, v, k] of [[0, 0, 1], [-14, 14, .8], [16, -8, .7], [-60, -30, .6], [40, -56, .6], [64, 26, .6], [0, 66, .6]]) f.lamp(u, 26, v, 0xffc890, k, 60); f.lamp(6, 5, 14, 0xffa850, 1, 34, 14); f.l.ball(0xffb050, 6, 2.4, 14, 1, 1.6, 1); c.light(x, y + 30, z + 6, 0xffc890, .9, 110, .12); c.foot(x, z, 22, .3); c.mark('pit', x, y + 14, z); yield;
}
const columns = []; function column(i) { i = ((i % 5) + 5) % 5; if (columns[i]) return columns[i]; const r = seeded(60 + i), n = 7, m = 7, rings = []; for (let j = 0; j <= m; j++) { const q = .82 + r() * .3; rings.push(Array.from({ length: n }, (_, k) => { const a = (k + r() * .35) / n * TAU, w = q * (.86 + r() * .28); return [cos(a) * w, j / m + (j && j < m ? (r() - .5) * .06 : 0), sin(a) * w]; })); }
  const p = []; for (let j = 0; j < m; j++) for (let k = 0; k < n; k++) { const q = (k + 1) % n, a = rings[j][k], b = rings[j][q], u = rings[j + 1][k], v = rings[j + 1][q]; p.push(...a, ...u, ...b, ...b, ...u, ...v); } for (let k = 0; k < n; k++) p.push(0, 1.01, 0, ...rings[m][(k + 1) % n], ...rings[m][k]);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return columns[i] = g; }
