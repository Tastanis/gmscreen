// What the Archive's depths are made with (December 2026): simple shapes, a gatherer that packs them into a few large meshes, and the surfaces they are drawn with.
// Lamps are not lights here. Each lamp is worked into the paint of whatever stands near it, once, so a cave full of them costs nothing while you look at it.
import * as T from 'three';

export const TAU = Math.PI * 2, pi = Math.PI, sin = Math.sin, cos = Math.cos, hypot = Math.hypot;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const two = [-1, 1];
export const seeded = n => () => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const memo = new Map(), once = (key, make) => { let g = memo.get(key); if (!g) memo.set(key, g = make()); return g; };

// ---- shapes. The common ones are made once and kept
const flat = g => { const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); return n; };
export const ball = (n = 12) => once('ball' + n, () => new T.SphereGeometry(1, n, Math.ceil(n * .65)));
const cube = () => once('cube', () => new T.BoxGeometry(1, 1, 1)), stone8 = () => once('gem', () => flat(new T.OctahedronGeometry(1)));
const drum = (n, top) => once('drum' + n + ':' + top, () => new T.CylinderGeometry(top, 1, 1, n)), spike = n => once('spike' + n, () => new T.ConeGeometry(1, 1, n));
const ring = (n, thin, arc) => once('ring' + n + ':' + thin + ':' + arc, () => new T.TorusGeometry(1, thin, 6, n, arc));
// a surface from a rule: at(s, t) gives a point, s and t running from 0 to 1
export function sheet(at, ns, nt) {
  const p = [], ix = [], uv = []; for (let i = 0; i <= ns; i++) for (let j = 0; j <= nt; j++) { p.push(...at(i / ns, j / nt)); uv.push(i / ns, j / nt); }
  for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) { const a = i * (nt + 1) + j, b = a + nt + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// a tube along a line of points, r0 thick at the start and r1 at the end
export function tube(points, r0, r1 = r0, seg = 10, sides = 6) {
  const line = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p))), g = new T.TubeGeometry(line, seg, 1, sides, false), at = g.attributes.position, c = new T.Vector3();
  for (let i = 0; i <= seg; i++) { line.getPointAt(i / seg, c); const r = typeof r0 === 'function' ? r0(i / seg) : lerp(r0, r1, i / seg); for (let j = 0; j <= sides; j++) { const k = i * (sides + 1) + j; at.setXYZ(k, c.x + (at.getX(k) - c.x) * r, c.y + (at.getY(k) - c.y) * r, c.z + (at.getZ(k) - c.z) * r); } }
  return g;
}
// a shape turned on a lathe: [[radius, height], ...]
// The outline may be given either way round: it is turned so that its outside is the outside
export function turned(profile, n = 16) {
  const q = [[0, profile[0][1]], ...profile, [0, profile[profile.length - 1][1]]]; let a = 0; for (let i = 0; i < q.length; i++) { const [r, y] = q[i], [s, v] = q[(i + 1) % q.length]; a += r * v - s * y; }
  return new T.LatheGeometry((a < 0 ? [...profile].reverse() : profile).map(p => new T.Vector2(Math.max(p[0], 1e-4), p[1])), n);
}
// a block of stone with its edges cut back by b; the top may be narrower than the foot
export function chunk(w, h, d, b = .4, tx = 1, tz = 1) {
  return once(['chunk', w, h, d, b, tx, tz].map(v => typeof v === 'number' ? Math.round(v * 50) / 50 : v).join(), () => {
    b = Math.min(b, w * .3, h * .3, d * .3); const at = (x, y, z, k) => { const kx = y > 0 ? tx : 1, kz = y > 0 ? tz : 1; return [x * (w / 2 * kx - (k === 0 ? 0 : b)), y * (h / 2 - (k === 1 ? 0 : b)), z * (d / 2 * kz - (k === 2 ? 0 : b))]; }, p = [];
    const tri = (a, c, e) => { const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], out = n[0] * (a[0] + c[0] + e[0]) + n[1] * (a[1] + c[1] + e[1]) + n[2] * (a[2] + c[2] + e[2]); out > 0 ? p.push(...a, ...c, ...e) : p.push(...a, ...e, ...c); };
    const quad = (a, c, e, f) => { tri(a, c, e); tri(a, e, f); };
    for (const s of two) { quad(at(s, -1, -1, 0), at(s, 1, -1, 0), at(s, 1, 1, 0), at(s, -1, 1, 0)); quad(at(-1, s, -1, 1), at(1, s, -1, 1), at(1, s, 1, 1), at(-1, s, 1, 1)); quad(at(-1, -1, s, 2), at(1, -1, s, 2), at(1, 1, s, 2), at(-1, 1, s, 2));
      for (const q of two) { quad(at(s, q, -1, 0), at(s, q, 1, 0), at(s, q, 1, 1), at(s, q, -1, 1)); quad(at(s, -1, q, 0), at(s, 1, q, 0), at(s, 1, q, 2), at(s, -1, q, 2)); quad(at(-1, s, q, 1), at(1, s, q, 1), at(1, s, q, 2), at(-1, s, q, 2)); for (const r of two) tri(at(s, q, r, 0), at(s, q, r, 1), at(s, q, r, 2)); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
  });
}
// a flat outline given a thickness: a leaf of a door, a rune, a blade
export function cut(points, depth, holes = [], curved = 1) {
  const s = new T.Shape(points.map(p => new T.Vector2(...p))); for (const h of holes) s.holes.push(new T.Path(h.map(p => new T.Vector2(...p))));
  return new T.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: curved }).translate(0, 0, -depth / 2);
}
export const archLine = (w, h, point = 0, n = 10) => { const p = [[-w / 2, 0]], y = h - w / 2 * (1 + point); for (let i = 0; i <= n; i++) { const a = pi * (1 - i / n); p.push([cos(a) * w / 2, y + sin(a) * w / 2 * (1 + point * sin(a))]); } p.push([w / 2, 0]); return p; };
// a lump of rock, one of eight
export const lump = i => once('lump' + (i & 7), () => { const r = seeded(77 + (i & 7) * 13), g = new T.IcosahedronGeometry(1, 1), at = g.attributes.position, seen = new Map(); for (let k = 0; k < at.count; k++) { const key = [at.getX(k), at.getY(k), at.getZ(k)].map(v => v.toFixed(3)).join(); if (!seen.has(key)) seen.set(key, .74 + r() * .42); const f = seen.get(key); at.setXYZ(k, at.getX(k) * f, at.getY(k) * f, at.getZ(k) * f); } return flat(g); });
// a six sided crystal standing on y = 0, brightest at its foot and at its point
export const crystal = i => once('crystal' + (i & 3), () => { const r = seeded(5 + (i & 3)), n = 5 + (i & 1), base = [], top = [], tip = [(r() - .5) * .5, 1, (r() - .5) * .5], h = .66 + r() * .14, p = [], glow = [];
  for (let k = 0; k < n; k++) { const a = (k + r() * .4) / n * TAU, q = .85 + r() * .3; base.push([cos(a) * q * .82, 0, sin(a) * q * .82]); top.push([cos(a) * q, h + r() * .1, sin(a) * q]); }
  for (let k = 0; k < n; k++) { const m = (k + 1) % n; p.push(...base[k], ...top[k], ...base[m], ...base[m], ...top[k], ...top[m], ...top[k], ...tip, ...top[m]); glow.push(1, .3, 1, 1, .3, .3, .3, .9, .3); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('glow', new T.Float32BufferAttribute(glow, 1)); g.computeVertexNormals(); return g; });
// a ball of leaves: small bent blades turned outward, darker inside and below
export const leaves = (i, n = 74, long = .34) => once('leaves' + (i & 3) + ':' + n + ':' + long, () => { const r = seeded(900 + (i & 3)), p = [], nn = [], tone = [], a = new T.Vector3(), u = new T.Vector3(), v = new T.Vector3(), up = new T.Vector3();
  for (let k = 0; k < n; k++) { const y = 1 - 2 * (k + .5) / n, q = Math.sqrt(1 - y * y), t = k * 2.39996 + r() * .5, d = .62 + r() * .42; a.set(cos(t) * q, y, sin(t) * q); up.set(r() - .5, r() * .9 - .2, r() - .5).normalize(); u.crossVectors(up, a).normalize(); v.crossVectors(a, u).addScaledVector(a, .45).normalize();
    const w = long * (.5 + r() * .22), l = long * (1 + r() * .5), c = [a.x * d, a.y * d * .86, a.z * d], at = (s, e, o) => [c[0] + u.x * s * w + v.x * e * l + a.x * o, c[1] + u.y * s * w + v.y * e * l + a.y * o, c[2] + u.z * s * w + v.z * e * l + a.z * o], A = at(0, -.7, 0), B = at(1, 0, .05), C = at(0, 1, -.06), D = at(-1, 0, .05);
    p.push(...A, ...B, ...C, ...A, ...C, ...D); const f = (.5 + .5 * clamp((d - .6) * 2.6)) * (.62 + .38 * clamp(a.y + .6)) * (.8 + r() * .4); for (let m = 0; m < 6; m++) { nn.push(a.x * .8, a.y * .8 + .35, a.z * .8); tone.push(f); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nn, 3)); g.setAttribute('tone', new T.Float32BufferAttribute(tone, 1)); return g; });

// ---- the gatherer. Numbers go straight into long arrays; nothing is made per piece
class Heap {
  constructor() { this.P = new Float32Array(3 << 13); this.N = new Float32Array(3 << 13); this.C = new Float32Array(3 << 13); this.G = new Float32Array(1 << 13); this.I = new Uint32Array(3 << 13); this.n = 0; this.i = 0; }
  room(v, k) { while ((this.n + v) * 3 > this.P.length) for (const s of ['P', 'N', 'C', 'G']) { const b = new Float32Array(this[s].length * 2); b.set(this[s]); this[s] = b; } while (this.i + k > this.I.length) { const b = new Uint32Array(this.I.length * 2); b.set(this.I); this.I = b; } }
}
const tones = new Map(), toneOf = c => { let v = tones.get(c); if (!v) { const k = new T.Color(c); tones.set(c, v = [k.r, k.g, k.b]); } return v; };
const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), O = new T.Vector3(), S = new T.Vector3(), D = new T.Vector3(), UP = new T.Vector3(0, 1, 0);
export class Works {
  constructor(name) { this.name = name; this.solid = new Heap(); this.shine = new Heap(); this.runs = []; this.lamps = []; this.halo = []; }
  at(x, y, z, ry = 0, s = 1) { return new Frame(this, new T.Matrix4().compose(O.set(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), S.set(s, s, s)), this.solid); }
  // everything put in while make runs belongs to one moving thing: `tag` is kept with it (what moves and how, or which bone)
  as(tag, make) { const a = [this.solid.n, this.shine.n]; make(); this.runs.push([tag, a, [this.solid.n, this.shine.n]]); }
  get size() { return this.solid.n + this.shine.n; }
}
class Frame {
  constructor(w, m, heap) { this.w = w; this.m = m; this.heap = heap; }
  get l() { return this.lit ??= new Frame(this.w, this.m, this.w.shine); }   // the same place, but what is put there shines
  in(x, y, z, ry = 0, s = 1, rx = 0, rz = 0) { return new Frame(this.w, this.m.clone().multiply(M.compose(O.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(s, s, s))), this.heap); }
  to(x, y, z) { O.set(x, y, z).applyMatrix4(this.m); return [O.x, O.y, O.z]; }
  get scale() { const e = this.m.elements; return hypot(e[0], e[1], e[2]); }
  put(geo, c, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0, glow = 0) {
    const h = this.heap, a = geo.attributes, p = a.position.array, n = a.normal.array, tone = a.tone?.array, own = a.glow?.array, N = a.position.count, ix = geo.index?.array, K = ix ? ix.length : N, [r, g, b] = toneOf(c); h.room(N, K);
    if (rx.isQuaternion) Q.copy(rx); else Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')); M.compose(O.set(x, y, z), Q, S.set(sx, sy, sz)).premultiply(this.m); const e = M.elements, { P, N: V, C, G, I } = h, o = h.n;
    // normals go by the inverse, which for these is each column over its own length squared
    const q0 = 1 / (e[0] * e[0] + e[1] * e[1] + e[2] * e[2] || 1), q1 = 1 / (e[4] * e[4] + e[5] * e[5] + e[6] * e[6] || 1), q2 = 1 / (e[8] * e[8] + e[9] * e[9] + e[10] * e[10] || 1);
    for (let i = 0; i < N; i++) { const k = 3 * i, d = 3 * (o + i), X = p[k], Y = p[k + 1], Z = p[k + 2], u = n[k] * q0, v = n[k + 1] * q1, w = n[k + 2] * q2, t = tone ? tone[i] : 1; P[d] = e[0] * X + e[4] * Y + e[8] * Z + e[12]; P[d + 1] = e[1] * X + e[5] * Y + e[9] * Z + e[13]; P[d + 2] = e[2] * X + e[6] * Y + e[10] * Z + e[14];
      const nx = e[0] * u + e[4] * v + e[8] * w, ny = e[1] * u + e[5] * v + e[9] * w, nz = e[2] * u + e[6] * v + e[10] * w, f = 1 / (hypot(nx, ny, nz) || 1); V[d] = nx * f; V[d + 1] = ny * f; V[d + 2] = nz * f; C[d] = r * t; C[d + 1] = g * t; C[d + 2] = b * t; G[o + i] = glow * (own ? own[i] : 1); }
    const swap = (sx < 0) !== (sy < 0) !== (sz < 0); for (let i = 0; i < K; i++) { const j = swap ? i - i % 3 + 2 - i % 3 : i; I[h.i + i] = o + (ix ? ix[j] : j); } h.n += N; h.i += K; return this;
  }
  block(c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0, glow = 0) { return this.put(cube(), c, x, y, z, w, h, d, rx, ry, rz, glow); }
  chunk(c, x, y, z, w, h, d, b = .4, rx = 0, ry = 0, rz = 0, tx = 1, tz = 1) { return this.put(chunk(w, h, d, b, tx, tz), c, x, y, z, 1, 1, 1, rx, ry, rz); }
  post(c, x, y, z, r, h, n = 10, top = 1, rx = 0, rz = 0) { return this.put(drum(n, top), c, x, y, z, r, h, r, rx, 0, rz); }   // its middle at y
  cone(c, x, y, z, r, h, n = 8, rx = 0, rz = 0) { return this.put(spike(n), c, x, y, z, r, h, r, rx, 0, rz); }
  ball(c, x, y, z, r, sy = r, sz = r, n = 12, glow = 0) { return this.put(ball(n), c, x, y, z, r, sy, sz, 0, 0, 0, glow); }
  gem(c, x, y, z, r, h = r, d = r, ry = 0) { return this.put(stone8(), c, x, y, z, r, h, d, 0, ry, 0); }
  rod(c, a, b, r, n = 6, top = 1) { D.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = D.length(); if (L < 1e-4) return this; const q = new T.Quaternion().setFromUnitVectors(UP, D.multiplyScalar(1 / L)); return this.put(drum(n, top), c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r, L, r, q); }
  beam(c, a, b, w, d = w) { D.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = D.length(); if (L < 1e-4) return this; const q = new T.Quaternion().setFromUnitVectors(UP, D.multiplyScalar(1 / L)); return this.put(cube(), c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, L, d, q); }
  hoop(c, x, y, z, r, thin = .05, rx = pi / 2, ry = 0, n = 28, arc = TAU) { return this.put(ring(n, Math.round(thin * 200) / 200, arc), c, x, y, z, r, r, r, rx, ry); }   // lies flat unless turned; thin is a share of r
  tube(c, points, r0, r1 = r0, seg = 10, sides = 6) { return this.put(tube(points, r0, r1, seg, sides), c); }
  rock(c, x, y, z, a, h = a, d = a, i = 0, ry = i * 1.7, rx = 0) { return this.put(lump(i), c, x, y, z, a, h, d, rx, ry); }
  crystal(c, x, y, z, r, h, i = 0, rx = 0, rz = 0, glow = .7) { return this.put(crystal(i), c, x, y, z, r, h, r, rx, i * 2.1, rz, glow); }
  leaves(c, x, y, z, r, i = 0, sy = r, n = 74, long = .34) { return this.put(leaves(i, n, long), c, x, y, z, r, sy, r, 0, i * 1.3); }
  // a lamp: it lights what stands within `reach`; glow gives it a soft shine of its own to be seen by from far off
  lamp(x, y, z, c, power = 1, reach = 40, glow = 0) { const p = this.to(x, y, z), k = this.scale; this.w.lamps.push([...p, c, power, reach * k]); if (glow) this.w.halo.push([...p, glow * k, c, 1]); return this; }
  halo(x, y, z, size, c, k = 1) { this.w.halo.push([...this.to(x, y, z), size * this.scale, c, k]); return this; }
}

