// The Sanguine Sluice as it stands in the swamp (December 2026): drowned ruins, with several sluices of blood still running through them from pool to pool. Everything was put up beforehand, stone by
// stone (tools/sluice; plan.mjs there holds every number), and comes down as one file: the stones with their soft dark worked in, the blood and which way it runs, the ground under it all, the trees,
// and every tuft, reed and strand of moss. Here it is only laid out and given its surfaces. The ground is the swamp's own, so the ruins stand in it and not on a slab.
import * as T from 'three';
import { night } from './campus-craft.js';
import { Plant, leafMat } from './woods.js?v=1';
import { tuft, clump, pads } from './cover.js?v=1';
const FILE = './models/sluice-ruins-1.bin.gz', { sin, cos, min, max, floor, ceil, hypot } = Math;

let book = null;
export function contents(buffer) { const v = new DataView(buffer); if (buffer.byteLength < 16 || v.getUint32(0) !== 0x534c5549) return null; const n = v.getUint32(4, true), at = 8 + n, head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n))); return { ...head, take: (Kind, [o, l]) => new Kind(buffer, at + o, l) }; }
// the points of the stones come as steps from one to the next (roll in tools/sluice/make.mjs)
export function unroll(bytes, n, of, Kind) { const out = new Kind(4 * n), wide = Kind.BYTES_PER_ELEMENT === 2; let o = 0; for (let c = 0; c < of; c++) { let v = 0; if (wide) { for (let i = 0, k = c; i < n; i++, k += 4) { const z = bytes[o + i] | bytes[o + n + i] << 8; v = v + (z >> 1 ^ -(z & 1)) << 16 >> 16; out[k] = v; } o += 2 * n; } else { for (let i = 0, k = c; i < n; i++, k += 4) out[k] = v = v + bytes[o + i] & 255; o += n; } } return out; }
export function corners(bytes, n) { const out = new Uint16Array(n); let top = 0; for (let i = 0; i < n; i++) { const d = bytes[i] | bytes[n + i] << 8; out[i] = top - d; if (!d) top++; } return out; }
async function read() {
  if (typeof DecompressionStream === 'undefined') return null; const url = new URL(FILE, import.meta.url).href, r = await fetch(globalThis.fresh?.(url) ?? url); if (!r.ok) throw Error('no ruins');
  const b = new Blob([await r.arrayBuffer()]), m = new Uint8Array(await b.slice(0, 2).arrayBuffer()); return contents(m[0] === 31 && m[1] === 139 ? await new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : await b.arrayBuffer());   // a host may unpack a .gz on its own
}
// asked for as soon as the page starts, together with the ground, with a second try. Without it the ready-made ground's old, empty channels are seen here and nothing else
export const ruins = read().catch(() => read()).catch(() => null).then(b => book = b);

