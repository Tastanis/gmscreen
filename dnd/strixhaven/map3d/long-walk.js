// How the big four-legged walkers (the Wanderer, Nanny Sugarmire's house) cross the ground.
// The whole round is planned once, before the first step: where every foot will come down, how high the body
// must ride to reach them all, and how much it slows on a steep place or a bend. After that every pose is a
// smooth reading of that plan at a moment in time, so nothing has to be corrected on the way and nothing jumps:
// a planted foot does not move, and the body never answers to a single bump. No three.js in here, so it can be tested alone.
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, f) => a + (b - a) * f;
export const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
export const glide = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (10 + u * (6 * u - 15));   // starts and stops without a jerk
const TAU = Math.PI * 2, wrap = (i, n) => ((i % n) + n) % n;

// ---- closed tables: blurred, thinned to their lowest neighbour, read between their points
export function blurred(src, sigma) {
  const n = src.length, rad = Math.max(1, Math.ceil(sigma * 2.6)), w = [], out = new Float64Array(n); let sum = 0;
  for (let j = -rad; j <= rad; j++) { const v = Math.exp(-j * j / (2 * sigma * sigma)); w.push(v); sum += v; }
  for (let i = 0; i < n; i++) { let q = 0; for (let j = -rad; j <= rad; j++) q += src[wrap(i + j, n)] * w[j + rad]; out[i] = q / sum; }
  return out;
}
const lowest = (src, rad) => { const n = src.length, out = new Float64Array(n); for (let i = 0; i < n; i++) { let q = Infinity; for (let j = -rad; j <= rad; j++) q = Math.min(q, src[wrap(i + j, n)]); out[i] = q; } return out; };
// a smooth curve that stays under `src` everywhere: the lowest neighbour first, then a blur no wider than that
const under = (src, sigma) => blurred(lowest(src, Math.ceil(sigma * 2.6)), sigma);
const read = (T, q) => { const n = T.length, i = Math.floor(q), f = q - i, a = T[wrap(i - 1, n)], b = T[wrap(i, n)], c = T[wrap(i + 1, n)], d = T[wrap(i + 2, n)];
  return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };

// ---- the way round: the given points joined, their corners rounded off, then measured out in even steps
export function roundPath(points, soften = 30, step = 2) {
  const X = [], Z = [], n = points.length;
  for (let i = 0; i < n; i++) { const a = points[i], b = points[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(l / step)); for (let j = 0; j < m; j++) { X.push(lerp(a[0], b[0], j / m)); Z.push(lerp(a[1], b[1], j / m)); } }
  const x = blurred(X, soften / step), z = blurred(Z, soften / step), N = x.length, cum = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) cum[i + 1] = cum[i] + Math.hypot(x[(i + 1) % N] - x[i], z[(i + 1) % N] - z[i]);
  const length = cum[N], M = Math.round(length / step), px = new Float64Array(M), pz = new Float64Array(M);
  for (let i = 0, k = 0; i < M; i++) { const s = i / M * length; while (cum[k + 1] < s) k++; const f = (s - cum[k]) / (cum[k + 1] - cum[k]); px[i] = lerp(x[k], x[(k + 1) % N], f); pz[i] = lerp(z[k], z[(k + 1) % N], f); }
  return { length, px, pz, x: s => read(px, s / length * M), z: s => read(pz, s / length * M) };
}