// ---- the surfaces
const GRAIN = `{ float a = texture2D(uGrain, vOwn.xz * .013 + vOwn.y * .011).r, b = texture2D(uGrain, vec2(vOwn.x * .037 + vOwn.y * .009, (vOwn.z + vOwn.y) * .061)).g; diffuseColor.rgb *= mix(vec3(1.0), vec3((.66 + .62 * a) * (.7 + .56 * b)), uRough); }`;
const MOVE = `attribute vec4 aAt, aDo; uniform float uClock;
float mTurn() { return aDo.y * sin(uClock * .55 + aAt.w) + aDo.z * uClock; }
vec3 mSpin(vec3 q) { float a = mTurn(), c = cos(a), s = sin(a); return vec3(c * q.x + s * q.z, q.y, c * q.z - s * q.x); }
vec3 mMove(vec3 p) { vec3 q = p - aAt.xyz; if (aDo.w > 0.0) { float k = fract(uClock * aDo.w + aAt.w); q *= k < .88 ? .15 + .85 * sqrt(k / .88) : max(0.0, 1.0 - (k - .88) * 22.0); }
  else if (aDo.w < 0.0) q *= 1.0 - aDo.w * sin(uClock * .9 + aAt.w); q = mSpin(q); q.y += aDo.x * sin(uClock * .6 + aAt.w * 1.7); return q + aAt.xyz; }\n`;
