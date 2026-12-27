// The labyrinth under the Hedgemaze (December 2026): a pit of pale stone, storeys stepping down to one great open hall where stairs cross every way and "down" is whatever wall you stand on.
// One clock of sixty seconds drives everything in it: rooms lift out and turn, stairs swing, floors flip over, and one trap after another goes off, until all of it goes quietly back to where it began.
// It is drawn in very few pieces. All that stands still is one shape, all that moves is another whose parts are placed by a small table of positions, and the light - daylight falling from above,
// the dark under every stair, the lamps - is worked out once for the air of the whole pit and looked up from there, by the walls and by whatever moves past them.
import * as T from 'three';
import { halos } from './deep-relief.js';
import { fetchFigures, openFigures, Cast, Body } from './figures.js?v=1';

export const LOOP = 60;
export const FIGURES = './models/figures-labyrinth-1.bin';   // everybody down here, cut down from the full sculpts (tools/figures/)
const { PI: pi, sin, cos, floor, round, abs, sqrt, hypot, atan2 } = Math, TAU = pi * 2, two = [-1, 1];
const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = k => { k = clamp(k); return k * k * (3 - 2 * k); }, span = (s, a, b) => clamp((s - a) / (b - a));
const during = (s, a, b, up = 1, down = up) => Math.min(ease((s - a) / up), ease((b - s) / down));   // 0 before a, 1 between, 0 after b
const seeded = n => () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
const mixCol = (a, b, k) => { let o = 0; for (const h of [16, 8, 0]) o |= round(lerp(a >> h & 255, b >> h & 255, k)) << h; return o; }, dim = (c, k) => k > 1 ? mixCol(c, 0xffffff, k - 1) : mixCol(0, c, k);

const C = { pale: 0xf3e3c3, sand: 0xe6cfa5, tan: 0xcfae7f, clay: 0xb3885f, umber: 0x7a5740, dark: 0x3a2a30, night: 0x140e1a, teal: 0x2d8a8e, sea: 0x9fd8cd, violet: 0x6b51ad, lilac: 0xc3b2e8, gold: 0xe2ad45, brass: 0xb98a3e, steel: 0x9aa4ad, iron: 0x474a55, bone: 0xe9dfc4,
  red: 0xb3392f, wine: 0x6e2434, moss: 0x5f7a3a, oak: 0x8a5a35, pitch: 0x3c281d, flesh: 0xe2a786, brown: 0x6b4229, hide: 0x7d4c2e, hideD: 0x4e2f1f };
const L = { warm: 0xffb45a, gold: 0xffd27a, teal: 0x5ff2e4, violet: 0xb07bff, red: 0xff5a3c, green: 0x9dff7c, blue: 0x7ab8ff };
export const M = 24, F0 = 0, F1 = 34, F2 = 66, F3 = 98, SINK = 120;

// ---- shapes used over and over
const memo = new Map(), once = (k, make) => { if (!memo.has(k)) memo.set(k, make()); return memo.get(k); };
const ball = () => once('ball', () => new T.SphereGeometry(1, 14, 9)), bead = () => once('bead', () => new T.SphereGeometry(1, 8, 5)), cyl = n => once('cyl' + n, () => new T.CylinderGeometry(1, 1, 1, n)), cone = n => once('cone' + n, () => new T.ConeGeometry(1, 1, n)), octa = () => once('octa', () => new T.OctahedronGeometry(1));
const ring = (thin, n = 18, arc = TAU) => once('ring' + thin + n + arc, () => new T.TorusGeometry(1, thin, 5, n, arc));
const lathe = (key, prof, n = 12) => once(key, () => new T.LatheGeometry(prof.map(([r, y]) => new T.Vector2(r, y)), n));
const halfDisc = () => once('half', () => new T.CircleGeometry(1, 12, 0, pi));
function tube(points, r0, r1 = r0, seg = 8, sides = 6) {
  const line = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p))); line.arcLengthDivisions = seg * 2; const geo = new T.TubeGeometry(line, seg, 1, sides, false), a = geo.attributes.position, c = new T.Vector3();
  for (let i = 0; i <= seg; i++) { line.getPointAt(i / seg, c); const r = typeof r0 === 'function' ? r0(i / seg) : r0 + (r1 - r0) * i / seg; for (let j = 0; j <= sides; j++) { const k = i * (sides + 1) + j; a.setXYZ(k, c.x + (a.getX(k) - c.x) * r, c.y + (a.getY(k) - c.y) * r, c.z + (a.getZ(k) - c.z) * r); } }
  return geo;
}
// a wall panel W wide and H high with an arched way through it w wide and h high, d thick, standing on y = 0
const gateway = (W, H, w, h, d) => once(['gate', W, H, w, h, d].join(), () => { const s = new T.Shape(), r = w / 2; s.moveTo(-W / 2, 0); s.lineTo(-r, 0); s.lineTo(-r, h - r); s.absarc(0, h - r, r, pi, 0, true); s.lineTo(r, 0); s.lineTo(W / 2, 0); s.lineTo(W / 2, H); s.lineTo(-W / 2, H); s.closePath();
  return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 9 }).translate(0, 0, -d / 2); });

// ---- the air of the pit, in small boxes: how full of stone each is, and from that the light in it
export class Air {
  constructor(lo, hi, step) { this.lo = lo; this.d = step; this.n = lo.map((v, i) => Math.ceil((hi[i] - v) / step[i])); this.size = this.n.map((n, i) => n * step[i]); this.full = new Float32Array(this.n[0] * this.n[1] * this.n[2]); this.lamps = []; }
  fill(x0, y0, z0, x1, y1, z1, k = 1) {
    const { lo, d, n, full } = this, a = (x0 - lo[0]) / d[0], b = (x1 - lo[0]) / d[0], e = (y0 - lo[1]) / d[1], f = (y1 - lo[1]) / d[1], g = (z0 - lo[2]) / d[2], h = (z1 - lo[2]) / d[2];
    const i0 = Math.max(0, floor(a)), i1 = Math.min(n[0], Math.ceil(b)), j0 = Math.max(0, floor(e)), j1 = Math.min(n[1], Math.ceil(f)), l0 = Math.max(0, floor(g)), l1 = Math.min(n[2], Math.ceil(h));
    for (let j = j0; j < j1; j++) { const q = (Math.min(f, j + 1) - Math.max(e, j)) * k; for (let l = l0; l < l1; l++) { const w = q * (Math.min(h, l + 1) - Math.max(g, l)); let o = (j * n[2] + l) * n[0] + i0; for (let i = i0; i < i1; i++, o++) full[o] += w * (Math.min(b, i + 1) - Math.max(a, i)); } }
  }
  // day: the light of the sky, slanting (red) and soft from all of the opening (green). glow: the lamps' colours, and in alpha how closed in the spot is. Boxes lie in the order x, z, y
  *light(sun) {
    const { n, d, lo, full } = this, [X, Y, Z] = n, A = X * Z, day = new Uint8Array(X * Y * Z * 2).fill(255), glow = new Uint8Array(X * Y * Z * 4); for (let i = 0; i < full.length; i++) if (full[i] > 1) full[i] = 1; yield;
    let K = new Float32Array(A).fill(1), S = new Float32Array(A).fill(1), K2 = new Float32Array(A), S2 = new Float32Array(A); const sx = sun[0] / sun[1] * d[1] / d[0], sz = sun[2] / sun[1] * d[1] / d[2], fx = sx - floor(sx), fz = sz - floor(sz), ox = floor(sx), oz = floor(sz);
    for (let y = Y - 1; y >= 0; y--) { const top = (y + 1) * A;
      if (y < Y - 1) { for (let i = 0; i < A; i++) { const q = 1 - full[top + i]; K2[i] = K[i] * q; S2[i] = S[i] * q; } [K, K2] = [K2, K]; [S, S2] = [S2, S];
        const at = (a, x, z) => x < 0 || z < 0 || x >= X || z >= Z ? 1 : a[z * X + x];
        for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) { const i = z * X + x;
          if (x > 1 && z > 1 && x < X - 2 && z < Z - 2) { const o = i + ox + oz * X; K2[i] = (K[o] * (1 - fx) + K[o + 1] * fx) * (1 - fz) + (K[o + X] * (1 - fx) + K[o + X + 1] * fx) * fz; S2[i] = S[i] * .2 + (S[i - 1] + S[i + 1] + S[i - X] + S[i + X]) * .12 + (S[i - 1 - X] + S[i + 1 - X] + S[i - 1 + X] + S[i + 1 + X]) * .08; }
          else { K2[i] = at(K, x + ox, z + oz); S2[i] = (at(S, x - 1, z) + at(S, x + 1, z) + at(S, x, z - 1) + at(S, x, z + 1)) / 4; } }
        [K, K2] = [K2, K]; [S, S2] = [S2, S]; }
      for (let i = 0, o = y * A * 2; i < A; i++, o += 2) { day[o] = K[i] * 255; day[o + 1] = S[i] * 255; } if (y % 5 === 0) yield; }
    // the lamps: each lights the boxes it can reach, less where stone is in the way
    const sum = new Float32Array(A * Y * 3); let done = 0;
    for (const [x, y, z, r, g, b, reach] of this.lamps) { const p = [(x - lo[0]) / d[0], (y - lo[1]) / d[1], (z - lo[2]) / d[2]], a = p.map((v, i) => Math.max(0, floor(v - reach / d[i]))), e = p.map((v, i) => Math.min(n[i] - 1, Math.ceil(v + reach / d[i])));
      for (let j = a[1]; j <= e[1]; j++) for (let l = a[2]; l <= e[2]; l++) for (let i = a[0]; i <= e[0]; i++) { const dx = i + .5 - p[0], dy = j + .5 - p[1], dz = l + .5 - p[2], far = sqrt((dx * d[0]) ** 2 + (dy * d[1]) ** 2 + (dz * d[2]) ** 2) / reach; if (far >= 1) continue; let q = (1 - far) ** 2 / (1 + far * 2);
        for (const t of [.35, .6, .82]) { q *= 1 - .8 * full[(floor(p[1] + dy * t) * Z + floor(p[2] + dz * t)) * X + floor(p[0] + dx * t)]; } const o = ((j * Z + l) * X + i) * 3; sum[o] += r * q; sum[o + 1] += g * q; sum[o + 2] += b * q; }
      if (++done % 14 === 0) yield; }
    yield; for (let y = 0; y < Y; y++) { for (let i = y * A, o = i * 4, q = i * 3; i < (y + 1) * A; i++, o += 4, q += 3) { glow[o] = Math.min(255, sqrt(sum[q]) * 160); glow[o + 1] = Math.min(255, sqrt(sum[q + 1]) * 160); glow[o + 2] = Math.min(255, sqrt(sum[q + 2]) * 160); glow[o + 3] = full[i] * 255; } if (y % 12 === 11) yield; }
    this.day = day; this.glow = glow; this.full = null;
  }
}

// ---- everything solid is written into one long list of points: place, facing, paint, and for flat faces where on the face it is, so that edges can catch the light
const eu = new T.Euler(), mr = new T.Matrix4();
export class Stone {
  constructor(air) { this.air = air; this.n = this.m = 0; this.part = 0; this.fast = 0; this.P = new Float32Array(3 << 17); this.N = new Int8Array(4 << 17); this.K = new Uint8Array(4 << 17); this.F = new Int16Array(4 << 17); this.A = air ? null : new Uint16Array(1 << 17); this.I = new Uint32Array(3 << 18); }
  room(n, m) { const grow = a => { const b = new a.constructor(a.length * 2); b.set(a); return b; }; while (3 * (this.n + n) > this.P.length) for (const k of ['P', 'N', 'K', 'F', 'A']) if (this[k]) this[k] = grow(this[k]); while (this.m + m > this.I.length) this.I = grow(this.I); }
  // a flat four-sided face: its middle, its two half sides (whose cross product points out of it)
  quad(x, y, z, ax, ay, az, bx, by, bz, c, fin, shine) {
    this.room(4, 6); const o = this.n, { P, N, K, F, I, m } = this; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = 127 / (sqrt(nx * nx + ny * ny + nz * nz) || 1); nx = round(nx * l); ny = round(ny * l); nz = round(nz * l);
    const u = Math.min(2047, sqrt(ax * ax + ay * ay + az * az)) * 16, v = Math.min(2047, sqrt(bx * bx + by * by + bz * bz)) * 16;
    for (let i = 0; i < 4; i++) { const s = i === 1 || i === 2 ? 1 : -1, t = i > 1 ? 1 : -1, q = 3 * (o + i), w = 4 * (o + i); P[q] = x + s * ax + t * bx; P[q + 1] = y + s * ay + t * by; P[q + 2] = z + s * az + t * bz; N[w] = nx; N[w + 1] = ny; N[w + 2] = nz; N[w + 3] = fin * 12; K[w] = c >> 16; K[w + 1] = c >> 8; K[w + 2] = c; K[w + 3] = shine; F[w] = s * u; F[w + 1] = t * v; F[w + 2] = u; F[w + 3] = v; if (this.A) this.A[o + i] = this.part; }
    I[m] = o; I[m + 1] = o + 1; I[m + 2] = o + 2; I[m + 3] = o; I[m + 4] = o + 2; I[m + 5] = o + 3; this.n += 4; this.m += 6;
  }
  shape(geo, e, sx, sy, sz, c, fin, shine) {   // e: the nine numbers of the turn, then the place
    const a = geo.attributes.position.array, b = geo.attributes.normal.array, ix = geo.index?.array, k = a.length / 3, many = ix ? ix.length : k; this.room(k, many); const { P, N, K, F, I } = this; let q = 3 * this.n, w = 4 * this.n;
    for (let i = 0; i < a.length; i += 3, q += 3, w += 4) { const x = a[i] * sx, y = a[i + 1] * sy, z = a[i + 2] * sz, u = b[i] / sx, v = b[i + 1] / sy, t = b[i + 2] / sz, nx = e[0] * u + e[3] * v + e[6] * t, ny = e[1] * u + e[4] * v + e[7] * t, nz = e[2] * u + e[5] * v + e[8] * t, l = 127 / (sqrt(nx * nx + ny * ny + nz * nz) || 1);
      P[q] = e[0] * x + e[3] * y + e[6] * z + e[9]; P[q + 1] = e[1] * x + e[4] * y + e[7] * z + e[10]; P[q + 2] = e[2] * x + e[5] * y + e[8] * z + e[11]; N[w] = nx * l; N[w + 1] = ny * l; N[w + 2] = nz * l; N[w + 3] = fin * 12; K[w] = c >> 16; K[w + 1] = c >> 8; K[w + 2] = c; K[w + 3] = shine; F[w] = F[w + 1] = F[w + 2] = F[w + 3] = 0; }
    if (this.A) this.A.fill(this.part, this.n, this.n + k); if (ix) for (let i = 0; i < many; i++) I[this.m + i] = this.n + ix[i]; else for (let i = 0; i < many; i++) I[this.m + i] = this.n + i; this.n += k; this.m += many;
  }
  mount(name, material) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(this.P.slice(0, 3 * this.n), 3)); g.setAttribute('aN', new T.BufferAttribute(this.N.slice(0, 4 * this.n), 4, true)); g.setAttribute('aC', new T.BufferAttribute(this.K.slice(0, 4 * this.n), 4, true)); g.setAttribute('aF', new T.BufferAttribute(this.F.slice(0, 4 * this.n), 4));
    if (this.A) g.setAttribute('aPart', new T.BufferAttribute(this.A.slice(0, this.n), 1)); g.setIndex(new T.BufferAttribute(this.I.slice(0, this.m), 1)); this.P = this.N = this.K = this.F = this.A = this.I = null;
    const m = new T.Mesh(g, material); m.name = name; m.userData.keepSep = m.userData.noShadow = true; m.raycast = () => {}; return m;
  }
}
// a frame: where it is and its own right (r), up (n) and forward (f). Up may be any way at all, which is what this place is about
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], neat = v => v.map(x => abs(x - round(x)) < 1e-6 ? round(x) : x);
export class Frame {
  constructor(s, o, n = [0, 1, 0], f = [0, 0, 1]) { this.s = s; this.o = o; this.n = neat(n); this.f = neat(f); this.r = neat(cross(this.n, this.f)); this.square = [...this.n, ...this.f].every(Number.isInteger); }
  p(u, v, w) { const { o, r, n, f } = this; return [o[0] + r[0] * u + n[0] * v + f[0] * w, o[1] + r[1] * u + n[1] * v + f[1] * w, o[2] + r[2] * u + n[2] * v + f[2] * w]; }
  to(u, v, w, turn = 0) { const q = new Frame(this.s, this.p(u, v, w), this.n, this.f); return turn ? q.yaw(turn) : q; }
  yaw(a) { const c = cos(a), s = sin(a), { r, f } = this; return new Frame(this.s, this.o, this.n, [0, 1, 2].map(i => f[i] * c + r[i] * s)); }
  roll(a) { const c = cos(a), s = sin(a), { r, n } = this; return new Frame(this.s, this.o, [0, 1, 2].map(i => n[i] * c + r[i] * s), this.f); }        // leaning over to its own right
  pitch(a) { const c = cos(a), s = sin(a), { n, f } = this; return new Frame(this.s, this.o, [0, 1, 2].map(i => n[i] * c + f[i] * s), [0, 1, 2].map(i => f[i] * c - n[i] * s)); }   // bowing forward
  // a box: its middle and its full sides. fin: 0 smooth, 1 masonry, 2 paving, 3 cloth and hide; not: faces that need not be drawn, of 'rRnNfF' (small letter: the near side)
  box(c, u, v, w, a, b, d, fin = 1, shine = 0, not = '') {
    const [x, y, z] = this.p(u, v, w), { r, n, f, s } = this; a /= 2; b /= 2; d /= 2; const A = r.map(k => k * a), B = n.map(k => k * b), D = f.map(k => k * d);
    if (fin === 1 || fin === 2) { const j = ((x * 12.9 + y * 7.7 + z * 4.1) * 1.7 % 1 + 1) % 1; c = dim(c, .95 + .07 * j); }
    const q = (e, p, t, k) => s.quad(x + e[0] * k, y + e[1] * k, z + e[2] * k, p[0], p[1], p[2], t[0], t[1], t[2], c, fin, shine);
    if (!not.includes('R')) q(A, B, D, 1); if (!not.includes('r')) q(A, D, B, -1); if (!not.includes('N')) q(B, D, A, 1); if (!not.includes('n')) q(B, A, D, -1); if (!not.includes('F')) q(D, A, B, 1); if (!not.includes('f')) q(D, B, A, -1);
    if (s.air && this.square) { const e = [0, 1, 2].map(i => abs(A[i]) + abs(B[i]) + abs(D[i])); s.air.fill(x - e[0], y - e[1], z - e[2], x + e[0], y + e[1], z + e[2]); }
    return this;
  }
  face(c, u, v, w, a, b, fin = 1, shine = 0) { const [x, y, z] = this.p(u, v, w), { r, n } = this; this.s.quad(x, y, z, r[0] * a / 2, r[1] * a / 2, r[2] * a / 2, n[0] * b / 2, n[1] * b / 2, n[2] * b / 2, c, fin, shine); return this; }   // looking along f
  put(geo, c, u, v, w, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0, fin = 0, shine = 0) {
    const { r, n, f } = this, m = mr.makeRotationFromEuler(eu.set(rx, ry, rz, 'YXZ')).elements, e = new Array(12); for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) e[k * 3 + i] = r[i] * m[k * 4] + n[i] * m[k * 4 + 1] + f[i] * m[k * 4 + 2]; const p = this.p(u, v, w); e[9] = p[0]; e[10] = p[1]; e[11] = p[2]; this.s.shape(geo, e, sx, sy, sz, c, fin, shine); return this;
  }
  rod(c, a, b, r, n = 6, r2 = r, fin = 0, shine = 0) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...d); if (l < 1e-4) return this; const y = d.map(v => v / l), ref = abs(y[1]) > .9 ? [1, 0, 0] : [0, 1, 0], z = cross(ref, y), zl = hypot(...z), k = z.map(v => v / zl), x = cross(y, k), W = v => [0, 1, 2].map(i => this.r[i] * v[0] + this.n[i] * v[1] + this.f[i] * v[2]);
    const p = this.p((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); this.s.shape(r2 === r ? cyl(n) : once('taper' + n + (r2 / r).toFixed(2), () => new T.CylinderGeometry(r2 / r, 1, 1, n)), [...W(x), ...W(y), ...W(k), ...p], r, l, r, c, fin, shine); return this;
  }
  gem(c, u, v, w, r, h = r, d = r, shine = 0) { return this.put(octa(), c, u, v, w, r, h, d, 0, 0, 0, 0, shine); }
}

