// The ground under and round the ruins: the swamp as it would lie there if nothing had ever been built (the same sums as `biome` in index.php), and then what the ruins do to it: silt banked up against
// the walls, hollows where the blood stands, floors with mud pushed over their edges. It is written into the file as heights and colours, laid over the ready-made ground wherever the old works reached.
import fs from 'node:fs';
import { POOLS, SLUICES, DROWNED, PIT, YARD, REACH, AREA, HOUSES, DOCK, housed, near, outside, bloodAt, at, lerp, clamp, step, min, max, sqrt, hypot, sin, cos, abs, floor, round, seeded } from './plan.mjs';
const page = fs.readFileSync(new URL('../../index.php', import.meta.url), 'utf8'), take = (a, b) => { const i = page.indexOf(a), j = page.indexOf(b, i); if (i < 0 || j < 0) throw Error('the page has no ' + a); return page.slice(i, j); };
const { fbm } = new Function(take('function mulberry32', '\n') + '\n' + take('function makeNoise', '\nconst nz') + '\nconst nz = makeNoise(7);\n' + take('function fbm', '\nfunction ridged') + '\nreturn { fbm };')(); export { fbm };
const S = 1.4, lin = h => [h >> 16 & 255, h >> 8 & 255, h & 255].map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }), mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
const C = Object.fromEntries(['bogA', 'bogB', 'bogMoss', 'withA', 'withB', 'withMud', 'withBrA', 'withBrB'].map(n => [n, lin(parseInt(page.match(new RegExp(n + ': C3\\(0x(\\w+)\\)'))[1], 16))]));
// whose land it is, out of the campus's own land file: how much Witherbloom, how much the Detention Bog
let share; export function shares(data) { const { x0, z0, st, nx, nz, o } = data; share = (x, z) => { const u = clamp((x - x0) / st, 0, nx - 1.01), v = clamp((z - z0) / st, 0, nz - 1.01), i = floor(u), j = floor(v), p = u - i, q = v - j, g = (i, j, k) => o[j * nx + i][k], f = k => (g(i, j, k) * (1 - p) + g(i + 1, j, k) * p) * (1 - q) + (g(i, j + 1, k) * (1 - p) + g(i + 1, j + 1, k) * p) * q, a = f(2), b = f(3); return b / (a + b || 1); }; }
export const bogness = (x, z) => share(x, z);
export function natural(X, Z) { const x = X / S, z = Z / S, k = share(X, Z), n = fbm(x / 70, z / 70, 3), m = fbm(x / 18, z / 18, 2), hb = min(-.9 + 4.5 * n + .8 * m, 3.6 + .5 * m), n2 = fbm(x / 130 + 4, z / 130, 3), m2 = fbm(x / 30, z / 30, 2), hw = .6 + 3.5 * n2 + 1.2 * m2;
  let b = mix(mix(C.bogA, C.bogB, .5 + .5 * m), C.bogMoss, step(.2, 1.2, hb) * .6), w = mix(C.withA, C.withB, .5 + .5 * n2); w = mix(w, mix(C.withBrA, C.withBrB, .5 + .5 * m2), step(910 / S, 1250 / S, X / S + 40 * n2) * .7); w = mix(w, C.withMud, step(.8, -.6, hw));
  return { h: lerp(hw, hb, k) * S + .45 * fbm(X / 22, Z / 22, 2), c: mix(w, b, k) }; }

