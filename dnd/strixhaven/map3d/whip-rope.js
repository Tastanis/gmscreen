// Sharon's whip as a rope with weight. The hand moves the handle and everything after it follows: it hangs, bends no tighter than plaited leather can, drags over the grass, slides round her
// legs, and is a moment late for every turn she makes. A blow is thrown, not drawn: the line straightens from the hand outwards, and the part it has not reached yet is still flying.
// No drawing in here and nothing from three.js, so the tests can run it by itself. Lengths are stadium units (Sharon is 4.1 tall), y is up.
const { min, max, sqrt, sin, cos, exp, hypot, atan2, PI } = Math, clamp = x => min(1, max(0, x)), ease = x => (x = clamp(x), x * x * (3 - 2 * x)), lerp = (a, b, f) => a + (b - a) * f;
export const NODES = 44, HELD = 4, COIL = 17, STEP = 1 / 240, IDLE = 9.2, GRAVITY = 22, THROW = .25, TURNS = 1.3, GIRTH = .66, FAT = .07;
const SPAN = NODES - COIL;   // nodes between hand and target when it has caught somebody; the rest go round them
const along = i => i / (NODES - 1);
// how tight a curve each part allows: stiff by the handle, supple at the tip
const curl = u => lerp(1.5, .55, u);

