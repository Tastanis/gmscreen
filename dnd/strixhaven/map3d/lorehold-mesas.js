// Lorehold's standing rocks (December 2026): natural arches, windows worn through fins, a few buttes with a skirt of fallen rock, hoodoos under their caps, balanced rocks, boulders at the cliff
// feet, and the scrub that lives between them. All of it is cut from the same beds as the ground (see lorehold-canyons.js), so a band of colour runs on from a cliff into the arch beside it.
// The big ones stand where a survey of the new land found room; the small ones ask room(x, z) first. Nothing here moves and nothing answers the pointer.
import * as T from 'three';
import { strata, bare, room, dip } from './lorehold-canyons.js?v=1';
const { PI, sin, cos, abs, min, max, hypot, floor, sqrt, pow, sign } = Math, TAU = PI * 2, mix = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const hash = (x, y, z) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177); h = Math.imul(h ^ h >>> 13, 1103515245); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const noise = (x, y, z) => { const i = floor(x), j = floor(y), k = floor(z), s = t => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), w = s(z - k), e = (a, b) => mix(hash(i, j + a, k + b), hash(i + 1, j + a, k + b), u); return mix(mix(e(0, 0), e(1, 0), v), mix(e(0, 1), e(1, 1), v), w) * 2 - 1; };
// how far a bed stands out: hard ones proud, soft ones worn back, thin partings between
const proud = (x, y, z) => { const h = y + dip(x, z); return 1 - .13 * step(.1, .4, noise(3.1, h / 13, 7.7)) - .085 * step(.05, .3, noise(9.4, h / 3.7, 1.3)) + .05 * noise(x / 6, h / 3, z / 6); };