// ---- the ground: where the old works were cut into it, the swamp comes back, shaped round the ruins
export function sculptRuins({ H, pos, nor, col, mat, nx, nz, dx, dz }) {
  if (!book) return; const { ni, nj, x0, z0, step } = book.land, h = book.take(Int16Array, book.land.H), w = book.take(Uint8Array, book.land.W), c = book.take(Uint8Array, book.land.K), n = ni * nj, X = pos[0], Z = pos[2];
  const i0 = max(0, ceil((x0 - X) / dx)), i1 = min(nx - 1, floor((x0 + (ni - 1) * step - X) / dx)), j0 = max(0, ceil((z0 - Z) / dz)), j1 = min(nz - 1, floor((z0 + (nj - 1) * step - Z) / dz));
  was = { H, nx, i0, i1, j0, j1, X, Z, dx, dz, old: new Float32Array((i1 - i0 + 1) * (j1 - j0 + 1)), now: null, out: false }; each((k, n) => was.old[n] = H[k]);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i, u = (pos[k * 3] - x0) / step, v = (pos[k * 3 + 2] - z0) / step, a = min(ni - 2, floor(u)), b = min(nj - 2, floor(v)), p = u - a, q = v - b, m = b * ni + a, at = (A, o) => (A[o + m] * (1 - p) + A[o + m + 1] * p) * (1 - q) + (A[o + m + ni] * (1 - p) + A[o + m + ni + 1] * p) * q, W = at(w, 0) / 255; if (!W) continue;
    H[k] = pos[k * 3 + 1] = H[k] + (at(h, 0) / 32 - H[k]) * W; for (let e = 0; e < 3; e++) { const t = at(c, e * n) / 255; col[k * 3 + e] += (t * t - col[k * 3 + e]) * W; } mat[k * 4 + 2] += (.74 - mat[k * 4 + 2]) * W; }
  for (let j = max(1, j0 - 1); j <= min(nz - 2, j1 + 1); j++) for (let i = max(1, i0 - 1); i <= min(nx - 2, i1 + 1); i++) { const k = j * nx + i, sx = (H[k + 1] - H[k - 1]) / (2 * dx), sz = (H[k + nx] - H[k - nx]) / (2 * dz), il = 1 / hypot(sx, 1, sz); nor[k * 3] = -sx * il; nor[k * 3 + 1] = il; nor[k * 3 + 2] = -sz * il; }
}
// ---- the campus plants itself by chance, and one tree more or less here would move every tree, reed and mushroom planted after it. So it goes by the ground as it was (swapRuins puts that back, and a
// second time takes it away again), and only then does what stands in the ruins' way come out and the rest stand on the ground there is now (settle)
let was = null; const each = f => { const { nx, i0, i1, j0, j1 } = was; for (let j = j0, n = 0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * nx + i, n++); };
export function swapRuins() { if (!was) return; const { H, old } = was; was.now ??= (() => { const a = new Float32Array(old.length); each((k, n) => a[n] = H[k]); return a; })(); was.out = !was.out; each((k, n) => H[k] = (was.out ? old : was.now)[n]); }
export function settle(x, z, room = 0) {   // how much higher the ground is at a spot than it was; null where something of the ruins stands within `room` of it
  if (!was?.now) return 0; const { nx, i0, i1, j0, j1, X, Z, dx, dz, old, now } = was, u = (x - X) / dx - i0, v = (z - Z) / dz - j0, w = i1 - i0 + 1; if (u < 0 || v < 0 || u >= i1 - i0 || v >= j1 - j0) return 0;
  const l = book.land, a = min(l.ni - 1, max(0, Math.round((x - l.x0) / l.step))), b = min(l.nj - 1, max(0, Math.round((z - l.z0) / l.step))); if (room && (was.near ??= book.take(Uint8Array, l.T))[b * l.ni + a] / 4 < room) return null;
  const i = floor(u), j = floor(v), p = u - i, q = v - j, k = j * w + i, at = n => now[n] - old[n]; return (at(k) * (1 - p) + at(k + 1) * p) * (1 - q) + (at(k + w) * (1 - p) + at(k + w + 1) * p) * q;
}
// the trees of the campus's own that may stay: clear of the works and of the trees planted there, and not where the ground has become another kind of ground
export const settleTrees = list => !book ? list : list.filter(t => { const l = settle(t.x, t.z, 4 + 2.6 * t.s); if (l === null || Math.abs(l) > 2.2) return false; t.y += l; return l === 0 || !book.trees.some(e => hypot(e[1] - t.x, e[3] - t.z) < 4 + 3 * (e[4] + t.s)); });
// the squares of the campus map the ruins cover now (tools/sluice/plan.mjs)
export const ruinSquares = () => book?.squares || [];
// what those who work there need to know (sluice-crew.js): their ways, the lamps, the fires and the lit windows round them [x, y, z, red, green, blue, how strong], where the dead lie on the heap, and the middle of it all
export function crewBook() { if (!book?.crew) return null; const lamps = [...book.lamps.map(([x, y, z]) => [x, y, z, 1, .62, .24, .9]), ...book.sparks.map(([x, y, z, size, r, g, b]) => [x, y, z, r, g, b, size > 10 ? 2.6 : 1.4]), ...(book.glows || []).filter(([x, y, z]) => !book.sparks.some(s => hypot(s[0] - x, s[2] - z) < 5)).map(([x, y, z, k]) => [x, y, z, 1, .60, .25, 1.5 * k])], P = book.crew.flatMap(c => c.line || c.stops.flatMap(s => s.way)), lo = [0, 1, 2].map(i => min(...P.map(p => p[i]))), hi = [0, 1, 2].map(i => max(...P.map(p => p[i]))), m = lo.map((v, i) => (v + hi[i]) / 2); return { list: book.crew, lamps, fallen: book.fallen, mid: [...m, hypot(hi[0] - m[0], hi[1] - m[1], hi[2] - m[2]) + 14] }; }
// a wandering light that would hang in the works at the body pit hangs a little further out in the bog instead
export function offYard(x, z) { if (!book?.pit) return [x, z]; const [a, b, r] = book.pit, d = hypot(x - a, z - b), far = r + 46; return d < far ? [a + (x - a) / (d || 1) * (far + d * .3), b + (z - b) / (d || 1) * (far + d * .3)] : [x, z]; }

// the swamp's water, which had been kept out of the old works, stands between the ruins now. Only the shaft at the lower end and the body pit stay dry
export function letWaterIn(data, N, W, D) {
  if (!book) return data; const { x0, z0, x1, z1 } = book.area, l = book.land, w = book.take(Uint8Array, l.W), dry = [book.drain, book.pit], col = x => floor((x + W / 2) / W * N), row = z => floor((D / 2 - z) / D * N);
  for (let j = max(0, row(z1)); j <= min(N - 1, row(z0)); j++) for (let i = max(0, col(x0)); i <= min(N - 1, col(x1)); i++) { const x = (i + .5) / N * W - W / 2, z = D / 2 - (j + .5) / N * D, a = floor((x - l.x0) / l.step), b = floor((z - l.z0) / l.step); if (a < 0 || b < 0 || a >= l.ni || b >= l.nj || w[b * l.ni + a] < 128) continue; data[(j * N + i) * 4 + 3] = dry.some(([a, b, r]) => hypot(x - a, z - b) < r) ? 0 : 255; }
  return data;
}
export const ruinTrees = kind => !book ? [] : book.trees.filter(t => t[0] === kind).map(([, x, y, z, s, ry, rx, rz, r, g, b]) => ({ x, y, z, s, ry, rx, rz, tint: [r, g, b] }));

