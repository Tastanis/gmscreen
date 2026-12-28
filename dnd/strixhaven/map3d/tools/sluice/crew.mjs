// The undead who keep the works going (Brandon, December 28, 2026: "a max of 10 creatures walking around in different areas tending to things ... have a few of the undead throwing bodies in there", and "dont put
// all 10 around that pit"). Ten in all, three of them at the body pit and seven each at a job of their own. Here is who they are, where they stop, what they do there and which way they go; laid() works out how
// high the stones and the ground are under every step. How they move is in sluice-crew.js.
import { PIT, DOCK, POOLS, SLUICES, IN, at, near, outside, rounded, hypot, floor, min, max, abs, cos, sin, atan2, lerp } from './plan.mjs';
const D = (u, v) => { const c = cos(DOCK.a), s = sin(DOCK.a); return [DOCK.x + c * u - s * v, DOCK.z + s * u + c * v]; };
const G = (u, v) => [1354 + .9553 * u - .2955 * v, 1541 + .2955 * u + .9553 * v];     // the salt pans: he keeps to the one in the middle, and round the heap in it (at 1.9, -8)
// stops: p: where, do: what, s: how many seconds, face: what they look at meanwhile; by: the way from there to the next stop, go: how they walk it. y: how high the first of them is (roughly, to find the right floor)
const RAMP = [D(-13.6, -10.4), D(-16.4, -10.2), [1607.4, 1499], [1604.6, 1495.6], [1604.6, 1488], [1604.8, 1474.3], [1602.2, 1470], [1601.3, 1458.5], [1597.6, 1452.4], [1594.8, 1447.4], [1586, 1438.8]];
export const CREW = [
  // two of them swing the dead from the cart into the pit. `line`: from the tail of the cart to the edge; `apart`: how far either stands from it
  { id: 'throw', where: 'pit', who: ['hauler', 'worker'], job: 'take the dead out of the cart and throw them into the body pit', y: 4.5, line: [at(253.4, -84), at(268.6, -84)], apart: 4.2, cart: at(245, -84) },
  { id: 'prod', where: 'pit', who: ['digger'], tool: 'pole', job: 'pushes under what still floats', y: 4.5, stops: [
    { p: [1284.4, 1921.5], do: 'prod', s: 11, face: [1262, 1916] }, { p: [1277.4, 1936.4], do: 'prod', s: 9, face: [1259, 1921] }, { p: [1263.4, 1947.6], do: 'prod', s: 12, face: [1255, 1926] }, { p: [1277.4, 1936.4], do: 'look', s: 4, face: [1259, 1921] }] },
  { id: 'fetch', where: 'dock', who: ['townsman'], job: 'carries the dead from the boat up to the rendering house', y: 2.9, stops: [
    { p: D(-9.6, -10.4), do: 'take', s: 5, face: D(-4, -10.4), by: RAMP, go: 'bear' }, { p: [1583.8, 1438.3], do: 'inside', s: 7, face: [1570, 1438], by: RAMP.slice().reverse() }] },
  { id: 'stir', where: 'tanks', who: ['worker'], tool: 'pole', job: 'keeps the blood in the settling tanks from setting', y: 7.4, stops: [
    { p: [1492.2, 1612], do: 'stir', s: 16, face: [1478, 1611], by: [[1492, 1620], [1490, 1623]] }, { p: [1485, 1623.2], do: 'stir', s: 14, face: [1483, 1608], by: [[1490, 1623], [1492, 1620]] }] },
  { id: 'rake', where: 'pans', who: ['skeleton'], tool: 'rake', job: 'rakes the salt together in the drying pans', y: 2.6, stops: [
    { p: G(-6.6, -4.9), do: 'rake', s: 13, face: G(1.9, -8), by: [G(-4.6, -2.9)] }, { p: G(6.1, -2.7), do: 'rake', s: 11, face: G(-8, -2.8), by: [G(7, -5), G(6.6, -12.2)] }, { p: G(-6.5, -11.5), do: 'rake', s: 10, face: G(1.9, -8) }] },
  { id: 'guard', where: 'last gate', who: ['townsman'], tool: 'halberd', job: 'keeps watch between the last gate and the shaft', y: 1, stops: [
    { p: [955.6, 1934.4], do: 'watch', s: 7, face: [949, 1914], by: [[939.3, 1944.3], [930.3, 1946.4], [918, 1957]] }, { p: [913, 1964.6], do: 'watch', s: 8, face: [880, 1990], by: [[920, 1970], [929.4, 1973], [936, 1976]] }, { p: [943.6, 1976.6], do: 'watch', s: 6, face: [962, 1990], by: [[944, 1962], [946, 1946]] }] },
  { id: 'wake', where: 'waking house', who: ['corpse'], job: 'has just got up out of its vat, and does not know yet what to do', y: 4.2, stops: [
    { p: [990.3, 1883.5], do: 'sway', s: 6, face: [997, 1890], by: [[995.6, 1891.8], [996.8, 1896.4], [1000.3, 1902.3]] }, { p: [1005.5, 1910], do: 'sway', s: 5, face: [1012, 1930] }, { p: [1022, 1912.6], do: 'sway', s: 6, face: [1030, 1890], by: [[1010, 1907.5], [1000.3, 1902.3], [996.8, 1896.4], [995.6, 1891.8]] }] },
  { id: 'lantern', where: 'main sluice', who: ['digger'], tool: 'lantern', job: 'walks the wall of the main sluice with a lantern and looks how high the blood stands', y: 6.3, stops: [
    { p: [1389.4, 1723.6], do: 'shine', s: 6, face: [1397, 1732], by: [[1378.2, 1735.8], [1374.2, 1740.8], [1364.8, 1750.2], [1352, 1761.2]] }, { p: [1346.2, 1766.7], do: 'shine', s: 7, face: [1351, 1775], by: [[1340, 1770.7], [1333.8, 1773.2], [1328, 1777], [1321.6, 1782], [1317.6, 1784.2]] }, { p: [1309.2, 1786.3], do: 'shine', s: 6, face: [1312, 1797], by: [[1317.6, 1784.2], [1321.6, 1782], [1328, 1777], [1333.8, 1773.2], [1340, 1770.7], [1346.2, 1766.7], [1352, 1761.2]] }, { p: [1364.8, 1750.2], do: 'shine', s: 5, face: [1371, 1758], by: [[1374.2, 1740.8], [1378.2, 1735.8]] }] },
  { id: 'shovel', where: 'bone mill', who: ['skeleton'], tool: 'shovel', job: 'shovels bones into the mill', y: 2, stops: [
    { p: [1117.5, 1749.4], do: 'dig', s: 12, face: [1108, 1750.6] }, { p: [1117.8, 1745.3], do: 'tip', s: 4, face: [1124, 1744] }] },
];
export const heads = CREW.reduce((n, c) => n + c.who.length, 0);

