// The carving bench for the made places of the dead city: shapes are put down one after another, then the soft dark and the light of every lamp
// (with its shadows) are worked out once and written into the points, so the page has nothing left to work out.
import { registerHooks } from 'node:module';
const lib = new URL('../../lib/three/', import.meta.url);
registerHooks({ resolve(id, ctx, next) { if (id === 'three') return { url: new URL('build/three.module.js', lib).href, shortCircuit: true }; if (id.startsWith('three/addons/')) return { url: new URL('examples/jsm/' + id.slice(13), lib).href, shortCircuit: true }; return next(id, ctx); } });
const T = await import('three');
export { T };
export const { sin, cos, PI: pi, sqrt, hypot, min, max, abs, floor, atan2, round, exp } = Math, TAU = pi * 2, two = [-1, 1];
export const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => min(b, max(a, v)), ease = k => { k = clamp(k); return k * k * (3 - 2 * k); }, mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export const seed = n => () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
export const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k], len3 = a => hypot(...a), dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => mul3(a, 1 / (len3(a) || 1)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const col = new T.Color();
export const shade = (c, k) => { col.set(c); return new T.Color(min(1, col.r * k), min(1, col.g * k), min(1, col.b * k)).getHex(); }, blend = (a, b, k) => new T.Color(a).lerp(new T.Color(b), k).getHex();
// what a surface is: MATTE takes light softly, METAL has a gleam, FIRE shines green and beats with the dragon, LAMP shines steadily, SPARK shines when the coils are struck, FLOOR is laid with flagstones, WET is glossy
export const MATTE = 0, METAL = 1, FIRE = 2, LAMP = 3, SPARK = 4, FLOOR = 5, WET = 6, EYE = 7, POOL = 8, FALL = 9;

const memo = new Map(); export const once = (k, make) => { if (!memo.has(k)) memo.set(k, make()); return memo.get(k); };
const B = () => once('box', () => new T.BoxGeometry(1, 1, 1)), D = (n, open) => once('drum' + n + open, () => new T.CylinderGeometry(1, 1, 1, n, 1, !!open)), S = (a, b) => once('ball' + a + b, () => new T.SphereGeometry(1, a, b));
export const curve = pts => new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p)), false, 'centripetal');
// a tube through the points. r: a number, or a function of how far along (0 to 1); flat: how much thinner it is one way; ends closed to a point or rounded by its own radius
export function tube(pts, r, seg = 10, sides = 7, { flat = 1, up = null, twist = 0 } = {}) {
  const line = curve(pts), R = typeof r === 'function' ? r : () => r; line.arcLengthDivisions = seg * 3; const frames = up ? null : line.computeFrenetFrames(seg, false), p = [], ix = [], c = new T.Vector3(), t = new T.Vector3(), n = new T.Vector3(), b = new T.Vector3(), U = up && new T.Vector3(...up);
  for (let i = 0; i <= seg; i++) { line.getPointAt(i / seg, c); if (up) { line.getTangentAt(i / seg, t); b.crossVectors(t, U).normalize(); n.crossVectors(b, t).normalize(); } else { n.copy(frames.normals[i]); b.copy(frames.binormals[i]); } const q = max(.01, R(i / seg)), f = typeof flat === 'function' ? flat(i / seg) : flat;
    for (let j = 0; j < sides; j++) { const a = j / sides * TAU + twist * i / seg, x = cos(a) * q, y = sin(a) * q * f; p.push(c.x + n.x * x + b.x * y, c.y + n.y * x + b.y * y, c.z + n.z * x + b.z * y); } }
  for (let i = 0; i < seg; i++) for (let j = 0; j < sides; j++) { const a = i * sides + j, d = i * sides + (j + 1) % sides; ix.push(a, d, a + sides, d, d + sides, a + sides); }
  for (const e of [0, seg]) { line.getPointAt(e / seg, c); const m = p.length / 3; p.push(c.x, c.y, c.z); for (let j = 0; j < sides; j++) { const a = e * sides + j, d = e * sides + (j + 1) % sides; e ? ix.push(a, d, m) : ix.push(d, a, m); } }
  return solid(p, ix);
}
export function solid(p, ix) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; }
export function sheet(at, ns, nt, thick = 0) { const p = [], ix = [], w = nt + 1; for (let i = 0; i <= ns; i++) for (let j = 0; j <= nt; j++) p.push(...at(i / ns, j / nt)); for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) { const a = i * w + j; ix.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  const one = solid(p, ix), q = one.attributes.normal.array, n = p.length / 3, P = p.map((v, i) => v + q[i] * thick / 2).concat(p.map((v, i) => v - q[i] * thick / 2)), I = ix.slice(); for (let i = 0; i < ix.length; i += 3) I.push(ix[i] + n, ix[i + 2] + n, ix[i + 1] + n);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute([...q, ...q.map(v => -v)], 3)); g.setIndex(I); return g; }
export const turned = (prof, n = 12) => new T.LatheGeometry(prof.map(([r, y]) => new T.Vector2(r, y)), n);
export const extrude = (pts, d, bevel = 0) => { const s = new T.Shape(pts.map(p => new T.Vector2(...p))); return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: !!bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -d / 2); };

