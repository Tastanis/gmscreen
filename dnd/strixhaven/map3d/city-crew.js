// Who is where, and doing what, in the dragon yard, the stitch works and the blood baths (December 2026). tools/city-works writes down for each of them a place and a job; here the job becomes a movement
// (city-folk.js) and how far through it they are. Everything follows from the time alone, so the page may stop looking and come back, and nobody jumps: a round movement is always left at its beginning,
// and whoever walks takes whole paces from one place to the next.
const { PI, atan2, abs, floor, hypot, max, round, sin } = Math, TAU = PI * 2;
export const ROUND = 42;   // seconds from one waking of the beast to the next (YARD in city-works.js)
const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v, ease = v => { v = clamp(v); return v * v * (3 - 2 * v); }, frac = v => v - floor(v), swell = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c))), near = a => a - TAU * floor((a + PI) / TAU), lerp = (a, b, k) => a + (b - a) * k;
// how far over the lever is: 0 to 1, twice in thirteen seconds
export const leverAt = t => { const w = frac(t / 13) * 13; return max(swell(w, 2.6, 3, 4, 5.4), swell(w, 9, 9.4, 10, 11.4)); };
// how far the capstan has turned
export const capstanAt = t => swell(frac(t / ROUND) * ROUND, 1.5, 15, 25, 38) * 7.5;

// the paces of those who walk, in their own measure (one pace: both feet once), as city-folk.js makes them
const RUN = 2.05, CREEP = 1.02, WALK = 1.12, TREAD = 1.25, PUSH = 1.3, BARE = '|bare';
// the movements a job needs; with '|bare' for one without a hat
export function movesOf(q) { const j = q.do, b = bare(q) ? BARE : ''; switch (j.k) { case 'loop': return [j.mv + b]; case 'hammer': return ['swing' + b, 'gape' + b]; case 'scatter': return ['', ' start', ' run', ' hide', ' creep', ' settle'].map(m => j.j + m); case 'duck': return [j.mv, j.mv + ' ducks']; case 'haul': return ['haul', 'haul stops']; case 'way': return ['walk', 'turn']; default: return [j.k]; } }
const bare = q => (q.do.k === 'hammer' || q.do.mv === 'swing') && q.c % 2 === 1;

