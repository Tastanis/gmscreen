// The duel in the air over Mage Tower: one broom rider a side, on the same round as the players below (mage-match.js). They circle the field until one of them breaks away and dives at the
// other side's mascot, and the other stops them: with a shield round the mascot, which the diver bounces off, or with a beam that catches the diver, hauls them back and slings them away.
// Everything is written once into a table for the whole round, so any moment can be shown at any time. Lengths are the stadium's own; the towers stand at x = -33.52 and 33.52.
export const ROUND = 72, GOAL = 33.52, HEART = 58.2, WARD = 10.5;
// at the moment `t` rider `who` is stopped: 'ward' = they hit the shield, 'beam' = they are caught
export const DIVES = [{ t: 1.6, who: 0, by: 1, how: 'beam' }, { t: 19.2, who: 0, by: 1, how: 'ward' }, { t: 38.3, who: 1, by: 0, how: 'beam' }, { t: 57.5, who: 1, by: 0, how: 'ward' }];
export const LOOSED = 1.75;   // how long the beam holds before it lets go
const { sin, cos, atan2, hypot, min, max, floor, round, exp, PI } = Math, tau = PI * 2, clamp = x => min(1, max(0, x)), ease = x => (x = clamp(x), x * x * (3 - 2 * x));
// the ring each of them circles on: Silverquill outside and above, Quandrix inside and below
const ring = (who, a) => { const k = who ? .90 : 1.07; return [54 * k * sin(a), (who ? 58.2 : 65.4) - 4.6 * cos(a * 2 + .19) + 1.6 * sin(a * 3 + .2), 40 * k * cos(a)]; };
const pace = (who, a, w) => { const e = .01, p = ring(who, a + e), q = ring(who, a - e); return p.map((v, i) => (v - q[i]) / (2 * e) * w); };
const W = .60;
// the ways, for a dive at the tower on +x; a dive at the other one is the same turned half round. [time from the stop, place, speed on arriving, speed on leaving]
const HIT = [GOAL - WARD * .90, HEART + 1.3, -WARD * .40];
const WAYS = {
  ward: { from: [-2.95, -.95], to: [3.6, PI + .95], knots: [[-1.25, [-6, 66, 12], [25, -1, -7]], [0, HIT, [38, -7, -15], [-33, 15, -24]], [1.05, [HIT[0] - 23, 68.5, -23], [-17, -7, -9]], [2.2, [-21, 60.5, -30], [-19, -1, 1]]] },
  beam: { from: [-2.95, -.95], to: [4.9, PI + 1.42], knots: [[-1.25, [-8, 65, 11], [25, -2, -7]], [0, [19.5, 60, -1.5], [17, -1, -3]], [.5, [23, 60, -2], [-3, 0, 1]], [1.05, [8, 61.5, 3.5], [-40, 4, 3]], [LOOSED, [-19, 66, -5], [-34, 13, -20]], [2.75, [-41, 71.5, -22.5], [-11, -7, -1]], [3.6, [-48, 63.5, -20.5], [-6, -3, 10]]] },
  shielding: { from: [-3.4, -.30], to: [3.4, 1.38], knots: [[-1.35, [19, 66, 25], [5, 1, -2]], [-.2, [21.5, 66.5, 23.6], [1, 0, -.6]], [.95, [23.5, 66.4, 23], [3.5, -.6, 0]]] },
  holding: { from: [-3.5, -1.55], to: [4.3, .62], knots: [[-.75, [-17, 68, 23], [8, .4, 1]], [.45, [-12.5, 68, 25], [1.6, 0, .8]], [1.95, [-10, 67.4, 26.5], [2.5, -.4, .4]]] } };
const flip = (who, dive) => dive.who === 0 ? 1 : -1;   // Silverquill dives at 4B on +x, Quandrix at the inkling on -x