// ---- shapes given by a distance: joined softly, cut out, and drawn as a skin of small squares (surface nets)
export const ball = (p, c, r) => { const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2], k = hypot(x, y, z), g = hypot(x / r[0], y / r[1], z / r[2]); return g < 1e-9 ? -min(...r) : k * (k - 1) / g; };
export const cone = (p, a, b, ra, rb) => { const ba = sub3(b, a), pa = sub3(p, a), h = clamp(dot3(pa, ba) / (dot3(ba, ba) || 1)); return hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - lerp(ra, rb, h); };
export const join = (a, b, k) => min(a, b) - max(k - abs(a - b), 0) ** 2 / (4 * k), cut = (a, b, k) => -join(-a, b, k);
export function skin(field, [x0, y0, z0], [x1, y1, z1], s) {
  const nx = Math.ceil((x1 - x0) / s) + 1, ny = Math.ceil((y1 - y0) / s) + 1, nz = Math.ceil((z1 - z0) / s) + 1, F = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), at = (i, j, k) => i + nx * (j + ny * k), P = [], I = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[at(i, j, k)] = field([x0 + i * s, y0 + j * s, z0 + k * s]);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { let n = 0, X = 0, Y = 0, Z = 0; const v = q => F[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2 & 1))];
    for (let a = 0; a < 8; a++) for (const d of [1, 2, 4]) { if (a & d) continue; const fa = v(a), fb = v(a | d); if (fa < 0 === fb < 0) continue; const t = fa / (fa - fb); X += (a & 1) + (d === 1 ? t : 0); Y += (a >> 1 & 1) + (d === 2 ? t : 0); Z += (a >> 2 & 1) + (d === 4 ? t : 0); n++; }
    if (n) { id[at(i, j, k)] = P.length / 3; P.push(x0 + (i + X / n) * s, y0 + (j + Y / n) * s, z0 + (k + Z / n) * s); } }
  const quad = (a, b, c, d, flip) => flip ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const f = F[at(i, j, k)] < 0;
    if (f !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !f);
    if (f !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !f);
    if (f !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !f); }
  const g = new T.BufferGeometry(), N = [], e = s * .4; for (let i = 0; i < P.length; i += 3) { const p = [P[i], P[i + 1], P[i + 2]], n = unit([0, 1, 2].map(a => { const u = p.slice(), v = p.slice(); u[a] += e; v[a] -= e; return field(u) - field(v); })); N.push(...n); }
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}