// ---- the plan. A grid of passages M wide round a hall of eleven by eleven; every cell has the height of its storey
export const HALL = 5, levelAt = (i, j) => abs(i) <= HALL && abs(j) <= HALL ? F0 : j <= -7 ? F3 : j === -6 ? (i >= 9 && i <= 11 ? F0 : F3) : j <= 4 ? (i <= -9 ? F2 : i <= 8 ? F1 : i <= 11 ? F0 : F3) : j === 5 ? (abs(i) <= 8 ? F1 : F2) : j <= 8 ? (abs(i) <= 8 ? F1 : F2) : F2;
const box = (i0, i1, j0, j1) => (i, j) => i >= i0 && i <= i1 && j >= j0 && j <= j1;
// the rooms with a purpose of their own; everything else that is level and dry is maze
export const ROOMS = { boulder: box(-5, 5, -6, -6), bull: box(-6, 7, -8, -8), faces: box(-7, 5, -10, -10), liftN: box(-10, -8, -8, -6), tiles: box(-8, -6, -4, 0), stairW: box(-8, -6, 1, 1), spikes: box(-8, -6, 2, 4), swingW: box(-8, -6, 6, 8), swingE: box(6, 8, 6, 8), liftE: box(6, 8, -4, -2), trap: box(6, 8, 0, 3), stairE: box(6, 8, 5, 5), liftS: box(-1, 1, 9, 11), stairN: box(-9, -9, -5, -3), stairF: box(12, 12, 5, 6), stairA: box(-5, -3, 8, 8), stairB: box(3, 5, 8, 8), stairC: (i, j) => j === -5 && abs(i) >= 6 && abs(i) <= 8 };
const roomAt = (i, j) => { for (const k in ROOMS) if (ROOMS[k](i, j)) return k; return ''; };
const LIFTS = [{ name: 'liftN', x: -216, z: -168, y: F3, turns: [[3, 1], [18, 1], [33, 1], [47, 1]] }, { name: 'liftE', x: 168, z: -72, y: F1, turns: [[9, 1], [39, -1]] }, { name: 'liftS', x: 0, z: 240, y: F2, turns: [[24, 1], [51, -1]] }];
const SWINGS = [{ x: -168, z: 168, a: pi, b: pi * 1.5, on: 6, off: 30 }, { x: 168, z: 168, a: 0, b: -pi / 2, on: 14, off: 45 }];   // a, b: which way the stair points, 0 is east, minus a quarter is south

// ---- pieces of building, each given a frame that stands on its floor and looks out along f
const STONE = [C.pale, 0xefdcb8, C.sand, 0xead6b4], pick = (a, r) => a[floor(r() * a.length)];
function rail(q, len, { h = 5, c = C.pale, step = 3.4 } = {}) { q.box(c, 0, h, 0, len, 1.1, 1.8, 0); q.box(c, 0, .5, 0, len, 1, 1.6, 0, 0, 'n'); const n = Math.max(1, round(len / step)); for (let i = 0; i < n; i++) q.box(c, (i + .5) * len / n - len / 2, h / 2, 0, .95, h - 1.4, .95, 0, 0, 'nN'); }
function post(q, h, c = C.pale, w = 6.2) { q.box(c, 0, h / 2, 0, w, h, w, 1, 0, 'n'); q.box(dim(c, 1.25), 0, h + .7, 0, w + 1.6, 1.4, w + 1.6, 0); q.box(dim(c, .82), 0, 1, 0, w + 1, 2, w + 1, 0, 0, 'n'); }
function wall(q, len, h, c, o = {}) { const t = 4.4; q.box(c, 0, h / 2, 0, len, h, t, 1, 0, 'nN'); q.box(dim(c, 1.3), 0, h + .5, 0, len, 1.5, t + 1.5, 0); q.box(dim(c, .8), 0, .9, 0, len, 1.8, t + .9, 0, 0, 'n');
  if (o.inlay) for (const s of two) { const g = s > 0 ? q : q.yaw(pi); g.face(o.inlay, 0, h * .56, t / 2 + .12, len * .5, h * .34, 0, 34); g.face(dim(o.inlay, .5), 0, h * .56, t / 2 + .07, len * .5 + 1.4, h * .34 + 1.4, 0); } }
function arch(q, len, h, c, w = 11, high = 13.5) { q.put(gateway(len, h, w, high, 4.4), c, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1); q.box(dim(c, 1.3), 0, h + .5, 0, len, 1.5, 5.9, 0); const r = w / 2; for (const s of two) q.box(dim(c, .85), s * (r + .8), (high - r) / 2, 0, 1.6, high - r, 5.4, 0, 0, 'n'); q.put(ring(.16, 12, pi), dim(c, 1.25), 0, high - r, 0, r + .7, r + .7, 6); }
// one bay of a high wall: an arched recess with the dark, or a light, in it
function bay(q, W, H, c, r, o = {}) {
  const w = W * (o.wide || .52), h = H * (o.high || .74), deep = 8, lit = o.lit; q.put(gateway(W, H - .2, w, h, deep), c, 0, 0, -deep / 2, 1, 1, 1, 0, 0, 0, 1); q.face(lit ? 0x7d5636 : 0x4a3a46, 0, h / 2, -deep + .05, w, h, 1, 0); q.box(dim(c, .7), 0, .4, -deep / 2, w, .8, deep, 2, 0, 'nrRf');
  q.box(dim(c, 1.28), 0, H - 1, 1, W, 2, 2.6, 0, 0, 'f'); q.box(dim(c, .9), 0, H - 2.7, .6, W, 1.5, 1.4, 0, 0, 'fN'); for (const s of two) q.box(dim(c, 1.1), s * (W / 2 - 1.1), H / 2 - 1, .5, 2.2, H - 2, 1.4, 1, 0, 'nNf');
  q.put(ring(.13, 12, pi), dim(c, 1.25), 0, h - w / 2, .1, w / 2 + .8, w / 2 + .8, 3);
  if (q.s.air && q.square) { const a = q.p(-w / 2, 0, -deep), b = q.p(w / 2, h, 0), k = [0, 1, 2].map(i => Math.min(a[i], b[i])), l = [0, 1, 2].map(i => Math.max(a[i], b[i])); q.s.air.fill(...k, ...l, -1); }
  if (lit) { q.gem(0xffd9a0, 0, h * .62, -deep + 2.4, 1.1, 1.7, 1.1, 255); q.s.air.lamp(q.p(0, h * .6, -deep + 3), lit, .9, 30); }
  else if (o.steps) for (let i = 0; i < 5; i++) q.box(c, 0, (i + .5) * 1.6, -deep + (4 - i) * 1.5 - .4, w, 1.6, 1.5, 0, 0, 'nfrR');
}
Air.prototype.lamp = function (p, col, k, reach) { const c = new T.Color(col); this.lamps.push([p[0], p[1], p[2], c.r * k, c.g * k, c.b * k, reach]); };
// a flight standing on its floor, going up along f
function flight(q, w, rise, run, n, c, rails = [1, 1]) { const a = rise / n, b = run / n; for (let i = 0; i < n; i++) { q.box(c, 0, (i + 1) * a / 2, (i + .5) * b, w, (i + 1) * a, b, 1, 0, 'nF'); q.box(dim(c, 1.25), 0, (i + 1) * a + .1, (i + .5) * b - .3, w + .4, .5, b + .4, 0, 0, 'nF'); }
  two.forEach((s, k) => { if (rails[k]) slope(q.to(s * (w / 2 - .6), a, 0), rise - a, run - b / 2, c); }); }
function slope(q, rise, run, c, h = 5) { const l = hypot(rise, run), g = q.pitch(-atan2(rise, run)); g.box(dim(c, 1.15), 0, h * .9, l / 2, 1.5, 1.1, l + 1, 0); const n = round(run / 4.4); for (let i = 0; i <= n; i++) q.box(c, 0, h / 2 + rise * i / n - .6, run * i / n, .95, h, .95, 0, 0, 'nN'); }
function lantern(q, h, col, k = 1, reach = 44) { q.box(C.umber, 0, h / 2, 0, .8, h, .8, 0, 0, 'n'); q.box(C.brass, 0, h + .2, 0, 2.4, .5, 2.4, 0); q.gem(mixCol(col, 0xffffff, .45), 0, h + 2.2, 0, 1.25, 1.9, 1.25, 255); q.put(cone(4), C.brass, 0, h + 4.5, 0, 1.7, 1.2, 1.7, 0, pi / 4); const p = q.p(0, h + 2.2, 0); if (q.s.air) { q.s.air.lamp(p, col, k, reach); q.s.halo.push([...p, 5.5, col, .55]); } }
function bush(q, h, c = C.moss, pot = C.clay) { q.put(lathe('pot', [[0, 0], [.7, 0], [1, 1], [.86, 1]], 8), pot, 0, 0, 0, 1.9, 2.2, 1.9); q.box(C.umber, 0, h * .4, 0, .6, h * .6, .6, 0); q.put(bead(), c, 0, h * .8, 0, h * .3, h * .3, h * .3, 0, 0, 0, 3); q.put(bead(), dim(c, 1.15), 0, h * 1.12, 0, h * .2, h * .2, h * .2, 0, 0, 0, 3); }
// what is found where a passage ends
function keepsake(q, r) { const k = floor(r() * 7);
  if (k === 0) { q.box(C.oak, 0, 1.6, 0, 6, 3.2, 4, 0); q.put(cyl(10), C.oak, 0, 3.4, -.6, 2, 6, 2, 0, 0, pi / 2); for (const e of two) q.box(C.brass, e * 2, 2, .1, .6, 4.6, 4.4, 0); for (let i = 0; i < 9; i++) q.put(bead(), C.gold, (r() - .5) * 4.6, 3.6 + r() * .6, 1.4 + r(), .7, .4, .7, 0, 0, 0, 0, 60); q.s.air.lamp(q.p(0, 6, 4), L.gold, .8, 26); }
  else if (k === 1) { for (let i = 0; i < 6; i++) q.rod(i & 1 ? 0x8b6bdc : 0x46c4be, [(r() - .5) * 5, 0, (r() - .5) * 5], [(r() - .5) * 11, 5 + r() * 9, (r() - .5) * 9], 1.4, 5, .15, 0, 90); const c = r() < .5 ? L.teal : L.violet; q.s.air.lamp(q.p(0, 6, 0), c, 1.2, 44); q.s.halo.push([...q.p(0, 6, 0), 12, c, .4]); }
  else if (k === 2) { q.put(lathe('fire', [[.6, 0], [.4, .3], [.35, 2], [1, 2.6], [1, 3]], 9), C.iron, 0, 0, 0, 2.6, 2.6, 2.6); for (let i = 0; i < 4; i++) q.put(cone(5), i & 1 ? 0xffd070 : 0xff8a36, (r() - .5) * 2, 9 + r(), (r() - .5) * 2, 1.1, 3.4 + r() * 1.6, 1.1, 0, 0, 0, 0, 255); q.s.air.lamp(q.p(0, 11, 0), L.warm, 1.7, 62); q.s.halo.push([...q.p(0, 9.4, 0), 13, L.warm, .7]); }
  else if (k === 3) { const h = 7 + r() * 8; q.put(cyl(10), C.pale, -3, h / 2, -2, 2.2, h, 2.2); q.box(C.pale, -3, .9, -2, 6, 1.8, 6, 1); q.put(cyl(10), C.sand, 4, 2, 3, 2.1, 9, 2.1, 0, .7, pi / 2); }
  else if (k === 4) { q.put(cyl(14), C.pale, 0, 1.4, 0, 6.4, 2.8, 6.4, 0, 0, 0, 1); q.put(cyl(14), 0x2f9fa6, 0, 2.9, 0, 5.4, .3, 5.4, 0, 0, 0, 0, 90); q.put(cyl(8), C.sand, 0, 4, 0, .9, 6, .9); q.put(cyl(10), C.pale, 0, 7, 0, 2.6, .8, 2.6); q.s.air.lamp(q.p(0, 6, 0), L.teal, 1, 36); }
  else if (k === 5) { for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) q.box([0x59cfc6, 0xa88be8, 0xf0d9a0][(i + j) % 3], (j - (2 - i) / 2) * 4.2, 2 + i * 4, 0, 3.8, 3.8, 3.8, 0, 50); q.s.air.lamp(q.p(0, 7, 6), L.violet, .8, 30); }
  else { q.s.seats.push([q.p(-1, 0, -3), q.p(-1, 0, 1)]); q.rod(C.steel, [3, .4, -3], [4, .4, 4], .3, 4); }
}
// a maze over any set of cells: which neighbours are joined. Every cell can be reached, and now and then a wall is left out so that there is more than one way
function knots(cells, r, loops = .16) { const key = (i, j) => i + ',' + j, all = new Set(cells.map(c => key(...c))), open = new Set(), seen = new Set(), way = [[1, 0], [-1, 0], [0, 1], [0, -1]], join = (a, b) => { open.add(a + '|' + b); open.add(b + '|' + a); };
  for (const c of cells) { if (seen.has(key(...c))) continue; const stack = [c]; seen.add(key(...c)); while (stack.length) { const [i, j] = stack[stack.length - 1], next = way.map(([a, b]) => [i + a, j + b]).filter(n => all.has(key(...n)) && !seen.has(key(...n))); if (!next.length) { stack.pop(); continue; } const n = next[floor(r() * next.length)]; join(key(i, j), key(...n)); seen.add(key(...n)); stack.push(n); } }
  for (const [i, j] of cells) for (const [a, b] of [[1, 0], [0, 1]]) if (all.has(key(i + a, j + b)) && r() < loops) join(key(i, j), key(i + a, j + b)); return { all, open: (a, b, c, d) => open.has(key(a, b) + '|' + key(c, d)), join: (a, b, c, d) => join(key(a, b), key(c, d)) }; }

// the way from one cell of a maze to another
function trail(net, from, to) { const key = c => c.join(), was = new Map([[key(from), null]]), line = [from]; for (const c of line) { if (key(c) === key(to)) break; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = [c[0] + a, c[1] + b]; if (net.all.has(key(n)) && !was.has(key(n)) && net.open(...c, ...n)) { was.set(key(n), c); line.push(n); } } }
  const out = []; for (let c = was.has(key(to)) ? to : line[line.length - 1]; c; c = was.get(key(c))) out.unshift(c); return out; }

// ---- the great hall's stairs. Six flights along the faces of a cube join four gatehouses at its corners, and inside them six more join the other four; every flight has steps on both sides,
// and whoever walks on it takes the treads or the risers for the floor, so that four different ways are "down" on the same stair
const HUB = [0, 109, 0], NEST = [{ s: 62, h: 13, w: 16, n: 22, sign: 1 }, { s: 40, h: 9, w: 11, n: 14, sign: -1 }];
export function flights() { const out = [];
  for (const N of NEST) { const V = [[-1, -1, 1], [1, 1, 1], [1, -1, -1], [-1, 1, -1]].map(v => [v[0] * N.sign, v[1], v[2]]);
    for (const [a, b] of [[0, 1], [2, 3], [0, 3], [2, 1], [3, 1], [0, 2]]) { const A = V[a], B = V[b], axes = [0, 1, 2].filter(i => A[i] !== B[i]), vi = axes.includes(1) ? 1 : 2, ui = axes.find(i => i !== vi), wi = 3 - ui - vi, unit = (i, k) => [0, 1, 2].map(n => n === i ? k : 0), u = unit(ui, B[ui]), v = unit(vi, B[vi]), D = 2 * (N.s - N.h);
      const o = [0, 1, 2].map(i => HUB[i] + A[i] * N.s + (u[i] + v[i]) * N.h); out.push({ o, u, v, w: unit(wi, 1), D, st: D / N.n, n: N.n, wide: N.w, hub: N.h }); } }
  for (const e of two) out.push({ o: [e * 200, F1, -120], u: [-e, 0, 0], v: [0, 1, 0], w: [0, 0, 1], D: 64, st: 4, n: 16, wide: 14, hub: 3 });
  return out; }
export const gatehouses = () => NEST.flatMap(N => [[-1, -1, 1], [1, 1, 1], [1, -1, -1], [-1, 1, -1]].map(v => ({ at: [HUB[0] + v[0] * N.sign * N.s, HUB[1] + v[1] * N.s, HUB[2] + v[2] * N.s], h: N.h, big: N.sign > 0 })));
const LAP = 1.2;
function doubleStair(s, F, c) {
  const { o, u, v, w, D, st, n, wide } = F, at = (a, b, k) => [0, 1, 2].map(i => o[i] + u[i] * a + v[i] * b + w[i] * k), q = new Frame(s, o, v, u), side = q.r[0] * w[0] + q.r[1] * w[1] + q.r[2] * w[2];
  for (let k = 0; k < n; k++) { q.box(k % 2 ? c : dim(c, .97), 0, k * st + st / 2, (k + .5) * st, wide, st + 2 * LAP, st + .02, 1); q.box(dim(c, 1.3), 0, k * st + st + LAP + .12, k * st - .1, wide + .5, .5, 1, 0); q.box(dim(c, 1.3), 0, k * st - LAP - .12, (k + 1) * st + .1, wide + .5, .5, 1, 0); }
  // the handrails stand square to the slope, so that they serve whichever way is down
  const g = q.pitch(-pi / 4), L = D * Math.SQRT2; for (const top of two) for (const e of two) { const x = e * (wide / 2 - .5), h = top * 6.6; g.box(dim(c, 1.12), x, h, L / 2, 1.2, 1.1, L - 3, 0); for (let i = 1; i < n; i += 1.5) g.box(c, x, h * .62, i * L / n, .85, abs(h) * .76, .85, 0, 0, 'nN'); }
}
// a gatehouse: a cube with an arched way in every one of its six sides, for whoever thinks that side is upright
function gatehouse(s, G, r) {
  const { at, h, big } = G, c = big ? C.pale : 0xd9e6dc; s.air.fill(at[0] - h, at[1] - h, at[2] - h, at[0] + h, at[1] + h, at[2] + h);
  const f = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]; for (const d of f) { const up = d[1] ? [0, 0, d[1]] : [0, 1, 0], q = new Frame(s, [0, 1, 2].map(i => at[i] + d[i] * h - up[i] * h), up, d), w = h * .95, high = h * 1.45;
    q.put(gateway(2 * h, 2 * h, w, high, 2.4), c, 0, 0, -1.2, 1, 1, 1, 0, 0, 0, 1); q.face(big ? 0x5b3d63 : 0x2c5a62, 0, high / 2, -2.3, w, high, 0, 26); q.put(ring(.14, 12, pi), dim(c, 1.28), 0, high - w / 2, .2, w / 2 + .6, w / 2 + .6, 2.4);
    for (const e of two) { q.box(dim(c, 1.25), e * (h - .5), h, .3, 1.6, 2 * h + .6, 1.4, 0, 0, 'f'); q.box(dim(c, 1.25), 0, h + e * (h - .5), .3, 2 * h + .6, 1.6, 1.4, 0, 0, 'f'); }
    s.air.lamp(q.p(0, high * .5, 4), big ? L.violet : L.teal, .5, 24); }
}
// where someone on a flight is, at k from 0 to 1 of the way; way: which of the four "downs" they keep to
export function onFlight(F, way, k, side = 0) {
  const { o, u, v, w, D, st, n, hub } = F, run = D + hub * 1.7, a = -hub * .9 + run * k; let b, step = a / st;
  if (a < 0) b = LAP * 0 + Math.min(0, -8 * clamp((-a - hub * .4) / (hub * .5))); else if (a > D) b = D + LAP; else { const i = floor(step), f = step - i; b = i * st + LAP + st * ease(f * 1.6) + 0; if (i >= n - 1) b = Math.min(b, D + LAP); }
  let P = [a, b], up = [0, 1], go = [1, 0]; if (way & 1) { P = [D - P[1], D - P[0]]; up = [-1, 0]; go = [0, -1]; } if (way & 2) { P = [P[1], P[0]]; up = [up[1], up[0]]; go = [go[1], go[0]]; }
  const V = q => [0, 1, 2].map(i => u[i] * q[0] + v[i] * q[1]); return { p: [0, 1, 2].map(i => o[i] + u[i] * P[0] + v[i] * P[1] + w[i] * side), up: V(up), go: V(go) };
}

// ---- the boulder's way: a sunk road that runs along the upper gallery, over its edge, straight down the wall, along the floor of the hall and up the wall again. Whoever rolls or runs on it is always the right way up
const LANE = { x: 101, s0: -13, s1: 127, r: 13 }, LIP = 5.5, FOOT = 12, OUT = 2.5, WALL = -132;
const laneBits = (() => { const a = 2 * (LANE.x - LANE.r), b = LANE.s1 - LANE.s0 - 2 * LANE.r, c = LANE.r * pi / 2; return { a, b, c, all: 2 * a + 2 * b + 4 * c }; })(); export const LANE_LONG = laneBits.all;
function sheet(s) { const down = F3 - 3, arc = LIP * pi / 2, high = down - (FOOT + OUT), bend = FOOT * pi / 2;
  if (s < 0) return { y: F3 + OUT, z: WALL - 3 + s, n: [1, 0], t: [0, 1] };   // n and t are given as (y, z)
  if (s < arc) { const a = s / LIP; return { y: down + LIP * cos(a), z: WALL - 3 + LIP * sin(a), n: [cos(a), sin(a)], t: [-sin(a), cos(a)] }; } s -= arc;
  if (s < high) return { y: down - s, z: WALL + OUT, n: [0, 1], t: [-1, 0] }; s -= high;
  if (s < bend) { const a = s / FOOT; return { y: FOOT + OUT - FOOT * sin(a), z: WALL + OUT + FOOT - FOOT * cos(a), n: [sin(a), cos(a)], t: [-cos(a), sin(a)] }; }
  return { y: OUT, z: WALL + OUT + FOOT + s - bend, n: [1, 0], t: [0, 1] }; }