// Walk round `points` on `ground(x, z)`. Lengths are world units.
//   legs: [{ phase, a, b, fa, fb, upper, lower, bend: [ahead, out] }]  hip (a ahead, b to the right), resting foot (fa, fb), the two bones, the way the knee goes
//   foot: { ankle: [back, up], toe }   the ankle above the sole's middle, the toe ahead of it
//   stride, period, duty (share of a stride each foot stays down), stand (hip height as a share of the straight leg), lift, sole (radius)
//   span: over what length a difference in height between the front and back legs tips the body; the hips' own distance unless they sit close together under a wide body
//   keep(x, z): how far a point is inside something no foot may come down on, 0 where it is free
export function planWalk(o) {
  const { ground, legs, foot, stride, period, duty, lift, sole } = o, SPS = 48, base = o.base, keep = o.keep || (() => 0);
  const way = roundPath(o.points, o.soften ?? 30), L = way.length, CH = base * .5;
  const headingAt = s => Math.atan2(way.z(s + CH) - way.z(s - CH), way.x(s + CH) - way.x(s - CH));
  // ---- the pace: shorter strides where it is steep or the way bends, evened out so the change is never felt
  const n0 = Math.round(L / 4), slow = new Float64Array(n0);
  for (let i = 0; i < n0; i++) { const s = i / n0 * L, h = headingAt(s), x = way.x(s), z = way.z(s), c = Math.cos(h), q = Math.sin(h);
    const rise = Math.abs(ground(x + c * base * .5, z + q * base * .5) - ground(x - c * base * .5, z - q * base * .5)) / base;
    let bend = Math.abs(headingAt(s + base * .3) - headingAt(s - base * .3)); if (bend > Math.PI) bend = TAU - bend;
    slow[i] = 1 + (o.steepSlow ?? .7) * Math.min(rise, 1.2) + (o.bendSlow ?? .5) * Math.min(bend, 1.2); }
  const sl = blurred(slow, stride * .5 / 4), cum = new Float64Array(n0 + 1); for (let i = 0; i < n0; i++) cum[i + 1] = cum[i] + (sl[i] + sl[(i + 1) % n0]) / 2 * (L / n0) / stride;
  const N = Math.max(4, Math.round(cum[n0])), M = N * SPS, DS = new Float64Array(M);       // strides in the round; how far along each moment of it is, less the even share
  for (let i = 0, k = 0; i < M; i++) { const q = i / M * cum[n0]; while (cum[k + 1] < q) k++; DS[i] = (k + (q - cum[k]) / (cum[k + 1] - cum[k])) / n0 * L - i / M * L; }
  const DSb = blurred(DS, 5), along = c => c / N * L + read(DSb, c * SPS);

  // ---- the footfalls. Each foot comes down where its hip will pass over it in the middle of its time on the ground; close by, the levellest free spot is taken
  const slope = (x, z, r) => [(ground(x + r, z) - ground(x - r, z)) / (2 * r), (ground(x, z + r) - ground(x, z - r)) / (2 * r)], ring = Array.from({ length: 8 }, (_, i) => [Math.cos(i * TAU / 8), Math.sin(i * TAU / 8)]);
  for (const leg of legs) { leg.falls = []; const [near, side] = o.search || [stride * .1, base * .05];
    for (let k = 0; k < N; k++) { const s = along(k - leg.phase + duty / 2), h = headingAt(s), c = Math.cos(h), q = Math.sin(h), X = way.x(s), Z = way.z(s); let best = null;
      let level = 0; for (const u of [-.5, -.25, 0, .25, .5]) for (const v of [-1, 0, 1]) level += ground(X + c * base * u - q * leg.fb * v, Z + q * base * u + c * leg.fb * v) / 15;      // the lie of the land under the whole animal: no foot is put far above or below it if it can be helped
      for (const da of [0, -.5, .5, -1, 1, -1.6, 1.6, -2.3, 2.3]) for (const db of [0, .6, -.6, 1.2, -1.2, 2, -2, 3, -3, 4, 5.5]) { const a = leg.fa + da * near, b = Math.sign(leg.fb) * Math.max(Math.abs(leg.fb) * .3, Math.abs(leg.fb) + db * side), x = X + c * a - q * b, z = Z + q * a + c * b, y = ground(x, z);
        const [gx, gz] = slope(x, z, sole); let rough = 0; for (const [u, v] of ring) rough = Math.max(rough, Math.abs(ground(x + u * sole, z + v * sole) - y - (gx * u + gz * v) * sole));
        const inside = keep(x, z), cost = 9 * da * da * .1 + db * db * .9 + 1.6 * rough / sole * 10 + 7 * Math.min(3, Math.hypot(gx, gz)) ** 1.5 + (o.even ?? .4) * Math.abs(y - level) + (inside > 0 ? 80 + 8 * inside : 0);
        if (!best || cost < best.cost) best = { cost, x, z, y, gx, gz, rough, h }; }
      const g = Math.hypot(best.gx, best.gz), m = Math.tan(o.tilt ?? .62), f = g > m ? m / g : 1, tx = best.gx * f, tz = best.gz * f;       // the sole lies to the slope, as far as an ankle turns
      let up = 0; for (const [u, v] of ring) up = Math.max(up, ground(best.x + u * sole * .8, best.z + v * sole * .8) - best.y - (tx * u + tz * v) * sole * .8);
      leg.falls.push({ x: best.x, y: best.y + up * .55, z: best.z, tx, tz, h, blocked: keep(best.x, best.z) }); }
    // the swing between one footfall and the next: how high it must go to clear what lies between, or how far to one side is the easier way round it
    for (let k = 0; k < N; k++) { const A = leg.falls[k], B = leg.falls[(k + 1) % N], dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l; let pick = Infinity;
      for (const side of [0, -.12, .12, -.24, .24, -.36, .36]) { let need = lift; const arc = side * stride;
        for (let i = 1; i < 16; i++) { const u = i / 16, e = glide(u), w = 16 * u * u * (1 - u) * (1 - u); if (w <= .12) continue; const x = lerp(A.x, B.x, e) + nx * arc * w, z = lerp(A.z, B.z, e) + nz * arc * w, r = sole * .6;
          const top = Math.max(ground(x, z), ground(x + r, z), ground(x - r, z), ground(x, z + r), ground(x, z - r)) + (keep(x, z) > 0 ? o.over ?? 0 : 0); need = Math.max(need, (top + sole * .35 - rise(A.y, B.y, u)) / w); }
        const cost = need + Math.abs(arc) * .55; if (cost < pick) { pick = cost; A.lift = Math.min(need, lift * 3); A.sx = nx * arc; A.sz = nz * arc; } } } }
  function rise(y0, y1, u) { return lerp(y0, y1, y1 > y0 ? ease(u * 1.7) : ease((u - .41) * 1.7)); }                   // up a step first and then over it; down one, over it first

  const D2 = Math.PI / 180, heel = p => { const p0 = duty - .11, p1 = duty + .24 * (1 - duty), p2 = duty + .8 * (1 - duty), up = (o.heel ?? 46) * D2, tip = -(o.tip ?? 10) * D2;   // the heel comes up before the foot leaves; the toe is raised just before it lands
    return p < p0 ? 0 : p < p1 ? up * ease((p - p0) / (p1 - p0)) : p < p2 ? lerp(up, tip, ease((p - p1) / (p2 - p1))) : lerp(tip, 0, ease((p - p2) / (1 - p2))); };
  const angle = (a, b, f) => { let d = b - a; d -= TAU * Math.round(d / TAU); return a + d * f; };
  // where a foot is: the middle of its sole, the way it points, the slope it lies to, how far its heel is up, and how far through its swing it is (0 while planted)
  function footAt(leg, c, out) { const cp = c + leg.phase, k = Math.floor(cp), p = cp - k, A = leg.falls[wrap(k, N)]; out.p = p; out.k = k; out.heel = heel(p);
    if (p <= duty) { out.x = A.x; out.y = A.y; out.z = A.z; out.h = A.h; out.tx = A.tx; out.tz = A.tz; out.u = 0; return out; }
    const B = leg.falls[wrap(k + 1, N)], u = (p - duty) / (1 - duty), e = glide(u), v = 1 - u, level = 1 - 11.2 * u * u * v * v; out.u = u;
    const w = 16 * u * u * v * v; out.x = lerp(A.x, B.x, e) + A.sx * w; out.z = lerp(A.z, B.z, e) + A.sz * w; out.y = rise(A.y, B.y, u) + A.lift * w * (1 + (o.early ?? .35) * (1 - 2 * u)); out.h = angle(A.h, B.h, e);
    out.tx = lerp(A.tx, B.tx, e) * level; out.tz = lerp(A.tz, B.tz, e) * level; return out; }

  const X = new Float64Array(M), Z = new Float64Array(M), HX = new Float64Array(M), HZ = new Float64Array(M), F = new Float64Array(M), B = new Float64Array(M), R = new Float64Array(M);
  const front = legs.filter(l => l.a > 0), back = legs.filter(l => l.a <= 0), mean = (q, k) => q.reduce((s, l) => s + l[k], 0) / q.length, AF = mean(front, 'a'), AB = mean(back, 'a'), SPAN = o.span ?? AF - AB, reach = l => (l.upper + l.lower) * (o.straight ?? .985);
  const full = q => q.reduce((s, l) => s + l.upper + l.lower, 0) / q.length + foot.ankle[1], bob = o.bob ?? 0, sway = o.sway ?? 0, f0 = {};
  // the ground a pair of legs stands on: each foot's own footfall, handed on to the next one across its swing
  const support = (l, c) => { const cp = c + l.phase, k = Math.floor(cp), p = cp - k; return lerp(l.falls[wrap(k, N)].y, l.falls[wrap(k + 1, N)].y, ease((p - duty * .55) / (1 - duty * .55))); };
  for (let i = 0; i < M; i++) { const c = i / SPS, s = along(c), h = headingAt(s); X[i] = way.x(s); Z[i] = way.z(s); HX[i] = Math.cos(h); HZ[i] = Math.sin(h);
    const pair = q => q.reduce((v, l) => v + support(l, c), 0) / q.length, lr = sgn => { const q = legs.filter(l => Math.sign(l.b) === sgn); return pair(q); };
    F[i] = pair(front); B[i] = pair(back); R[i] = (lr(-1) - lr(1)) / (Math.abs(mean(legs.filter(l => l.b > 0), 'fb')) + Math.abs(mean(legs.filter(l => l.b < 0), 'fb'))); }
  const soft = (o.smooth ?? .17) * SPS; let YF = blurred(F, soft), YB = blurred(B, soft); const RL = blurred(R, soft * 1.3);
  // the body rises over each planted leg and sinks a little between them, front and back in their own time
  const crest = q => { const p = mean(q.map(l => ({ p: wrap(l.phase - q[0].phase, .5) > .25 ? wrap(l.phase - q[0].phase, .5) - .5 : wrap(l.phase - q[0].phase, .5) })), 'p') + q[0].phase; return c => Math.cos(TAU * 2 * (c + p - duty / 2)); }, cF = crest(front), cB = crest(back);
  for (let i = 0; i < M; i++) { const c = i / SPS; YF[i] += o.stand * full(front) + bob * cF(c); YB[i] += o.stand * full(back) + bob * cB(c); }
  const roll0 = o.roll ?? 0, leftFirst = legs.find(l => l.a <= 0 && l.b < 0).phase, lean = c => Math.sin(TAU * (c + leftFirst - duty / 2 + .25));     // weight goes over the side that is standing
  const pose = {}, body = (c, out) => { const q = c * SPS, hx = read(HX, q), hz = read(HZ, q), hl = Math.hypot(hx, hz), w = lean(c); out.c = c; out.fx = hx / hl; out.fz = hz / hl;
    const yf = read(YF, q), yb = read(YB, q); out.pitch = Math.asin(clamp((yf - yb) / SPAN, -.9, .9)); out.y = lerp(yb, yf, -AB / (AF - AB)); out.roll = Math.atan(read(RL, q)) * (o.bank ?? .5) + roll0 * w;
    out.x = read(X, q) + out.fz * sway * w; out.z = read(Z, q) - out.fx * sway * w; return out; };
  // body axes (ahead, up, right) in the world for a pose
  const axes = (P, A) => { const cp = Math.cos(P.pitch), sp = Math.sin(P.pitch), cr = Math.cos(P.roll), sr = Math.sin(P.roll), rx = -P.fz, rz = P.fx, ux = -P.fx * sp, uy = cp, uz = -P.fz * sp;
    A[0] = P.fx * cp; A[1] = sp; A[2] = P.fz * cp; A[3] = ux * cr + rx * sr; A[4] = uy * cr; A[5] = uz * cr + rz * sr; A[6] = rx * cr - ux * sr; A[7] = -uy * sr; A[8] = rz * cr - uz * sr; return A; };
  const AX = new Float64Array(9);
  // the foot's own axes and its ankle: turned about the tip of the toe, so the heel can come up while the toe stays where it is
  const plant = (leg, c, out) => { footAt(leg, c, out); const h = out.h + (leg.turn || 0), l = Math.hypot(out.tx, 1, out.tz), ux = -out.tx / l, uy = 1 / l, uz = -out.tz / l; let fx = Math.cos(h), fz = Math.sin(h), d = fx * ux + fz * uz, fy = -d * uy; fx -= d * ux; fz -= d * uz; const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
    const cs = Math.cos(out.heel), sn = Math.sin(out.heel), gx = fx * cs - ux * sn, gy = fy * cs - uy * sn, gz = fz * cs - uz * sn, vx = ux * cs + fx * sn, vy = uy * cs + fy * sn, vz = uz * cs + fz * sn, T = foot.toe, bk = foot.ankle[0] + T, up = foot.ankle[1];
    out.F = [gx, gy, gz]; out.U = [vx, vy, vz]; out.S = [out.x + fx * T - gx * T, out.y + fy * T - gy * T, out.z + fz * T - gz * T]; out.A = [out.x + fx * T - gx * bk + vx * up, out.y + fy * T - gy * bk + vy * up, out.z + fz * T - gz * bk + vz * up]; return out; };
  // ---- the body is raised, smoothly and ahead of time, where a leg would have to fold too far or the belly would touch; then lowered wherever a leg would be too short for its footfall
  const over = (src, sigma) => under(src.map(v => -v), sigma).map(v => -v), fold = o.fold ?? .56, belly = o.belly ?? 0, KEEL = [-.7, -.35, 0, .35, .7];
  for (let pass = 0; pass < 10; pass++) for (const [Y, q, end] of [[YF, front, AF], [YB, back, AB]]) { const raise = pass < 4, gap = new Float64Array(M); let any = false;
    for (let i = 0; i < M; i++) { const c = i / SPS; body(c, pose); axes(pose, AX); let t = raise ? -Infinity : Infinity;
      for (const l of q) { plant(l, c, f0); const hx = pose.x + AX[0] * l.a + AX[6] * l.b, hy = pose.y + AX[1] * l.a + AX[7] * l.b, hz = pose.z + AX[2] * l.a + AX[8] * l.b, r = reach(l), d2 = (hx - f0.A[0]) ** 2 + (hz - f0.A[2]) ** 2, up = hy - Y[i];
        if (!raise) t = Math.min(t, f0.A[1] + Math.sqrt(Math.max(r * r * .16, r * r - d2)) - up);
        else { const m = (l.upper + l.lower) * fold * (f0.u ? .86 : 1); t = Math.max(t, f0.A[1] + Math.sqrt(Math.max(0, m * m - d2)) - up); } }
      if (raise && belly) for (const k of KEEL) { const a = k * base * .6 + end * .5; if (Math.sign(a) === Math.sign(end) || !k) t = Math.max(t, ground(pose.x + AX[0] * a, pose.z + AX[2] * a) + belly - (pose.y + AX[1] * a - Y[i])); }
      gap[i] = raise ? Math.max(0, t - Y[i]) : Math.min(0, t - Y[i]); if (Math.abs(gap[i]) > .02) any = true; }
    if (any) { const by = (raise ? over : under)(gap, SPS * (pass < 7 ? .2 : .1)); for (let i = 0; i < M; i++) Y[i] += by[i]; }
    // never steeper than it could stand: past that the high end crouches and the low end stretches
    if (end === AB) { const lim = SPAN * Math.sin(o.steepest ?? .6);
      for (const sgn of [1, -1]) { const d = new Float64Array(M); let far = false; for (let i = 0; i < M; i++) { d[i] = Math.max(0, sgn * (YF[i] - YB[i]) - lim); if (d[i] > .02) far = true; }
        if (far) { const by = over(d, SPS * .2); for (let i = 0; i < M; i++) { YF[i] -= sgn * by[i] * .5; YB[i] += sgn * by[i] * .5; } } } } }

  // everything about one leg at a moment: hip, knee, ankle in the world, and the foot's axes
  const legAt = (leg, c, P, A, out) => { plant(leg, c, out); const hx = P.x + A[0] * leg.a + A[6] * leg.b + A[3] * (leg.h || 0), hy = P.y + A[1] * leg.a + A[7] * leg.b + A[4] * (leg.h || 0), hz = P.z + A[2] * leg.a + A[8] * leg.b + A[5] * (leg.h || 0); let dx = out.A[0] - hx, dy = out.A[1] - hy, dz = out.A[2] - hz; const dist = Math.hypot(dx, dy, dz), L1 = leg.upper, L2 = leg.lower, dm = (L1 + L2) * .36, d = Math.min(dist < dm * 1.5 ? dm + (dist - dm * .5) ** 2 / (2 * dm) * (dist > dm * .5 ? 1 : 0) : dist, (L1 + L2) * .9995); dx /= dist; dy /= dist; dz /= dist;
    const [ba, bs, bu = 0] = leg.bend, sg = Math.sign(leg.b); let px = A[0] * ba + A[6] * bs * sg + A[3] * bu, py = A[1] * ba + A[7] * bs * sg + A[4] * bu, pz = A[2] * ba + A[8] * bs * sg + A[5] * bu; const k = px * dx + py * dy + pz * dz; px -= k * dx; py -= k * dy; pz -= k * dz; const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
    const ca = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca); out.miss = Math.max(0, dist - d); out.H = [hx, hy, hz]; out.K = [hx + (dx * ca + px * sa) * L1, hy + (dy * ca + py * sa) * L1, hz + (dz * ca + pz * sa) * L1]; out.E = [hx + dx * d, hy + dy * d, hz + dz * d]; out.P = [px, py, pz]; return out; };
  return { way, length: L, strides: N, seconds: N * period, legs, cycle: t => t / period, body, axes, legAt, footAt, headingAt, along };
}