// ---- the bench. Everything lands in one long list of points; part(n) says which moving piece the next shapes belong to
const M = new T.Matrix4(), MN = new T.Matrix3(), V = new T.Vector3(), E = new T.Euler(), Q = new T.Quaternion(), Y = new T.Vector3(0, 1, 0);
export class Bench {
  constructor(name) { this.name = name; this.P = []; this.N = []; this.C = []; this.K = []; this.M = []; this.I = []; this.kind = MATTE; this.now = 0; this.G = []; this.ghost = 0; this.folk = []; this.big = []; this.limbs = []; this.parts = [{ n: 'still', at: [0, 0, 0] }]; this.lights = []; this.glow = []; this.marks = {}; this.floor = null; this.wild = seed(77); }
  part(name, at, make, more = {}) { if (this.ghost) { make(this.now); return this.now; } const was = this.now; this.now = this.parts.length; this.parts.push({ n: name, at: at.map(v => +v.toFixed(3)), ...more }); make(this.now); this.now = was; return this.parts.length - 1; }
  // a stand-in: what is put down here takes its place, keeps its light off others, and is not in the file. 1: a great body, whose real shape is set down with real(); 2: somebody who stays where they are; 3: somebody who goes about
  stand(g, make) { const was = this.ghost; this.ghost = g; make(); this.ghost = was; }
  // the real ones, out of the figures file: `who` stands in this frame (feet at 0, looking along z, 1.76 tall); o: what they are about (city-crew.js)
  body(who, frame, o = {}) { this.folk.push({ who, m: frame.m.clone(), on: this.now, ...o }); return this.folk.length - 1; }
  real(who, frame) { this.big.push({ who, m: frame.m.clone() }); }
  // a spare limb ('head' | 'arm' | 'leg' | 'hand'): m takes it from the figures file to its place here; it goes with the piece now in hand. where: those in one place share one light
  limb(n, frame, where) { this.limbs.push({ n, on: this.now, m: frame.m.clone(), where }); }
  // a thing one of them carries: drawn in the figure's own measure as the figure was made, hung on one of its bones
  carry(name, i, bone, make) { const q = new Frame(this, this.folk[i].m); this.part(name, q.p(0, 1, 0), () => make(q), { hang: [i, bone] }); return i; }
  within(name, make) { const was = this.now; this.now = this.parts.findIndex(q => q.n === name); make(); this.now = was; }
  // ground that is free: how far (x, z) is from anything lower than a ghoul is tall
  free(top = 7, w = 220, d = 176) { const g = new Uint8Array(w * d), P = this.P, I = this.I; for (let q = 0; q < I.length; q += 3) { const [a, b, c] = [I[q] * 3, I[q + 1] * 3, I[q + 2] * 3]; if (min(P[a + 1], P[b + 1], P[c + 1]) > top) continue; const n = Math.ceil(max(hypot(P[a] - P[b], P[a + 2] - P[b + 2]), hypot(P[a] - P[c], P[a + 2] - P[c + 2]), hypot(P[c] - P[b], P[c + 2] - P[b + 2]))) + 1; for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, y = P[a + 1] + (P[b + 1] - P[a + 1]) * u + (P[c + 1] - P[a + 1]) * v; if (y > top) continue; const x = floor(P[a] + (P[b] - P[a]) * u + (P[c] - P[a]) * v + w / 2), z = floor(P[a + 2] + (P[b + 2] - P[a + 2]) * u + (P[c + 2] - P[a + 2]) * v + d / 2); if (x >= 0 && z >= 0 && x < w && z < d) g[x + w * z] = 1; } }
    return (x, z, r) => { for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { if (i * i + j * j > r * r + 1) continue; const a = floor(x + i + w / 2), c = floor(z + j + d / 2); if (a < 0 || c < 0 || a >= w || c >= d || g[a + w * c]) return false; } return true; }; }
  as(kind, make) { const was = this.kind; this.kind = kind; make(); this.kind = was; }
  put(geo, c, matrix, paint) { const a = geo.attributes.position, b = geo.attributes.normal, ix = geo.index, off = this.P.length / 3, flip = matrix.determinant() < 0; MN.getNormalMatrix(matrix); col.set(c); const r = col.r, g = col.g, l = col.b;
    for (let i = 0; i < a.count; i++) { let k = 1; if (paint) { k = paint(a.getX(i), a.getY(i), a.getZ(i)); if (typeof k === 'object') { this.C.push(k.r, k.g, k.b); k = null; } } if (k !== null) this.C.push(r * k, g * k, l * k); V.fromBufferAttribute(a, i).applyMatrix4(matrix); this.P.push(V.x, V.y, V.z); V.fromBufferAttribute(b, i).applyNormalMatrix(MN); this.N.push(V.x, V.y, V.z); this.K.push(this.kind); this.M.push(this.now); this.G.push(this.ghost); }
    const n = ix ? ix.count : a.count; for (let i = 0; i < n; i += 3) { const q = [0, 1, 2].map(k => off + (ix ? ix.getX(i + k) : i + k)); if (flip) this.I.push(q[0], q[2], q[1]); else this.I.push(...q); } }
  at(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) { return new Frame(this, new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3().setScalar(s))); }
  frame(o, right, up, fwd) { return new Frame(this, new T.Matrix4().makeBasis(new T.Vector3(...right), new T.Vector3(...up), new T.Vector3(...fwd)).setPosition(...o)); }
  // a lamp: its light is worked into everything round it, with shadows. halo: how wide its glow is drawn; fire: it beats green with the dragon's heart
  lamp(p, tint, power, reach, halo = 0, o = {}) { this.lights.push({ p, c: new T.Color(tint), power, reach, ...o }); if (halo) this.glow.push([...p.map(v => +v.toFixed(2)), halo, tint, o.k || 1, o.fire ? 1 : 0, o.part ? this.now : 0]); }
  // everything put down so far is turned about an upright line through (x, z)
  turn(a, x, z, dx = 0, dz = 0) { const c = cos(a), s = sin(a), r = (p, i, o) => { const u = p[i] - (o ? x : 0), w = p[i + 2] - (o ? z : 0); p[i] = u * c + w * s + (o ? x + dx : 0); p[i + 2] = w * c - u * s + (o ? z + dz : 0); }; for (let i = 0; i < this.P.length; i += 3) { r(this.P, i, 1); r(this.N, i, 0); } for (const q of this.parts) { r(q.at, 0, 1); if (q.side) r(q.side, 0, 0); } for (const q of this.lights) r(q.p, 0, 1); for (const q of this.glow) r(q, 0, 1); return p => { const q = p.slice(); r(q, 0, 1); return q; }; }
  // and all of it made larger or smaller about the origin
  scale(k) { for (let i = 0; i < this.P.length; i++) this.P[i] *= k; for (const q of this.parts) q.at = q.at.map(v => +(v * k).toFixed(3)); for (const q of [...this.folk, ...this.big]) q.m.premultiply(new T.Matrix4().makeScale(k, k, k)); for (const q of this.lights) { q.p = q.p.map(v => v * k); q.reach *= k; } for (const q of this.glow) for (let i = 0; i < 4; i++) q[i] *= k; }
  get tris() { return this.I.length / 3; }
}
export class Frame {
  constructor(bench, m) { this.b = bench; this.m = m; }
  p(x, y, z) { return new T.Vector3(x, y, z).applyMatrix4(this.m).toArray(); }
  in(x, y, z, ry = 0, rx = 0, rz = 0, s = 1) { return new Frame(this.b, this.m.clone().multiply(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3().setScalar(s)))); }
  mirror() { return new Frame(this.b, this.m.clone().scale(new T.Vector3(-1, 1, 1))); }
  geo(g, c, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0, paint) { this.b.put(g, c, M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), new T.Vector3(sx, sy, sz)).premultiply(this.m), paint); return this; }
  box(c, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) { return this.geo(B(), c, x, y, z, w, h, d, rx, ry, rz); }
  drum(c, x, y, z, r, h, n = 10, r2 = r) { return this.geo(r2 === r ? D(n) : once('taper' + n + ':' + (r2 / r).toFixed(3), () => new T.CylinderGeometry(r2 / r, 1, 1, n)), c, x, y, z, r, h, r); }
  ball(c, x, y, z, rx, ry = rx, rz = rx, n = 10) { return this.geo(S(n, max(4, round(n * .65))), c, x, y, z, rx, ry, rz); }
  cone(c, x, y, z, r, h, n = 8) { return this.geo(once('cone' + n, () => new T.ConeGeometry(1, 1, n)), c, x, y + h / 2, z, r, h, r); }
  ring(c, x, y, z, r, t, n = 18, rx = 0, ry = 0, arc = TAU, sides = 5) { return this.geo(once('ring' + n + ':' + (t / r).toFixed(3) + ':' + arc + sides, () => new T.TorusGeometry(1, t / r, sides, n, arc)), c, x, y, z, r, r, r, rx, ry); }
  tube(c, pts, r, seg, sides, o = {}) { return this.geo(tube(pts, r, seg, sides, o), c, 0, 0, 0, 1, 1, 1, 0, 0, 0, o.paint); }
  rod(c, a, b, r, n = 6, r2 = r) { const d = sub3(b, a), h = len3(d); if (h < 1e-5) return this; const q = new T.Quaternion().setFromUnitVectors(Y, new T.Vector3(...unit(d))); this.b.put(r2 === r ? D(n) : once('taper' + n + ':' + (r2 / r).toFixed(2), () => new T.CylinderGeometry(r2 / r, 1, 1, n)), c, M.compose(V.set(...mul3(add3(a, b), .5)), q, new T.Vector3(r, h, r)).premultiply(this.m)); return this; }
  beam(c, a, b, w, d = w, roll = 0) { const v = sub3(b, a), h = len3(v); if (h < 1e-5) return this; const f = unit(v), up = abs(f[1]) > .97 ? [0, 0, 1] : [0, 1, 0], x = unit(cross(up, f)), y = cross(f, x), m = new T.Matrix4().makeBasis(new T.Vector3(...x), new T.Vector3(...y), new T.Vector3(...f)).setPosition(...mul3(add3(a, b), .5)); m.multiply(new T.Matrix4().makeRotationZ(roll)); this.b.put(B(), c, m.scale(new T.Vector3(w, d, h)).premultiply(this.m)); return this; }
  chain(c, a, b, r, sag = 0) { const n = max(2, round(len3(sub3(b, a)) / (r * 2.5))), at = t => { const q = mix3(a, b, t); q[1] -= sag * 4 * t * (1 - t); return q; }, g = once('link', () => new T.TorusGeometry(1, .3, 4, 8).scale(.72, 1.25, 1)); for (let i = 0; i < n; i++) { const p = at((i + .5) / n), d = unit(sub3(at((i + 1) / n), at(i / n))), q = new T.Quaternion().setFromUnitVectors(Y, new T.Vector3(...d)); if (i % 2) q.multiply(new T.Quaternion().setFromAxisAngle(Y, pi / 2)); this.b.put(g, c, M.compose(V.set(...p), q, new T.Vector3(r, r, r)).premultiply(this.m)); } return this; }
  lamp(x, y, z, ...a) { this.b.lamp(this.p(x, y, z), ...a); return this; }
}