// ---- old stone. Each face knows its own edges, so its corners are worn round and chipped and the seams go dark; moss comes down from what lies flat and up from the water; the wet dark line at the
// water's edge and the stain where the blood laps are the same height all round. Roots, iron, wood and the lamps' glass are the same drawing
let lichen; const picture = () => { if (!lichen) { lichen = new T.TextureLoader().load(new URL('./images/sluice-lichen.webp', import.meta.url).href); lichen.wrapS = lichen.wrapT = T.RepeatWrapping; lichen.anisotropy = 4; } return lichen; };
const NOISE = 'uniform sampler2D ruNoise; float ruLod = 0.; float ruN(vec2 p){ return texture2D(ruNoise, p).r; } float ruN(vec2 p, float f){ return textureLod(ruNoise, p * f, ruLod + log2(f)).r; }';   // the second one takes its size from the page's own sum (ruLod), which is quicker and may stand in an if
function stoneSurface(U, turning = 0) {   // turning: how small the points of a wheel are; its grain goes round with it instead of staying where it is in the world
  const m = new T.MeshStandardMaterial({ name: 'ruin-stone', color: 0xffffff, roughness: .9, metalness: 0, envMapIntensity: .5 }); m.customProgramCacheKey = () => turning ? 'ruin-wheel-v4' : 'ruin-stone-v4';
  m.onBeforeCompile = s => { s.uniforms.ruNoise = U.uNoise; s.uniforms.ruTime = U.uTime; s.uniforms.ruNight = night; s.uniforms.ruLichen = { value: picture() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aEdge, aKind, aWet; varying vec4 ruE, ruK, ruW; varying vec3 ruP, ruUp;').replace('#include <project_vertex>', '#include <project_vertex>\nruE = aEdge / 64.; ruK = vec4(aKind.x, aKind.yzw / 255.); ruW = aWet; ruP = ' + (turning ? `transformed * ${turning.toFixed(6)} + vec3(11., 40., 7.)` : '(modelMatrix * vec4(transformed, 1.)).xyz') + '; ruUp = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 ruE, ruK, ruW; varying vec3 ruP, ruUp; uniform sampler2D ruLichen; uniform float ruTime, ruNight; ${NOISE} float ruRough = .9, ruMetal = 0., ruRelief = 0., ruGlow = 0., ruOpen = 1.; vec3 ruFire = vec3(0.);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { int kind = int(ruK.x + .5); vec3 n = normalize(ruUp), an = abs(n); vec2 p = an.y > .62 ? ruP.xz : vec2(an.x > an.z ? ruP.z : ruP.x, ruP.y); float px = fwidth(ruP.x) + fwidth(ruP.y) + fwidth(ruP.z), fine = 1. - smoothstep(.35, 1.6, px); ruLod = log2(max(px, 1.e-4) * 128.);
        float a = ruW.z, b = ruN(p, .049), d = px < 5. ? mix(.5, ruN(p, .127), 1. - smoothstep(1.5, 5., px)) : .5, e = fine > 0. ? mix(.5, ruN(p + 1.3, .31), fine) : .5, up = n.y, open = ruK.w, y = ruP.y, bog = ruW.y; vec3 c; ruOpen = open;
        if (kind == 1) { float bark = mix(.5, textureLod(ruNoise, vec2(p.x * .9 + p.y * .4, p.y * .11), ruLod - 1.).r, fine); c = mix(vec3(.050, .034, .022), vec3(.165, .118, .078), bark * .8 + .3 * (ruK.z - .3)); float moss = smoothstep(.45, .72, up * .5 + a * .5 + d * .25); c = mix(c, mix(vec3(.055, .090, .016), vec3(.040, .062, .046), bog), moss * .75); ruRelief = .10 * bark + .06 * d; }
        else if (kind == 2) { c = mix(vec3(.030, .028, .027), vec3(.155, .062, .026), smoothstep(.36, .66, d * .6 + a * .5)); ruMetal = .35; ruRough = .62; ruRelief = .03 * e; }
        else if (kind == 3) { float grain = textureLod(ruNoise, vec2(p.x * .7, p.y * .05) + ruK.z, ruLod - 1.5).r, rot = smoothstep(5., .5, y - 2. * d); c = mix(vec3(.050, .034, .023), vec3(.175, .125, .080), grain) * mix(1., .5, rot); vec2 q = ruE.zw - abs(ruE.xy); c *= mix(.45, 1., smoothstep(0., .16 + px, min(q.x, q.y))); ruRelief = .06 * grain; }
        else if (kind == 4) { c = vec3(.5, .22, .06); ruGlow = .85 + .15 * sin(ruTime * 7. + ruP.x) * textureLod(ruNoise, vec2(ruTime * .17, ruP.z * .1), 0.).r; }
        else if (kind == 6) {   // slates, small ones in courses on every slab; moss in broad patches
          vec2 q = ruE.xy / vec2(1.34, 1.2); q.x += .5 * mod(floor(q.y), 2.); vec2 id = floor(q), f = fract(q); float close = 1. - smoothstep(.45, 1.8, px), t = mix(.5, fract(sin(dot(id + floor(ruK.z * 23.), vec2(12.9, 78.2))) * 43758.5), close), s = min(min(f.x, 1. - f.x) * 1.34, f.y * 1.2);
          c = mix(vec3(.168, .170, .180), vec3(.420, .412, .396), clamp(.40 * t + .42 * ruK.z + .55 * b - .20, 0., 1.)); c *= mix(1., mix(.42, 1., smoothstep(0., .17 + px * .5, s)), close) * (.78 + .44 * a); ruRelief = .10 * close * smoothstep(0., .3, s) + .05 * d;
          float grown = smoothstep(.40, .64, ruK.y * .78 + .55 * (a - .5) + .50 * (b - .5) + .30 * (e - .5) + .06); c = mix(c, mix(mix(vec3(.034, .060, .012), vec3(.108, .150, .028), d), mix(vec3(.030, .046, .036), vec3(.090, .112, .084), d), bog), grown * .88); ruRough = .78; }
        else if (kind == 7) {   // what is lit: a window with its leads, or a fire
          vec3 hot = mix(vec3(1., .29, .050), vec3(.12, .92, .32), ruK.y); vec2 g = abs(fract(ruE.xy / vec2(1.55, 1.9) + .5) - .5); float leads = ruE.z > 100. ? 1. : mix(.80, smoothstep(.03, .09, min(g.x, g.y)), 1. - smoothstep(.12, .7, px)), beat = .84 + .22 * sin(ruTime * 2.3 + ruP.x * .21 + ruP.z * .17) * textureLod(ruNoise, vec2(ruTime * .05, ruP.x * .013 + ruP.z * .017), 0.).r;
          c = hot * .05; ruFire = hot * (.35 + .65 * b + .3 * smoothstep(2., -3., ruE.y)) * leads * beat * (.12 + 2.5 * ruK.z) * mix(.62, .78, max(bog, ruNight)); }
        else if (kind == 8) { c = mix(vec3(.60, .575, .535), vec3(.93, .91, .87), clamp(.35 * ruK.z + .5 * d + .35 * e, 0., 1.)); c = mix(c, vec3(.46, .30, .27), .5 * ruK.y); ruRough = .55; ruRelief = .10 * d + .05 * e; }
        else if (kind == 9) {   // the dead in their sheets: old linen in folds, damp and gone brown in patches, and the blood drawn up into it
          float fold = mix(.5, ruN(vec2(ruP.x * .55 + ruP.y * .8, ruP.z * .55 - ruP.y * .5)), fine), far = smoothstep(.05, .4, ruK.z); c = mix(vec3(.115, .066, .054) * (.5 + 1.1 * fold), mix(vec3(.330, .300, .245), vec3(.700, .655, .560), clamp(.55 * ruK.z + .55 * fold + .25 * (e - .5), 0., 1.)), far); c = mix(c, c * vec3(.62, .52, .40), smoothstep(.48, .74, b * .6 + d * .5) * .7);
          float red = smoothstep(.10, .85, ruW.x + .55 * (d - .5) + .35 * (a - .5)); c = mix(c, mix(vec3(.070, .006, .006), vec3(.230, .018, .014), fold), red * .90); ruRough = mix(.86, .42, red); ruRelief = .10 * fold + .05 * e;
          if (ruE.z < 50.) {   // one that lies there by itself: long folds in the linen, a thin cord at the ankles, round the arms and at the neck, the hollow between the legs, and where the eyes and the mouth are
            float l = ruE.x, near = 1. - smoothstep(.08, .50, px), pleat = ruN(vec2(ruE.w * .95 + .5 * ruE.y + .10 * sin(l * 1.7 + ruK.z * 20.), l * .16 + ruK.z * 7.)); c *= mix(1., .74 + .46 * smoothstep(.26, .72, pleat), .35 + .65 * near); ruRelief += .12 * pleat * near;
            float cord = smoothstep(.065 + px * .4, .03, min(min(abs(l - .74), abs(l - 4.55 - .16 * ruE.y)), abs(l - 5.80))); c = mix(c, vec3(.120, .076, .040) * (.7 + .6 * d), cord * .9 * near); ruRelief += .06 * cord * near;
            c *= 1. - .50 * smoothstep(.30, .0, abs(ruE.w)) * smoothstep(3.2, 2.5, l) * smoothstep(.5, .9, l); float hollow = max(smoothstep(.20, .07, length(vec2(l - 6.28, (abs(ruE.w) - .42) * .50))), .8 * smoothstep(.17, .05, length(vec2(l - 6.00, ruE.w * .28)))) * step(0., ruE.y); c *= 1. - .66 * hollow; ruRelief -= .08 * hollow; } }
        else {
          vec2 q = ruE.zw - abs(ruE.xy); float seam = min(q.x, q.y), tone = ruK.z;
          bool carved = kind == 5;
          if (carved) seam = 9.;
          else if (ruE.z > 100. && ruE.w > 100. && an.y < .62) { vec2 g = p / vec2(6.2, 2.3); g.x += .5 * mod(floor(g.y), 2.) + .16 * sin(floor(g.y) * 5.3); vec2 f = fract(g), id = floor(g); seam = min(min(f.x, 1. - f.x) * 6.2, min(f.y, 1. - f.y) * 2.3); tone = fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5); }
          float chip = (d - .5) * .75 + (e - .5) * .34, wear = smoothstep(-.02, .42 + px * .6, seam + chip * .8), rim = smoothstep(1.1, .25, seam + chip) * wear;
          vec3 li = textureLod(ruLichen, p * .043, max(0., log2(max(px, 1.e-4) * .043 * 512.) + 1.)).rgb; float crack = dot(li, vec3(.28, .53, .19));
          c = mix(vec3(.150, .143, .122), vec3(.420, .388, .312), clamp(.42 * tone + .62 * b + .30 * d - .22, 0., 1.)); c = mix(c, c * (.42 + li * 1.9), .72); c *= .80 + .40 * a; if (carved) { float split = smoothstep(.016, .0, abs(ruN(p + 33., .021) - .5)); c = mix(c, vec3(.360, .335, .268), .45) * (1. - .42 * split); } c += c * rim * .38 * fine; c = mix(c, vec3(.130, .122, .146) * (.7 + .7 * b), bog * .30);
          c *= mix(mix(.26, 1., wear), .90, smoothstep(.6, 3.5, px)); ruRelief = .20 * wear + .10 * d + .07 * crack * fine;
          float wet = smoothstep(1.5, .2, y + 1.3 * (d - .5)), slime = smoothstep(3.6, .7, y + 2.6 * (b - .5)) * smoothstep(-.2, .5, y);
          float moss = ruK.y * .80 + max(up, 0.) * .30 + .62 * (a - .5) + .42 * (b - .5) + .20 * (1. - open) + .22 * (1. - wear) * step(.05, up) + .20 * slime - .20 - .05 * (1. - bog); float grown = smoothstep(.36, .62, moss + .34 * (e - .5));
          vec3 green = mix(vec3(.030, .058, .008), vec3(.118, .165, .022), .55 * d + .45 * e), dusk = mix(vec3(.024, .040, .030), vec3(.082, .104, .078), .55 * d + .45 * e); green = mix(green, dusk, bog * .82); green *= mix(1., .72, smoothstep(.55, .30, moss));
          c = mix(c, green, grown * .94); ruRelief += .13 * grown * (.6 + .8 * e); c = mix(c, c * vec3(.40, .46, .34), wet * .85); ruRough = mix(.92, .42, wet * (1. - grown * .6));
          float red = clamp(ruW.x * 1.35 - .55 * (1. - d) + .10, 0., 1.) * (1. - grown * .55); c = mix(c, mix(vec3(.036, .005, .005), vec3(.150, .014, .012), d), red * .86); ruRough = mix(ruRough, .45, red * .7);
        }
        diffuseColor.rgb = c * mix(.30, 1., smoothstep(.02, .85, open)); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = ruRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = ruMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1., .46, .13) * ruGlow * 2.6 + ruFire + diffuseColor.rgb * vec3(1., .56, .22) * ruW.w * ruW.w * max(ruNight, .55 * ruW.y) * 3.2;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 q1 = dFdx(vViewPosition), q2 = dFdy(vViewPosition), r1 = cross(q2, normal), r2 = cross(normal, q1); float det = dot(q1, r1); normal = normalize(abs(det) * normal + sign(det) * (dFdx(ruRelief) * r1 + dFdy(ruRelief) * r2) + normal * 1.e-8); }`)
      .replace('#include <lights_fragment_maps>', T.ShaderChunk.lights_fragment_maps.replace('getIBLRadiance( geometryViewDir, geometryNormal, material.roughness )', 'iblIrradiance * RECIPROCAL_PI'))      // stone this dull mirrors nothing: the light from all round does for both
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectDiffuse *= .35 + .65 * ruOpen; reflectedLight.indirectSpecular *= ruOpen;'); };
  return m;
}

// ---- the blood: it runs the way each point says, in two pictures that take turns so the current never jumps; darker and crusted along the walls, with the swamp's green drifting on it there
function bloodSurface(U) {
  const m = new T.MeshStandardMaterial({ name: 'ruin-blood', color: 0xffffff, roughness: .3, metalness: 0, envMapIntensity: .55, side: T.DoubleSide }); m.customProgramCacheKey = () => 'ruin-blood-v2';
  m.onBeforeCompile = s => { s.uniforms.ruNoise = U.uNoise; s.uniforms.ruTime = U.uTime; s.uniforms.ruNight = night;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFlow; varying vec3 ruP, ruF; varying float ruLit;').replace('#include <project_vertex>', '#include <project_vertex>\nruP = (modelMatrix * vec4(transformed, 1.)).xyz; ruF = vec3(aFlow.xy * 3.97, aFlow.z); ruLit = aFlow.w * aFlow.w;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 ruP, ruF; varying float ruLit; uniform float ruTime, ruNight; ${NOISE} float ruRough = .3; vec2 ruWave = vec2(0.);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 p = ruP.xz, f = ruF.xy; float v = length(f), px = fwidth(p.x) + fwidth(p.y), t = ruTime * .16, k1 = fract(t), k2 = fract(t + .5), w = abs(k1 * 2. - 1.); vec2 s = f * 26., q1 = p - s * (k1 - .5), q2 = p - s * (k2 - .5) + 37.;
        ruLod = log2(max(px, 1.e-4) * 140.); float fine = 1. - smoothstep(.8, 4., px); vec4 A = mix(textureLod(ruNoise, q1 * .031, ruLod - 5.), textureLod(ruNoise, q2 * .031, ruLod - 5.), w), B = fine > 0. ? mix(textureLod(ruNoise, q1 * .098, ruLod - 3.35), textureLod(ruNoise, q2 * .098, ruLod - 3.35), w) : vec4(.5); float d = mix(.5, B.r, fine), bank = clamp(abs(ruF.z), 0., 1.), brine = smoothstep(0., -.03, ruF.z);   // less than nought: brine, on its way to the blood
        ruWave = ((A.gb - .5) * .17 + (B.gb - .5) * .10 * fine) * (.45 + .55 * min(v, 1.6));
        vec3 c = mix(vec3(.046, .0014, .003), vec3(.225, .008, .010), smoothstep(.26, .74, .55 * A.r + .45 * d)); c = mix(c, vec3(.42, .045, .036), smoothstep(.62, .80, d * .7 + A.r * .35) * .5 * min(1., v * .8)); c *= mix(.42, 1., smoothstep(0., .45, bank + .25 * (d - .5)));
        float still = 1. - smoothstep(.25, 1.1, v), weed = 0.; c = mix(c, mix(vec3(.40, .30, .27), vec3(.80, .70, .64), .6 * A.r + .4 * d) * mix(.6, 1., bank), brine); if (bank < 1. && brine < .5) { weed = smoothstep(.50, .62, .62 * ruN(p + 17., .017) + .30 * ruN(p - ruTime * .036, .083) + .34 * (1. - bank) - .16 + .10 * still) * (1. - smoothstep(.55, 1., bank)); if (weed > 0.) weed *= smoothstep(.30, .55, ruN(p, .19)); }
        c = mix(c, mix(vec3(.034, .052, .010), vec3(.092, .118, .020), d), weed * .85); ruRough = mix(mix(.34, .20, bank), .9, weed); ruWave *= 1. - weed; diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = ruRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(normal + mat3(viewMatrix) * vec3(ruWave.x, 0., ruWave.y));')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor *= vec3(.34, .062, .050); material.specularF90 = .3;')
      .replace('#include <opaque_fragment>', 'outgoingLight += vec3(.012, .0003, .0005) + ruNight * (min(diffuseColor.r, .23) * step(diffuseColor.g, .06) * vec3(.34, .012, .014) + ruLit * diffuseColor.rgb * vec3(3.4, 1.9, .9));\n#include <opaque_fragment>'); };
  return m;
}
// where it falls, in long threads with light between them, and the rings and froth where it comes down
function fallSurface(U, fall) {
  const m = new T.MeshStandardMaterial({ defines: { USE_UV: '' }, name: fall ? 'ruin-fall' : 'ruin-foam', color: 0xffffff, roughness: .5, metalness: 0, envMapIntensity: .5, transparent: true, depthWrite: false, side: T.DoubleSide }); m.customProgramCacheKey = () => fall ? 'ruin-fall-v1' : 'ruin-foam-v1';
  m.onBeforeCompile = s => { s.uniforms.ruNoise = U.uNoise; s.uniforms.ruTime = U.uTime; s.uniforms.ruNight = night; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 ruV;').replace('#include <project_vertex>', '#include <project_vertex>\nruV = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 ruV; uniform float ruTime; ${NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 v = ruV; float t = ruTime;` + (fall ? `
        float x = v.x * 2. - 1., veil = ruN(vec2(v.x * .84, v.y * .33 + t * .39)), fine = ruN(vec2(v.x * 2.2 + veil * .18, v.y * .65 + t * .69)), split = smoothstep(.27, .57, veil * .7 + fine * .3 + v.y * .25), sheen = smoothstep(.50, .80, fine * (.6 + .4 * veil)), edge = 1. - smoothstep(.60, .99, abs(x) + .25 * (veil - .5));
        diffuseColor.rgb = mix(mix(vec3(.150, .004, .006), vec3(.460, .018, .020), veil), vec3(.80, .20, .16), sheen * .7); diffuseColor.a = edge * (.50 + .48 * split); }`
      : `
        vec2 p = (v - .5) * 2.; float r = length(p), n = ruN(p * .34 + vec2(.13 * t, -.09 * t)), fine = ruN(p * .9 + vec2(-.11 * t, .08 * t)), ring = pow(max(0., sin(r * 24. - t * 4. + n * 3.4)), 3.), rim = ring * smoothstep(.24, .74, n) * .34, churn = (1. - smoothstep(.06, .51, r)) * (.14 + .66 * smoothstep(.37, .70, fine));
        diffuseColor.rgb = vec3(.74, .24, .20); diffuseColor.a = 1.2 * (rim + churn) * (1. - smoothstep(.32, 1., r)); }`)); };
  if (fall) { m.emissive.setRGB(.030, .0008, .0012); }
  return m;
}
// blood let out into the swamp's own water: it hangs in it in threads and is gone a little further out
function stainSurface(U) {
  const m = new T.MeshLambertMaterial({ name: 'ruin-stain', color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); m.customProgramCacheKey = () => 'ruin-stain-v1';
  m.onBeforeCompile = s => { s.uniforms.ruNoise = U.uNoise; s.uniforms.ruTime = U.uTime; s.uniforms.ruNight = night;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDeep; varying vec3 ruP; varying float ruD;').replace('#include <project_vertex>', '#include <project_vertex>\nruP = (modelMatrix * vec4(transformed, 1.)).xyz; ruD = aDeep;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 ruP; varying float ruD; uniform float ruTime; ${NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 p = ruP.xz, w = vec2(ruN(p * .011 + ruTime * .0021), ruN(p * .013 - ruTime * .0017 + .4)) - .5; float a = ruN(p * .017 + w * .55), b = ruN(p * .055 + w * .9 + ruTime * .003), t = smoothstep(.62, .16, .55 * a + .45 * b + .52 * (1. - ruD) - .10); diffuseColor.rgb = mix(vec3(.060, .004, .006), vec3(.120, .006, .008), b); diffuseColor.a = t * smoothstep(0., .22, ruD) * .9; }`); };
  return m;
}

// ---- laid out. g: the place's own group, standing at `at`
export function raiseRuins(g, at, U, { spots, anim = [], smoke = [] }) {
  if (!book) return null; const { x, z, fine } = book, k = 1 / fine, stone = stoneSurface(U), red = bloodSurface(U), fall = fallSurface(U, true), foam = fallSurface(U, false), stats = { tris: 0 };
  const attr = (a, n, unit) => new T.BufferAttribute(a, n, !!unit), mesh = (name, geo, mat, o = {}) => { const m = new T.Mesh(geo, mat); m.name = 'Ruins · ' + name; m.position.set(x - at[0], -at[1], z - at[2]); m.scale.setScalar(k); m.raycast = () => {}; Object.assign(m.userData, { keepSep: true, localFinish: true, noShadow: true }, o); g.add(m); stats.tris += geo.index.count / 3; return m; };
  for (const s of book.stones) { const b = new T.BufferGeometry(), take = (k, of, Kind) => unroll(book.take(Uint8Array, s[k]), s.n, of, Kind); b.setAttribute('position', attr(take('P', 3, Int16Array), 4)); b.setAttribute('normal', attr(take('N', 3, Int8Array), 4, true)); b.setAttribute('aEdge', attr(take('E', 4, Int16Array), 4)); b.setAttribute('aKind', attr(take('K', 4, Uint8Array), 4)); b.setAttribute('aWet', attr(take('W', 4, Uint8Array), 4, true)); b.setIndex(attr(corners(book.take(Uint8Array, s.I), s.c), 1)); mesh('stones', b, stone, { noShadow: false }); }
  // the two wheels: the great one that lifts the blood and the one that drives the mill
  if (book.wheels?.length) { const wood = stoneSurface(U, k), all = book.wheels.map(w => { const b = new T.BufferGeometry(); b.setAttribute('position', attr(book.take(Int16Array, w.P), 4)); b.setAttribute('normal', attr(book.take(Int8Array, w.N), 4, true)); b.setAttribute('aEdge', attr(book.take(Int16Array, w.E), 4)); b.setAttribute('aKind', attr(book.take(Uint8Array, w.K), 4)); b.setAttribute('aWet', attr(book.take(Uint8Array, w.W), 4, true)); b.setIndex(attr(book.take(Uint16Array, w.I), 1)); const m = mesh('wheel', b, wood); m.position.set(w.at[0] - at[0], w.at[1] - at[1], w.at[2] - at[2]); m.rotation.set(0, w.ry, 0, 'YXZ'); return [m, w.turn]; }); anim.push(t => { for (const [m, turn] of all) m.rotation.z = t * turn % 6.283185307; }); }
  (book.smokes || []).forEach((v, i) => smoke.push([...v.slice(0, 7), 1.7 * i, v[7]])); for (const [X, y, Z, size, r, G, b] of book.sparks || []) spots.push([X, y, Z, { c: [r, G, b], size, drift: .3, speed: .6 }]);
  { const s = book.blood, b = new T.BufferGeometry(); b.setAttribute('position', attr(book.take(Int16Array, s.P), 4)); b.setAttribute('aFlow', attr(book.take(Int8Array, s.F), 4, true)); const n = new Int8Array(s.n * 4); for (let i = 0; i < s.n; i++) n[4 * i + 1] = 127; b.setAttribute('normal', attr(n, 4, true)); b.setIndex(attr(book.take(Uint16Array, s.I), 1)); mesh('blood', b, red); }
  { const s = book.falls, b = new T.BufferGeometry(); b.setAttribute('position', attr(book.take(Int16Array, s.P), 4)); b.setAttribute('uv', attr(book.take(Float32Array, s.U), 2)); b.setIndex(attr(book.take(Uint16Array, s.I), 1)); b.computeVertexNormals(); mesh('falls', b, fall).renderOrder = 3; }
  { const P = [], uv = [], I = []; book.splashes.forEach(([X, y, Z, R], i) => { for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push((X + a * R - x) * fine, y * fine, (Z + c * R - z) * fine); uv.push((a + 1) / 2, (c + 1) / 2); } const o = i * 4; I.push(o, o + 2, o + 1, o, o + 3, o + 2); }); const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(P, 3)); b.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); b.setAttribute('normal', new T.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); b.setIndex(I); mesh('foam', b, foam).renderOrder = 2; }
  { const s = book.stain, b = new T.BufferGeometry(); b.setAttribute('position', attr(book.take(Int16Array, s.P), 4)); b.setAttribute('aDeep', attr(book.take(Uint8Array, s.A), 1, true)); const n = new Int8Array(s.n * 4); for (let i = 0; i < s.n; i++) n[4 * i + 1] = 127; b.setAttribute('normal', attr(n, 4, true)); b.setIndex(attr(book.take(Uint16Array, s.I), 1)); mesh('stain', b, stainSurface(U)).renderOrder = 1; }
  // plain boxes nobody sees: what a pointer meets when it rests on something tall
  { const unseen = new T.MeshBasicMaterial({ visible: false }), box = new T.BoxGeometry(1, 1, 1); for (const [X, y, Z, w, h, d, ry] of book.boxes) { const m = new T.Mesh(box, unseen); m.position.set(X - at[0], y + h / 2 - at[1], Z - at[2]); m.scale.set(w, h, d); m.rotation.y = ry; Object.assign(m.userData, { keepSep: true, localFinish: true, noShadow: true }); g.add(m); } }
  for (const [X, y, Z] of book.lamps) spots.push([X, y, Z, { c: [1.25, .74, .26], size: 7, drift: .2, speed: .5 }]);
  return stats;
}