export function onLane(q, side = 0) { const { a, b, c, all } = laneBits, { x: X, s0, s1, r } = LANE; q = (q % all + all) % all; let x, s, dx = 0, ds = 0; const turn = (cx, cs, from, k) => { const g = from + k / r; x = cx + r * sin(g); s = cs - r * cos(g); dx = cos(g); ds = sin(g); };
  if (q < a) { x = -X + r + q; s = s0; dx = 1; } else if ((q -= a) < c) turn(X - r, s0 + r, 0, q); else if ((q -= c) < b) { x = X; s = s0 + r + q; ds = 1; } else if ((q -= b) < c) turn(X - r, s1 - r, pi / 2, q); else if ((q -= c) < a) { x = X - r - q; s = s1; dx = -1; } else if ((q -= a) < c) turn(-X + r, s1 - r, pi, q); else if ((q -= c) < b) { x = -X; s = s1 - r - q; ds = -1; } else turn(-X + r, s0 + r, pi * 1.5, q - b);
  if (side) { x -= ds * side; s += dx * side; } const h = sheet(s); return { p: [x, h.y, h.z], up: [0, h.n[0], h.n[1]], go: [dx, ds * h.t[0], ds * h.t[1]] }; }

// ---- what stands still
const at = (s, x, y, z, turn = 0) => { const q = new Frame(s, [x, y, z]); return turn ? new Frame(s, [x, y, z], [0, 1, 0], [round(sin(turn * pi / 2)), 0, round(cos(turn * pi / 2))]) : q; };   // turn: 0 looks south, 1 east, 2 north, 3 west
const TINT = { [F0]: 0xf3e6cd, [F1]: 0xd9b17c, [F2]: 0xb3a0b8, [F3]: 0x9dbab0 };
function* storeys(s, r, inside, outline) {
  const { air } = s, lamps = [L.warm, L.gold, L.teal, L.violet], cells = [], has = (i, j) => inside(i * M, j * M, 13);
  for (let i = -13; i <= 15; i++) for (let j = -15; j <= 15; j++) { const x = i * M, z = j * M, y = levelAt(i, j), room = roomAt(i, j); if (![[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].some(([a, b]) => inside(x + a * 11, z + b * 11))) { continue; }
    const hole = room.startsWith('lift') ? 15 : room === 'tiles' ? 6 : 0; air.fill(x - M / 2, -4, z - M / 2, x + M / 2, y - hole, z + M / 2); if (y === F0 && abs(i) > HALL) continue;
    if (y === F0 || hole || room === 'trap') continue; const c = mixCol(TINT[y], (i + j) & 1 ? 0x8a6a4c : 0xffeccb, .22); at(s, x, y, z).box(c, 0, -.5, 0, M, 1, M, 2, 0, 'nrRfF'); if (!room && has(i, j)) cells.push([i, j]); }
  yield;
  // mazes, a storey at a time
  const net = knots(cells, r, .2); for (const [i, j, a, b] of [[2, 6, 2, 7], [2, 7, 2, 8], [-1, 6, 0, 6], [-2, 6, -2, 7]]) net.join(i, j, a, b); const corner = new Map(), mark = (i, j, y, k) => { const n = i + ',' + j, c = corner.get(n) || { i, j, y, n: 0, turns: 0 }; c.n++; c.turns |= k; corner.set(n, c); }; let n = 0;
  for (const [i, j] of cells) { const y = levelAt(i, j); if (++n % 30 === 0) yield;
    for (const [a, b] of [[1, 0], [0, 1]]) { if (!net.all.has((i + a) + ',' + (j + b)) || levelAt(i + a, j + b) !== y) continue; const q = at(s, (i + a / 2) * M, y, (j + b / 2) * M, a ? 1 : 0), open = net.open(i, j, i + a, j + b), c = pick(STONE, r), v = r(); if (open && v > .3) continue;
      if (open) arch(q, M, 17, c); else if (v < .14) rail(q, M, { c }); else wall(q, M, v > .84 ? 9 : 14.5, c, { inlay: v > .3 && v < .5 ? y === F2 || y === F3 ? 0x7d5fc4 : 0x2fa3a4 : 0 });
      if (a) { mark(i, j - 1, y, 1); mark(i, j, y, 1); } else { mark(i - 1, j, y, 2); mark(i, j, y, 2); } }
    const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => net.open(i, j, i + a, j + b)).length; if (ways === 1 && r() < .75) keepsake(at(s, i * M, y, j * M, floor(r() * 4)), r); else if (r() < .07) bush(at(s, i * M + 6, y, j * M - 6), 8 + r() * 4, r() < .3 ? 0x7a6bb0 : r() < .5 ? 0x4f8a72 : C.moss); else if (r() < .1) lantern(at(s, i * M - 6.5, y, j * M - 6.5), 9, pick(lamps, r), .8); }
  s.ways = [[[-5, 6], [5, 7]], [[-10, 4], [-10, -4]], [[13, -5], [13, 3]], [[-6, -7], [7, -7]], [[-7, -9], [6, -9]], [[-6, -11], [4, -11]], [[-6, 10], [-2, 9]], [[2, 9], [6, 10]]].filter(([a, b]) => net.all.has(a.join()) && net.all.has(b.join())).map(([a, b]) => trail(net, a, b).map(([i, j]) => [i * M, levelAt(i, j), j * M])).filter(w => w.length > 3);
  for (const c of corner.values()) if (c.n > 1) { const q = at(s, (c.i + .5) * M, c.y, (c.j + .5) * M), tall = r() < .16; post(q, tall ? 20 : 16, pick(STONE, r)); if (tall) { q.gem(0xbff7ee, 0, 24, 0, 1.6, 2.6, 1.6, 240); const col = r() < .5 ? L.teal : L.violet; air.lamp(q.p(0, 25, 0), col, .8, 46); s.halo.push([...q.p(0, 24, 0), 7, col, .5]); } }
  yield;
  // where one storey drops to the next: a wall of arches below, a balustrade above
  const gap = new Set(['-6,1,E', '6,-1,W', '-1,6,N', '2,6,N', '-2,6,N', '9,5,W', '-9,1,E', '-9,-6,S', '12,4,S', '-3,9,N', '3,9,N', '10,5,N', '-9,7,E', '9,7,W', '-7,9,N', '7,9,N', '6,-6,S', '-6,-6,S']), walled = /tiles|spikes|trap|lift/; n = 0;
  const under = [F0, F1, F2, F3, SINK];
  for (let i = -13; i <= 15; i++) for (let j = -15; j <= 15; j++) { const y = levelAt(i, j); if (y === F0 || !inside(i * M, j * M)) continue;
    for (const [a, b, turn, way] of [[0, 1, 0, 'S'], [1, 0, 1, 'E'], [0, -1, 2, 'N'], [-1, 0, 3, 'W']]) { const low = levelAt(i + a, j + b), x = (i + a / 2) * M, z = (j + b / 2) * M; if (low >= y || !inside(i * M + a * M * .8, j * M + b * M * .8)) continue; if (++n % 14 === 0) yield;
      const face = j === -6 && abs(i) <= HALL && b === 1;   // the wall of the hall that is itself a floor
      if (!face) for (let k = under.indexOf(low); under[k] < y; k++) { const lit = r() < .2 ? pick(lamps, r) : 0; bay(at(s, x, under[k], z, turn), M, under[k + 1] - under[k], mixCol(C.sand, C.tan, r() * .7), r, { lit, steps: r() < .4, wide: r() < .2 ? .4 : .54 }); }
      if (face) continue; const q = at(s, x, y, z, turn).to(0, 0, -1.6); q.box(C.pale, 0, -.6, 1.8, M, 1.6, 3, 0); if (gap.has([i, j, way].join())) { for (const e of two) post(q.to(e * 8.6, 0, 0), 8, C.pale, 3.4); continue; }
      if (walled.test(roomAt(i, j))) continue; rail(q, M - 5); post(q.to(M / 2, 0, 0), 7, C.pale, 3.8); } }
  yield;
  // the sides of the pit, in rows of arches, the whole way round. They stand a little in from the page's own bare wall, so that their recesses have room behind them
  const IN = 8.6; for (const loop of outline) { const n = loop.length, face = loop.map(([ax, az], k) => { const [bx, bz] = loop[(k + 1) % n], l = hypot(bx - ax, bz - az), f = [-(bz - az) / l, 0, (bx - ax) / l]; return inside((ax + bx) / 2 + f[0] * 4, (az + bz) / 2 + f[2] * 4) ? f : f.map(v => -v); });
    const near = loop.map(([x, z], k) => { const p = face[(k + n - 1) % n], q = face[k], d = 1 + p[0] * q[0] + p[2] * q[2]; return [x + (p[0] + q[0]) * IN / d, z + (p[2] + q[2]) * IN / d]; }), level = (x, z) => levelAt(round(x / M), round(z / M)), many = 3;
    for (let k = 0; k < n; k++) { const f = face[k], [ax, az] = near[k], [bx, bz] = near[(k + 1) % n], w = hypot(bx - ax, bz - az) / many; yield;
      for (let e = 0; e < many; e++) { const g = (e + .5) / many, x = lerp(ax, bx, g), z = lerp(az, bz, g), low = Math.min(level(x + f[0] * 2, z + f[2] * 2), level(x + f[0] * 9, z + f[2] * 9));
        for (let u = under.indexOf(low); u < 4; u++) { const H = under[u + 1] - under[u], lit = r() < .22 ? pick(lamps, r) : 0; bay(new Frame(s, [x, under[u], z], [0, 1, 0], f), w, H, mixCol(C.sand, C.clay, .25 + r() * .4), r, { lit, high: .7, wide: .5, steps: r() < .3 }); } }
      const q = new Frame(s, [(ax + bx) / 2, SINK, (az + bz) / 2], [0, 1, 0], f), top = new T.BufferGeometry(), P = [loop[k], loop[(k + 1) % n], near[(k + 1) % n], near[k]]; if ((P[1][0] - P[0][0]) * (P[3][1] - P[0][1]) - (P[1][1] - P[0][1]) * (P[3][0] - P[0][0]) > 0) P.reverse(); top.setAttribute('position', new T.Float32BufferAttribute(P.flatMap(([x, z]) => [x, -.5, z]), 3)); top.setAttribute('normal', new T.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); top.setIndex([0, 1, 2, 0, 2, 3]);
      at(s, 0, SINK, 0).put(top, dim(C.sand, .72), 0, 0, 0); q.box(C.pale, 0, -.9, -.6, w * many + 3, 3, 5.4, 1); post(new Frame(s, [ax, 0, az], [0, 1, 0], f), SINK + 3, C.sand, 7); }
    // a black apron behind it all: until the page's own ground has come up, nothing of the outside is to be seen
    const far = loop.map(([x, z], k) => { const p = face[(k + n - 1) % n], q = face[k], d = (1 + p[0] * q[0] + p[2] * q[2]) / 34; return [x - (p[0] + q[0]) / d, z - (p[2] + q[2]) / d]; }), apron = [], out = (...P) => { for (const i of [0, 1, 2, 0, 2, 3]) apron.push(...P[i]); };
    for (let k = 0; k < n; k++) { const e = (k + 1) % n, [a, b, c, d] = [loop[k], loop[e], far[e], far[k]], top = [[a[0], SINK - 1, a[1]], [b[0], SINK - 1, b[1]], [c[0], SINK - 1, c[1]], [d[0], SINK - 1, d[1]]], side = [[d[0], SINK - 1, d[1]], [c[0], SINK - 1, c[1]], [c[0], -6, c[1]], [d[0], -6, d[1]]], flip = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) > 0; out(...(flip ? top.reverse() : top)); out(...(flip ? side.reverse() : side)); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(apron, 3)); g.computeVertexNormals(); at(s, 0, 0, 0).put(g, 0x0b0808, 0, 0, 0); }
}

// the hall: its floor, its two towers and the stairs that fill it
function* hall(s, r) {
  const q = at(s, 0, 0, 0), W = 2 * HALL * M + M; q.box(0xead9b9, 0, -.5, 0, W, 1, W, 2, 0, 'nrRfF');
  for (const [k, c, w, shine] of [[103, 0xb98f62, 3.2, 0], [98, 0x2f8f92, 2, 70], [84, 0x7257b8, 2, 50], [79, 0xc79f70, 4, 0]]) for (const e of two) { q.box(c, e * k, .06, 14, w, .3, 2 * k + w, 0, shine, 'n'); q.box(c, 0, .06, 14 + e * k, 2 * k - w, .3, w, 0, shine, 'n'); }
  // its middle is laid with lozenges: blocks that stand up or sink in, depending on who looks
  { const e = 11.6, k = e * sqrt(3) / 2, tone = [0xf6e9cb, 0x5fa7a2, 0x7a65ae]; for (let j = -8; j <= 8; j++) for (let i = -9; i <= 9; i++) { const x = (i + (j & 1) / 2) * 2 * k, z = 14 + j * 1.5 * e; if (Math.max(abs(x), abs(z - 14)) > 74) continue; const m = Math.max(abs(x), abs(z - 14)) / 74, lay = (cx, cz, ax, az, bx, bz, c) => s.quad(x + cx, .24, z + cz, ax * .485, 0, az * .485, bx * .485, 0, bz * .485, mixCol(c, 0xe6d2ac, m * .55), 0, 0);
      lay(0, -e / 2, -k, -e / 2, k, -e / 2, tone[0]); lay(-k / 2, e / 4, 0, e, k, e / 2, tone[1]); lay(k / 2, e / 4, 0, e, k, -e / 2, tone[2]); } }
  yield; const all = flights(); for (const [k, F] of all.entries()) { doubleStair(s, F, k < 6 || k > 11 ? mixCol(C.pale, C.sand, k % 3 * .4) : [0x9ccfc6, 0xb7a4df, 0xe2c48c][k % 3]); if (k % 2) yield; }
  for (const G of gatehouses()) { gatehouse(s, G, r); yield; }
  // two open towers hold up the high gatehouses; the low ones stand on piers
  const tower = (x, z, y0, y1, n, w) => { const H = (y1 - y0) / n; for (let k = 0; k < n; k++) for (let t = 0; t < 4; t++) { const g = at(s, x, y0 + k * H, z, t).to(0, 0, w / 2 - 1.2); g.put(gateway(w, H, w * .55, H * .78, 2.4), k & 1 ? C.sand : C.pale, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1); g.box(dim(C.pale, 1.2), 0, H - .8, .4, w + 1.4, 1.6, 3.2, 0); }
    for (let k = 0; k < n; k++) { s.air.fill(x - w / 2, y0 + k * H + H - 3, z - w / 2, x + w / 2, y0 + k * H + H, z + w / 2); at(s, x, y0 + k * H + H - 1, z).box(C.sand, 0, 0, 0, w - 2, 1.4, w - 2, 2, 0, 'rRfF'); if (k % 2) { s.air.lamp([x, y0 + k * H + 8, z], k % 4 === 1 ? L.warm : L.violet, .9, 34); at(s, x, y0 + k * H + 5, z).gem(0xffdca8, 0, 0, 0, 1.3, 2, 1.3, 255); } } };
  tower(62, 62, 0, 158, 5, 21); tower(-62, -62, 0, 158, 5, 21); tower(-62, 62, 0, 34, 1, 21); tower(62, -62, 0, 34, 1, 21); tower(40, 40, 0, 60, 2, 11); tower(-40, -40, 0, 60, 2, 11); yield;
  // the landing half way up the front tower, where the stair-bridge from the south arrives
  at(s, 52, F2, 78).box(C.pale, 0, -1.4, 0, 20, 2.8, 12, 1); at(s, 52, F2 - 2.8, 75).box(C.sand, 0, -3, 0, 7, 6, 6, 1); for (const e of two) rail(at(s, 52 + e * 9.4, F2, 78, 1), 11);
  const flat = (x0, z0, x1, z1, y, w) => { const long = hypot(x1 - x0, z1 - z0), g = at(s, (x0 + x1) / 2, y, (z0 + z1) / 2, x1 === x0 ? 0 : 1); g.box(C.pale, 0, -1.5, 0, w, 3, long, 2); for (const e of two) rail(at(s, g.o[0] + (x1 === x0 ? e * (w / 2 - 1) : 0), y, g.o[2] + (x1 === x0 ? 0 : e * (w / 2 - 1)), x1 === x0 ? 1 : 0), long - 2); g.put(ring(.09, 16, pi), C.sand, 0, -16, 0, long * .42, 14, 60, 0, pi / 2, 0, 1); };
  flat(-54, 74, -54, 132, F1, 13); flight(at(s, 74, 0, -62, 3).to(0, 0, -44), 13, 34, 44, 11, C.pale); flight(at(s, -125, 0, 68, 2), 12, 34, 44, 11, C.sand, [0, 1]); flight(at(s, 125, 0, 20, 2), 12, 34, 44, 11, C.sand, [1, 0]); flight(at(s, 22, 0, 125, 3), 12, 34, 44, 11, C.sand, [1, 0]);
  for (const e of two) { at(s, e * 138, F3, -121).box(C.pale, 0, -1.4, 0, 18, 2.8, 22, 1); rail(at(s, e * 146, F3, -121, 1), 20); }
  // little gardens on the outer faces of the gatehouses, each growing its own way up
  for (const G of gatehouses()) for (const ax of [0, 1, 2]) { const d = Math.sign(G.at[ax] - HUB[ax]); if (ax === 1 && d < 0) continue; const up = [0, 0, 0]; up[ax] = d; const f = ax === 1 ? [0, 0, 1] : [0, 1, 0], g = new Frame(s, G.at.map((v, i) => v + up[i] * G.h), up, f), e = G.h * .74; if (G.big) { bush(g.to(e, 0, e), 9, 0x4f8a72); bush(g.to(-e, 0, -e), 7.5, 0x7a6bb0); lantern(g.to(-e, 0, e), 6.5, ax === 1 ? L.gold : ax ? L.teal : L.violet, .7, 34); } else if (ax === 1) bush(g.to(e, 0, -e), 6, C.moss); }
  for (const [x, z, c] of [[-108, 108, L.warm], [108, 108, L.warm], [-112, -84, L.teal], [112, -84, L.teal], [0, 98, L.gold], [-104, 20, L.violet], [104, 54, L.violet]]) lantern(at(s, x, 0, z), 13, c, 1, 58);
}

// the north wall of the hall, which is the floor of a maze for whoever walks on it, with the boulder's road round it
function* wallMaze(s, r) {
  const q = new Frame(s, [0, 0, WALL], [0, 0, 1], [0, 1, 0]), CELL = 14, NX = 12, NY = 5, X = -NX * CELL / 2, Y0 = 21; q.box(0xeedcb9, 0, -4, F3 / 2, 2 * HALL * M + M, 8, F3, 2, 0, 'nrRfF');
  const cells = []; for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) cells.push([i, j]); const net = knots(cells, r, .3), px = i => X + (i + .5) * CELL, py = j => Y0 + (j + .5) * CELL, corners = new Set();
  for (let i = -1; i < NX; i++) for (let j = -1; j < NY; j++) for (const [a, b] of [[1, 0], [0, 1]]) { const A = net.all.has(i + ',' + j), B = net.all.has((i + a) + ',' + (j + b)); if (!A && !B) continue; if (A && B && net.open(i, j, i + a, j + b)) { if (r() < .22) { const g = q.to(px(i) + a * CELL / 2, 0, py(j) + b * CELL / 2, a ? pi / 2 : 0); arch(g, CELL, 11, C.pale, 7, 9); } continue; }
    if ((!A || !B) && (i + j) % 5 === 2) continue; const g = q.to(px(i) + a * CELL / 2, 0, py(j) + b * CELL / 2, a ? pi / 2 : 0), c = r() < .2 ? 0xbfe0d6 : r() < .25 ? 0xd3c7ec : C.pale; g.box(c, 0, 4, 0, CELL, 8, 2.6, 1, 0, 'nN'); g.box(dim(c, 1.3), 0, 8.4, 0, CELL + .6, 1.2, 3.6, 0); }
  yield; for (let k = 0; k < 9; k++) { const i = floor(r() * NX), j = floor(r() * NY), g = q.to(px(i) + 3.6, 0, py(j) + 3.6); k % 3 ? bush(g, 6 + r() * 2, k % 2 ? 0x4f8a72 : 0x7a6bb0) : lantern(g, 6.5, k % 2 ? L.teal : L.gold, .8, 34); }
  // a door in the floor of theirs, which is a window in ours
  for (const [i, j, c] of [[2, 1, L.warm], [9, 3, L.violet]]) { q.box(0x3b2c3c, px(i), .1, py(j), 8, .5, 8, 0); q.put(ring(.1, 4), C.pale, px(i), .4, py(j), 6.4, 6.4, 6, pi / 2, pi / 4 * 0, pi / 4); s.air.lamp(q.p(px(i), 3, py(j)), c, .8, 26); }
  // where those who live on this wall go: ways through the maze, there and back
  s.wallWays = [[0, 0], [11, 4], [5, 0], [11, 1], [0, 4], [6, 4]].map((from, n, all) => trail(net, from, all[(n + 1) % 6]).map(([i, j]) => [-px(i), py(j), WALL])); yield; // the road
  const N = 132; for (let k = 0; k < N; k++) { const a = onLane((k + .5) / N * LANE_LONG), g = new Frame(s, a.p, a.up, a.go), l = LANE_LONG / N + 1; g.box(k & 1 ? 0xb99c78 : 0xc7ab84, 0, k & 1 ? -1.3 : -1.36, 0, 19, 2.6, l, 2); g.box(0x2c9b9b, 0, .1, 0, 1.6, .3, l * .62, 0, 120, 'n'); for (const e of two) g.box(k % 4 ? C.sand : C.pale, e * 10.6, k % 4 ? k & 1 ? .8 : .74 : 1.6, 0, 2.6, k % 4 ? 5.2 : 7, l - .3, 1); if (k % 40 === 39) yield; }
  // the lip of the gallery above, and pillars at the two ends of the wall
  for (const e of two) { for (let y = 0; y < F3; y += 33) at(s, e * 126, y, WALL + 3).box(C.sand, 0, 16.5, 0, 10, 33, 6, 1, 0, 'n'); at(s, e * 126, F3, WALL).box(C.pale, 0, 1.5, 0, 13, 5, 13, 0); lantern(at(s, e * 126, F3 + 4, WALL), 9, L.gold, 1, 60); rail(at(s, e * 120, F3, WALL + 1), 12); }
  rail(at(s, 0, F3, WALL - 1), 176);
}