// ---- light and dark. The room is cut into small cubes that are either full or empty; from every point some rays are sent out into it
export function bake(b, { cell = .5, lo, hi, rays = 40, far = 26, floor = true, quiet, bodies = [] } = {}) {
  const t0 = performance.now(), nx = Math.ceil((hi[0] - lo[0]) / cell), ny = Math.ceil((hi[1] - lo[1]) / cell), nz = Math.ceil((hi[2] - lo[2]) / cell), all = new Uint8Array(nx * ny * nz), empty = new Uint8Array(nx * ny * nz), I = b.I, inv = 1 / cell; let full = all, P = b.P;   // empty: the same without the people, for the light that falls on them
  const set = (x, y, z) => { const i = (x - lo[0]) * inv | 0, j = (y - lo[1]) * inv | 0, k = (z - lo[2]) * inv | 0; if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) { all[i + nx * (j + ny * k)] = 1; if (alone) empty[i + nx * (j + ny * k)] = 1; } }; let alone = true;
  const fill = (I, q) => { const [a, c, d] = [I[q] * 3, I[q + 1] * 3, I[q + 2] * 3], e1 = hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]), e2 = hypot(P[d] - P[a], P[d + 1] - P[a + 1], P[d + 2] - P[a + 2]), n1 = Math.ceil(e1 * inv * 1.5) || 1, n2 = Math.ceil(e2 * inv * 1.5) || 1;
    for (let i = 0; i <= n1; i++) for (let j = 0; j <= n2; j++) { const u = i / n1, v = j / n2; if (u + v > 1.0001) break; set(P[a] + (P[c] - P[a]) * u + (P[d] - P[a]) * v, P[a + 1] + (P[c + 1] - P[a + 1]) * u + (P[d + 1] - P[a + 1]) * v, P[a + 2] + (P[c + 2] - P[a + 2]) * u + (P[d + 2] - P[a + 2]) * v); } };
  for (let q = 0; q < I.length; q += 3) { const K = b.K[I[q]], G = b.G[I[q]], part = b.parts[b.M[I[q]]]; if (G === 1 || G === 3 || K === FIRE || K === LAMP || K === SPARK || K === FLOOR || K === EYE || part.hang || /scatter|path|rail/.test(part.mv?.k)) continue; alone = !G; fill(I, q); }
  alone = true; for (const s of bodies) { P = s.P; for (let q = 0; q < s.I.length; q += 3) fill(s.I, q); } P = b.P;
  const hit = (x, y, z, dx, dy, dz, l) => { const s = cell * .9, n = l / s | 0; for (let i = 0; i < n; i++) { x += dx * s; y += dy * s; z += dz * s; if (y < 0) return floor ? i * s : l; const a = (x - lo[0]) * inv | 0, g = (y - lo[1]) * inv | 0, k = (z - lo[2]) * inv | 0; if (x < lo[0] || z < lo[2] || a >= nx || g >= ny || k >= nz) return l; if (full[a + nx * (g + ny * k)]) return i * s; } return l; };
  const dirs = []; for (let i = 0; i < rays; i++) { const r = sqrt((i + .5) / rays), a = i * 2.39996; dirs.push([cos(a) * r, sin(a) * r, sqrt(1 - r * r)]); }
  const wild = seed(5), light = (x, y, z, X, Y, Z, dark = true) => { const s = abs(Z) > .9 ? [1, 0, 0] : [0, 0, 1], t = unit(cross(s, [X, Y, Z])), u = cross([X, Y, Z], t), o = cell * 1.7, ox = x + X * o, oy = y + Y * o, oz = z + Z * o; let ao = 0; const tw = wild() * TAU, ct = cos(tw), st = sin(tw);
    if (dark) for (const [a0, c0, d] of dirs) { const a = a0 * ct - c0 * st, c = a0 * st + c0 * ct; const l = hit(ox, oy, oz, t[0] * a + u[0] * c + X * d, t[1] * a + u[1] * c + Y * d, t[2] * a + u[2] * c + Z * d, far); ao += l >= far * .97 ? 1 : (l / far) ** 1.1 * .8; }
    let r = 0, g = 0, l = 0, f = 0; for (const q of b.lights) { const dx = q.p[0] - x, dy = q.p[1] - y, dz = q.p[2] - z, d = hypot(dx, dy, dz); if (d > q.reach) continue; const turn = (X * dx + Y * dy + Z * dz) / (d || 1), w = max(0, (turn + .18) / 1.18); if (!w) continue; let seen = 0; const N = q.soft === 0 ? 1 : 5, rad = q.size ?? 1.6;
      for (let i = 0; i < N; i++) { const jx = dx + (wild() - .5) * 2 * rad, jy = dy + (wild() - .5) * 2 * rad, jz = dz + (wild() - .5) * 2 * rad, m = hypot(jx, jy, jz), stop = max(0, m - (q.skip ?? rad + 1)); if (hit(ox, oy, oz, jx / m, jy / m, jz / m, stop) >= stop - cell * 1.5) seen++; }
      const e = q.power * w * (1 - d / q.reach) ** 2 / (1 + d * d / (q.core ?? 60)) * seen / N; if (q.fire) f += e; else { r += q.c.r * e; g += q.c.g * e; l += q.c.b * e; } } return [ao / rays, r, g, l, f]; };
  const n = P.length / 3, O = new Float32Array(n), L = new Float32Array(n * 3), F = new Float32Array(n);
  for (let i = 0; i < n; i++) { if (b.G[i]) continue; if (b.K[i] === FIRE || b.K[i] === LAMP || b.K[i] === SPARK || b.K[i] === FLOOR || b.K[i] === EYE) { O[i] = 1; continue; } const e = light(P[3 * i], P[3 * i + 1], P[3 * i + 2], b.N[3 * i], b.N[3 * i + 1], b.N[3 * i + 2]); O[i] = e[0]; L[3 * i] = e[1]; L[3 * i + 1] = e[2]; L[3 * i + 2] = e[3]; F[i] = e[4]; }
  b.O = O; b.L = L; b.F = F;
  for (const s of bodies) { const m = s.P.length / 3; s.lit = new Float32Array(m * 5); for (let i = 0; i < m; i++) { const e = light(s.P[3 * i], s.P[3 * i + 1], s.P[3 * i + 2], s.N[3 * i], s.N[3 * i + 1], s.N[3 * i + 2]); s.lit.set([e[1], e[2], e[3], e[0], e[4]], 5 * i); }
    // small things close to others (a ring on the slab's edge, a strap) would come out black, for want of cubes small enough: nothing is much darker than what is round it
    const w = cell * 4, room = new Map(), key = (x, y, z) => x + ',' + y + ',' + z, box = i => [0, 1, 2].map(j => Math.floor(s.P[3 * i + j] / w)); for (let i = 0; i < m; i++) { const q = key(...box(i)); let r = room.get(q); if (!r) room.set(q, r = new Float32Array(6)); for (let j = 0; j < 5; j++) r[j] += s.lit[5 * i + j]; r[5]++; }
    const mild = new Map(), round3 = i => { const [x, y, z] = box(i), q = key(x, y, z); let r = mild.get(q); if (!r) { r = new Float32Array(6); for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) for (let d = -1; d < 2; d++) { const o = room.get(key(x + a, y + c, z + d)); if (o) for (let j = 0; j < 6; j++) r[j] += o[j]; } mild.set(q, r); } return r; };
    const out = s.lit.slice(); for (let i = 0; i < m; i++) { const r = round3(i); for (let j = 0; j < 5; j++) out[5 * i + j] = max(s.lit[5 * i + j], .55 * r[j] / r[5]); } s.lit = out; }
  // what falls on one who stands at p: how open it is there, then red, green, blue: from all sides, more from +x, +y, +z
  const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; full = empty; b.round = p => { const S = SIDES.map(d => light(...p, ...d)), out = [(S[0][0] + S[1][0] + S[2][0] + S[4][0] + S[5][0]) / 5]; for (let c = 0; c < 3; c++) { const v = S.map(e => e[1 + c] + [.25, 1, .45][c] * e[4]); out.push(v.reduce((a, q) => a + q) / 6, (v[0] - v[1]) / 2, (v[2] - v[3]) / 2, (v[4] - v[5]) / 2); } return out; };
  for (const q of b.folk) if (!q.lit) q.lit = (q.spots || [new T.Vector3(0, 1.05, 0).applyMatrix4(q.m).toArray()]).map(b.round); full = all;
  if (b.floor) { const { x0, z0, w, d, step } = b.floor, a = round(w / step), c = round(d / step), q = new Float32Array(a * c * 5); for (let j = 0; j < c; j++) for (let i = 0; i < a; i++) q.set(light(x0 + (i + .5) * step, b.floor.y ?? 0, z0 + (j + .5) * step, 0, 1, 0), 5 * (i + a * j)); b.floor.map = q; b.floor.nx = a; b.floor.nz = c; }
  if (!quiet) console.log(b.name, 'tris', b.tris, 'points', n, 'parts', b.parts.length, 'lights', b.lights.length, 'baked in', ((performance.now() - t0) / 1000).toFixed(1) + 's');
}