const BONES = 'uniform mat4 uBone[16]; attribute float aBone;\n';
// kind: '' stands still, 'moves' follows what `as` was told, 'bones' hangs on a golem's bones
export function surfaces(U) {
  const shared = { uGrain: U.uNoise, uClock: U.uTime }, extra = { '': ['', '', ''], moves: [MOVE, 'objectNormal = mSpin(objectNormal);', 'transformed = mMove(transformed);'], bones: [BONES, 'objectNormal = mat3(uBone[int(aBone + .5)]) * objectNormal;', 'transformed = (uBone[int(aBone + .5)] * vec4(transformed, 1.0)).xyz;'] };
  const solid = (kind = '', { rough = 1, polish = 0, bones, both } = {}) => {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: polish ? .38 : .84, name: 'Archive ' + (kind || 'stone'), side: both ? T.DoubleSide : T.FrontSide }), [head, turn, go] = extra[kind];
    m.onBeforeCompile = sh => { Object.assign(sh.uniforms, shared, { uRough: { value: rough }, uPolish: { value: polish } }, bones && { uBone: { value: bones } });
      sh.vertexShader = head + 'attribute vec3 aGlow; varying vec3 vLit, vOwn;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + turn).replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position; vLit = aGlow;\n' + go);
      sh.fragmentShader = 'uniform sampler2D uGrain; uniform float uRough, uPolish; varying vec3 vLit, vOwn;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + GRAIN)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vLit; if (uPolish > 0.0) { float f = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), s = pow(clamp(dot(normal, normalize(vec3(-.35, .8, .5))), 0.0, 1.0), 9.0); totalEmissiveRadiance += uPolish * (diffuseColor.rgb * f * f * .9 + (.25 + diffuseColor.rgb) * s * .5); }'); };
    m.customProgramCacheKey = () => 'archive ' + kind; return m; };
  const shine = (kind = '', { strength = 1.5, bones } = {}) => {
    const m = new T.MeshBasicMaterial({ vertexColors: true, name: 'Archive light ' + kind }), [head, , go] = extra[kind]; m.color.setScalar(strength);
    if (kind) { m.onBeforeCompile = sh => { Object.assign(sh.uniforms, shared, bones && { uBone: { value: bones } }); sh.vertexShader = head + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + go); }; m.customProgramCacheKey = () => 'archive light ' + kind; } return m; };
  return { solid, shine, stone: solid('', { both: true }), light: shine(''), moving: solid('moves', { both: true }), movingLight: shine('moves') };
}