// the chasm in the east: a narrow bridge under swinging axes, a landing, a broad bridge with a sphinx across it, and the only shrine it leads to
const DEEP = { x: 240, start: 108, land: [24, -12], end: -84, y: F2 };
function* chasm(s, r) {
  const { x, y } = DEEP, pier = (z, w, d, top, c = C.sand) => { const g = at(s, x, 0, z); g.box(c, 0, top / 2, 0, w, top, d, 1, 0, 'n'); g.box(dim(c, 1.2), 0, top - 1, 0, w + 3, 2.4, d + 3, 0); g.box(dim(c, .8), 0, 3, 0, w + 4, 6, d + 4, 1, 0, 'n'); };
  at(s, x, -1, -24).box(0x1c5560, 0, 0, 0, 74, 1, 268, 0, 26, 'nrRfF'); for (let k = 0; k < 34; k++) at(s, x + (r() - .5) * 66, -.3, -24 + (r() - .5) * 250).box(0x3fd0c8, 0, 0, 0, 3 + r() * 9, .1, .5, 0, 90, 'nrRfF');
  for (let k = 0; k < 16; k++) { const g = at(s, x + (k & 1 ? 1 : -1) * (24 + r() * 8), -1, 100 - k * 15.4), h = 8 + r() * 14, c = r() < .5 ? 0x7d5fd0 : 0x3fb8b4; for (let i = 0; i < 4; i++) g.rod(c, [i * 2.4 - 3, 0, r() * 4 - 2], [i * 3.6 - 5 + r() * 3, h * (.5 + r() * .6), r() * 6 - 3], 1.8, 5, .2, 0, 70); if (k % 3 === 0) s.air.lamp(g.p(0, 8, 0), k % 2 ? L.teal : L.violet, 1.3, 58); }
  // the narrow bridge
  const long = DEEP.start - DEEP.land[0], mid = (DEEP.start + DEEP.land[0]) / 2, g = at(s, x, y, mid); g.box(C.pale, 0, -1.2, 0, 11, 2.4, long, 2); for (const e of two) g.box(C.sand, e * 5.4, .5, 0, 1.4, 1.6, long, 0); for (const z of [mid - 21, mid + 21]) pier(z, 7, 7, y - 2.4); for (const z of [mid - 42, mid, mid + 42]) g.put(ring(.1, 16, pi), C.sand, 0, -18.6, z - mid, 18, 16, 26, 0, pi / 2, 0, 1);
  for (const [k, z] of AXES.entries()) for (const e of two) { const q = at(s, x, y, z + e * 4.2); for (const i of two) { q.rod(C.brass, [i * 9.5, -7, 0], [i * 8.4, 30, 0], .62, 6); q.box(C.sand, i * 8, -5, 0, 5, 3, 2, 0); } q.put(ring(.09, 12, pi), C.brass, 0, 30, 0, 8.4, 8.4, 6); q.gem(k & 1 ? 0xb79bff : 0x9df5ea, 0, 40, 0, 1.3, 2.2, 1.3, 220); if (e > 0) q.rod(C.brass, [0, 36, -8.6], [0, 36, .2], 1, 8); s.air.lamp(q.p(0, 40, 0), k & 1 ? L.violet : L.teal, .4, 34); }
  yield; // the landing, and the broad bridge
  const mz = (DEEP.land[0] + DEEP.land[1]) / 2; pier(mz, 44, 30, y, C.pale); at(s, x, y, mz).box(0x8a72c8, 0, .1, 0, 22, .5, 16, 2, 20, 'n'); for (const e of two) { rail(at(s, x + e * 21, y, mz, 1), 28); lantern(at(s, x + e * 17, y, mz + 11), 9, L.gold, 1); }
  const blong = DEEP.land[1] - DEEP.end, bz = (DEEP.land[1] + DEEP.end) / 2, b = at(s, x, y, bz); b.box(C.pale, 0, -1.6, 0, 22, 3.2, blong, 2); b.box(C.sand, 0, -1.4, 0, 52, 3, 27, 2); b.box(0x7257b8, 0, .15, 0, 46, .4, 21, 2, 14, 'n'); pier(bz, 34, 20, y - 2.6); for (const e of two) for (const z of [bz - 26, bz + 26]) rail(at(s, x + e * 10, y, z, 1), 19); for (const z of [bz - 24, bz + 24]) b.put(ring(.12, 16, pi), C.sand, 0, -16, z - bz, 14, 13, 60, 0, pi / 2, 0, 1);
  yield; // the shrine
  const sz = DEEP.end - 29; pier(sz, 52, 56, y, C.pale); const h = at(s, x, y, sz); for (let i = 0; i < 4; i++) h.put(cyl(24), i & 1 ? C.pale : 0xd8cdee, 0, i * 1.6 + .8, 0, 22 - i * 2.2, 1.6, 22 - i * 2.2, 0, 0, 0, 2);
  for (let i = 0; i < 8; i++) { const a = (i + .5) * TAU / 8, u = cos(a) * 12.4, w = sin(a) * 12.4; h.rod(C.pale, [u, 6.4, w], [u, 25, w], 1.35, 9, 1.1); h.box(C.sand, u, 25.6, w, 3.6, 1.4, 3.6, 0); h.box(C.sand, u, 7, w, 3.6, 1.2, 3.6, 0); } h.put(cyl(24), C.pale, 0, 27.4, 0, 15.4, 2.6, 15.4); h.put(once('dome', () => new T.SphereGeometry(1, 20, 7, 0, TAU, 0, pi / 2)), 0x3fa3a0, 0, 28.6, 0, 14, 12, 14); for (let i = 0; i < 8; i++) { const a = i * TAU / 8; h.put(ring(.05, 10, pi / 2), C.gold, 0, 28.4, 0, 14.3, 12.4, 14.3, 0, a); } h.gem(C.gold, 0, 43, 0, 1.6, 4, 1.6, 90);
  s.air.lamp(h.p(0, 16, 0), L.violet, 2.4, 74); s.halo.push([...h.p(0, 16, 0), 26, L.violet, .7]); h.put(cyl(8), C.sand, 0, 8, 0, 3.4, 3.4, 3.4); for (let i = 0; i < 26; i++) { const a = r() * TAU, d = 5 + r() * 5; h.put(bead(), C.gold, cos(a) * d, 6.8, sin(a) * d, .9, .5, .9, 0, 0, 0, 0, 30); } for (const e of two) lantern(h.to(e * 21, 0, 23), 10, L.violet, 1.2);
}
export const AXES = [96, 78, 60, 42];

// the rooms with something the matter with them: what of each stands still
function* rooms(s, r) {
  const closed = (x0, x1, z0, z1, y, h, c, doors, low = {}) => { for (const [turn, a, b, x, z] of [[0, x0, x1, 0, z1], [2, x0, x1, 0, z0], [1, z0, z1, x1, 0], [3, z0, z1, x0, 0]]) { const len = b - a, mid = (a + b) / 2, q = at(s, x || mid, y, z || mid, turn), H = low[turn] || h; if (doors.includes(turn)) { arch(q, 18, H + 3, c, 11, 14); for (const e of two) wall(q.to(e * (len / 4 + 4.5), 0, 0), len / 2 - 9, H, c); } else wall(q, len, H, c); } for (const x of [x0, x1]) for (const z of [z0, z1]) post(at(s, x, y, z), h + 4, c, 7); };
  // sockets under the rooms that lift out
  for (const l of LIFTS) { const q = at(s, l.x, l.y - 15, l.z); q.box(0x57408c, 0, -.3, 0, 72, .6, 72, 2, 60, 'nrRfF'); for (let t = 0; t < 4; t++) { const g = at(s, l.x, l.y - 15, l.z, t).to(0, 0, -36); g.face(C.clay, 0, 7.2, .1, 72, 15, 1); g.box(C.pale, 0, 14.6, -.6, 76, 1.4, 3.4, 0); for (let i = -2; i <= 2; i++) g.box(0x9f7bff, i * 14, 7, .3, 1.6, 9, .5, 0, 190); } s.air.lamp([l.x, l.y - 8, l.z], L.violet, 2, 60); for (const a of two) for (const b of two) { q.put(cyl(10), C.brass, a * 26, 1, b * 26, 4, 2, 4); s.air.lamp([l.x + a * 24, l.y - 6, l.z + b * 24], L.violet, .9, 40); } }
  yield; // the hall of turning tiles
  { const q = at(s, -168, F1, -48); q.box(0x1d5a62, 0, -6.3, 0, 72, .6, 120, 0, 60, 'nrRfF'); for (const t of [0, 1, 2, 3]) at(s, t & 1 ? -168 + (t === 1 ? -36 : 36) : -168, F1 - 6, t & 1 ? -48 : -48 + (t ? 60 : -60), t).face(C.clay, 0, 3, .1, t & 1 ? 120 : 72, 6, 1); closed(-204, -132, -108, 12, F1, 13, C.pale, [0, 2], { 1: 5 }); for (const z of [-90, -48, -6]) { lantern(at(s, -199, F1, z), 15, L.teal, 1.2, 60); } }
  yield; // the room whose walls close
  { closed(-204, -132, 36, 108, F1, 16, 0xe2c49a, [0, 2], { 1: 6, 0: 11 }); const q = at(s, -168, F1, 72); for (let k = -3; k <= 3; k++) { q.box(k % 2 ? 0xa3473a : 0xd8b27c, 0, .08, k * 9, 60, .3, 3, 2, 0, 'n'); } for (const e of two) for (const z of [-22, 22]) { q.box(C.iron, 0, .35, z + e * 1.5, 66, .5, .8, 0); } for (const e of two) lantern(at(s, -168 + e * 13, F1, 113), 9, L.red, 1.2, 40); }
  yield; // the floor that drops, and the pit under it
  { const q = at(s, 168, F1, 36); for (const e of two) { q.box(0xe6cfa5, e * 27, -.5, 0, 18, 1, 96, 2, 0, 'nrRfF'); q.box(0xe6cfa5, 0, -.5, e * 39, 36, 1, 18, 2, 0, 'nrRfF'); } s.air.fill(150, 14, 6, 186, F1, 66, -1); q.box(0x4c4234, 0, -20.3, 0, 36, .6, 60, 2, 0, 'nrRfF');
    for (let t = 0; t < 4; t++) { const g = at(s, 168, F1 - 20, 36, t), d = t & 1 ? 18 : 30, w = t & 1 ? 60 : 36; g.to(0, 0, -d).face(0xa78a66, 0, 10, 0, w, 20, 1); g.to(0, 0, -d - 1.2).box(C.pale, 0, 20.1, 0, w + 4, .9, 2.4, 0); }
    for (let k = 0; k < 60; k++) { const x = (r() - .5) * 32, z = (r() - .5) * 56, g = q.to(x, -20, z, r() * TAU); if (k % 4) { const a = .4 + r() * .4, b = .4 + r() * .6; if (k % 3) g.rod(0xb9ab8c, [-1.6, a, 0], [1.6, b, 0], .24, 6); } }
    for (const z of [-20, 0, 20]) s.air.lamp([168, F1 - 9, 36 + z], L.green, 1.1, 34); closed(132, 204, -12, 84, F1, 14, 0xe8d3ae, [0, 2], { 3: 5, 0: 10 }); for (const e of two) for (const z of [-34, 34]) lantern(q.to(e * 28, 0, z), 9, L.gold, .9, 40); }
  yield; // the bull's long hall, its walls already mended with paler stone
  { const z = -192; for (let i = -6; i <= 7; i++) { const x = i * M; (i & 1 ? arch : wall)(at(s, x, F3, z - 12), M, 16, pick(STONE, r)); wall(at(s, x, F3, z + 12), M, 5, C.sand); at(s, x, F3, z).box(i & 1 ? 0xa85a45 : 0x8f4a3e, 0, .1, 0, M, .4, 9, 3, 0, 'n'); at(s, x, F3, z).box(C.gold, 0, .1, 5, M, .45, .9, 0, 0, 'n'); at(s, x, F3, z).box(C.gold, 0, .1, -5, M, .45, .9, 0, 0, 'n'); if (i % 3 === 0) lantern(at(s, x + 11, F3, z - 8), 11, L.warm, 1.1, 50); }
    for (const x of BREAKS) { const g = at(s, x, F3, z, 1); for (const e of two) { g.box(C.sand, e * 10.4, 8.6, 0, 3.6, 17.2, 4.6, 1, 0, 'n'); g.box(C.pale, e * 10.4, 17.6, 0, 4.4, 1.6, 6, 0); g.box(C.sand, e * 8.3, 3, 0, 1.4, 6, 4.2, 1, 0, 'n'); g.box(C.sand, e * 8.2, 14, .3, 1, 3.4, 3.6, 1); } }
    const d = at(s, 180, F3, z, 3); d.put(gateway(24, 34, 18, 29, 7), 0xd9b98a, 0, 0, -3, 1, 1, 1, 0, 0, 0, 1); d.face(0x2c1a1c, 0, 15, -6.4, 18, 30); d.box(C.pale, 0, 35, -3, 28, 2.4, 10, 0); for (const e of two) d.put(tube([[0, 0, 0], [e * 7, 2, 1], [e * 11, 8, 2]], 1.8, .3, 8, 7), C.bone, e * 4, 35, 0); for (let k = 0; k < 14; k++) d.rod(0xb9ab8c, [(r() - .5) * 16, .4, 2 + r() * 6], [(r() - .5) * 16, .5, 2 + r() * 6], .26, 6); s.air.lamp(d.p(0, 14, 4), L.red, 1.2, 44); }
  yield; // the passage of faces
  { const z = -240, q = at(s, -24, F3, z - 12); q.box(0xd9c29a, 0, 13, -1.5, 312, 26, 4.4, 1, 0, 'n'); q.box(C.pale, 0, 26.6, -1, 312, 1.8, 7, 0); wall(at(s, -24, F3, z + 12), 312, 4, C.sand); for (let i = -7; i <= 5; i++) at(s, i * M, F3, z).box(i & 1 ? 0x6b5a8e : 0x8b7ab0, 0, .1, 0, 17, .4, 11, 2, 0, 'n');
    for (const [k, x] of HEADS.entries()) { const g = at(s, x, F3, z - 11); g.put(gateway(25, 25, 21, 24, 2.4), 0xc7ab80, 0, 0, .4, 1, 1, 1, 0, 0, 0, 1); s.air.lamp(g.p(0, 6, 13), k & 1 ? L.violet : L.teal, .7, 34); } for (const x of GRABS) at(s, x, F3, z - 10.6).put(cyl(10), 0x3a2b3a, 0, 11, .2, 5, .5, 5, pi / 2); }
  yield; // the courts where stairs swing, and the plain flights between the storeys
  for (const w of SWINGS) { const q = at(s, w.x, F1, w.z); q.put(cyl(20), C.sand, 0, 4, 0, 7, 8, 7, 0, 0, 0, 1); q.put(cyl(20), C.pale, 0, 8.2, 0, 8, 1, 8); for (let i = 0; i < 8; i++) { const a = pi * 1.2 + i * .33; q.to(0, 0, 0, a).box(C.sand, 0, (i + 1) / 2, 9.4, 4.2, i + 1, 5.4, 1, 0, 'n'); } for (const [R, c, k] of [[33, 0x2f8f92, 70], [30.5, C.pale, 0], [19, 0x7257b8, 70]]) q.put(ring(.03, 40), c, 0, .1, 0, R, R, 12, pi / 2, 0, 0, 0, k); for (const a of [.12, .37, .62, .87]) lantern(q.to(cos(a * TAU) * 31, 0, sin(a * TAU) * 31), 8, a < .5 ? L.teal : L.warm, .8, 40); }
  flight(at(s, -136, F1, 24, 3), 14, F2 - F1, 68, 13, C.pale); flight(at(s, -216, F2, -72, 2), 14, F3 - F2, 60, 12, C.pale); flight(at(s, 140, F1, 120, 1), 14, F2 - F1, 64, 13, C.pale); flight(at(s, 288, F2, 156, 2), 14, F3 - F2, 48, 12, C.pale); flight(at(s, -112, F1, 192, 1), 14, F2 - F1, 44, 11, C.pale, [0, 1]); flight(at(s, 112, F1, 192, 3), 14, F2 - F1, 44, 11, C.pale, [1, 0]);
}
export const BREAKS = [108, 36, -36, -108], HEADS = [-132, -84, -36, 12, 60], GRABS = [-156, -108, -60, -12, 36, 84];