const RATE = 60, N = ROUND * RATE, wrap = t => ((t % ROUND) + ROUND) % ROUND, near = a => ((a % tau) + tau * 1.5) % tau - PI;
function hermite(a, b, t) { const h = b.t - a.t, u = (t - a.t) / h, u2 = u * u, u3 = u2 * u; return [0, 1, 2].map(i => (2 * u3 - 3 * u2 + 1) * a.p[i] + (u3 - 2 * u2 + u) * h * a.out[i] + (3 * u2 - 2 * u3) * b.p[i] + (u3 - u2) * h * b.in[i]); }
function course(who) {
  // this rider's part in each dive, in the order they come
  const parts = DIVES.map(d => { const mine = d.who === who, way = WAYS[mine ? d.how : d.how === 'ward' ? 'shielding' : 'holding'], s = flip(who, d), half = s < 0 ? PI : 0, turn = p => [p[0] * s, p[1], p[2] * s]; return { d, mine, t0: d.t + way.from[0], t1: d.t + way.to[0], a0: way.from[1] + half, a1: way.to[1] + half, knots: way.knots.map(([t, p, vin, vout]) => ({ t: d.t + t, p: turn(p), in: turn(vin), out: turn(vout || vin) })) }; });
  // between two dives they circle; the pace is whatever brings them round in time
  parts.forEach((p, i) => { const n = parts[(i + 1) % parts.length], span = wrap(n.t0 - p.t1), gap = ((n.a0 - p.a1) % tau + tau) % tau, laps = max(0, round((W * span - gap) / tau)); p.span = span; p.w = (gap + laps * tau) / span; });
  parts.forEach((p, i) => { const before = parts[(i + parts.length - 1) % parts.length], a = { t: p.t0, p: ring(who, p.a0), out: pace(who, p.a0, before.w) }, b = { t: p.t1, p: ring(who, p.a1), in: pace(who, p.a1, p.w) }; p.knots = [a, ...p.knots, b]; });
  const raw = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const t = i / RATE; let at = null; for (const p of parts) { const s = wrap(t - p.t0), len = p.t1 - p.t0; if (s < len) { const c = p.t0 + s; let k = 0; while (k + 2 < p.knots.length && p.knots[k + 1].t <= c) k++; at = hermite(p.knots[k], p.knots[k + 1], c); break; } const r = wrap(t - p.t1); if (r < p.span) { at = ring(who, p.a1 + p.w * r); break; } } raw.set(at, i * 3); }
  const P = soft(raw, 3, 3.2), F = new Float32Array(N * 4), look = new Float32Array(N);
  // which way they face: along their flight, at the diver while they cast, and head over heels when they are thrown
  let yaw = null, bank = 0, nose = 0; for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) { const t = i / RATE, a = (i + N - 5) % N * 3, b = (i + 5) % N * 3, c = i * 3, h = 5 / RATE, v = [0, 1, 2].map(k => (P[b + k] - P[a + k]) / (2 * h)), g = [0, 2].map(k => (P[b + k] + P[a + k] - 2 * P[c + k]) / (h * h)), sp = hypot(v[0], v[2]); let want = atan2(v[0], v[2]), lean = -atan2((v[2] * g[0] - v[0] * g[1]) / max(8, sp), 31), dip = -atan2(v[1], max(12, sp)) * .74, quick = .13, over = 0, roll = 0;
    for (const p of parts) { const s = wrap(t - p.d.t + 20) - 20, S = flip(who, p.d); if (p.mine) { const start = p.d.how === 'ward' ? 0 : .35, end = p.d.how === 'ward' ? 2.0 : 3.0; if (s > start && s < end) { want = S > 0 ? PI / 2 : -PI / 2; lean = 0; dip = 0; quick = .03; } if (s > start && s < end + .2) { if (p.d.how === 'ward') { over = -tau * ease(s / 1.35); roll = tau * ease((s - .1) / 2.0); } else { over = -tau * ease((s - LOOSED + .1) / 1.2); roll = .5 * sin(s * 21) * ease((s - .35) / .2) * (1 - ease((s - LOOSED) / .2)) + tau * 2 * ease((s - LOOSED) / 1.4); } } }
      else if (s > -1.9 && s < (p.d.how === 'ward' ? 1.0 : LOOSED + .5)) { const m = p.d.how === 'ward' ? [GOAL * S, HEART, 0] : null, o = m || other(p.d.who, i); want = atan2(o[0] - P[c], o[2] - P[c + 2]); lean *= .3; dip = -.10; quick = .16; } }
    if (yaw === null) yaw = want; yaw += max(-.075, min(.075, near(want - yaw) * quick)); bank += (lean - bank) * .16; nose += (dip - nose) * .16; F.set([nose + over, yaw, bank + roll, bank], c / 3 * 4); }
  // the side a following camera keeps to, turning slowly even when the rider crosses the middle
  let out = null; for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) { const c = i * 3, a = atan2(P[c], P[c + 2]), k = min(1, hypot(P[c], P[c + 2]) / 40); if (out === null) out = a; out += near(a - out) * .035 * k; look[i] = out; }
  return { P, F, look, parts };
}
function soft(raw, n, width) { const out = new Float32Array(raw.length), R = 9, G = []; let sum = 0; for (let k = -R; k <= R; k++) { const w = exp(-k * k / (2 * width * width)); G.push(w); sum += w; } for (let i = 0; i < N; i++) for (let j = 0; j < n; j++) { let v = 0; for (let k = -R; k <= R; k++) v += raw[((i + k + N) % N) * n + j] * G[k + R]; out[i * n + j] = v / sum; } return out; }
// each course asks where the other rider is, so the flights are laid down first and the facing after
const kept = [null, null], places = [null, null];
function other(who, i) { if (!places[who]) { places[who] = path(who); } const P = places[who], c = i * 3; return [P[c], P[c + 1], P[c + 2]]; }
let blind = false; function path(who) { if (kept[who]) return kept[who].P; if (blind) return new Float32Array(N * 3); blind = true; const p = course(who).P; blind = false; return p; }
export const route = who => kept[who] || (kept[who] = course(who));
// where rider `who` is at a moment
export function place(clock, who, out) { const f = wrap(clock) * RATE, i = floor(f) % N, j = (i + 1) % N, u = f - floor(f), P = route(who).P, a = i * 3, b = j * 3; return out.set(P[a] + (P[b] - P[a]) * u, P[a + 1] + (P[b + 1] - P[a + 1]) * u, P[a + 2] + (P[b + 2] - P[a + 2]) * u); }
// how they sit in the air: nose, heading, roll (turned in that order round the heading first), and the lean of the body
export function pose(clock, who, out = {}) { const f = wrap(clock) * RATE, i = floor(f) % N, j = (i + 1) % N, u = f - floor(f), F = route(who).F, a = i * 4, b = j * 4, mid = k => F[a + k] + near(F[b + k] - F[a + k]) * u; out.nose = mid(0); out.yaw = mid(1); out.roll = mid(2); out.lean = mid(3); return out; }
export function outward(clock, who) { const f = wrap(clock) * RATE, i = floor(f) % N, L = route(who).look; return L[i] + near(L[(i + 1) % N] - L[i]) * (f - floor(f)); }
// seconds since (or, below zero, until) the stop in a dive
export const since = (clock, d) => wrap(clock - d.t + 20) - 20;
// how closely a mascot (0 the inkling, 1 4B) watches an incoming rider, and how glad it is afterwards
export function alarm(clock, mascot) { let fear = 0, joy = 0, who = 0; for (const d of DIVES) { if ((d.who === 0 ? 1 : 0) !== mascot) continue; const s = since(clock, d), stop = d.how === 'ward' ? .25 : 1.0; const f = ease((s + 2.3) / .5) * (1 - ease((s - stop) / .5)), g = ease((s - stop - .5) / .4) * (1 - ease((s - stop - 2.6) / .6)); if (f + g > fear + joy) { fear = f; joy = g; who = d.who; } } return { fear, joy, who }; }