// ---- what grows on it and round it. Ivy and hanging moss are to be seen from further off than grass
const ivy = () => { const g = new Plant(17), r = g.r; for (let k = 0; k < 6; k++) { const a = r() * 6.283, X = (r() - .5) * 4.4, Y = (r() - .45) * 4.4, s = 2.9 + r() * 1.6, f = .7 + .5 * r(), t = (r() - .5) * .7; g.card([X, Y, .12 + .3 * r()], [cos(a) * s, sin(a) * s, t], [-sin(a) * s, cos(a) * s, -t], 'oak', [f, f, f], .12, [X * .6, Y - 3, -3]); } return g.shape(); };
const strand = () => { const g = new Plant(23); for (const [x, z, w, h, t] of [[0, 0, 1, 1, 0], [.18, .10, .8, .82, .3], [-.26, .05, .7, .68, -.25]]) g.card([x, -h / 2, z], [w, 0, t], [0, h, 0], 'moss', [.9, .95, .85], .5, null); const s = g.shape(), p = s.attributes.position, w = s.attributes.aSway; for (let i = 0; i < p.count; i++) w.setX(i, -p.getY(i) * .5); return s; };
export function plantRuins({ scene, camera, anim, time, low }) {
  if (!book) return 0; const FAR = low ? 360 : 560, { x, z, fine } = book, ground = leafMat(time, { name: 'cover', far: FAR, glow: .06 }), still = leafMat(time, { name: 'pads', far: FAR, glow: .05, sway: 0 }), climb = leafMat(time, { name: 'ivy', far: FAR * 2.4, glow: .07, sway: .3 });
  const shapes = { tuft: tuft(), tall: clump(5, 'grass', 3, 4.8, 4.0, [1, 1, 1], { foot: .7, top: 1.4 }), reed: clump(11, 'cattail', 4, 3.5, 7.4, [1.02, 1.05, .92], { off: .8, lean: .06, sway: 1.5 }), fern: clump(13, 'fern', 5, 3.4, 2.9, [.85, 1.05, .8], { off: .25, lean: .55, sway: .5 }), pad: pads(), ivy: ivy(), drape: strand() };
  const parts = [], q = new T.Object3D(), c = new T.Color(); let count = 0;
  for (const [kind, { n, P }] of Object.entries(book.plants)) { const v = book.take(Int16Array, P), lots = new Map(), far = kind === 'ivy' || kind === 'drape', cell = far ? 560 : 300; for (let i = 0; i < n; i++) { if (low && !far && i % 5 < 2) continue; const k = floor((v[10 * i] / fine + x) / cell) + ',' + floor((v[10 * i + 2] / fine + z) / cell); if (!lots.has(k)) lots.set(k, []); lots.get(k).push(10 * i); }
    for (const l of lots.values()) { const m = new T.InstancedMesh(shapes[kind], kind === 'pad' ? still : far ? climb : ground, l.length); l.forEach((o, i) => { q.position.set(v[o] / fine + x, v[o + 1] / fine, v[o + 2] / fine + z); q.rotation.set(0, v[o + 5] / 5000, 0); q.scale.set(v[o + 3] / 1000, v[o + 4] / 1000, v[o + 3] / 1000); q.updateMatrix(); m.setMatrixAt(i, q.matrix); m.setColorAt(i, c.setRGB(v[o + 6] / 1000, v[o + 7] / 1000, v[o + 8] / 1000)); });
      m.name = 'Ruins · ' + kind; m.receiveShadow = true; m.castShadow = false; m.raycast = () => {}; m.matrixAutoUpdate = false; m.computeBoundingSphere(); m.visible = false; scene.add(m); parts.push([m, (far ? FAR * 2.4 : FAR) + m.boundingSphere.radius]); count += l.length; } }
  anim.push(() => { for (const [m, d] of parts) m.visible = m.boundingSphere.center.distanceToSquared(camera.position) < d * d; });
  return count;
}