// ---- what moves. Each part is drawn round its own joint, and every frame is given a place; a joint is moved the way a frame is built: right, up, forward
class Joint {
  constructor() { this.m = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]); }
  set(p, up = [0, 1, 0], go = [0, 0, 1]) { const m = this.m, [a, b, c] = up; let [x, y, z] = go; const d = a * x + b * y + c * z; x -= d * a; y -= d * b; z -= d * c; const l = hypot(x, y, z) || 1; x /= l; y /= l; z /= l; m[3] = a; m[4] = b; m[5] = c; m[6] = x; m[7] = y; m[8] = z; m[0] = b * z - c * y; m[1] = c * x - a * z; m[2] = a * y - b * x; m[9] = p[0]; m[10] = p[1]; m[11] = p[2]; return this; }
  copy(j) { this.m.set(j.m); return this; }
  move(u, v, w) { const m = this.m; for (let i = 0; i < 3; i++) m[9 + i] += m[i] * u + m[3 + i] * v + m[6 + i] * w; return this; }
  lift(y) { this.m[10] += y; return this; }
  two(a, b, t) { const m = this.m, c = cos(t), s = sin(t); for (let i = 0; i < 3; i++) { const p = m[a + i], q = m[b + i]; m[a + i] = p * c + q * s; m[b + i] = q * c - p * s; } return this; }
  spin(t) { return this.two(6, 0, t); }   // turning to its right hand
  nod(t) { return this.two(3, 6, t); }    // bowing forward
  lean(t) { return this.two(3, 0, t); }   // over to its right
  size(a, b = a, c = a) { const m = this.m; for (let i = 0; i < 3; i++) { m[i] *= a; m[3 + i] *= b; m[6 + i] *= c; } return this; }
}
class Troupe extends Stone {
  constructor() { super(null); this.many = 0; this.table = new Float32Array(512 * 12); this.shade = []; }
  cast(draw) { this.part = this.many++; draw(new Frame(this, [0, 0, 0])); return this.part; }
  shadow(id, a, b, k = .55, v = .15, u = 0, w = 0) { this.shade.push([id, a, b, k, v, u, w]); return id; }
  place(id, j) { const o = id * 12, t = this.table, m = j.m; for (let i = 0; i < 3; i++) { t[o + i * 4] = m[i]; t[o + i * 4 + 1] = m[3 + i]; t[o + i * 4 + 2] = m[6 + i]; t[o + i * 4 + 3] = m[9 + i]; } }
  hide(id) { const o = id * 12, t = this.table; for (let i = 0; i < 12; i++) t[o + i] = 0; t[o + 7] = -900; }
}
// ---- the people and creatures (figures.js): each was sculpted in full and cut down (tools/figures/), and hangs on bones. The timetable further down says where they are; here is how a body goes about it.
// A foot that is down stays where it was put: how far somebody has walked says where in their stride they are, never the clock
const SIZE = { robe: 5.3, hero: 6.6, bull: 16, sphinx: 15, maw: 6.43, bones: 6.2, face: 10.6, hand: 10 };
const HEROES = [['runner', 2.4], ['mage', 1.8], ['guard', 1.8], ['lamp', 1.35], ['lady', 1.9], ['runner', 2.4, 0xd9a92c], ['blade', 1.9], ['mage', 1.8, 0xa4502c]];   // who plays which part, how long their pace is, and the coat they have on instead of their own
const VA = new T.Vector3(), VB = new T.Vector3(), VC = new T.Vector3(), QA = new T.Quaternion(), EA = new T.Euler(), MA = new T.Matrix4(), MB = new T.Matrix4(), SIDES = [['.L', 1], ['.R', -1]];
const placed = (j, k) => { const m = j.m, e = MA.elements; for (let c = 0; c < 3; c++) { for (let i = 0; i < 3; i++) e[4 * c + i] = m[3 * c + i] * k; e[12 + c] = m[9 + c]; } return MA; };
// a bone made larger or smaller where it hangs; k = 0 folds it away
function swell(b, n, x, y = x, z = x, at = b.at[b.names.get(n)]) { b.m[b.names.get(n)].multiply(MB.makeTranslation(at.x, at.y, at.z)).scale(VC.set(x, y, z)).multiply(MB.makeTranslation(-at.x, -at.y, -at.z)); }
// a pose is a list of numbers, so that two of them can be mixed: 0-3 the hips (up, bowed, turned, swaying), 4 back bowed, 5 chest turned, 6-7 head bowed and turned, 8-10 left arm (back, out from the side, turned), 11-13 right arm,
// 14-15 the elbows, 16-19 left foot (x, y, z, tipped on its toes), 20-23 right foot
const POSE = 24;
export class Doer {
  constructor(f, S, pace) { const b = this.b = new Body(f), p = n => b.at[b.names.get(n)]; this.S = S; this.pace = pace; const a = p('arm.L'), c = p('fore.L'); this.hang = atan2(c.x - a.x, a.y - c.y); this.foot = p('foot.L'); this.toe = p('toes.L'); this.x = new Float64Array(POSE); this.y = new Float64Array(POSE); }
  // foot k: its ball at z (from where it stands), so high off the ground, tipped so far
  put(X, k, z, up, tip, out = 1) { const { foot: f, toe: t } = this, y = f.y - t.y, w = f.z - t.z, c = cos(tip), s = sin(tip), o = 16 + 4 * k; X[o] = f.x * out * (k ? -1 : 1); X[o + 1] = t.y + up + y * c - w * s + (tip < 0 ? w * s : 0); X[o + 2] = z + t.z + y * s + w * c; X[o + 3] = tip; }
  stand(X, sway = 0) { X.fill(0); X[0] = -.008 + .004 * sway; X[4] = .02 * sway; X[9] = X[12] = .13; X[14] = X[15] = .3; for (const k of [0, 1]) this.put(X, k, 0, 0, 0); return X; }
  // walking or running: u is how many paces they have come (both feet once), v how fast in their own measure
  go(X, u, v, { arms = 1, rise = 0 } = {}) {
    const fast = clamp((v - 1.3) / 2.4), stance = lerp(.62, .36, fast), w = u * TAU, c = cos(w), s = sin(w), L = this.toe.y + this.foot.y > .3 ? .8 : 1; X.fill(0);
    X[0] = lerp(-.022, -.055, fast) + lerp(.018, -.034, fast) * cos(2 * TAU * (u - stance / 2)); X[1] = .03 + .1 * fast; X[2] = -.1 * c; X[3] = .025 * s; X[4] = .02 + .08 * fast; X[5] = .3 * c * lerp(.7, 1, fast); X[6] = -.04 - .12 * fast; X[7] = -.18 * c;
    for (const k of [0, 1]) { const e = k ? -1 : 1, q = c * e; X[8 + 3 * k] = (q * lerp(.42, .85, fast) + .12 * fast) * arms; X[9 + 3 * k] = .1 + .1 * fast; X[14 + k] = lerp(.35, 1.45, fast) + Math.max(0, -q) * .35;
      const p = u + k * .5 - floor(u + k * .5), on = p < stance, m = on ? 0 : (p - stance) / (1 - stance), z = (on ? stance / 2 - p : lerp(-stance, stance, m * m * (3 - 2 * m)) / 2) * this.pace, late = on ? ease((p - stance * .6) / (stance * .4)) : 1, tip = on ? .62 * late * L : lerp(.62 * L + .5 * fast * sin(Math.min(1, m * 1.6) * pi), -.16, ease(m * 1.15)) * (m > .86 ? (1 - m) / .14 : 1);
      this.put(X, k, z, (on ? 0 : sin(m * pi) ** .8 * lerp(.07, .3, fast) * L) + clamp(rise, -1, 1) * z, tip, lerp(1, .7, fast)); }
    return X; }
  // kicking and waving with nothing under the feet
  flail(X, f) { X.fill(0); X[1] = .1 * sin(f * .7); X[4] = .12 * sin(f * .9); X[5] = .3 * sin(f * .8); X[6] = -.25; X[7] = .4 * sin(f * .6); for (const k of [0, 1]) { const o = 16 + 4 * k; X[8 + 3 * k] = -2.2 + .75 * cos(f * 1.05 + k * 3); X[9 + 3 * k] = .55 + .25 * sin(f * .8 + k); X[14 + k] = .5 + .4 * sin(f + k * 2); X[o] = this.foot.x * (k ? -1.7 : 1.7); X[o + 1] = this.foot.y + .2 + .14 * cos(f * .95 + k * 2.4); X[o + 2] = -.05 + .36 * sin(f + k * 2.6); X[o + 3] = .5; } return X; }
  raise(X, a) { if (a) for (const k of [0, 1]) { X[8 + 3 * k] = lerp(X[8 + 3 * k], -2.35 + X[8 + 3 * k] * .35, a); X[9 + 3 * k] += .3 * a; X[14 + k] = lerp(X[14 + k], .45, a); } return X; }
  // the numbers become a body
  body(X) { const b = this.b.rest(); b.shift('hips', 0, X[0], 0).turn('hips', X[1], X[2], X[3]).turn('spine', X[4], X[5] * .4, 0).turn('chest', X[4] * .7, X[5] * .6, -X[3] * .7).turn('neck', X[6] * .4, X[7] * .4, 0).turn('head', X[6] * .6, X[7] * .6, 0);
    for (const [n, e] of SIDES) { const k = e > 0 ? 0 : 1; b.turn('arm' + n, X[8 + 3 * k], X[10 + 3 * k] * e, e * (X[9 + 3 * k] - this.hang)).turn('fore' + n, -X[14 + k], 0, 0).turn('toes' + n, -X[19 + 4 * k], 0, 0); } return b; }
  feet(X, knee = 0) { const b = this.b; b.solve(); for (const [n, e] of SIDES) { const o = e > 0 ? 16 : 20; b.reach('leg' + n, 'shin' + n, 'foot' + n, VA.set(X[o], X[o + 1], X[o + 2]), VB.set(.12 * e, knee, 1 - knee), QA.setFromEuler(EA.set(X[o + 3], 0, 0))); } if (b.has('sk.FL')) this.cloth(X[1]); return b.m; }
  // a long robe is pushed about by the legs inside it: the front by whichever leg is further forward, the back by the one further back, and below the knee it hangs
  cloth(bow) { const b = this.b, t = SIDES.map(([n]) => { b.joint('leg' + n, VA); b.joint('shin' + n, VB); b.joint('foot' + n, VC); return [atan2(VB.z - VA.z, VA.y - VB.y), atan2(VC.z - VB.z, Math.max(.02, VB.y - VC.y))]; });
    t.forEach((own, i) => { const other = t[1 - i], s = i ? 'R' : 'L', f1 = Math.min(1.2, Math.max(own[0], .55 * other[0], -.12)), f2 = Math.max(own[1], .5 * other[1], -.15), b1 = Math.max(-.85, Math.min(own[0], .7 * other[0], .15)), b2 = Math.max(-.7, Math.min(own[1], .7 * other[1], .1)); b.turn('sk.F' + s, -f1 - bow).turn('hem.F' + s, f1 - f2).turn('sk.B' + s, -b1 - bow).turn('hem.B' + s, b1 - b2); }); b.solve(); }
}
// on a stair. at: how far through two steps (left foot on the even one, right foot on the odd); st: the step in the walker's own measure; down: facing down it
export function climb(d, at, st, lap, down) {
  const X = d.stand(d.x), a = at * 2 * st, i = floor(a / st), f = a / st - i, b = i * st + lap + st * ease(f * 1.6), s = down ? -1 : 1, H = .6; X[0] = clamp((a + lap + .19 * st - b) * .7, -.22, .2) - .07; X[4] = down ? .02 : .12; X[3] = .02 * sin(at * TAU);
  for (const k of [0, 1]) { const r = (a / st - (k + .5)) / 2 + .5, n = k + 2 * floor(r), q = (r - floor(r)) * 2 - 1, on = abs(q) <= H, m = on ? 0 : q > 0 ? (q - H) / (2 - 2 * H) : (q + 2 - H) / (2 - 2 * H), from = q < -H ? n - 2 : n, z = (from + .5 + 2 * ease(m)) * st - a, y = (from + 1) * st + lap + 2 * st * ease(m / .7) + (on ? 0 : sin(m * pi) * .16 * st) - b, g = s * q;
    d.put(X, k, s * z, y, on ? .5 * ease((g - .2) / (H - .2)) : .5 * (s > 0 ? 1 - ease(m * 1.4) : ease(m * 1.4 - .4)), .9); }
  return X; }
// what the light of the place does to them: the same two fields of light the stone is lit by, and the light that shows where something is about to happen
const FIGURE_HEAD = `precision highp sampler3D; uniform sampler3D uDay, uAir; uniform vec3 uLo, uSize, uSun, uHome; uniform vec4 uShow[2]; uniform float uDye;
  vec3 lamps(vec3 p) { vec3 l = texture(uAir, ((p - uLo) / uSize).xzy).rgb * 1.594; return l * l; }`;
const FIGURE_BODY = `
  if (uDye > 0.0 && vTint.r + vTint.g + vTint.b < 2.99) { vec3 r = q.rgb; float top = max(r.r, max(r.g, r.b)) + 1e-4;   // a coat of another colour: only what has the coat's own colour is dyed
    if (uDye > 3.5) base = mix(r, vTint.rgb * top, clamp(glow * 4.0, 0.0, 1.0)); else { float k = uDye < 1.5 ? smoothstep(.10, .42, (min(r.g, r.b) - r.r) / top) : uDye < 2.5 ? smoothstep(.74, .88, (r.r - r.g) / top) : smoothstep(.35, .7, (r.b - r.r) / top); base = mix(r, vTint.rgb * top * (uDye < 1.5 ? 3.4 : uDye < 2.5 ? 1.9 : 2.1), k); } }
  if (uDye == 1.0 && vTint.a > .5) { float k = smoothstep(.12, .3, metal) * smoothstep(.2, .5, (q.r - q.b) / (q.r + 1e-4)); base = mix(base, vec3(.80, .72, .58) * (q.r + q.g) * .8, k); metal *= 1.0 - k; }
  vec3 p = at - uHome, w = (p + g * 3.3 - uLo) / uSize; vec2 day = texture(uDay, w.xzy).rg; vec3 l = lamps(p + g * 1.8 + n * 3.4);
  float up = n.y * .5 + .5, sun = day.r * max(dot(n, uSun), 0.0) * min(1.0, .35 + open), sky = day.g * day.g * .55 + day.g * .45, heart = mix(.42, 1.0, smoothstep(330.0, 110.0, length(p.xz + vec2(0.0, 24.0))));
  vec3 light = heart * (sun * vec3(1.06, .85, .57) + sky * open * mix(vec3(.13, .1, .13), vec3(.17, .19, .29), up)) + (l * .85 + vec3(.03, .024, .042)) * mix(.3, 1.0, open);
  vec3 r = reflect(-e, n); float fr = pow(1.0 - max(dot(n, e), 0.0), 4.0) * (1.0 - rough * .8), pw = mix(90.0, 5.0, sqrt(rough)), hot = pow(max(dot(n, normalize(uSun + e)), 0.0), pw) * mix(1.5, .12, rough) * day.r * step(0.0, dot(n, uSun));
  for (int i = 0; i < 2; i++) { vec3 d = p - uShow[i].xyz; float k = max(0.0, 1.0 - dot(d, d) / 2700.0); light += uShow[i].w * k * k * vec3(.62, .5, .33) * (.45 + .55 * up) * (.35 + .65 * day.g) * mix(.4, 1.0, open); }
  vec3 tone = mix(vec3(.05), base * 1.5, metal), round_ = lamps(p + g * 2.0 + r * 11.0) * 1.1 + heart * day.g * mix(vec3(.08, .06, .07), vec3(.30, .32, .42), smoothstep(-.3, .8, r.y));
  c = base * light * mix(1.0, .35, metal) + tone * (heart * hot * vec3(1.06, .85, .57) * 1.4 + round_ * (mix(.12, 1.0, metal) * (1.0 - rough) * (1.0 - rough) + fr * .5) * 1.3) * open;`;
export class Folk {
  constructor() { this.robes = []; this.casts = []; this.seats = []; this.ready = false; this.pace = 1.36 * SIZE.robe; }
  robe(tone, ivory) { return this.robes.push([tone, !!ivory]) - 1; }
  // everybody is brought in, in slices. Without the file the place simply has nobody in it
  *gather(book, root, light, clock) {
    if (!book) return; const add = function* (list, name, o = {}) { const { dye = 0, near = 19, ...more } = o, c = new Cast(book, name, { clock, far: near, glow: 2.1, label: 'Labyrinth, ' + name, light: { head: FIGURE_HEAD, body: FIGURE_BODY, uniforms: { ...light, uDye: { value: dye } } }, ...more }); yield* c.make(root); for (let i = 0; i < c.many; i++) c.away(i); list.push(c); return c; }, tone = (c, h, k = 0) => c.tint(0, new T.Color(h), k);
    // the robed ones: three faces in one figure, two of them always folded away
    const N = this.robes.length, R = this.wander = yield* add(this.casts, 'wanderer', { many: N, rows: 660, dye: 1 }), w = this.robed = new Doer(R.f, SIZE.robe, 1.36), F = flights(), of = n => F[n].st / (SIZE.robe * this.big(n));
    const clip = function* (steps, pose) { const out = []; for (let h = 0; h < 3; h++) { out.push(R.clip(steps, u => { const X = pose(u); w.body(X); const b = w.b; b.turn('neck', .1, 0, 0).turn('head', .13 + .02 * sin(u * TAU), 0, 0).turn('arm.L').turn('arm.R').turn('fore.L').turn('fore.R'); const m = w.feet(X); for (let i = 0; i < 3; i++) if (i !== h) swell(b, 'face' + i, 0); return m; })); yield; } return out; };
    this.clips = { walk: yield* clip(32, u => w.go(w.x, u, 1.2)), stand: yield* clip(8, u => w.stand(w.x, sin(u * TAU))) }; for (const [i, n] of [0, 6, 12].entries()) for (const down of [0, 1]) this.clips['stair' + i + down] = yield* clip(26, u => climb(w, u, of(n), LAP / (SIZE.robe * this.big(n)), down));
    this.robes.forEach(([c, ivory], i) => { const t = new T.Color(c); R.tint(i, t, ivory ? 1 : 0); }); yield;
    this.heroes = []; for (const [name, pace, coat] of HEROES) { const c = yield* add(this.casts, name, { dye: name === 'runner' ? 2 : name === 'mage' ? 3 : 0 }); if (coat) tone(c, coat); this.heroes.push({ c, d: new Doer(c.f, SIZE.hero, pace), sum: new Float64Array(POSE) }); }
    const one = (c, S, pace) => ({ c, d: pace ? new Doer(c.f, S, pace) : null, b: pace ? null : new Body(c.f) }); this.bull = one(yield* add(this.casts, 'minotaur', { near: 24, sphere: [22, F3 + 16, -192, 178] }), SIZE.bull, 288 / 7 / SIZE.bull);
    this.sphinx = one(yield* add(this.casts, 'sphinx', { near: 24, sphere: [240, F2 + 18, -48, 50] })); this.maw = one(yield* add(this.casts, 'mimic', { near: 0, sphere: [52, 52, 108, 50] }));
    const S = this.bones = yield* add(this.casts, 'skeleton', { many: 9 + HEAP.length, sphere: [168, F1 - 12, 36, 42] }); this.bone = new Doer(S.f, SIZE.bones, 1.4); yield* this.sit(root, add); const H = this.faces = yield* add(this.casts, 'face', { many: HEADS.length, dye: 4, sphere: [-36, F3 + 12, -246, 112] }); HEADS.forEach((x, i) => { if (i & 1) H.tint(i, new T.Color(0x9a62ff), .3); }); this.jaw = new Body(H.f);
    this.hands = yield* add(this.casts, 'hand', { many: GRABS.length, sphere: [-36, F3 + 11, -246, 136] }); this.ready = true;
  }
  big(n) { return n > 5 && n < 12 ? 1.12 : 1.3; }
  // a robed one: where, how large, doing what, and how far through it (counted in rounds)
  walk(i, j, size, clip, round_) { if (!this.ready) return; this.wander.at(i, placed(j, SIZE.robe * size)); this.wander.play(i, this.clips[clip][this.face(i)], round_ - floor(round_)); }
  gone(i) { if (this.ready) this.wander.away(i); }
  face(i) { return this.robes[i][1] ? 1 : i % 2 * 2; }
  // one of the eight. a says where they are and what is happening to them; at(t) says the same of a moment before and after, and the three are mixed, so that nobody changes from one thing to the next in no time
  hero(n, a, at, t, j) { if (!this.ready) return; const h = this.heroes[n], { c, d, sum } = h; if (!a) { c.away(0); return; } sum.fill(0); let many = 0; for (const o of [0, -.055, .055]) { const q = o ? at(t + o) : a; if (!q) continue; many++; const X = d.x; if (q.flail) d.flail(X, q.flail); else if (q.v > .4) d.go(X, ((q.gait || 0) - o * q.v) / (d.pace * d.S), q.v / d.S, { rise: q.rise || 0 }); else d.stand(X, sin(t * 2.2 + n)); if (!q.flail) d.raise(X, q.arms || 0); else if (q.arms) for (const k of [0, 1]) X[8 + 3 * k] -= .3 * q.arms; for (let i = 0; i < POSE; i++) sum[i] += X[i]; }
    for (let i = 0; i < POSE; i++) sum[i] /= many; d.body(sum); c.set(0, d.feet(sum)); c.at(0, placed(j, d.S)); }
  minotaur(j, { u, pace, v, moving, rush, roar, stamp, look, t }) { if (!this.ready) return; const { c, d } = this.bull, X = d.stand(d.x, sin(TAU * t / 4)), Y = d.y; if (moving > 0) { d.pace = pace / d.S; d.go(Y, u, v / d.S); for (let i = 0; i < POSE; i++) X[i] = lerp(X[i], Y[i], moving); }
    if (stamp > 0) d.put(X, 1, -.2 * stamp, .26 * stamp, .5 * stamp); X[0] -= .05 * rush + .03 * roar; X[1] += .30 * rush; X[4] += .24 * rush - .16 * roar; X[6] += -.30 * rush - .5 * roar; X[7] += look * .8 + .1 * roar * sin(t * 13); for (const k of [0, 1]) { X[8 + 3 * k] += -.55 * roar + .18 * rush; X[9 + 3 * k] += 1.0 * roar + .22; X[14 + k] += .75 * roar + .25 + .1 * roar * sin(t * 13 + k); }
    d.body(X); c.set(0, d.feet(X)); c.at(0, placed(j, d.S)); }
  ask(j, { care, ask, hit, wind, head, t }) { if (!this.ready) return; const { c, b } = this.sphinx, br = sin(TAU * t / 5), nod = lerp(.02, .16, care) + ask * .08 * sin(t * 6); b.rest().turn('spine', -.012 * br, 0, 0).turn('chest', -.05 * care - .008 * br, head * .08, 0).turn('neck', .03 + nod * .4 - .06 * care, head * .42, 0).turn('head', .05 + nod * .6, head * .5, .1 * ask * sin(t * 3));
    for (let i = 0; i < 4; i++) b.turn('tail' + (i + 1), i === 3 ? -.12 - .12 * sin(TAU * t / 6) : 0, (.10 + .05 * i) * sin(TAU * t / 5 - i * .8), 0); for (const [n, e] of SIDES) b.turn('wing' + n, -.22 * care, 0, -e * (.06 + .34 * care + .035 * sin(TAU * t / 6))).turn('wrist' + n, -.1 * care, 0, -e * (.05 + .3 * care + .03 * sin(TAU * t / 6 - .6)));
    b.solve(); if (wind > 0 || hit > 0) { const a = 1.95 * hit - .1 * wind, reach_ = lerp(.5, .95, Math.max(hit, wind * .3)), s = sin(a), k = cos(a), r = b.at[b.names.get('hand.R')], up = Math.max(wind, 4 * hit * (1 - hit)), go = Math.max(ease(wind * 1.5), hit); VA.set(lerp(r.x, -.19 - reach_ * s, go), r.y + .42 * wind * (1 - hit) + .16 * hit + .1 * up, lerp(r.z, .46 + reach_ * k, go)); b.reach('arm.R', 'fore.R', 'hand.R', VA, VB.set(.6 * s, -1, -.6 * k), QA.setFromEuler(EA.set(-.35 * wind * (1 - hit), -a, 0, 'YXZ')), VC.set(0, -1, -.6)); }
    c.set(0, b.m); c.at(0, placed(j, SIZE.sphinx)); }
  // the stair that bites. open: how far its upper half has come up from lying as a stair
  bite(j, { open, wake, gulp, lick, lids, t }) { if (!this.ready) return; const { c, b } = this.maw, G = 1.85, e = .001 + .999 * wake, tilt = cos(TILT), away = sin(TILT); b.rest().turn('top', open - G); for (let i = 0; i < 5; i++) b.turn('tongue' + (i + 1), i ? -.13 * sin(t * 6 - i * .9) * lick - (i > 2 ? .06 : 0) : -.04 * lick, .11 * sin(t * 4.2 - i * .8) * lick, 0); for (const [n, s] of SIDES) b.turn('eye' + n, 0, .14 * sin(t * 2.1) * wake, 0).turn('lid' + n, 1.25 * (1 - lids), 0, 0); b.solve();
    for (const [n, y, z] of [['teeth.low', tilt, away], ['teeth.top', cos(G) * tilt - sin(G) * away, sin(G) * tilt + cos(G) * away]]) { const k = e - 1, d = .14 * (wake - 1); b.m[b.names.get(n)].multiply(MB.set(1, 0, 0, 0, 0, 1 + k * y * y, k * y * z, y * d, 0, k * z * y, 1 + k * z * z, z * d, 0, 0, 0, 1)); }   // the teeth are drawn in, flat against the boards
    for (const n of ['top', 'teeth.top']) swell(b, n, gulp, gulp, 1); for (const n of ['low', 'teeth.low']) swell(b, n, gulp, 1, 1); const root_ = b.at[b.names.get('tongue1')]; for (let i = 1; i < 6; i++) b.m[b.names.get('tongue' + i)].premultiply(MB.makeTranslation(root_.x * (1 - lick), root_.y * (1 - lick), root_.z * (1 - lick)).scale(VC.setScalar(lick)));
    for (const [n, s] of SIDES) for (const p of ['eye', 'lid']) b.m[b.names.get(p + n)].premultiply(MB.makeTranslation(s * lerp(.72, 0, wake), lerp(-.2, 0, wake), lerp(.02, 0, wake)).scale(VC.setScalar(lerp(.3, 1, wake)))); c.set(0, b.m); c.at(0, placed(j, SIZE.maw)); }
  // one of the dead in the pit, up: from lying in a heap to standing with both arms up
  dead(n, j, up, t) { if (!this.ready) return; if (up <= 0) { this.bones.away(n); return; } const d = this.bone, X = d.stand(d.x); X[0] = -.3 * (1 - up) - .04 - .04 * sin(t * 5 + n); X[4] = lerp(.9, .06 + .08 * sin(t * 3 + n), up); X[5] = .2 * sin(t * 2.6 + n * 2); X[6] = lerp(.3, -.55, up); X[7] = .4 * sin(t * 2 + n * 1.7); for (const k of [0, 1]) { X[8 + 3 * k] = lerp(-.4, -2.5 + .35 * sin(t * 7 + n * 2 + k * 2.4), up); X[9 + 3 * k] = .3 + .15 * sin(t * 4 + n + k); X[14 + k] = .55 + .4 * sin(t * 6 + n + k * 2); } d.body(X); this.bones.set(n, d.feet(X)); this.bones.at(n, placed(j, d.S)); }
  // those who sat down where a passage ends, and stayed
  *sit(root, add) { const A = this.seats, n = A.length; if (!n) return; const mid = [0, 1, 2].map(k => A.reduce((m, [p]) => m + p[k], 0) / n), c = yield* add(this.casts, 'skeleton', { many: n, sphere: [...mid, 9 + Math.max(...A.map(([p]) => Math.hypot(...p.map((v, k) => v - mid[k]))))] }), d = this.bone, j = new Joint();
    A.forEach(([p, q], i) => { const X = d.stand(d.x), w = k => sin(i * 2.9 + k * 1.7); X[0] = .11 - d.b.at[d.b.names.get('hips')].y; X[1] = -.12; X[4] = .3; X[5] = .12 * w(0); X[6] = .55; X[7] = .6 * w(1); for (const k of [0, 1]) { X[8 + 3 * k] = -.25 - .2 * w(2 + k); X[9 + 3 * k] = .3 + .15 * w(4 + k); X[14 + k] = .35; d.put(X, k, .84 - .16 * abs(w(6 + k)), .05, -1.1, 1.8); } d.body(X); c.at(i, placed(j.set(p).spin(atan2(q[0] - p[0], q[2] - p[2])), SIZE.bones)); c.set(i, d.feet(X, .9)); }); }
  lie(n, j, i) { if (!this.ready) return; if (!j) { this.bones.away(n); return; } this.bones.at(n, placed(j, SIZE.bones)); if (this.laid?.has(n)) return; (this.laid ??= new Set()).add(n); const d = this.bone, X = d.stand(d.x), w = k => sin(i * 3.7 + k * 2.1); X[4] = .12 * w(0); X[5] = .3 * w(1); X[7] = .9 * w(2); for (const k of [0, 1]) { X[8 + 3 * k] = -.5 * abs(w(3 + k)); X[9 + 3 * k] = .5 + .9 * abs(w(5 + k)); X[14 + k] = .9 * abs(w(7 + k)); d.put(X, k, .35 * abs(w(9 + k)), .1 + .25 * abs(w(9 + k)), -.3); } d.body(X); this.bones.set(n, d.feet(X)); }
  talk(n, j, open) { if (!this.ready) return; this.jaw.rest().turn('jaw', open, 0, 0).solve(); this.faces.set(n, this.jaw.m); this.faces.at(n, placed(j.move(0, -11.2, 1), SIZE.face)); }
  grab(n, j) { if (this.ready) this.hands.at(n, placed(j.move(0, -12, 8), SIZE.hand)); }
  done() { for (const c of this.casts) c.split(); }
}
// somebody's walk: [time, x, y, z] one after another. Gives nothing before the first and after the last, so whoever walks begins and ends out of sight
function walk(t, keys, more = {}) { const n = keys.length; if (t < keys[0][0] || t > keys[n - 1][0]) return null; let i = 0, far = 0; while (i < n - 2 && t > keys[i + 1][0]) { far += hypot(keys[i + 1][1] - keys[i][1], keys[i + 1][3] - keys[i][3]); i++; }
  const A = keys[i], B = keys[i + 1], k = clamp((t - A[0]) / (B[0] - A[0] || 1)), dx = B[1] - A[1], dz = B[3] - A[3], l = hypot(dx, dz); let e = i; while (e > 0 && hypot(keys[e + 1][1] - keys[e][1], keys[e + 1][3] - keys[e][3]) < .01) e--; const g = [keys[e + 1][1] - keys[e][1], 0, keys[e + 1][3] - keys[e][3]];
  return { p: [A[1] + dx * k, A[2] + (B[2] - A[2]) * k, A[3] + dz * k], up: [0, 1, 0], go: hypot(g[0], g[2]) < .01 ? [0, 0, 1] : g, gait: far + l * k, v: l > .01 ? l / (B[0] - A[0]) : 0, rise: l > 4 ? clamp((B[2] - A[2]) / l, -1, 1) : 0, ...more }; }