export function stone(uNoise) {
  const m = new T.MeshStandardMaterial({ roughness: .9, metalness: 0, vertexColors: false }); m.name = 'Lorehold · bedded sandstone';
  m.onBeforeCompile = s => { s.uniforms.uSandNoise = uNoise;
    s.vertexShader = 'attribute float aShade; varying float vShade; varying vec3 vRockN;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvShade = aShade; { vec3 rn = objectNormal;
#ifdef USE_INSTANCING
rn = mat3(instanceMatrix) * rn;
#endif
vRockN = normalize(mat3(modelMatrix) * rn); }`);
    s.fragmentShader = 'varying float vShade; varying vec3 vRockN; uniform sampler2D uSandNoise;\nfloat sxT(vec2 uv){ return texture2D(uSandNoise, uv).r; }\nfloat sxLedge = 0.;\n' + s.fragmentShader
      .replace('void main() {', strata + '\nvoid main() {')
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ float px = length(fwidth(vSxW)) * .6; vec4 rk = lhRock(vSxW, normalize(vRockN), px, sxLedge); vec2 cu = vec2(vSxW.x * .8 + vSxW.z * .9, vSxW.y); float chip = sxT(cu / 31.), chip2 = sxT(cu.yx / vec2(9., 13.) + .4); vec3 warm = vec3(.43, .112, .030) * (.60 + .8 * chip); diffuseColor.rgb = mix(rk.rgb, warm, .38) * vShade * (.52 + .30 * chip2 + .24 * chip); }')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ vec2 gu = vec2(vSxW.x * .8 + vSxW.z * .9, vSxW.y * 1.2), g = (texture2D(uSandNoise, gu / 41.).gb - .5) * 2.6 + (texture2D(uSandNoise, gu / 13. + .3).gb - .5) * 2.; vec3 rf = (viewMatrix * vec4(g.x * vRockN.z, g.y + sxLedge * .8, -g.x * vRockN.x, 0.)).xyz; normal = normalize(normal + .8 * (rf - dot(rf, normal) * normal)); }'); };
  m.customProgramCacheKey = () => 'lorehold-sandstone-1'; return m;
}
class Pile {
  constructor() { this.p = []; this.s = []; this.t = []; }
  at(x, y, z, s) { this.p.push(x, y, z); this.s.push(s); }
  get n() { return this.s.length; }
  skin(o, rows, n) { for (let j = 0; j < rows; j++) for (let k = 0; k < n; k++) { const a = o + j * n + k, b = o + j * n + (k + 1) % n; this.t.push(a, a + n, b, b, a + n, b + n); } }
  lid(o, n) { let x = 0, y = -1e9, z = 0; for (let k = 0; k < n; k++) { x += this.p[(o + k) * 3] / n; y = max(y, this.p[(o + k) * 3 + 1]); z += this.p[(o + k) * 3 + 2] / n; } const c = this.n; this.at(x, y + .6, z, 1.05); for (let k = 0; k < n; k++) this.t.push(o + k, c, o + (k + 1) % n); }
  mesh(mat, name) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('aShade', new T.Float32BufferAttribute(this.s, 1)); g.setIndex(this.t); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new T.Mesh(g, mat); m.name = name; m.castShadow = m.receiveShadow = true; m.raycast = () => {}; m.matrixAutoUpdate = false; return m; }
}
const lowest = (H, x, z, r) => { let y = H(x, z); for (let k = 0; k < 10; k++) y = min(y, H(x + r * cos(k * TAU / 10), z + r * sin(k * TAU / 10))); return y; };

// a tower with sheer, jointed walls on a cone of its own fallen rock
function butte(q, H, x, z, R, h, turn, seed, skirt = 1.45) {
  const n = 44, rows = 26, o = q.n, y0 = lowest(H, x, z, R * 1.2), long = 1 + .35 * hash(seed, 1, 2);
  for (let j = 0; j <= rows; j++) { const t = j / rows, y = y0 + h * t;
    for (let k = 0; k < n; k++) { const a = k / n * TAU, c = cos(a), s = sin(a), box = 1 / pow(pow(abs(c), 3.4) + pow(abs(s), 3.4), 1 / 3.4);
      const joint = pow(1 - abs(noise(c * 3.1 + seed, s * 3.1, 5.5)), 6), wall = R * box * (.92 + .15 * noise(c * 1.4 + seed, s * 1.4, t * .6)) * (1 - .15 * joint) * (1 - .1 * t);
      const X0 = x + (c * long * cos(turn) - s * sin(turn)) * wall, Z0 = z + (c * long * sin(turn) + s * cos(turn)) * wall, out = proud(X0, y, Z0), foot = max(0, 1 - t / .34), w = out * (1 + (skirt - 1) * pow(foot, 1.25)) * (1 - .3 * step(.955, 1, t)) * (1 + foot * .07 * noise(X0 / 5, y / 5, Z0 / 5));
      const X = x + (X0 - x) * w, Z = z + (Z0 - z) * w; q.at(X, j ? (j < 5 ? max(y, H(X, Z) - 2 + j) : y + 1.6 * noise(X / 9, 2, Z / 9) * step(.9, 1, t)) : min(H(X, Z), y0) - 5, Z, (.72 + .28 * step(0, .2, t)) * (1 - .3 * joint) * (.94 + .1 * noise(X / 7, y / 7, Z / 7))); } }
  q.skin(o, rows, n); q.lid(o + rows * n, n); }
// a slender spire worn into beads by hard and soft beds, most of them still under the cap that has kept the rain off
function hoodoo(q, H, x, z, r, h, seed, cap) {
  const n = 10, rows = 24, o = q.n, y0 = lowest(H, x, z, r * 1.6) - 3, lean = .09 * (hash(seed, 4, 4) - .5) * h, tw = hash(seed, 2, 9) * TAU, oval = .72 + .28 * hash(seed, 6, 6), neck = .72 + .1 * hash(seed, 7, 7);
  for (let j = 0; j <= rows; j++) { const t = j / rows, y = y0 + (h + 3) * t, bead = .78 + .34 * noise(seed, y / 5.2, 3.3) + .2 * noise(seed + 5, y / 2.3, 1.1), top = cap && t > neck + .13;
    const w = r * (top ? 1.05 * (t > .99 ? .5 : t > .95 ? .86 : 1) : (1 + 1.5 * pow(max(0, 1 - t / .42), 2)) * bead * (1 - .4 * t) * (cap && t > neck ? .7 : 1) * (!cap && t > .9 ? .55 : 1));
    for (let k = 0; k < n; k++) { const a = k / n * TAU + tw, e = w * (1 + .3 * noise(cos(a) * 1.5 + seed, y / 7, sin(a) * 1.5) + .16 * noise(cos(a) * 4 + seed, y / 2.5, sin(a) * 4)), X = cos(a) * e, Z = sin(a) * e * oval; q.at(x + X * cos(tw) - Z * sin(tw) + lean * t * t, y + (top ? .5 * noise(X, seed, Z) : 0), z + X * sin(tw) + Z * cos(tw) + lean * .6 * t, (.6 + .4 * step(0, .3, t)) * (top ? 1.1 : 1) * (.78 + .3 * bead)); } }
  q.skin(o, rows, n); q.lid(o + rows * n, n); }
function boulder(q, x, y, z, r, sx, sy, sz, turn, seed) { const n = 12, rows = 8, o = q.n;
  for (let j = 0; j <= rows; j++) { const b = -PI / 2 + PI * (j + (j === 0 ? .12 : j === rows ? -.12 : 0)) / rows; for (let k = 0; k < n; k++) { const a = k / n * TAU, X = cos(b) * cos(a), Y = sin(b), Z = cos(b) * sin(a), e = r * (1 + .2 * noise(X * 1.6 + seed, Y * 1.6, Z * 1.6) + .07 * noise(X * 4 + seed, Y * 4, Z * 4)), u = X * sx * e, v = Z * sz * e; q.at(x + u * cos(turn) - v * sin(turn), y + Y * sy * e, z + u * sin(turn) + v * cos(turn), .8 + .22 * step(-.6, .3, Y)); } }
  q.skin(o, rows, n); q.lid(o + rows * n, n); }
function balanced(q, H, x, z, r, seed) { const y = H(x, z), h = r * 1.5; hoodoo(q, H, x, z, r * .62, h, seed, false); boulder(q, x + r * .12, y + h + r * .58, z, r, 1.25, .78, 1, seed, seed); for (let k = 0; k < 4; k++) { const a = hash(seed, k, 1) * TAU, d = r * (1.4 + hash(seed, k, 2)), X = x + cos(a) * d, Z = z + sin(a) * d, e = r * (.16 + .22 * hash(seed, k, 3)); boulder(q, X, H(X, Z) + e * .3, Z, e, 1.2, .7, 1, a, seed + k); } }
// rock with a hole worn through it. The hole is half an oval; round it, the rock runs out to its own outline, whose corners are squarer for a fin and round for a free-standing arch
function arch(q, H, { x, z, turn, span, rise, hole, head, thick, square = 2.2, off = 0, low = false, seed = 1 }) {
  const rows = low ? 26 : 46, n = low ? 10 : 16, c = cos(turn), s = sin(turn), o = q.n, ground = u => H(x + u * c, z + u * s), yl = ground(-span / 2), yr = ground(span / 2);
  for (let j = 0; j <= rows + 2; j++) { const a = PI * min(rows, max(0, j - 1)) / rows, root = j === 0 || j === rows + 2, C = cos(a), S = max(0, sin(a)), box = 1 / pow(pow(abs(C), square) + pow(S, square), 1 / square), rough = 1 + .1 * noise(a * 2.3 + seed, 1, 2) + .05 * noise(a * 7 + seed, 3, 4);
    const iu = off + hole / 2 * C, iv = head * pow(S, .82), ou = span / 2 * C * box * (1 + (rough - 1) * .5), ov = rise * S * box * rough, base = mix(yr, yl, (1 - ou / (span / 2)) / 2), T2 = thick * mix(1.12, .74, pow(S, .8)) * (1 + .22 * noise(a * 3 + seed, 8, 8));
    for (let k = 0; k < n; k++) { const b = k / n * TAU, R = sign(cos(b)) * pow(abs(cos(b)), .7), A = sign(sin(b)) * pow(abs(sin(b)), .7), mu = (iu + ou) / 2 + (ou - iu) / 2 * R, mv = (iv + ov) / 2 + (ov - iv) / 2 * R; let y = base + mv;
      const wx = x + mu * c, wz = z + mu * s, chip = .9 * noise(wx / 5, y / 4, wz / 5) + 1.8 * noise(wx / 13, y / 9, wz / 13), pr = proud(wx, y, wz), v = A * T2 / 2 * pr + chip * .5 * A + thick * .12 * noise(a * 2 + seed, 5, 5), u = mu + (R > 0 ? 1 : -1) * C * chip * .5, X = x + u * c - v * s, Z = z + u * s + v * c;
      if (root) y = min(H(X, Z), base) - 7; else y += (R > 0 ? 1 : -1) * S * chip * .6; q.at(X, y, Z, (root ? .6 : .8 + .2 * step(0, .4, S)) * (R < -.3 ? .8 : 1)); } }
  q.skin(o, rows + 2, n); }

// what is left of a roof when the canyon below has worn right through: a natural bridge from rim to rim
function bridge(q, H, x, z, turn, span, seed, wide = 17) { const rows = 34, n = 14, c = cos(turn), s = sin(turn), o = q.n, L = span / 2 + 13, y0 = H(x - c * L, z - s * L), y1 = H(x + c * L, z + s * L);
  for (let j = 0; j <= rows; j++) { const t = j / rows * 2 - 1, u = t * L, e = t * t, end = step(.8, 1, abs(t)), rim = mix(y0, y1, (t + 1) / 2), top = rim + 3.5 * (1 - e) - 17 * end * end + 1.6 * noise(u / 14, seed, 2), low = rim - 8 - 24 * pow(abs(t), 2.6) - 3 * noise(u / 11, seed, 7), w = wide * (.62 + .55 * e) * (1 + .16 * noise(u / 13, seed, 5));
    for (let k = 0; k < n; k++) { const b = k / n * TAU, R = sign(sin(b)) * pow(abs(sin(b)), .6), A = sign(cos(b)) * pow(abs(cos(b)), .6), y = mix(low, top, (R + 1) / 2), chip = 1.1 * noise(u / 5, y / 4, A * 2 + seed), v = A * w / 2 * proud(x + u * c, y, z + u * s + A * 6) + chip * A + 3 * noise(u / 40, seed, 9); q.at(x + u * c - v * s, y + (R > .5 ? .8 * chip : -chip), z + u * s + v * c, .78 + .24 * step(-.4, .8, R)); } }
  q.skin(o, rows, n); }

// [x, z, turn, across]
const BRIDGES = [[-1830, -664, .39, 74], [-1542, -1387, .79, 74], [-1748, -522, 2.36, 74], [-1451, -492, 2.36, 74], [-583, -841, 2.75, 48], [-1623, -1911, .79, 48], [-1808, -1430, 2.75, 74]];
// [x, z, turn, across, high, hole's width, hole's height, thickness, squareness, hole's offset]
const ARCHES = [[-1722, -677, .5, 66, 66, 38, 48, 15, 2], [-884, -325, .12, 88, 50, 64, 37, 14, 2.3], [-561, -690, -.35, 92, 72, 58, 52, 20, 2.3], [-1426, -355, .2, 62, 64, 36, 46, 15, 2], [-1813, -385, -.2, 70, 56, 44, 41, 15, 2.2], [-1559, -522, .75, 62, 70, 35, 50, 15, 2], [-1832, -1929, .1, 88, 64, 58, 47, 17, 2.2],
  [-600, -778, .3, 82, 48, 26, 22, 17, 5, -10], [-1722, -1486, -.1, 86, 58, 30, 30, 18, 4.5, 8], [-1593, -1808, .5, 78, 52, 24, 24, 16, 5, -12], [-1761, -779, -.6, 76, 50, 27, 25, 16, 4.4, 9]];
// [x, z, radius, height, turn]
const BUTTES = [[-1838, -1696, 26, 96, .4], [-1836, -800, 25, 84, 1.1], [-1352, -1043, 15, 66, .2], [-596, -970, 17, 92, .8], [-1112, -909, 13, 58, .3], [-565, -970, 6.5, 64, 0]];
const HOODOOS = [[-1813, -1873, 30, 28], [-1830, -879, 17, 17], [-583, -897, 18, 25], [-841, -613, 20, 23], [-630, -634, 18, 19], [-1718, -1774, 18, 23], [-1641, -1856, 17, 19], [-1840, -2140, 30, 28], [-1236, -746, 17, 17], [-492, -879, 22, 25], [-1610, -1954, 24, 25], [-1516, -471, 26, 27], [-1688, -368, 18, 19]];
const BALANCED = [[-1671, -1976, 9], [-1623, -1456, 11], [-1834, -2090, 8], [-1537, -1288, 10], [-1481, -376, 9], [-1645, -1344, 8], [-1576, -1920, 7], [-510, -640, 8], [-1262, -651, 5], [-1775, -729, 8]];

export function raiseMesas(scene, { heightAt: H, noise: uNoise, random, low = false }) {
  const root = new T.Group(); root.name = 'Lorehold · arches, buttes and hoodoos'; scene.add(root); const mat = stone(uNoise), piles = new Map(), count = { arches: 0, buttes: 0, hoodoos: 0, boulders: 0, scrub: 0 };
  const pile = (x, z) => { const k = floor(x / 460) + ',' + floor(z / 460); if (!piles.has(k)) piles.set(k, new Pile()); return piles.get(k); };
  ARCHES.forEach(([x, z, turn, span, rise, hole, head, thick, square, off = 0], i) => { arch(pile(x, z), H, { x, z, turn, span, rise, hole, head, thick, square, off, low, seed: 11 + i * 7 }); count.arches++; });
  BRIDGES.forEach(([x, z, turn, span], i) => { bridge(pile(x, z), H, x, z, turn, span, 61 + i * 9, span > 60 ? 19 : 14); count.arches++; });
  BUTTES.forEach(([x, z, R, h, turn], i) => { butte(pile(x, z), H, x, z, R, h, turn, 21 + i * 5); count.buttes++; if (R > 20) butte(pile(x, z), H, x + R * 1.5 * cos(turn), z + R * 1.5 * sin(turn), R * .24, h * .74, turn, 77 + i, 2.6); });
  HOODOOS.forEach(([x, z, R, n], i) => { const r = random(500 + i * 13); for (let k = 0; k < n; k++) { const a = r() * TAU, d = pow(r(), .6) * R, X = x + cos(a) * d, Z = z + sin(a) * d * .7, tall = (1 - .55 * d / R) * (.65 + .6 * r()); if (room(X, Z) < 5) continue; hoodoo(pile(x, z), H, X, Z, 1.5 + 1.5 * tall * r() + .6 * tall, 12 + 34 * tall, 100 + i * 60 + k, r() < .5); count.hoodoos++; } });
  BALANCED.forEach(([x, z, r], i) => balanced(pile(x, z), H, x, z, r, 900 + i * 17));
  for (const [k, q] of piles) root.add(q.mesh(mat, 'Sandstone · ' + k));

  // loose boulders, thickest under the cliffs, and scrub wherever sand has gathered. Both drawn by the hundred, in square lots so the ones out of sight are not drawn
  const lots = new Map(), lot = (kind, x, z) => { const k = kind + floor(x / 460) + ',' + floor(z / 460); if (!lots.has(k)) lots.set(k, { kind, list: [] }); return lots.get(k).list; }, r = random(7411), slope = (x, z) => hypot(H(x + 4, z) - H(x - 4, z), H(x, z + 4) - H(x, z - 4)) / 8;
  const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P = new T.Vector3(), Sc = new T.Vector3();
  for (let i = 0; i < (low ? 9000 : 26000); i++) { const x = -1880 + 1450 * r(), z = -2180 + 2230 * r(), kind = r(), a = r() * TAU, big = r(); if (bare(x, z) < .8 || room(x, z) < 7) continue; const y = H(x, z), sl = slope(x, z);
    if (kind < .5) { let over = 0; for (let k = 0; k < 6; k++) over = max(over, H(x + 26 * cos(k * TAU / 6), z + 26 * sin(k * TAU / 6)) - y); if (sl > 1 || over < 22 && r() > .06) continue; const s = (.8 + 4.6 * big ** 4) * (over > 40 ? 1.25 : 1);
      M.compose(P.set(x, y + s * .12, z), Q.setFromEuler(E.set(r() * .7, a, r() * .7)), Sc.set(s * (1 + .5 * r()), s * (.62 + .4 * r()), s)); lot('rock' + floor(r() * 3), x, z).push(M.clone()); count.boulders++; }
    else { if (sl > .55 || r() > .34) continue; const tree = kind > .84, s = tree ? 2.6 + 2.8 * big : 1 + 1.1 * big; M.compose(P.set(x, y - .15, z), Q.setFromEuler(E.set((r() - .5) * .16, a, (r() - .5) * .16)), Sc.set(s, s * (.8 + .4 * r()), s)); lot(tree ? 'juniper' : 'sage', x, z).push(M.clone()); count.scrub++; } }
  const shapes = { juniper: juniper(random(31)), sage: sage(random(33)) }; for (let k = 0; k < 3; k++) { const q = new Pile(); boulder(q, 0, 0, 0, 1, 1.1, .9, 1, k, 40 + k * 3); const m = q.mesh(mat, ''); const g = m.geometry.toNonIndexed(); g.computeVertexNormals(); shapes['rock' + k] = g; }
  const leaf = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide }); leaf.name = 'Lorehold · juniper and sage';
  for (const { kind, list } of lots.values()) { const m = new T.InstancedMesh(shapes[kind], kind.startsWith('rock') ? mat : leaf, list.length); list.forEach((e, i) => m.setMatrixAt(i, e)); m.name = 'Lorehold · ' + kind; m.castShadow = m.receiveShadow = true; m.raycast = () => {}; m.matrixAutoUpdate = false; m.computeBoundingSphere(); root.add(m); }
  return count;
}
// a juniper: a wrung grey trunk that forks low, and close dark tufts at the ends
function juniper(r) { const p = [], c = [], put = (A, B, C, col) => { p.push(...A, ...B, ...C); for (let k = 0; k < 3; k++) c.push(...col); }, limb = (a, b, w0, w1) => { for (let k = 0; k < 4; k++) { const u = k / 4 * TAU, v = (k + 1) / 4 * TAU, e = (q, t, w) => [q[0] + cos(t) * w, q[1], q[2] + sin(t) * w], col = [.17 + .03 * k, .125 + .02 * k, .09 + .015 * k]; put(e(a, u, w0), e(b, u, w1), e(a, v, w0), col); put(e(a, v, w0), e(b, u, w1), e(b, v, w1), col); } };
  limb([0, -.2, 0], [.1, .42, .04], .13, .085); const tips = []; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + r() * .7, d = .3 + .3 * r(), t = [.1 + cos(a) * d, .72 + .55 * r(), .04 + sin(a) * d]; limb([.1, .4, .04], t, .06, .02); tips.push(t); } tips.push([.1, 1.42, .05]);
  for (const t of tips) for (let k = 0; k < 34; k++) { const a = r() * TAU, b = Math.acos(2 * r() - 1), R = .2 + .19 * r(), n = [sin(b) * cos(a), cos(b), sin(b) * sin(a)], o = [t[0] + n[0] * R, t[1] + n[1] * R * .82, t[2] + n[2] * R], w = .1 + .06 * r(), q = r() * TAU, U = [cos(q) * w, .05 * r(), sin(q) * w], g = (.62 + .5 * r()) * (.72 + .4 * (n[1] * .5 + .5)); put([o[0] - U[0], o[1], o[2] - U[2]], [o[0] + n[0] * .13, o[1] + n[1] * .1 + .1, o[2] + n[2] * .13], [o[0] + U[0], o[1] + U[1], o[2] + U[2]], [.085 * g, .125 * g, .05 * g]); }
  return shape(p, c); }
function sage(r) { const p = [], c = []; for (let k = 0; k < 46; k++) { const a = r() * TAU, d = .5 * r(), h = .45 + .4 * r(), l = .5 + .5 * d, w = .05 + .04 * r(), x = cos(a) * d * .35, z = sin(a) * d * .35, X = cos(a) * l * .8 * (.4 + d), Z = sin(a) * l * .8 * (.4 + d), g = .7 + .5 * r(); p.push(x - sin(a) * w, 0, z + cos(a) * w, X, h, Z, x + sin(a) * w, 0, z - cos(a) * w, X - sin(a) * w * 1.7, h * .55, Z + cos(a) * w * 1.7, X * 1.12, h * 1.05, Z * 1.12, X + sin(a) * w * 1.7, h * .55, Z - cos(a) * w * 1.7); for (let q = 0; q < 6; q++) { const t = (q % 3 === 1 ? 1.15 : .7) * g; c.push(.25 * t, .275 * t, .17 * t); } } return shape(p, c); }
function shape(p, c) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); const n = new Float32Array(p.length); for (let i = 0; i < p.length; i += 3) { const l = hypot(p[i], p[i + 1] - .45, p[i + 2]) || 1; n[i] = p[i] / l; n[i + 1] = (p[i + 1] - .1) / l + .35; n[i + 2] = p[i + 2] / l; } g.setAttribute('normal', new T.BufferAttribute(n, 3)); g.normalizeNormals(); g.computeBoundingSphere(); return g; }
