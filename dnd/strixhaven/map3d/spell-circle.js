// The broken circle (December 2026). One ring of a spell, seven pieces of it gone. This file cuts the pieces: the shard that floats in each chamber of the Archive
// and the gap it left in the floor before the lich's throne come from the same outline, so that anybody can see they belong together.
import * as T from 'three';
import { sin, cos, pi, TAU, lerp, cut, seeded } from './archive-kit.js?v=1';

export const RING = [30, 46];   // how far out the ring begins and ends
// where each piece lies in the ring, and how much of it it takes, in degrees from the right hand side, going round towards the far side
const PLACE = [[118, 48], [64, 42], [16, 46], [-36, 44], [-90, 50], [-141, 43], [170, 45]].map(v => v.map(q => q * pi / 180));
const crack = (i, side) => { const r = seeded(400 + i * 7 + side), [a, w] = PLACE[i], n = 5; return Array.from({ length: n + 1 }, (_, k) => { const t = k / n, q = lerp(RING[0], RING[1], t), o = (k % 2 ? 1 : -1) * (.03 + r() * .05) + (r() - .5) * .03, at = a + side * w / 2 + o; return [cos(at) * q, sin(at) * q]; }); };
const arc = (a, b, r, n) => Array.from({ length: n + 1 }, (_, i) => { const t = lerp(a, b, i / n); return [cos(t) * r, sin(t) * r]; });
const angle = p => Math.atan2(p[1], p[0]), near = (a, b) => { while (a - b > pi) a -= TAU; while (b - a > pi) a += TAU; return a; };
export const middle = i => { const [a] = PLACE[i], r = (RING[0] + RING[1]) / 2; return [cos(a) * r, sin(a) * r]; };
export function outline(i) { const lo = crack(i, -1), hi = crack(i, 1), a = PLACE[i][0], o0 = near(angle(lo[5]), a), o1 = near(angle(hi[5]), a), i0 = near(angle(lo[0]), a), i1 = near(angle(hi[0]), a); return [...lo, ...arc(o0, o1, RING[1], 14).slice(1, -1), ...hi.reverse(), ...arc(i1, i0, RING[0], 10).slice(1, -1)]; }
// the seven signs, drawn as lines about 9 across, their tops outward
const swirl = (n, r0, r1, t0, t1, x = 0, y = 0) => Array.from({ length: n + 1 }, (_, k) => { const t = lerp(t0, t1, k / n), r = lerp(r0, r1, k / n); return [x + cos(t) * r, y + sin(t) * r]; });
export const SIGNS = [
  [swirl(22, .5, 4.4, 0, 9), [[-5.4, -4.4], [5.4, -4.4]]],                                                              // air
  [[[0, 5], [4.4, 0], [0, -5], [-4.4, 0], [0, 5]], [[-4.4, 0], [4.4, 0]], [[0, 5], [0, -5]]],                                // earth
  [[[-4, 4.4], [3, 4.4], [4.4, 1], [3, -2], [3, -5]], [[-4, 4.4], [-4, -1]], [[-.4, 4.4], [-.4, -3.4]], swirl(10, 1, 1, 0, TAU, -4, -2.8)],   // rot
  [[[-4.4, -4.4], [0, 5.4], [4.4, -4.4], [-4.4, -4.4]], [[-1.8, -4.4], [0, .4], [1.8, -4.4]]],                               // fire
  [[[0, -5.2], [0, 5.4]], [[0, -2], [3.8, 1.6], [3.8, 4.4]], [[0, -2], [-3.8, 1.6], [-3.8, 4.4]]],                           // green
  [3, 0, -3].map(y => Array.from({ length: 13 }, (_, k) => [(k - 6) * .8, y + sin(k * 1.05) * 1.2])),                              // water
  [swirl(20, 4.6, 4.6, .5, 5.4), swirl(10, 1.3, 1.3, 0, TAU), [[2.4, 2.4], [5.8, 5.8]]],                                       // void
];
export function lines(i) { const [a, w] = PLACE[i], [cx, cy] = middle(i), up = a - pi / 2, c = cos(up), s = sin(up), out = [outline(i).concat([outline(i)[0]])], q = w * .5 - .11; out.push(arc(a - q, a + q, RING[1] - 2.2, 12), arc(a - q, a + q, RING[0] + 2, 9)); for (let k = -3; k <= 3; k++) if (Math.abs(k) > 1) { const t = a + k * w * .125; out.push([[cos(t) * (RING[1] - 2.2), sin(t) * (RING[1] - 2.2)], [cos(t) * (RING[1] - 4.6), sin(t) * (RING[1] - 4.6)]]); } for (const l of SIGNS[i]) out.push(l.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c])); return out; }
// a line given a width, lying in the same plane
export function ribbon(points, w) { const p = [], ix = [], n = points.length, shut = n > 2 && Math.hypot(points[0][0] - points[n - 1][0], points[0][1] - points[n - 1][1]) < 1e-6; points.forEach(([x, y], i) => { const a = points[i ? i - 1 : shut ? n - 2 : 0], b = points[i < n - 1 ? i + 1 : shut ? 1 : n - 1]; let dx = x - a[0], dy = y - a[1], ex = b[0] - x, ey = b[1] - y; const l = Math.hypot(dx, dy) || 1, m = Math.hypot(ex, ey) || 1; if (dx || dy) { dx /= l; dy /= l; } else { dx = ex / m; dy = ey / m; } if (ex || ey) { ex /= m; ey /= m; } else { ex = dx; ey = dy; } let nx = -(dy + ey), ny = dx + ex; const k = Math.hypot(nx, ny) || 1; nx /= k; ny /= k; const f = w / 2 / Math.max(.5, Math.abs(-dy * nx + dx * ny)); p.push(x + nx * f, y + ny * f, 0, x - nx * f, y - ny * f, 0); if (i) { const o = i * 2; ix.push(o - 2, o - 1, o, o, o - 1, o + 1); } }); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(p.map((_, i) => i % 3 === 2 ? 1 : 0), 3)); g.setIndex(ix); return g; }
const about = (i, l) => { const [x, y] = middle(i); return l.map(p => [p[0] - x, p[1] - y]); };
// a shard, standing upright about its own middle, its lines alight on both faces
export function shard(f, i, tint, dark) { f.put(cut(about(i, outline(i)), 2.2), dark, 0, 0, 0, 1, 1, 1, 0, 0, 0, .25); lines(i).forEach((l, k) => { const g = ribbon(about(i, l), k ? k < 3 ? .8 : 1.05 : 1.15); f.l.put(g, tint, 0, 0, 1.2); f.l.put(g, tint, 0, 0, -1.2, 1, 1, -1); }); }
// how much of the ring is left between the pieces, for the floor: a list of [from, to] angles
export const left = () => { const o = PLACE.map(([a, w], i) => [((a % TAU) + TAU) % TAU, w, i]).sort((p, q) => p[0] - q[0]); return o.map(([a, w, i], k) => { const [b, v, j] = o[(k + 1) % 7]; return { after: i, before: j, from: a + w / 2, to: (k === 6 ? b + TAU : b) - v / 2 }; }); };
export function rest({ after, before, from, to }) { const lo = crack(after, 1), hi = crack(before, -1), m = (from + to) / 2, a = near(angle(lo[5]), m), b = near(angle(hi[5]), m), c = near(angle(lo[0]), m), d = near(angle(hi[0]), m); return [...lo, ...arc(a, b, RING[1], 5).slice(1, -1), ...hi.reverse(), ...arc(d, c, RING[0], 4).slice(1, -1)]; }