const thrown = (t, t0, t1, from, to, high) => { const k = span(t, t0, t1); return [lerp(from[0], to[0], k), lerp(from[1], to[1], k) + high * 4 * k * (1 - k), lerp(from[2], to[2], k)]; };

// ---- everyone and everything that moves, and the timetable they keep. All of it is worked out from the second of the loop alone, so nothing can drift and the sixtieth second is the first again
const WARD = [240, F2, -48], BITE = [52, (F1 + F2) / 2, 108], TILT = atan2(F2 - F1, 48), HAY = [-216, F2, -36];
export const HATCHES = [[-110, F3, -168], [2, 0, -84], [48, F1, 190], [168, F1, 98], [122, F3, -240], [62, F3, -192], [-168, F1, 121], [240, F2, 130]];
const HEAP = [[-9, -14, .6], [6, -21, 2.3], [11, 2, 4.1], [-12, 9, 5.4], [3, 15, 1.4], [-3, -3, 3.2], [9, 22, .2]];
const hatch = (s, [x, y, z]) => { const q = at(s, x, y, z); q.box(0x140d14, 0, .12, 0, 8.4, .3, 8.4, 0, 0, 'n'); for (const e of two) { q.box(C.sand, e * 4.8, .5, 0, 1.4, 1.2, 11, 1, 0, 'n'); q.box(C.sand, 0, .5, e * 4.8, 8.2, 1.2, 1.4, 1, 0, 'n'); } };
const bullX = t => t < 30 ? 166 : t < 37 ? 166 - 288 * ((t - 30) / 7) ** 1.35 : t < 43 ? -122 : t < 53.5 ? lerp(-122, 166, span(t, 43, 53.5)) : 166, brokenAt = x => 30 + 7 * ((157 - x) / 288) ** (1 / 1.35), mendAt = x => 43 + (x + 122) / 288 * 10.5 + 1.3;
const lapse = (t, a, d) => span(t, a, a + d);
const PATHS = [[[1, 9], [1, 8], [1, 7], [2, 7], [3, 7], [4, 7], [4, 6], [4, 5], [3, 5], [2, 5], [1, 5], [1, 4], [1, 3], [2, 3], [3, 3], [3, 2], [3, 1], [3, 0]],
  [[4, 9], [4, 8], [3, 8], [2, 8], [2, 7], [2, 6], [1, 6], [0, 6], [0, 5], [0, 4], [1, 4], [2, 4], [3, 4], [4, 4], [5, 4], [5, 3], [5, 2], [4, 2], [4, 1], [3, 1], [2, 1], [2, 0]]];   // the two ways over the turning floor, tile by tile from its south side