// ---- floors: slabs round the pools and a few drowned courts. Each spot has a height, or none where the floor is gone. The edges come down in broken steps
const COURTS = [{ p: at(105, 34), w: 96, d: 30, y: 1.1 }, { p: at(322, 98), w: 60, d: 22, y: 1.3 }, { p: at(415, 44), w: 52, d: 40, y: .9 }, { p: at(565, 40), w: 60, d: 34, y: 1.2 }, { p: at(200, -20), w: 100, d: 24, y: .7 }, { p: at(455, -24), w: 70, d: 22, y: .8 }, { p: at(610, 100), w: 60, d: 34, y: .8 }, { p: at(170, 104), w: 90, d: 30, y: .9 }, { p: [1452, 1546], w: 40, d: 26, y: 1.2 }, { p: [1574, 1552], w: 46, d: 34, y: 1.6 }, { p: [1352, 1540], w: 66, d: 40, y: 1.5 }, { p: [1462, 1482], w: 60, d: 26, y: 2.2 }, { p: at(330, 146), w: 60, d: 20, y: 1.2 }, { p: [806, 1966], w: 38, d: 44, y: .9 }, { p: [1436, 1628], w: 30, d: 60, y: 1.0 }, { p: at(180, -100), w: 104, d: 27, y: 1.1 }];
const an = Math.atan2(.5, -.866), CA = cos(an), SA = sin(an);
export function floorAt(x, z) {
  { const h = housed(x, z, false); if (h.d < -.4) return h.who.y; }   // indoors
  if (hypot(x - YARD.x, z - YARD.z) < YARD.r) return YARD.y;
  let y = null, rough = fbm(x / 13, z / 13, 2) + .5 * fbm(x / 41 + 9, z / 41, 2);
  for (const p of POOLS) { if (!p.floor) continue; const o = outside(p, x, z); if (o > p.floor + 6 || o < .5) continue; const k = 1 - o / p.floor + .55 * rough, top = max(p.y, p.rim ? p.rim - 1.4 : -99) + 1.32; if (k > .34) { const t = k > .62 ? top : k > .47 ? lerp(top, .8, .38) : lerp(top, .8, .74); y = y === null ? t : max(y, t); } }
  if (y === null) for (const c of COURTS) { const dx = x - c.p[0], dz = z - c.p[1], a = abs(dx * CA + dz * SA) / (c.w / 2), b = abs(dz * CA - dx * SA) / (c.d / 2), k = 1 - max(a, b) + .75 * rough; if (k > .22) { y = c.y + .5 * fbm(x / 19 + 3, z / 19, 2); break; } }
  return y;
}
const low = SLUICES.filter(s => !s.high), pools = POOLS.filter(p => !p.high);
// how far a spot is outside anything that holds blood, how high that stands, and what it is
export function works(x, z) { let d = 1e3, y = 0, who = null; for (const s of low) { const n = near(s, x, z), e = n.d - s.w; if (e < d) { d = e; y = bloodAt(s, n.s); who = s; } } for (const p of pools) { const e = outside(p, x, z); if (e < d) { d = e; y = p.rim ?? p.y; who = p; } } return { d, y, who }; }
export function shaped(x, z) {
  const N = natural(x, z); let h = N.h; const w = works(x, z), old = REACH(x, z), in_ = step(46, 30, old);
  // silt and roots have banked up against the walls: in some places nearly to the top, in others not at all
  const heap = clamp(.62 + 1.25 * fbm(x / 34 + 20, z / 34, 2)); if (w.d < 26 && w.y > 0) { const top = min(w.y + .3, 5.2) * heap; h = max(h, lerp(h, top, step(24, 5, w.d) * step(.18, .5, heap))); }
  // the buildings stand on firm ground, a little of it banked up round them; the boats' basin is dug out
  { const b = housed(x, z, false); if (b.d < 20) h = max(h, lerp(h, min(b.who.y - 1.3, 3.4) * (.55 + .45 * heap), step(20, 3, b.d))); const k = outside(DOCK, x, z); if (k < 12) h = min(h, lerp(-3, h, step(-2, 12, k))); }
  for (const s of DROWNED) { const n = near(s, x, z); if (n.d < 16) h = n.d < s.w + 1 ? min(h, -1.4) : max(h, lerp(h, .9 * heap, step(16, 7, n.d))); }
  const fl = floorAt(x, z); if (fl !== null) h = min(h, lerp(fl - .9, fl + 1.1, step(.05, .42, fbm(x / 23 + 50, z / 23, 2))));          // here and there the mud lies over the slabs
  { const b = housed(x, z, false); if (b.d < 1.5) h = min(h, b.who.y - 1); }
  const wet = w.d < 7.5 ? step(7.5, 4.2, w.d) : 0; if (wet) h = min(h, lerp(h, w.y - 1.9, wet));
  // round the body pit the ground is trodden down and dry: a bank up to its rim, with the slabs lying bare on it
  { const o = min(outside(PIT, x, z), hypot(x - YARD.x, z - YARD.z) - YARD.r + 10); if (o < 27) { h = lerp(h, 3.1 - .085 * o, step(27, 13, o) * .92); if (fl !== null) h = min(h, fl - .7); if (outside(PIT, x, z) < 3) h = lerp(h, -6, step(3, -1, outside(PIT, x, z))); } }
  const dr = POOLS.find(p => p.id === 'drain'), o = outside(dr, x, z); if (o < 3) h = lerp(h, -13, step(3, -1, o));
  return { h, c: N.c, w, in_, old };
}
export const STEP = 4.2;
export function land(foot = null) { const { x0, z0, x1, z1 } = AREA, ni = Math.ceil((x1 - x0) / STEP) + 1, nj = Math.ceil((z1 - z0) / STEP) + 1, H = new Float32Array(ni * nj), W = new Float32Array(ni * nj), K = new Float32Array(ni * nj * 3);
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { const k = j * ni + i, x = x0 + i * STEP, z = z0 + j * STEP, s = shaped(x, z); H[k] = s.h; W[k] = step(58, 46, s.old); let c = s.c;
    const n = fbm(x / 9, z / 9, 2), mud = step(9, 2, s.w.d) * (.55 + .5 * n); c = mix(c, [.055, .042, .026], clamp(mud) * .6 * s.in_); if (s.w.d < 4) c = mix(c, [.09, .016, .014], step(4, 0, s.w.d) * .5); { const o = min(outside(PIT, x, z), hypot(x - YARD.x, z - YARD.z) - YARD.r + 4); if (o < 24) c = mix(c, [.085, .013, .011], step(24, -2, o) * (.45 + .5 * n)); }
    if (foot) c = c.map(v => v * lerp(.45, 1, foot(x, s.h, z))); K.set(c, 3 * k); }
  const g = (x, z) => { const u = clamp((x - x0) / STEP, 0, ni - 1.001), v = clamp((z - z0) / STEP, 0, nj - 1.001), i = floor(u), j = floor(v), p = u - i, q = v - j, k = j * ni + i; return lerp(lerp(H[k], H[k + 1], p), lerp(H[k + ni], H[k + ni + 1], p), q); };
  return { ni, nj, x0, z0, step: STEP, H, W, K, at: g }; }