export class Rope {
  constructor() { const n = NODES; this.x = new Float64Array(n * 3); this.was = new Float64Array(n * 3); this.v = new Float64Array(n * 3); this.rest = new Float64Array(n).fill(IDLE / (n - 1)); this.mass = Float64Array.from({ length: n }, (_, i) => i < HELD ? 0 : 1 / lerp(1, .3, along(i))); this.hand = [0, 0, 0]; this.dir = [0, -1, 0]; }
  // laid out from the hand: along the handle, then falling away behind
  reset(hand, dir, back, floor, size = 1) { let [x, y, z] = hand; for (let i = 0; i < NODES; i++) { this.rest[i] = IDLE * size / (NODES - 1); const s = this.rest[i], f = clamp(i / 12), low = y - s < floor + FAT; this.x.set([x, y, z], i * 3); let dx = lerp(dir[0], back[0] * .5, f), dy = low ? 0 : lerp(dir[1], -1, f), dz = lerp(dir[2], back[1] * .5, f); if (low) { dx = back[0]; dz = back[1]; } const l = hypot(dx, dy, dz) || 1; x += dx / l * s; y += dy / l * s; z += dz / l * s; } this.v.fill(0); this.hand = [...hand]; this.dir = [...dir]; }
  // one short step. now: where the hand is and which way the handle points; size: how much of the whip there is (it goes into the shadow with her); body: her, as a post it cannot pass through;
  // hole: a round place where there is no ground; blow: { since, back, target, off, catches } while she uses it
  step(now) {
    const { x, v, was, rest, mass } = this, h = STEP, n = NODES, { hand, dir, floor, size = 1, body, hole, blow } = now, keep = exp(-.55 * h);
    // how long each piece should be: let out for a throw, gathered in again after it
    let span = 0, side = 0, tx = 0, ty = 0, tz = 0, out = 0, wrap = 0, s = 0, held = 0; if (blow) { s = blow.since; held = s < blow.off ? 1 : 0; [tx, ty, tz] = blow.target; const ax = tx - hand[0], az = tz - hand[2], far = hypot(ax, az) || 1; side = atan2(ax, az); if (blow.catches) { tx += cos(side) * GIRTH; tz -= sin(side) * GIRTH; } span = hypot(tx - hand[0], ty - hand[1], tz - hand[2]); out = held * ease((s + THROW) / .08); wrap = blow.catches ? held : 0; }
    const thrown = blow && s > -THROW - .02 && held, pace = 1 - exp(-h * (thrown ? 26 : 5.5)), idle = IDLE * size / (n - 1);
    for (let i = 0; i < n - 1; i++) { const want = !thrown ? idle : blow.catches ? (i < SPAN ? span * (s > .1 ? .997 : 1.02) / SPAN : GIRTH * TURNS * PI * 2 / (COIL - 1)) : span * (s > -.02 ? .995 : 1.02) / (n - 1); rest[i] += (want - rest[i]) * (wrap && s > 0 ? max(pace, clamp(s / .12)) : pace); }
    // free flight
    was.set(x); for (let i = HELD; i < n; i++) { const o = i * 3; v[o + 1] -= GRAVITY * h; const q = hypot(v[o], v[o + 1], v[o + 2]), k = keep / (1 + q * .012 * h * (1 + 2 * along(i))) * (q > 120 ? 120 / q : 1); v[o] *= k; v[o + 1] *= k; v[o + 2] *= k; x[o] += v[o] * h; x[o + 1] += v[o + 1] * h; x[o + 2] += v[o + 2] * h; }
    // the handle is in her fist, and is dragged round to point down the line while there is weight on it
    let [ex, ey, ez] = dir; if (blow && held && !thrown) { const up = .85 * ease((s - blow.back) / .13); ex = lerp(ex, -sin(side) * .5, up); ey = lerp(ey, .87, up); ez = lerp(ez, -cos(side) * .5, up); const l = hypot(ex, ey, ez) || 1; ex /= l; ey /= l; ez /= l; } if (thrown) { const pull = (blow.catches ? .92 : .6) * out * ease((s + .22) / .16) * ease((blow.off - s) / .10), q = span || 1; ex = lerp(ex, (tx - hand[0]) / q, pull); ey = lerp(ey, (ty - hand[1]) / q, pull); ez = lerp(ez, (tz - hand[2]) / q, pull); const l = hypot(ex, ey, ez) || 1; ex /= l; ey /= l; ez /= l; }
    const turn = 1 - exp(-h * 45), e = this.dir; ex = lerp(e[0], ex, turn); ey = lerp(e[1], ey, turn); ez = lerp(e[2], ez, turn); { const l = hypot(ex, ey, ez) || 1; ex /= l; ey /= l; ez /= l; }
    let d = 0; for (let i = 0; i < HELD; i++) { const o = i * 3; x[o] = hand[0] + ex * d; x[o + 1] = hand[1] + ey * d; x[o + 2] = hand[2] + ez * d; d += rest[i]; }
    // the blow: carried up and back over the shoulder, then straightened from the hand outwards
    if (blow && held) { const rise = s - blow.back, fall = 1 - ease((s + THROW + .03) / .05); if (rise > 0 && fall > 0) { let px = x[9], py = x[10], pz = x[11]; const bx = -sin(side), bz = -cos(side); for (let i = HELD; i < n; i++) { const u = along(i), a = lerp(1.05, -.75, u), r = rest[i], lift = ease((rise - .03 - u * .16) / .14) * fall; if (lift <= 0) break; px += bx * cos(a) * r; py += sin(a) * r; pz += bz * cos(a) * r; this.draw(i, px, py, pz, .030 * lift); } }
      if (out > 0) { const front = clamp((s + THROW) / THROW) ** 1.25, last = blow.catches ? SPAN : n - 1; for (let i = HELD; i <= last; i++) { const u = i / last, near = ease((front * 1.2 - u) / .2); if (near <= 0) break; const f = min(1, u); this.draw(i, lerp(hand[0], tx, f), lerp(hand[1], ty, f), lerp(hand[2], tz, f), near * (s < .12 ? .16 : i === SPAN && blow.catches ? .9 : .16 * exp(-(s - .12) * 7) + .006)); }
        if (wrap && s > -.03) for (let i = SPAN + 1; i < n; i++) { const c = (i - SPAN) / (COIL - 1), on = clamp((s + .03 - c * .15) / .05); if (on <= 0) break; const a = side + PI / 2 - c * TURNS * PI * 2; this.draw(i, blow.target[0] + sin(a) * GIRTH, ty + (c - .5) * .75, blow.target[2] + cos(a) * GIRTH, .5 * on); } } }
    const low = o => { if (hole && hypot(x[o] - hole[0], x[o + 2] - hole[1]) < hole[2]) return -1e9; return floor + FAT; };
    for (let it = 0; it < 14; it++) {
      const go = it % 2; for (let k = 0; k < n - 1; k++) { const i = go ? n - 2 - k : k, a = i * 3, b = a + 3, wa = mass[i], wb = mass[i + 1], w = wa + wb; if (!w) continue; const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, f = (l - rest[i]) / l / w; x[a] += dx * f * wa; x[a + 1] += dy * f * wa; x[a + 2] += dz * f * wa; x[b] -= dx * f * wb; x[b + 1] -= dy * f * wb; x[b + 2] -= dz * f * wb; }
      // leather does not fold: points two, and points five apart, stay as far from each other as the tightest curve would leave them
      if (it % 2) for (const reach of [5, 2]) for (let i = 1; i < n - reach; i++) { const a = i * 3, c = a + reach * 3, wa = mass[i], wc = mass[i + reach], w = wa + wc; if (!w) continue; const R = curl(along(i + reach / 2)), len = (rest[i] + rest[i + reach - 1]) / 2 * reach, least = 2 * R * sin(min(1.35, len / 2 / R)), dx = x[c] - x[a], dy = x[c + 1] - x[a + 1], dz = x[c + 2] - x[a + 2], l = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; if (l >= least) continue; const f = (l - least) / l / w * .6; x[a] += dx * f * wa; x[a + 1] += dy * f * wa; x[a + 2] += dz * f * wa; x[c] -= dx * f * wc; x[c + 1] -= dy * f * wc; x[c + 2] -= dz * f * wc; }
      if (it % 4 === 3) for (let i = HELD; i < n; i++) { const o = i * 3; if (body && x[o + 1] < body[3]) { const dx = x[o] - body[0], dz = x[o + 2] - body[1], l = hypot(dx, dz) || 1e-6; if (l < body[2]) { x[o] += dx / l * (body[2] - l); x[o + 2] += dz / l * (body[2] - l); } } const y = low(o); if (x[o + 1] < y) x[o + 1] = y; }
    }
    // the grass holds what lies on it
    for (let i = HELD; i < n; i++) { const o = i * 3, y = low(o); if (x[o + 1] < y) x[o + 1] = y; if (x[o + 1] < y + .012) { const dx = x[o] - was[o], dz = x[o + 2] - was[o + 2], l = hypot(dx, dz), grip = min(1, (.75 * GRAVITY * h * h + l * .012) / (l || 1)); x[o] -= dx * grip; x[o + 2] -= dz * grip; } v[o] = (x[o] - was[o]) / h; v[o + 1] = (x[o + 1] - was[o + 1]) / h; v[o + 2] = (x[o + 2] - was[o + 2]) / h; }
    this.hand = [...hand]; this.dir = [ex, ey, ez];
  }
  // lead a node towards a place without taking it there
  draw(i, px, py, pz, k) { const { x } = this, o = i * 3; x[o] += (px - x[o]) * k; x[o + 1] += (py - x[o + 1]) * k; x[o + 2] += (pz - x[o + 2]) * k; }
  // a smooth line through the nodes; f from 0 at the hand to 1 at the tip
  at(f, out) { const q = clamp(f) * (NODES - 1), i = min(NODES - 2, q | 0), t = q - i, X = this.x, a = max(0, i - 1) * 3, b = i * 3, c = b + 3, d = min(NODES - 1, i + 2) * 3, g = k => .5 * (2 * X[b + k] + (X[c + k] - X[a + k]) * t + (2 * X[a + k] - 5 * X[b + k] + 4 * X[c + k] - X[d + k]) * t * t + (3 * X[b + k] - X[a + k] - 3 * X[c + k] + X[d + k]) * t * t * t); return out.set(g(0), g(1), g(2)); }
  // the line as it is drawn: many points along the rope, with the last small corners rounded off
  trace(P) { const m = P.length; for (let i = 0; i < m; i++) this.at(i / (m - 1), P[i]); for (let k = 0; k < 10; k++) { let a = P[0].x, b = P[0].y, c = P[0].z; for (let i = 1; i < m - 1; i++) { const p = P[i], q = P[i + 1], x = p.x, y = p.y, z = p.z; p.set((a + x * 2 + q.x) / 4, (b + y * 2 + q.y) / 4, (c + z * 2 + q.z) / 4); a = x; b = y; c = z; } } return P; }
}