function* company(T1, s, r, folk) {
  const steps = []; const each = f => steps.push(f), J = new Joint(), K = new Joint(), Q = new Joint(), soft = (a, b, k, v) => T1.shadow(T1.cast(() => {}), a, b, k, v);   // soft: only the dark under somebody; they themselves are among the figures
  for (const h of HATCHES) hatch(s, h);
  // dust, thrown up wherever something lands: [when, where, how wide, how big, how long]
  const DUST = [], cloud = (t, p, wide = 10, big = 2.6, long = 1.3, n = 8, wet = 0) => DUST.push([t, p, wide, big, long, n, wet]);

  // the robed ones. On the great stairs, up, under and along the sides of every flight
  const robes = [0x2f7f86, 0x6a4fae, 0xd9c49a, 0xb7683c, 0x3b4f8c, 0x9a3f4c, 0x5d8a5a], F = flights(), gone = [];
  for (const [n, f] of F.entries()) for (let w = 0; w < 4; w++) { if (n > 5 && (w + n) % 2) continue; if (n > 11 && w > 1) continue; const c = robes[(n * 3 + w * 2) % 7], id = soft(3, 3, .5), who = folk.robe(c, !(w & 1)), big = folk.big(n), clip = 'stair' + (n > 11 ? 2 : n > 5 ? 1 : 0), laps = n > 11 ? 6 : n > 5 ? 5 : 4, way = w % 3 ? 1 : -1, from = r(), side = (w & 1 ? 1 : -1) * f.wide * .2;
    each(t => { let k = (from + t / 60 * laps * way) % 1; if (k < 0) k += 1; const a = onFlight(f, w, k, side); if (way < 0) a.go = a.go.map(v => -v); T1.place(id, J.set(a.p, a.up, a.go).size(big, 1, big)); J.set(a.p, a.up, a.go).size(1 + .05 * sin(n * 2.3 + w * 4), 1, 1); folk.walk(who, J, big, clip + (way < 0 ? 1 : 0), (k * (f.D + f.hub * 1.7) - f.hub * .9) / (2 * f.st)); }); if ((n * 4 + w) % 8 === 7) yield; }
  // those who live in the maze above and on the wall, going there and back
  const stroll = (line, up, n, speed) => { const pts = [...line, ...line.slice(1, -1).reverse()], L = pts.map((p, i) => { const b = pts[(i + 1) % pts.length]; return hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]); }), all = L.reduce((a, b) => a + b, 0), laps = Math.max(1, round(speed * 60 / all)), spot = q => { q = (q % all + all) % all; let i = 0; while (q > L[i]) q -= L[i++]; const a = pts[i], b = pts[(i + 1) % pts.length], k = q / L[i]; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; }, ends = [[line[0], line[1]], [line[line.length - 1], line[line.length - 2]]].map(([a, b]) => { const c = cross(up, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]), l = hypot(...c); return c.map(v => v / l); });   // at either end they turn about on their heel, not all at once
    for (let m = 0; m < n; m++) { const c = robes[floor(r() * 7)], id = soft(3, 3, .5), who = folk.robe(c, m & 1), from = r() * all, k = (up[2] ? .82 : 1) * (.95 + .02 * (who * 7 % 6)), paces = round(laps * all / (folk.pace * k)); each(t => { const q = from + t / 60 * laps * all, a = spot(q - 3), b = spot(q + 3), go = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], at = (q % all + all) % all, end = at < 3 || at > all - 3 ? ends[0] : abs(at - all / 2) < 3 ? ends[1] : null; if (end) { const n = 6 - hypot(...go); for (let i = 0; i < 3; i++) go[i] += end[i] * n; } J.set(a.map((v, i) => (v + b[i]) / 2), up, go).move(up[2] ? 2 : 3.4, 0, 0); folk.walk(who, J, k, 'walk', t / 60 * paces + m * .37); T1.place(id, J.size(k)); }); } };
  for (const w of s.ways) stroll(w.slice(0, 14), [0, 1, 0], 2, 9); for (const w of s.wallWays) stroll(w.slice(0, 11), [0, 0, 1], 2, 7); yield;

  // rooms that lift out, turn a quarter and drop back in
  for (const [n, l] of LIFTS.entries()) { const id = T1.cast(q => liftRoom(q, n, seeded(91 + n * 7))), riders = [[folk.robe([0x6a4fae, 0x2f7f86, 0xb7683c][n]), soft(3, 3, .5), -22, .3, 20, 2.2], [folk.robe(0xd9c49a, true), soft(3, 3, .5), -17, .3, 17, -1]]; for (const [a] of l.turns) for (const e of [[-34, -34], [34, -34], [-34, 34], [34, 34]]) cloud(a + 4.5, [l.x + e[0], l.y + 1, l.z + e[1]], 9, 2.6, 1.2, 4);
    each(t => { let up = 0, turn = 0; for (const [a, d] of l.turns) { up = Math.max(up, Math.min(ease(lapse(t, a, 1.5)), 1 - ease(lapse(t, a + 3.2, 1.3)) ** 1.6)); turn += d * ease(lapse(t, a + 1.2, 2.1)); } T1.place(id, J.set([l.x, l.y + 40 * up + (up > .9 ? .5 * sin(t * 3) : 0), l.z]).spin(turn * pi / 2)); riders.forEach(([who, dark, u, v, w, a], i) => { K.copy(J).move(u, v, w).spin(a); T1.place(dark, K); folk.walk(who, K, .98 + .05 * i, 'stand', t / 60 * (13 + i) + i * .3); }); }); yield; }
  // stairs that swing from one landing to the next, with whoever happens to be on them
  for (const [n, w] of SWINGS.entries()) { const id = T1.cast(q => { const c = n ? 0xe9d6b2 : C.pale; q.put(cyl(18), C.brass, 0, 9.4, 0, 7.4, 1.6, 7.4); for (let i = 0; i < 12; i++) q.to(0, 0, 0, i * TAU / 12).box(C.brass, 0, 9.4, 7.6, 1.8, 1.6, 1.8, 0); for (let i = 0; i < 9; i++) { q.box(c, 0, 9.4 + i * 2.55, 7 + i * 3.05, 12, 2.55 + 2.4, 3.1, 1); q.box(dim(c, 1.25), 0, 10.7 + 2.55 / 2 + i * 2.55, 7 + i * 3.05 - 1.4, 12.4, .5, 1, 0); } for (const e of two) slope(q.to(e * 5.4, 11.6, 5.6), 20.4, 24.6, c); q.rod(C.brass, [0, 0, 0], [0, 20, 0], 1.6, 8); q.gem(n ? 0xb79bff : 0x9df5ea, 0, 22.4, 0, 2, 3, 2, 230); }), riders = (n ? [[0, 21.6, 18, .3, robes[3]]] : [[0, 21.6, 18, .3, robes[0]], [1, 16.6, 12, 0, robes[4]]]).map(p => [...p, folk.robe(p[4], n), soft(3, 3, .5)]);
    each(t => { const k = ease(lapse(t, w.on, 4)) * (1 - ease(lapse(t, w.off, 4))), j = sin(clamp(during(t, w.on, w.on + 4, .2) + during(t, w.off, w.off + 4, .2)) * t * 30) * .004; T1.place(id, J.set([w.x, F1, w.z]).spin(lerp(w.a, w.b, k) + pi / 2 + j)); riders.forEach(([u, v, z, a, , who, dark], i) => { K.copy(J).move(u, v, z).spin(a); T1.place(dark, K); folk.walk(who, K, 1, 'stand', t / 60 * (12 + i) + i * .4); }); }); }
  // the floor whose tiles turn over, one way through on top, another underneath. A ripple runs across it from corner to corner
  { const [A, B] = PATHS, joins = (P, i, k) => { const n = P.findIndex(p => p[0] === i && p[1] === k); return n < 0 ? null : [P[n - 1] || [i, 10], P[n + 1] || [i, -1]].map(p => [p[0] - i, p[1] - k]); };
    for (let i = 0; i < 6; i++) for (let k = 0; k < 10; k++) { const id = T1.cast(q => { q.box(C.sand, 0, 0, 0, 11.3, 1.5, 11.3, 1); for (const [g, P, base, line, trimc] of [[q, A, (i + k) & 1 ? 0xf6ead0 : 0xe8d4ae, 0x1f9d9d, 0x1f6d72], [q.roll(pi), B, (i + k) & 1 ? 0x6a54a6 : 0x55438d, 0xffcf6a, 0xb98a3e]]) { g.box(base, 0, .85, 0, 10.6, .3, 10.6, 2, 0, 'n'); const on = joins(P, i, k); if (on) { g.box(line, 0, 1.05, 0, 4, .3, 4, 0, 130, 'n'); for (const [a, b] of on) g.box(line, a * 3.7, 1.05, b * 3.7, a ? 3.6 : 4, .3, b ? 3.6 : 4, 0, 130, 'n'); } else g.box(dim(trimc, 1), 0, 1.02, 0, 3, .2, 3, 0, 0, 'n'); } });
      const x = -198 + i * 12, z = -102 + k * 12, wait = (i + (9 - k)) * .2, spun = (i * 7 + k * 3) % 11; each(t => { const a = lapse(t, 9 + wait, 1), b = lapse(t, 40 + wait, 1), c = spun < 3 ? lapse(t, 25 + spun * .5, 1) : 0, up = sin(pi * a) + sin(pi * b) + sin(pi * c); T1.place(id, J.set([x, F1 - .75 + up * 8, z]).lean(pi * (ease(a) + ease(b)) + TAU * ease(c))); }); } yield; }

  // the boulder, three times round its road every minute, and the one who runs before it
  const TURNS = round(LANE_LONG * 3 / 8.2 / TAU) * TAU / 3, roll = t => t / 60 * 3 * LANE_LONG - 105, rock = T1.shadow(T1.cast(q => { const g = once('rock', () => { const g = new T.IcosahedronGeometry(1, 3), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const v = [a.getX(i), a.getY(i), a.getZ(i)], k = 1 + .035 * sin(v[0] * 9 + v[1] * 4) * cos(v[2] * 8 - v[1] * 3); a.setXYZ(i, ...v.map(n => n * k)); } g.computeVertexNormals(); return g; }); q.put(g, 0xd6c4a2, 0, 0, 0, 8.2, 8.2, 8.2, 0, 0, 0, 1); for (const [a, b] of [[0, 0], [pi / 2, 0], [0, pi / 2]]) q.put(ring(.05, 26), 0x4fd3cb, 0, 0, 0, 8.2, 8.2, 8.2, a, b, 0, 0, 120); }), 1, 1, 0), rockDark = T1.shadow(T1.cast(() => {}), 9, 9, .8, .4);
  each(t => { const q = roll(t), a = onLane(q); T1.place(rockDark, J.set(a.p, a.up, a.go)); T1.place(rock, J.move(0, 8.6, 0).nod(q / LANE_LONG * TURNS % TAU)); });
  const darks = HEROES.map(() => soft(3.4, 3.2, .6)), act = (n, f) => each(t => { const a = f(t); if (a && (a.up?.[1] ?? 1) > .99) { let sum = 0, last = atan2(a.go[0], a.go[2]), first = last; for (let i = 1; i < 6; i++) { const b = f(t - i * .045); if (!b || (b.up?.[1] ?? 1) < .99) break; let d = atan2(b.go[0], b.go[2]) - last; d -= round(d / TAU) * TAU; last += d; sum += last - first; } if (sum) { first += sum / 6; a.go = [sin(first), 0, cos(first)]; } } const id = darks[n]; if (!a) T1.hide(id); else { J.set(a.p, a.up, a.go); if (a.dark === false) T1.hide(id); else T1.place(id, a.high ? K.copy(J).size(1 - a.high / 60).move(0, -a.high, 0) : J); if (a.spin) J.spin(a.spin); if (a.nod || a.lean) { J.move(0, 5.6, 0); if (a.nod) J.nod(a.nod); if (a.lean) J.lean(a.lean); J.move(0, -5.6, 0); } if (a.size) J.size(a.size); } folk.hero(n, a, f, t, J); });   // whoever turns about takes a quarter of a second over it
  yield;
  act(0, t => { if (t < 2) return walk(t, [[.2, -110, F3 - 12, -168], [.7, -110, F3 + .5, -167], [1.2, -104, F3, -160], [2, ...onLane(roll(2) + 52).p]]); if (t < 13.4) { const q = roll(t) + lerp(52, 30, ease(lapse(t, 2, 6))) + 8 * ease(lapse(t, 11, 2)), a = onLane(q, 2 * sin(t * 2 - 4)); return { ...a, gait: q, v: 33, arms: .35 + .25 * sin(t * 7) }; }
    const a = onLane(roll(13.4) + 38), x = a.p[0], z = a.p[2]; if (t < 14.5) return { p: thrown(t, 13.4, 14.5, a.p, [x - 14, 0, z + 27], 9), go: [-1, 0, 1], nod: lapse(t, 13.5, .9) * TAU, flail: t * 14, high: 1 }; if (t < 17) return { p: [x - 14, 0, z + 27], go: [.3, 0, -1], lean: sin(t * 5) * .12, arms: .2 + .5 * during(t, 15, 16.4, .3) }; return walk(t, [[17, x - 14, 0, z + 27], [20, 6, 0, -83], [20.6, 2, .5, -84], [21.2, 1, -12, -84]]); });
  cloud(14.4, [onLane(roll(13.4) + 38).p[0] - 14, 1, onLane(roll(13.4) + 38).p[2] + 27], 6, 1.8);

  // the stair-bridge that is no stair-bridge: its upper half rises, and comes down on its lower half like a jaw
  {
    each(t => { const wake = during(t, 12.4, 19.6, .7, .8), open = 1.25 * ease(lapse(t, 13.2, .9)) * (1 - ease(lapse(t, 18.6, 1.5))), shut = lapse(t, 14.75, .28) ** 2 * (1 - ease(lapse(t, 17.6, .8))), chew = shut * (.22 * abs(sin(clamp(t - 15.3, 0, 2.1) * pi * 2.4 / 1.0)) * (t < 17.4 ? 1 : 0)), phi = lerp(open, 2.93, shut) - chew, shake = during(t, 12.2, 13.4, .3) * sin(t * 47) * .25, gulp = 1 + .1 * sin(pi * lapse(t, 17.1, .7));
      const lick = Math.max(during(t, 13.7, 14.9, .45, .2), during(t, 17.9, 19.4, .5, .5)), blink = lapse(t, 15, .3) * (1 - lapse(t, 15.8, .4)); folk.bite(J.set([BITE[0] + shake, BITE[1], BITE[2]]), { open: phi, wake, gulp, lick, lids: wake * (1 - blink), t }); });
    const stand = [52, F1 + 7.8, 121]; act(1, t => t < 12.5 ? walk(t, [[4.6, 48, F1 - 12, 190], [5.1, 48, F1 + .5, 189], [10.4, 52, F1 + .3, 133], [12.4, ...stand], [12.5, ...stand]]) : t < 14.95 ? { p: stand, go: [0, 0, t < 13.3 ? -1 : -1], arms: ease(lapse(t, 13.2, .4)), flail: t > 13.5 ? t * 15 : 0, high: t > 13.4 ? abs(sin((t - 13.4) * 6)) * 2.4 : 0, lean: .12 * sin(t * 9) } : null);
    cloud(15.02, [52, F1 + 9, 123], 13, 3, 1.4); cloud(18.0, [52, F1 + 12, 131], 5, 2.2, 1.6, 6); }

  // the floor that drops
  { const doors = two.map(e => T1.cast(q => { for (let i = 0; i < 4; i++) q.box(i & 1 ? 0xdcc194 : 0xe9d2a8, -e * (2.25 + i * 4.5), -.5, 0, 4.4, 1, 59.6, 2); for (const z of [-22, 0, 22]) q.box(C.iron, -e * 9, .15, z, 17.6, .6, 2, 0); q.rod(C.iron, [0, -.4, -30], [0, -.4, 30], .9, 7); })), fall = t => ease(lapse(t, 23.4, .35)) * (1 - ease(lapse(t, 28, 1.6)));
    each(t => { const k = fall(t), b = k > .98 ? .06 * Math.exp(-(t - 23.7) * 2) * sin((t - 23.7) * 16) : 0; two.forEach((e, i) => T1.place(doors[i], J.set([168 + e * 18, F1, 36]).lean(e * -1.45 * (k + b)))); });
    HEAP.forEach(([x, z, a], i) => each(t => folk.lie(9 + i, fall(t) > 0 && J.set([168 + x, F1 - 19.1, 36 + z]).spin(a).nod(-pi / 2 + .06 * (i % 3)), i)));   // those who never got up again
    for (let n = 0; n < 9; n++) { const x = 168 + ((n * 5) % 9 - 4) * 3.4, z = 14 + n * 5.6, turn = r() * TAU;
      each(t => { const up = during(t, 23.2, 29.4, .6, 1.2), y = F1 - 20 - 3.4 * (1 - up) + up * abs(sin(t * 5 + n)) * 1.5; J.set([x, y, z]).spin(turn + .3 * sin(t * TAU / 10 + n)).lean(lerp(.5, .1 * sin(t * 6 + n), up)); folk.dead(n, J, up, t); }); }
    const way = (dx, late) => [[18.6 + late, 168 + dx * .3, F1 - 12, 98], [19.1 + late, 168 + dx * .3, F1 + .5, 97], [20.4 + late, 168 + dx * .4, F1, 84], [22.6 + late, 168 + dx, F1, 42 + late * 14], [23.5, 168 + dx, F1, 41 + late * 14]];
    act(2, t => t < 23.5 ? walk(t, way(-6, 0)) : t < 24.5 ? { p: [162, lerp(F1, F1 - 19, lapse(t, 23.5, .8) ** 2), 41], go: [0, 0, -1], arms: 1, flail: t * 16, dark: false } : t < 28.8 ? { p: [162, F1 - 19 + 2.6 * abs(sin(t * 5)), 41], go: [sin(t * 2), 0, cos(t * 2)], arms: 1, flail: t * 9, nod: -.3, dark: false } : null);
    act(3, t => t < 23.5 ? walk(t, way(7, .5)) : t < 24.4 ? { p: thrown(t, 23.5, 24.3, [175, F1, 48], [176, F1, 73], 11), go: [0, 0, 1], arms: 1, flail: t * 15, high: 1 } : t < 26 ? { p: [176, F1, 73], go: [-.2, 0, -1], lean: .1 * sin(t * 8), arms: .5 } : walk(t, [[26, 176, F1, 73], [26.6, 170, F1, 84], [27.3, 168, F1 + .5, 97], [27.9, 168, F1 - 12, 98]]));
    cloud(24.3, [162, F1 - 17, 41], 8, 2.2); cloud(29.5, [168, F1, 36], 14, 1.8, 1.1, 6); }

  // the passage of faces, and the hands between them
  { each(t => { HEADS.forEach((x, n) => { const eat = n === 2 ? during(t, 31.6, 34.2, .3, .8) : 0, puff = n === 2 ? sin(pi * lapse(t, 32.6, .9)) * .12 : 0; const talk = .10 + .10 * sin(TAU * (t / 6 + n * .23)) * sin(TAU * (t / 4 + n * .4)), chew = n === 2 ? during(t, 32.7, 34.6, .2, .5) * .16 * (1 + sin(t * 11)) : 0, busy = n === 2 ? Math.max(eat, during(t, 32.7, 34.6, .2, .5)) : 0; folk.talk(n, J.set([x, F3, -251]).move(0, 0, -1 + .9 * sin(TAU * (t / 10 + n / 5)) + 3.4 * eat).size(1 + puff, 1 + puff * .5, 1), lerp(talk, lerp(.5, chew, lapse(t, 32.3, .3)), busy)); });
      GRABS.forEach((x, n) => { const near = during(t, 27 + (84 - x) / 96 * 2.6 - .5, 27 + (84 - x) / 96 * 2.6 + 1.6, .5), idle = .28 + .22 * sin(TAU * (t / 6 + n * .37)), out = n === 3 ? Math.max(near * .8, during(t, 29.4, 32.2, .35, .5)) : Math.max(idle, near); let turn = .35 * sin(TAU * (t / 5 + n * .21)); if (n === 3) turn = lerp(turn, -1.0 * ease(lapse(t, 30.7, 1)), during(t, 29.4, 32.4, .3, .5)); folk.grab(n, J.set([x, F3 + 11, -251]).spin(turn).nod(.12 + .16 * sin(TAU * (t / 4 + n * .3))).move(0, 0, -15 + 16 * out)); }); }); yield;
    act(4, t => t < 29.6 ? walk(t, [[24.8, 122, F3 - 12, -240], [25.3, 121, F3 + .5, -240], [28.7, 0, F3, -238], [29.6, -12, F3, -236]], { arms: .3 }) : t < 32.2 ? (() => { const k = ease(lapse(t, 30.7, 1)), a = .0 - 1.0 * k, g = 15 * (1 - .75 * ease(lapse(t, 31.5, .6))); return { p: [-12 + sin(a) * g * 1.5 - 5 * ease(lapse(t, 31.5, .6)), F3 + 8 * ease(lapse(t, 29.7, .8)) - lapse(t, 29.6, .3), -251 + cos(a) * g], go: [0, 0, 1], flail: t * 17, arms: .8, lean: .3 * sin(t * 6), dark: false, size: 1 - .5 * lapse(t, 31.8, .4) }; })() : null); cloud(33.2, [-36, F3 + 8, -236], 6, 2, 1.5, 6); }

  // the bull. It breaks through four walls after somebody, roars, and walks home through the holes; the walls mend behind it
  { const dark = soft(11, 10, .7);
    each(t => { const x = bullX(t), go = t < 42 ? 0 : t < 43 ? ease(t - 42) : t < 53.5 ? 1 : 1 - ease(t - 53.5), rush = during(t, 29.5, 37.2, .8, .5), roar = Math.max(during(t, 28, 29.6, .5), during(t, 37.8, 41.4, .5)), stamp = t > 28 && t < 30 ? Math.max(0, sin((t - 28) * 7)) * .8 : 0, speed = abs(bullX(t + .02) - bullX(t - .02)) / .04;
      // seven paces to the far end, twelve home, and one on the spot to turn about
      const charge = t > 29.9 && t < 37.3, home = t > 43 && t < 53.5, turns = t < 43 ? during(t, 41.95, 43.05, .15) : during(t, 53.45, 54.55, .15);
      T1.place(dark, J.set([x, F3, -192], [0, 1, 0], [-1, 0, 0]).spin(go * pi)); folk.minotaur(J, { u: charge ? (166 - x) / 288 * 7 : home ? (x + 122) / 288 * 12 : (t < 43 ? t - 42 : t - 53.5) * 1.5, pace: charge ? 288 / 7 : home ? 288 / 12 : 3, v: charge ? speed : home ? 27 : 14, moving: charge ? during(t, 30, 37.25, .35, .3) : home ? 1 : turns, rush, roar, stamp, look: (1 - rush) * .25 * sin(TAU * t / 7.5), t }); });
    for (const x of BREAKS) { const hit = brokenAt(x), mend = mendAt(x); cloud(hit, [x - 4, F3 + 6, -192], 13, 3.6, 1.5, 9); cloud(mend + 2.5, [x, F3 + 2, -192], 9, 2, 1, 5);
      for (let c = 0; c < 4; c++) for (let h = 0; h < 5; h++) { if (h < 3 && (c === 1 || c === 2)) continue; const id = T1.cast(q => { q.box(pick(STONE, r), 0, 0, 0, 4.4, 3.46, 4.16, 1); if (h === 4) q.box(C.pale, 0, 2.3, 0, 5.6, 1.2, 4.2, 0); if (h === 3 && c % 3) q.box(dim(C.sand, .9), 0, -1.5, 0, 5, .8, 4.2, 0); }), home = [x, F3 + 1.75 + h * 3.5, -192 + (c - 1.5) * 4.2], away = [x - 13 - r() * 34, F3 + 2 + (h > 3 ? r() * 2 : 0), -192 + (r() - .5) * 17], high = 6 + r() * 12, long = .75 + r() * .4, roll_ = (r() - .5) * 9, nod = 2 + r() * 7, late = r() * .8 + h * .15;
        each(t => { const out = lapse(t, hit, long), back = ease(lapse(t, mend + late, 1.3)); if (!out || back === 1) { T1.place(id, J.set(home)); return; } const p = back ? home.map((v, i) => lerp(away[i], v, back) + (i === 1 ? sin(pi * back) * 9 : 0)) : [lerp(home[0], away[0], out), lerp(home[1], away[1], out * out) + high * 4 * out * (1 - out), lerp(home[2], away[2], out)]; T1.place(id, J.set(p).nod(nod * out * (1 - back)).lean(roll_ * out * (1 - back))); }); } yield; }
    const quick = t => lerp(58, -128, span(t, 30.7, 36.7)); act(5, t => t < 30.7 ? walk(t, [[28.6, 62, F3 - 12, -192], [29.1, 61, F3 + .5, -192], [29.7, 58, F3, -192], [30.7, 58.01, F3, -192]], { go: [1, 0, 0], arms: ease(lapse(t, 30, .4)) }) : t < 36.95 ? { p: [quick(t), F3, -192], go: [-1, 0, 0], gait: 58 - quick(t), v: 31, arms: .4 + .25 * sin(t * 8) } : t < 39.3 ? { p: thrown(t, 36.95, 39.3, [-128.5, F3 + 1, -192], [HAY[0], F2 + 6, HAY[2]], 46), go: [-.5, 0, 1], nod: lapse(t, 36.95, 2.3) * TAU * 2.25, flail: t * 14, dark: false } : t < 41 ? null : t < 46.6 ? { p: [HAY[0], F2 + lerp(-8, 5, during(t, 41, 46.6, .5, .9)), HAY[2]], go: [sin(t), 0, 1], arms: .8 * during(t, 41.6, 44, .4), lean: .15 * sin(t * 5), dark: false } : null);
    cloud(39.25, [HAY[0], F2 + 5, HAY[2]], 9, 2.4, 1.4); const hay = at(s, ...HAY); hay.put(ball(), 0xd9b04e, 0, 1.5, 0, 9.5, 5.5, 8.5, 0, 0, 0, 3); for (let i = 0; i < 46; i++) { const a = r() * TAU, d = r() * 8.6, y = 6.6 * sqrt(Math.max(0, 1 - d * d / 85)); hay.rod(i % 3 ? 0xe8c566 : 0xc3963a, [cos(a) * d, y - .6, sin(a) * d], [cos(a) * d + (r() - .5) * 5, y + r() * 1.6, sin(a) * d + (r() - .5) * 5], .25, 4); } }

  // the walls with spikes. toAndFro: how far somebody has gone who runs four steps one way and four the other
  { const walls = two.map(e => T1.cast(q => { q.box(0xbf9b70, e * 2.5, 8, 0, 5, 16, 64, 1); q.box(C.pale, e * 2.5, 16.6, 0, 6.4, 1.4, 65, 0); q.box(0x8d3a32, -e * .1, 8, 0, .5, 13, 60, 0); for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) { q.put(cone(6), C.steel, -e * 3.3, 3.4 + k * 4.6, (i - 4) * 6.6 + (k & 1) * 2, 1.25, 6.6, 1.25, 0, 0, e * pi / 2); q.put(cyl(6), C.iron, -e * .3, 3.4 + k * 4.6, (i - 4) * 6.6 + (k & 1) * 2, 1.7, .8, 1.7, 0, 0, pi / 2); } for (const z of [-22, 22]) q.put(cyl(8), C.iron, e * 2.5, .8, z, 1.4, 6, 1.4, pi / 2); })), toAndFro = a => 4 * (2 * round(a / pi) + (round(a / pi) & 1 ? -1 : 1) * sin(a)), shut = t => clamp(.18 * ease(lapse(t, 38.2, .5)) + .3 * ease(lapse(t, 39, .6)) + .52 * lapse(t, 40.2, .5) ** 2) * (1 - ease(lapse(t, 43, 2.4)));
    each(t => { const k = shut(t); two.forEach((e, i) => T1.place(walls[i], J.set([-168 + e * lerp(28, 6.8, k) + (k > 0 && k < 1 ? sin(t * 50) * .12 : 0), F1, 72]))); }); cloud(40.7, [-168, F1 + 12, 72], 15, 2.6, 1.4, 9);
    act(6, t => t < 38.3 ? walk(t, [[34.8, -168, F1 - 12, 121], [35.3, -168, F1 + .5, 120], [36.2, -168, F1, 109], [37.8, -168, F1, 74], [38.3, -168, F1, 73.8]]) : t < 40.65 ? { p: [-168 + sin((t - 38.3) * 7) * 4 * (1 - lapse(t, 40, .5)), F1, 73.8], go: [cos((t - 38.3) * 7) > 0 ? 1 : -1, 0, .3], arms: .5 + .5 * lapse(t, 40, .3), gait: toAndFro((t - 38.3) * 7), v: 28 * abs(cos((t - 38.3) * 7)) * (1 - lapse(t, 40, .5)) } : t < 42.2 ? { p: thrown(t, 40.65, 42.2, [-168, F1, 73.8], [-168, F1 + 17.2, 74], 44), go: [0, 0, 1], nod: lapse(t, 40.65, 1.5) * TAU, flail: t * 15, dark: false } : t < 44.6 ? { p: [-168, lerp(F1 + 17.2, F1, lapse(t, 43.9, .5) ** 2), 74], go: [0, 0, 1], arms: 1, flail: t * 10, lean: .14 * sin(t * 7), dark: false } : walk(t, [[44.6, -168, F1, 74], [46.6, -168, F1, 109], [47.2, -168, F1 + .5, 120], [47.7, -168, F1 - 12, 121]], { arms: .8 })); }
  yield;

  // the axes over the narrow bridge, each at the end of its swing when somebody passes
  { const when = [40.91, 42.37, 43.77, 44.93]; for (const [n, z] of AXES.entries()) { const id = T1.cast(q => { q.rod(C.oak, [0, 1, 0], [0, -30, 0], .9, 7); for (const y of [-4, -17]) q.put(cyl(8), C.brass, 0, y, 0, 1.3, 1.6, 1.3); q.put(cyl(10), C.brass, 0, 0, 0, 2.2, 3.4, 2.2, pi / 2); for (const e of two) { q.put(crescent(), C.steel, 0, -24.5, 0, e, 1, 1); q.put(crescent(), 0xe9f2f7, 0, -24.5, 0, e * 1.06, 1.05, .3, 0, 0, 0, 0, 30); } q.gem(n & 1 ? 0xb79bff : 0x9df5ea, 0, -24.5, 0, 1.3, 2.4, 1.6, 200); }); each(t => T1.place(id, J.set([240, F2 + 35, z]).lean(.95 * cos((t - when[n]) * TAU / 3)))); }
    const p = [[37.4, 240, F2 - 12, 130], [37.9, 240, F2 + .5, 129], [39.4, 240, F2, 101], [40.6, 240, F2, 100.9], [41.4, 240, F2, 88], [42, 240, F2, 87], [42.7, 240, F2, 70], [43.4, 240, F2, 69], [44.1, 240, F2, 52], [44.6, 240, F2, 51], [45.3, 240, F2, 32], [46.6, 240, F2, 12], [47.4, 241, F2, 11.9], [49.6, 243, F2, -25], [52.2, 243, F2, -25.2]];
    act(7, t => t < 52.15 ? walk(t, p, t > 49.6 ? { arms: .35 + .3 * sin(t * 4), go: [-.1, 0, -1] } : {}) : t < 54.1 ? { p: thrown(t, 52.15, 54.1, [243, F2 + 2, -25], [212, -6, 36], 30), go: [-.4, 0, 1], nod: lapse(t, 52.15, 1.9) * TAU * 1.5, flail: t * 14, dark: false } : null); cloud(53.95, [212, 0, 36], 8, 2.4, 1.3, 8, 1); }
  // the sphinx, who lies where nobody can pass
  { const riddle = T1.cast(q => { q.put(ring(.2, 16, pi * 1.45), 0xc79bff, 0, 3, 0, 2.6, 2.6, 2.6, 0, 0, -pi * .5 + .3, 0, 240); q.rod(0xc79bff, [0, .5, 0], [0, -1.6, 0], .55, 6, .5, 0, 240); q.put(bead(), 0xc79bff, 0, -3.4, 0, .8, .8, .8, 0, 0, 0, 0, 240); }), dark = soft(11, 21, .7, .3); each(t => { const care = during(t, 45.5, 55, 1.6, 2), ask = during(t, 49.4, 51.8, .4), hit = ease(lapse(t, 51.75, .5)) * (1 - ease(lapse(t, 52.7, 1.2))), wind = during(t, 51.1, 51.9, .5, .2); J.set(WARD, [0, 1, 0], [1, 0, 0]); T1.place(dark, J); folk.ask(K.copy(J), { care, ask, hit, wind, head: lerp(-.75 + .3 * sin(TAU * t / 15), -1.75, care), t });
      if (ask > .02) T1.place(riddle, Q.copy(J).move(-6, 27 + sin(t * 3), 11).spin(t * 2.4).size(ask)); else T1.hide(riddle); }); }
  // at the middle of the great stairs a cut stone turns, a cube within a cube
  { const outer = T1.cast(q => { for (const a of two) for (const b of two) { q.box(C.brass, a * 7, b * 7, 0, 1, 1, 15, 0); q.box(C.brass, 0, a * 7, b * 7, 15, 1, 1, 0); q.box(C.brass, a * 7, 0, b * 7, 1, 15, 1, 0); } }), inner = T1.cast(q => { q.gem(0x9ff5ec, 0, 0, 0, 5.4, 7.6, 5.4, 235); q.gem(0xc9a8ff, 0, 0, 0, 7, 3.4, 7, 200); }); each(t => { T1.place(outer, J.set(HUB).spin(t * TAU / 30).nod(TAU * t / 20)); T1.place(inner, J.set(HUB).lift(sin(TAU * t / 6)).spin(-t * TAU / 12)); }); s.air.lamp(HUB, L.teal, 1.9, 74); s.air.lamp([0, 112, 0], L.violet, 1.2, 60); s.halo.push([...HUB, 30, L.teal, .5]); }

  // the light that shows where something is about to happen: two of them, taking turns
  s.show = (t, a, b) => { const put = (v, p, k, far) => { v[0] = p[0]; v[1] = p[1]; v[2] = p[2]; v[3] = k; return far; }, run = during(t, 1.6, 13.8, 1, .8), fall_ = during(t, 19.6, 28.6, 1), bull_ = during(t, 29, 40.6, 1), ward = during(t, 41.4, 54.6, 1), bite = during(t, 10.8, 19.6, 1), grab = during(t, 26, 33.6, 1), jaws = during(t, 36.6, 45.4, 1);
    if (run) put(a, onLane(roll(t) + 36).p, run, 0); else if (fall_) put(a, [168, F1, 40], fall_, 0); else if (bull_) put(a, [bullX(t) - 10, F3 + 6, -192], bull_, 0); else put(a, [240, F2 + 4, lerp(100, -34, ease(span(t, 41.4, 48.5)))], ward, 0); if (bite) put(b, [52, F1 + 12, 116], bite, 0); else if (grab) put(b, [lerp(84, -24, ease(span(t, 26, 30.6))), F3 + 6, -238], grab, 0); else put(b, [-168, F1 + 6, 74], jaws, 0); };
  // two who know the turning floor, one for each of its faces
  { const from = (P, back) => { const l = P.map(([i, k]) => [-198 + i * 12, F1 + .4, -102 + k * 12]); return back ? l.reverse() : l; }, time = (t0, t1, line) => { const d = [0]; for (let i = 1; i < line.length; i++) d.push(d[i - 1] + hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2])); return line.map((p, i) => [t0 + (t1 - t0) * d[i] / d[d.length - 1], ...p]); }, N_ = [[-168, F1, -120], [-168, F1, -108]], S_ = [[-168, F1, 12], [-168, F1, 25]];
    for (const [keys, c] of [[time(14, 39.4, [...N_, ...from(PATHS[1], true), ...S_]), 0xb7683c], [time(43.8, 59.6, [...S_.slice().reverse(), ...from(PATHS[0]), ...N_.slice().reverse()]), 0x2f7f86]]) { const id = soft(3, 3, .5), who = folk.robe(c); each(t => { const a = walk(t, keys); if (a) { T1.place(id, J.set(a.p, a.up, a.go)); folk.walk(who, J, 1.1, 'walk', a.gait / (folk.pace * 1.1)); } else { T1.hide(id); folk.gone(who); } }); } }

  // the dust, last of all, for by now it is known when it is wanted
  { const N = 72, puffs = Array.from({ length: N }, (_, i) => T1.cast(q => { const c = i % 3 ? 0xf0e2c6 : 0xdcc7a2; q.put(bead(), c, 0, 0, 0, 1, .85, 1, 0, 0, 0, 3); q.put(bead(), c, .6, .35, .3, .6, .55, .6, 0, 0, 0, 3); })), drops = Array.from({ length: 10 }, () => T1.cast(q => q.put(bead(), 0x8ff0ea, 0, 0, 0, .7, 1, .7, 0, 0, 0, 0, 90))); DUST.sort((a, b) => a[0] - b[0]); let next = 0; const jobs = [];
    for (const [t0, p, wide, big, long, n, wet] of DUST) for (let i = 0; i < n; i++) { const a = r() * TAU, d = wide * (.45 + .55 * r()); jobs.push({ id: wet ? drops[i % 10] : puffs[next++ % N], t0: t0 + r() * .12, long: long * (.75 + r() * .4), p, u: cos(a) * d, w: sin(a) * d, y: 1.5 + r() * wide * (wet ? 1.6 : .55), big: big * (.6 + .7 * r()) * (wet ? .6 : 1), wet }); }
    each(t => { for (const id of puffs) T1.hide(id); for (const id of drops) T1.hide(id); for (const j of jobs) { const k = (t - j.t0) / j.long; if (k <= 0 || k >= 1) continue; const e = 1 - (1 - k) ** 2; T1.place(j.id, J.set([j.p[0] + j.u * e, j.p[1] + (j.wet ? j.y * 4 * k * (1 - k) : j.y * e), j.p[2] + j.w * e]).size(j.big * Math.min(1, k * 8) * (1 - k * k))); } }); }
  return (t, a, b) => { t = (t % LOOP + LOOP) % LOOP; for (const f of steps) f(t); folk.done(); if (a) s.show(t, a, b); };
}