// ---- all lamps of the place, sorted into squares of ground so that a point asks only those that can reach it
export class LampMap {
  constructor(lamps, S = 16) { this.S = S; this.cells = new Map(); const c = new T.Color(); this.A = new Float64Array(lamps.length * 8);
    lamps.forEach((a, n) => { c.set(a[3]); this.A.set([a[0], a[1], a[2], c.r * a[4] * 1.3, c.g * a[4] * 1.3, c.b * a[4] * 1.3, a[5] * a[5], 1 / a[5]], n * 8); for (let i = Math.floor((a[0] - a[5]) / S); i <= (a[0] + a[5]) / S; i++) for (let j = Math.floor((a[2] - a[5]) / S); j <= (a[2] + a[5]) / S; j++) { const key = i * 4096 + j; let l = this.cells.get(key); if (!l) this.cells.set(key, l = []); l.push(n); } }); }
  // what falls on a point with this normal, added to out[o..o+2]
  fall(x, y, z, nx, ny, nz, out, o) { const { A, S } = this, near = this.cells.get(Math.floor(x / S) * 4096 + Math.floor(z / S)); if (!near) return; let R = 0, G = 0, B = 0;
    for (let n = 0; n < near.length; n++) { const w = near[n] * 8, dx = A[w] - x, dy = A[w + 1] - y, dz = A[w + 2] - z, dd = dx * dx + dy * dy + dz * dz; if (dd > A[w + 6]) continue; const d = Math.sqrt(dd), f = 1 - d * A[w + 7], turn = nx * dx + ny * dy + nz * dz, g = f * f * (d < .6 ? 1 : turn > 0 ? .3 + .7 * turn / d : .22); R += A[w + 3] * g; G += A[w + 4] * g; B += A[w + 5] * g; }
    const most = Math.max(R, G, B), hold = most > 1.6 ? 1.6 / most * (1 + .25 * Math.log(most / 1.6)) : 1; out[o] += R * hold; out[o + 1] += G * hold; out[o + 2] += B * hold; }
}
// the gathered pieces become meshes. ground(x, z) says how high the floor lies, for the soft dark at the foot of things
export function* mount(w, root, S, lampMap, { kind = '', solid, shine, ground } = {}) {
  const made = [];
  for (const [which, h] of [['solid', w.solid], ['shine', w.shine]]) { if (!h.n) continue; const n = h.n, g = new T.BufferGeometry(), P = h.P.slice(0, n * 3), N = h.N.slice(0, n * 3), C = h.C.slice(0, n * 3); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('color', new T.BufferAttribute(C, 3)); g.setIndex(new T.BufferAttribute(n > 65535 ? h.I.slice(0, h.i) : Uint16Array.from(h.I.subarray(0, h.i)), 1));
    if (which === 'solid') { g.setAttribute('normal', new T.BufferAttribute(N, 3)); const out = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { if (i % 12000 === 11999) yield; const o = 3 * i, y = P[o + 1]; if (lampMap) lampMap.fall(P[o], y, P[o + 2], N[o], N[o + 1], N[o + 2], out, o); if (ground) { const up = y - ground(P[o], P[o + 2]), d = up > 9 ? 1 : 1 - .55 * Math.exp(-Math.max(up, 0) / 2.4); C[o] *= d; C[o + 1] *= d; C[o + 2] *= d; } const s = h.G[i]; if (s) { out[o] += s; out[o + 1] += s; out[o + 2] += s; } }
      g.setAttribute('aGlow', new T.BufferAttribute(out, 3)); }
    if (kind) { const q = which === 'solid' ? 0 : 1; if (kind === 'bones') { const b = new Float32Array(n); for (const [tag, a, z] of w.runs) b.fill(tag, a[q], z[q]); g.setAttribute('aBone', new T.BufferAttribute(b, 1)); }
      else { const at = new Float32Array(n * 4), go = new Float32Array(n * 4); for (const [m, a, z] of w.runs) for (let i = a[q]; i < z[q]; i++) { at[4 * i] = m.at[0]; at[4 * i + 1] = m.at[1]; at[4 * i + 2] = m.at[2]; at[4 * i + 3] = m.beat || 0; go[4 * i] = m.bob || 0; go[4 * i + 1] = m.sway || 0; go[4 * i + 2] = m.spin || 0; go[4 * i + 3] = m.swell || 0; } g.setAttribute('aAt', new T.BufferAttribute(at, 4)); g.setAttribute('aDo', new T.BufferAttribute(go, 4)); } }
    const m = new T.Mesh(g, which === 'solid' ? solid || (kind ? S.moving : S.stone) : shine || (kind ? S.movingLight : S.light)); m.name = w.name + (which === 'shine' ? ', lights' : '') + (kind ? ', moves' : ''); m.userData.keepSep = m.userData.noShadow = true; m.raycast = () => {}; root.add(m); made.push(m); yield; }
  w.solid = w.shine = null; w.runs = null; return made;
}