// ---- what is under a foot. Every triangle of the stones, in squares of four, and the ground g
export function under(q, g) {
  const { P, I } = q, S = 4, lots = new Map(); for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2], x0 = floor(min(P[a], P[b], P[c]) / S), x1 = floor(max(P[a], P[b], P[c]) / S), z0 = floor(min(P[a + 2], P[b + 2], P[c + 2]) / S), z1 = floor(max(P[a + 2], P[b + 2], P[c + 2]) / S); for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i * 4096 + j; let l = lots.get(k); if (!l) lots.set(k, l = []); l.push(a, b, c); } }
  // every height at which there is something at a spot
  const all = (x, z) => { const l = lots.get(floor(x / S) * 4096 + floor(z / S)) || [], out = [g.at(x, z)]; for (let t = 0; t < l.length; t += 3) { const [a, b, c] = [l[t], l[t + 1], l[t + 2]], e = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 2] - P[c + 2]); if (abs(e) < 1e-7) continue; const u = ((P[b + 2] - P[c + 2]) * (x - P[c]) + (P[c] - P[b]) * (z - P[c + 2])) / e, v = ((P[c + 2] - P[a + 2]) * (x - P[c]) + (P[a] - P[c]) * (z - P[c + 2])) / e; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue; out.push(u * P[a + 1] + v * P[b + 1] + (1 - u - v) * P[c + 1]); } return out; };
  // the floor somebody coming from height y finds there: the highest thing they can step on. A foot is wider than the joint between two slabs
  const foot = (x, z, y, step = 1.3) => { let b = -1e9; for (const [i, j] of [[0, 0], [.45, 0], [-.45, 0], [0, .45], [0, -.45]]) for (const v of all(x + i, z + j)) if (v <= y + step && v > b) b = v; return b; };
  // how much room there is round somebody who stands there: the nearest thing between their knees and their head, looked for as far as `far`
  const room = (x, z, y, far = 1.6) => { for (let r = .3; r <= far; r += .3) for (let k = 0; k < 12; k++) { const a = k / 12 * 6.2832; if (all(x + r * cos(a), z + r * sin(a)).some(v => v > y + 2 && v < y + 6.4)) return r; } return far; };
  return { all, foot, room };
}
export const wet = (x, z) => { let d = 1e3; for (const p of POOLS) if (!p.high) d = min(d, outside(p, x, z)); for (const s of SLUICES) if (!s.high) d = min(d, near(s, x, z).d - s.w); return d; };

// ---- the finished list for the page: every way as points [x, y, z] a step apart, with the feet on what is there
export function laid(q, g) {
  const U = under(q, g), r2 = v => +v.toFixed(2);
  const along = (pts, y) => { const line = rounded(pts, 1.2), out = []; let h = y; for (const p of line) { h = U.foot(p.x, p.z, h); out.push([p.x, h, p.z]); }
    // the edges of the slabs are stepped over, not walked down: a little smoothed, and never under what the foot stands on
    const s = out.map((p, i) => { let a = 0, w = 0; for (let k = -2; k <= 2; k++) { const e = out[min(out.length - 1, max(0, i + k))]; a += e[1] * (3 - abs(k)); w += 3 - abs(k); } return a / w; }); return { pts: out.map((p, i) => [r2(p[0]), r2(max(s[i], p[1] - .12) + .04), r2(p[2])]), y: h }; };
  return CREW.map(c => { const o = { id: c.id, who: c.who, tool: c.tool || null };
    if (c.line) { const [a, b] = c.line, side = IN.map(v => v * c.apart), y = U.foot(a[0] + side[0], a[1] + side[1], c.y), e = U.foot(b[0] + side[0], b[1] + side[1], c.y); return { ...o, line: [[a[0], y, a[1]], [b[0], e, b[1]]].map(p => p.map(r2)), apart: c.apart, cart: c.cart.map(r2), pit: [PIT.x, PIT.y, PIT.z].map(r2) }; }
    let y = U.foot(...c.stops[0].p, c.y); const n = c.stops.length, stops = c.stops.map((s, i) => { const t = c.stops[(i + 1) % n], w = along([s.p, ...(s.by || []), t.p], y); y = w.y; return { do: s.do, s: s.s, face: r2(atan2(s.face[0] - s.p[0], s.face[1] - s.p[1])), go: s.go || 'walk', way: w.pts }; }); stops.forEach((q, i) => { const e = q.way.at(-1), b = stops[(i + 1) % n].way[0]; e[1] = b[1] = r2((e[1] + b[1]) / 2); }); return { ...o, stops }; });   // where one way ends the next begins, to the hair
}