// ---- the larger pieces of carving the timetable asks for
function liftRoom(q, n, r) {
  const c = [C.pale, 0xf1dcb4, 0xe4d9ef][n % 3], hue = [0x7257b8, 0x2f8f92, 0xb8643f][n % 3], glass = [0x2fa3a4, 0x8a6be0, 0x2fa3a4][n % 3]; q.box(C.sand, 0, -4.2, 0, 71, 7.4, 71, 1); q.box(dim(c, 1.1), 0, -.8, 0, 72, 1.5, 72, 0); q.box(dim(C.sand, .85), 0, -9.4, 0, 52, 4, 52, 1); q.box(dim(C.sand, .75), 0, -12.6, 0, 30, 3, 30, 1); q.gem(0xb48cff, 0, -13.6, 0, 9, 4, 9, 210);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) q.box((i + j) & 1 ? mixCol(hue, 0xffffff, .55) : 0xf8ecd2, i * 23, .06, j * 23, 22.4, .5, 22.4, 2, 0, 'n'); q.put(ring(.05, 24, pi * 1.5), glass, 0, .4, 0, 9, 9, 8, pi / 2, 0, 0, 0, 150);
  for (let t = 0; t < 4; t++) { const g = q.to(0, 0, 0, t * pi / 2).to(0, 0, 33.4); arch(g, 18, 15, c, 11, 12.5); for (const e of two) wall(g.to(e * 21, 0, 0), 24, 12.5, c, { inlay: glass }); post(g.to(33.4, 0, 0), 17, c, 6); g.to(33.4, 0, 0).gem(glass, 0, 21, 0, 1.7, 2.8, 1.7, 220); }
  wall(q.to(-11.5, 0, -11.5, pi / 2), 22, 10, c); wall(q.to(11.5, 0, 11.5, pi / 2), 22, 10, c); wall(q.to(11.5, 0, -11.5), 22, 10, c, { inlay: hue }); post(q.to(-11.5, 0, 0), 12, c, 4); post(q.to(11.5, 0, 22), 12, c, 4);
  if (n === 0) { q.to(0, 0, 0).put(cyl(8), c, 22, 1.6, -22, 5, 3, 5); q.gem(0x9ff5ec, 22, 8, -22, 3, 5, 3, 200); } else if (n === 1) { bush(q.to(-22, 0, -22), 11); bush(q.to(22, 0, 22), 9, 0x7a6bb0); } else { q.box(C.oak, 22, 2.4, -22, 9, 1, 6, 0); for (const e of two) q.box(C.oak, 22 + e * 3.6, 1.2, -22, 1, 2.4, 5, 0); }
}
const crescent = () => once('axe', () => { const s = new T.Shape(); s.moveTo(.6, 2.4); s.quadraticCurveTo(5, 3.4, 8, 8.2); s.quadraticCurveTo(12, 0, 8, -8.2); s.quadraticCurveTo(5, -3.4, .6, -2.4); s.closePath(); return new T.ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: true, bevelThickness: .35, bevelSize: .4, bevelSegments: 1, curveSegments: 8 }).translate(0, 0, -.55); });
// ---- the one surface for all of it
const VERTEX = `precision highp float; precision highp int;
  attribute vec4 aN, aC, aF; varying vec3 vP, vN, vL, vM; varying vec4 vC, vF; varying float vFin;
  #ifdef MOVES
  attribute float aPart; uniform highp sampler2D uParts;
  #endif
  void main() { vec3 p = position, n = aN.xyz; vL = p; vM = n; vFin = floor(aN.w * 127.0 / 12.0 + .5); vC = vec4(pow(aC.rgb, vec3(2.2)), aC.a); vF = aF / 16.0;
  #ifdef MOVES
  int r = int(aPart + .5); vec4 a = texelFetch(uParts, ivec2(0, r), 0), b = texelFetch(uParts, ivec2(1, r), 0), c = texelFetch(uParts, ivec2(2, r), 0); p = vec3(dot(a, vec4(p, 1.0)), dot(b, vec4(p, 1.0)), dot(c, vec4(p, 1.0)));
  vec3 k = max(vec3(dot(vec3(a.x, b.x, c.x), vec3(a.x, b.x, c.x)), dot(vec3(a.y, b.y, c.y), vec3(a.y, b.y, c.y)), dot(vec3(a.z, b.z, c.z), vec3(a.z, b.z, c.z))), 1e-6); n /= k; n = vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n));
  #endif
  vP = p; vN = n; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`;
const FRAGMENT = `precision highp float; precision highp sampler3D;
  uniform sampler3D uDay, uGlow; uniform vec3 uLo, uSize, uSun; uniform vec4 uShow[2]; uniform sampler2D uGrain; varying vec3 vP, vN, vL, vM; varying vec4 vC, vF; varying float vFin;
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  void main() { vec3 N = normalize(vN), M = abs(normalize(vM)), c = vC.rgb; float fin = floor(vFin + .5);
    vec2 q = M.y > .7 ? vL.xz : M.x > M.z ? vL.zy : vL.xy; vec2 w = fwidth(q); float far = max(w.x, w.y), near = clamp(1.25 - far * 1.1, 0.0, 1.0);
    float g1 = texture2D(uGrain, q * .0113 + .31).r, g2 = texture2D(uGrain, q * .061).g; c *= (.8 + .4 * g1) * mix(1.0, .86 + .28 * g2, near);
    if (fin == 1.0) { float row = floor(q.y / 4.3); vec2 b = vec2(q.x / 8.6 + .5 * mod(row, 2.0), q.y / 4.3), f = fract(b); float d = min(min(f.x, 1.0 - f.x) * 8.6, min(f.y, 1.0 - f.y) * 4.3); c *= mix(1.0, .9 + .2 * hash(floor(b)), min(1.0, near + .3)); c *= 1.0 - .34 * near * (1.0 - smoothstep(.05, .05 + max(.22, far), d)); }
    else if (fin == 2.0) { vec2 b = (q + 4.0) / 8.0, f = fract(b); float d = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 8.0; c *= mix(1.0, .88 + .22 * hash(floor(b) + 7.0), min(1.0, near + .35)); c *= 1.0 - .3 * near * (1.0 - smoothstep(.05, .05 + max(.2, far), d)); }
    if (vF.z > 0.0) { float e = min(vF.z - abs(vF.x), vF.w - abs(vF.y)), thin = min(vF.z, vF.w); c *= 1.0 + .3 * (1.0 - smoothstep(0.0, .5 + far, e)) * smoothstep(.5, 1.4, thin); }
    vec3 at = (vP + N * 3.3 - uLo) / uSize; vec2 day = texture(uDay, at.xzy).rg; vec4 lamp = texture(uGlow, at.xzy); vec3 l = lamp.rgb * 1.594; l *= l;
    float up = N.y * .5 + .5, sun = day.r * max(dot(N, uSun), 0.0), sky = day.g * day.g * .55 + day.g * .45;
    float heart = mix(.42, 1.0, smoothstep(330.0, 110.0, length(vP.xz + vec2(0.0, 24.0))));   // the sky falls into the hall; the storeys round it are left more to their lamps
    vec3 light = heart * (sun * vec3(1.06, .85, .57) + sky * mix(vec3(.13, .1, .13), vec3(.17, .19, .29), up)) + l * .85 + vec3(.03, .024, .042);
    for (int i = 0; i < 2; i++) { vec3 d = vP - uShow[i].xyz; float k = max(0.0, 1.0 - dot(d, d) / 2700.0); light += uShow[i].w * k * k * vec3(.62, .5, .33) * (.45 + .55 * up) * (.35 + .65 * day.g); }
    gl_FragColor = vec4(c * light + c * vC.a * 2.1, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const SUN = (() => { const v = [-.46, 1, .4], l = hypot(...v); return v.map(k => k / l); })();

// g: where to build; K: the place's kit; the rest is the page's own: the area, the shared clock and noise, the size of glows, the list of things to do every frame, and whether anyone is down here
export function* labyrinth(g, K, { area, clock, grain, fx, animate, running, mist = () => {} }) {
  fetchFigures(FIGURES);
  const X = area.x, Z = area.z - 10, root = new T.Group(), loops = area.outline.map(l => l.map(([x, z]) => [x - X, z - Z])), r = seeded(20261); root.name = 'The labyrinth'; root.position.set(X, 0, Z); g.add(root);
  const within = (x, z) => { let yes = false; for (const l of loops) for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const [ax, az] = l[i], [bx, bz] = l[j]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) yes = !yes; } return yes; }, inside = (x, z, m = 0) => within(x, z) && (!m || (within(x + m, z) && within(x - m, z) && within(x, z + m) && within(x, z - m)));
  const air = new Air([-312, -4, -372], [374, 176, 374], [4.8, 4, 4.8]), s = new Stone(air), T1 = new Troupe(), folk = new Folk(); s.halo = []; s.seats = folk.seats;
  { const [a, , b] = air.lo, d = air.d; for (let k = 0; k < air.n[2]; k++) { let from = null; for (let i = 0; i <= air.n[0]; i++) { const x = a + (i + .5) * d[0], z = b + (k + .5) * d[2], in_ = 1 - 11 / (hypot(x, z) + 1), out = i < air.n[0] && !within(x * in_, z * in_); if (out && from === null) from = i; if (!out && from !== null) { air.fill(a + from * d[0], -4, b + k * d[2], a + i * d[0], SINK, b + (k + 1) * d[2]); from = null; } } if (k % 40 === 39) yield; } }
  yield* storeys(s, r, inside, loops); yield; yield* hall(s, r); yield; yield* wallMaze(s, r); yield; yield* chasm(s, r); yield; yield* rooms(s, r); yield; const step = yield* company(T1, s, r, folk); yield;
  yield* air.light(SUN); const box3 = (data, format, name) => { const t = new T.Data3DTexture(data, air.n[0], air.n[2], air.n[1]); t.format = format; t.type = T.UnsignedByteType; t.minFilter = t.magFilter = T.LinearFilter; t.unpackAlignment = 1; t.name = name; t.needsUpdate = true; return t; };
  const table = new T.DataTexture(T1.table, 3, 512, T.RGBAFormat, T.FloatType); table.needsUpdate = true; const uniforms = { uDay: { value: box3(air.day, T.RGFormat, 'daylight in the labyrinth') }, uGlow: { value: box3(air.glow, T.RGBAFormat, 'lamplight in the labyrinth') }, uLo: { value: new T.Vector3(...air.lo) }, uSize: { value: new T.Vector3(...air.size) }, uSun: { value: new T.Vector3(...SUN) }, uGrain: grain, uParts: { value: table }, uShow: { value: [new T.Vector4(), new T.Vector4()] } };
  const skin = moves => new T.ShaderMaterial({ name: moves ? 'Labyrinth, moving' : 'Labyrinth', defines: moves ? { MOVES: 1 } : {}, uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: false });
  yield; root.add(s.mount('The labyrinth, standing', skin(false))); yield; const live = T1.mount('The labyrinth that moves', skin(true)); live.frustumCulled = false; root.add(live); yield;
  const home = new T.Vector3(); yield* folk.gather(yield* openFigures(FIGURES), root, { uDay: uniforms.uDay, uAir: uniforms.uGlow, uLo: uniforms.uLo, uSize: uniforms.uSize, uSun: uniforms.uSun, uShow: uniforms.uShow, uHome: { value: home } }, clock);
  // the soft dark under whoever walks, on whatever wall they walk
  { const S = T1.shade.filter(a => a[3] > 0), n = S.length, P = new Float32Array(n * 12), D = new Float32Array(n * 12), A = new Float32Array(n * 4), I = new Uint16Array(n * 6); S.forEach(([id, a, b, k, v, u, w], i) => { [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, z], c) => { P.set([u + x * a, v, w + z * b], i * 12 + c * 3); D.set([x, z, k], i * 12 + c * 3); A[i * 4 + c] = id; }); I.set([0, 2, 1, 0, 3, 2].map(k => k + i * 4), i * 6); });
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(P, 3)); geo.setAttribute('aD', new T.BufferAttribute(D, 3)); geo.setAttribute('aPart', new T.BufferAttribute(A, 1)); geo.setIndex(new T.BufferAttribute(I, 1));
    const m = new T.Mesh(geo, new T.ShaderMaterial({ name: 'Labyrinth, under the walkers', transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uParts: uniforms.uParts }, vertexShader: 'precision highp int; attribute vec3 aD; attribute float aPart; uniform highp sampler2D uParts; varying vec3 vD; void main() { vD = aD; int r = int(aPart + .5); vec4 p = vec4(position, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(dot(texelFetch(uParts, ivec2(0, r), 0), p), dot(texelFetch(uParts, ivec2(1, r), 0), p), dot(texelFetch(uParts, ivec2(2, r), 0), p), 1.0); }', fragmentShader: 'varying vec3 vD; void main() { float d = max(0.0, 1.0 - dot(vD.xy, vD.xy)); gl_FragColor = vec4(.06, .03, .07, vD.z * d * d * .95); }' })); m.name = 'Shadows, that moves'; m.frustumCulled = false; m.raycast = () => {}; m.renderOrder = 1; m.userData.keepSep = m.userData.noShadow = true; root.add(m); }
  if (s.halo.length) halos(root, 'Lamps of the labyrinth', s.halo, fx, .55);
  const a_ = [0, 0, 0, 0], b_ = [0, 0, 0, 0], go = seconds => { step(seconds, a_, b_); uniforms.uShow.value[0].fromArray(a_); uniforms.uShow.value[1].fromArray(b_); table.needsUpdate = true; root.updateWorldMatrix(true, false); home.setFromMatrixPosition(root.matrixWorld); }; go(clock.value); animate.push(() => { if (running()) go(clock.value); }); root.userData = { step, table: T1.table, parts: T1.many, folk };
  mist(X + DEEP.x, Z - 30, { n: 46, seed: 3, r0: 4, r1: 34, sz: 3.2, y0: -4, y1: 30, rise: .03, spin: .03, size: 46, alpha: .09, col: [.35, .9, .95] }); mist(X, Z + 10, { n: 60, seed: 5, r0: 10, r1: 110, y0: 4, y1: 150, rise: .012, spin: .02, size: 3, alpha: .5, col: [1, .86, .6] });
  const mark = (n, x, y, z) => K.mark(n, X + x, y, Z + z); mark('hall', 0, 98, 0); mark('wall', 0, 50, -128); mark('mimic', 52, 52, 107); mark('bull', 20, 104, -192); mark('sphinx', 240, 74, -48); mark('shrine', 240, 80, -113); mark('faces', -30, 108, -244); mark('axes', 240, 74, 68); mark('spikes', -168, 42, 72); mark('trap', 168, 30, 36); mark('tiles', -168, 36, -48); mark('liftN', -216, 104, -168); mark('liftE', 168, 40, -72); mark('liftS', 0, 72, 240); mark('swingW', -168, 48, 168); mark('swingE', 168, 48, 168);
}