// doer(q, moves): q as the file has it, moves: { name: { steps } }. Gives at(t) -> { mv, p, x, y, z, turn, moved, k, from, to }: the movement and its phase for Cast.play, where the feet are and which way it looks if it goes about
// (moved), and between which two of its measured lights it is (from, to, k)
export function doer(q, moves) {
  const j = q.do, m = q.m, s = hypot(m[0], m[4], m[8]), face = atan2(m[2], m[10]), ph = j.ph || 0, b = bare(q) ? BARE : '', o = { mv: '', p: 0, x: m[3], y: m[7], z: m[11], turn: face, moved: false, k: 0, from: 0, to: 0, scale: s };
  const loop = (mv, u) => { o.mv = mv; o.p = frac(u); return o; }, once = (mv, k) => { const n = moves[mv].steps; o.mv = mv; o.p = clamp(k) * (n - 1) / n; return o; };
  switch (j.k) {
    case 'loop': return t => loop(j.mv + b, t / j.s + ph);
    case 'lever': return t => once('lever', leverAt(t));
    case 'tread': return t => loop('tread', t * j.w * j.r / (TREAD * s));
    case 'push': return t => loop('push', capstanAt(t) * j.r / (PUSH * s) + ph + .008 * sin(t * 1.9 + ph * 9));
    // blow after blow until the wing stirs, then they gape at it
    case 'hammer': { const a = 33.5 + 1.5 * ph, z = 62 + .6 * ph, n = max(1, round((z - a) * j.sp / 2)); return t => { let u = frac(t / ROUND) * ROUND; if (u < a) u += ROUND; return u < z ? loop('swing' + b, n * (u - a) / (z - a)) : once('gape' + b, (u - z) / (a + ROUND - z)); }; }
    case 'haul': { const a = 33.4 + .3 * ph, z = 62.2 + .3 * ph; return t => { let u = frac(t / ROUND) * ROUND; if (u < a) u += ROUND; return u < z ? loop('haul', 10 * (u - a) / (z - a)) : once('haul stops', (u - z) / (a + ROUND - z)); }; }
    case 'duck': { const a = 33.2 + ph, z = 62.2 + .5 * ph, n = 3; return t => { let u = frac(t / ROUND) * ROUND; if (u < a) u += ROUND; return u < z ? loop(j.mv, n * (u - a) / (z - a)) : once(j.mv + ' ducks', (u - z) / (a + ROUND - z)); }; }
    // away as fast as they can when it wakes, down behind something, and back again a step at a time
    case 'scatter': { const [dx, dz] = j.to, d = hypot(dx, dz), away = atan2(dx, dz), n = max(1, round(d / (RUN * s))), c = max(1, round(d / (CREEP * s))), out = near(away - face), back = near(away + PI - face), a0 = 20 + 1.3 * ph, a1 = a0 + .55, a2 = a1 + 2.05, a3 = 33.2 + 3 * ph, a4 = a3 + 5, a5 = a4 + 1.1, w = ROUND + a0 - a5, loops = max(1, round(w / 9)); o.moved = true; o.to = 1;
      const go = (k, turn) => { o.k = k; o.x = m[3] + dx * k; o.z = m[11] + dz * k; o.turn = turn; };
      return t => { let u = frac(t / ROUND) * ROUND; if (u < a5 - ROUND) u += ROUND;
        if (u >= a5 || u < a0) { go(0, face); return loop(j.j, loops * ((u >= a5 ? u : u + ROUND) - a5) / w); } if (u < a1) { const k = (u - a0) / (a1 - a0); go(0, face + out * ease(k)); return once(j.j + ' start', k); }
        if (u < a2) { const k = (u - a1) / (a2 - a1), e = (k + ease(k)) / 2; go(e, face + out); return loop(j.j + ' run', n * e % n); } if (u < a3) { go(1, away + PI * ease((u - a2) / .9)); return once(j.j + ' hide', (u - a2) / (a3 - a2)); }
        if (u < a4) { const e = ease((u - a3) / (a4 - a3)); go(1 - e, away + PI); return loop(j.j + ' creep', c * e % c); } { const k = (u - a4) / (a5 - a4); go(0, face + back * (1 - ease(k))); return once(j.j + ' settle', k); } }; }
    // a round from corner to corner: whole paces along each side, a turn on the spot where the corner is sharp, a bend in the walk where it is not
    case 'way': { const P = j.pts, N = P.length, way = P.map((a, i) => atan2(P[(i + 1) % N][0] - a[0], P[(i + 1) % N][1] - a[1])), legs = []; let all = 0; for (let i = 0; i < N; i++) { const a = P[i], e = P[(i + 1) % N], l = hypot(e[0] - a[0], e[1] - a[1]), turn = near(way[(i + 1) % N] - way[i]), sharp = abs(turn) > .6, walk = l / j.sp, spin = sharp ? abs(turn) / 2.2 + .3 : 0; legs.push({ a, e, n: max(1, round(l / (WALK * s))), way: way[i], turn, sharp, at: all, walk, spin }); all += walk + spin; }
      o.moved = true; const B = .45; return t => { const u = frac(t / all + ph) * all; let i = N - 1; while (legs[i].at > u) i--; const l = legs[i], v = u - l.at, was = legs[(i + N - 1) % N]; o.from = i; o.to = (i + 1) % N;
        if (v < l.walk) { const k = o.k = v / l.walk; o.x = lerp(l.a[0], l.e[0], k); o.z = lerp(l.a[1], l.e[1], k); o.turn = l.way + (l.sharp ? 0 : l.turn * ease((v - l.walk + B) / (2 * B))) - (was.sharp ? 0 : was.turn * (1 - ease((v + B) / (2 * B)))); return loop('walk', l.n * k % l.n); }
        o.k = 1; o.x = l.e[0]; o.z = l.e[1]; const k = l.spin ? clamp((v - l.walk) / l.spin) : 1; o.turn = l.way + l.turn * ease(k); return once('turn', k); }; }
  }
  throw new Error('no such job: ' + j.k);
}
