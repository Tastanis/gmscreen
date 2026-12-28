// The people and creatures under the campus (December 2026). Each was sculpted in full, some of them out of five million faces, and then cut down: a light model of a few thousand faces wears the sculpt's
// colour, shine, glow and fine shape as two pictures. One file holds all the figures of a place, pictures and all, so a place asks the host for one thing.
//   fetchFigures('./models/figures-archive-1.bin')   starts the fetching (call it early);   const book = yield* openFigures(file)   unpacks it in slices, or gives null
//   const c = new Cast(book, 'golem0', { many: 1, ... })   one kind of figure, any number of times: one drawing near, one lighter drawing far, the same corners and the same pictures for both
// Bones and places live in two small pictures of numbers, so a hundred walkers cost the page one small upload. A clip is a movement worked out once, beforehand; the card itself blends its steps.
// Tools: tools/figures/ (sculpts, hull, cut, paint, bind).
import * as T from 'three';

// ---- the file: 'FOLK', the length of the list, the list, the shapes (packed with gzip), the pictures (WebP)
const coming = new Map();
export function fetchFigures(file) { let c = coming.get(file); if (!c) { c = { book: null }; coming.set(file, c); (async () => { try {
  const r = await fetch(globalThis.fresh?.(new URL(file, import.meta.url).href) ?? new URL(file, import.meta.url)); if (!r.ok || typeof DecompressionStream === 'undefined') throw 0; c.book = await readFigures(new Blob([await r.arrayBuffer()])); } catch { c.book = false; } })(); } return c; }
export async function readFigures(b) {
  const h = new DataView(await b.slice(0, 8).arrayBuffer()); if (h.getUint32(0) !== 0x464f4c4b) throw new Error('not a file of figures'); const n = h.getUint32(4, true), list = JSON.parse(await b.slice(8, 8 + n).text()), g = 8 + n, p = g + list.geo;
  // pictures are unpacked beside the page, as they are: a see-through part here is a number, not a hole
  const one = ([at, size], q) => createImageBitmap(b.slice(p + at, p + at + size, 'image/webp'), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...q }), pics = {}, geo = new Response(b.slice(g, p).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  await Promise.all(Object.entries(list.pics).map(async ([k, v]) => { pics[k] = await Promise.all(v.map(q => one(q))); })); return { list, geo: await geo, pics, made: new Map(), shapes: new Map() };
}
export function* openFigures(file, patience = 15000) { const c = fetchFigures(file), from = performance.now(); while (c.book === null && performance.now() - from < patience) yield 'wait'; return c.book || null; }

function* unpack(book, f) {
  const { n, t, f: far, k, lo, step } = f, B = new Uint8Array(book.geo, f.at); let o = 0; const words = (out, put) => { let v = 0; const N = out; for (let i = 0; i < N; i++) { v = v + (B[o + i] | B[o + N + i] << 8) & 65535; put(i, v); } o += 2 * N; };
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = new Uint16Array(n * 2), bone = new Uint8Array(n * 4), weight = new Uint8Array(n * 4), near = new Uint16Array(t), less = far ? new Uint16Array(far) : null;
  for (let j = 0; j < 3; j++) words(n, (i, v) => { pos[3 * i + j] = lo[j] + v * step; }); yield; for (let j = 0; j < 3; j++, o += n) for (let i = 0; i < n; i++) nor[4 * i + j] = B[o + i] << 24 >> 24; for (let i = 0; i < n; i++) nor[4 * i + 3] = B[o + i] >> 1; o += n;
  for (let j = 0; j < 2; j++) words(n, (i, v) => { uv[2 * i + j] = v; }); for (let j = 0; j < k; j++, o += n) for (let i = 0; i < n; i++) bone[4 * i + j] = B[o + i]; if (k > 1) for (let j = 0; j < 4; j++, o += n) for (let i = 0; i < n; i++) weight[4 * i + j] = B[o + i]; else for (let i = 0; i < n; i++) weight[4 * i] = 255;
  yield; words(t, (i, v) => { near[i] = v; }); if (far) words(far, (i, v) => { less[i] = v; }); yield;
  return { position: new T.BufferAttribute(pos, 3), aNor: new T.BufferAttribute(nor, 4, true), uv: new T.BufferAttribute(uv, 2, true), aBone: new T.BufferAttribute(bone, 4), aWeight: new T.BufferAttribute(weight, 4, true), near: new T.BufferAttribute(near, 1), far: less && new T.BufferAttribute(less, 1) };
}
function pictureOf(book, name) { let p = book.made.get(name); if (p) return p; const [a, b] = book.pics[name], make = (img, name2, space) => { const t = new T.Texture(img); t.flipY = false; t.name = name2; t.colorSpace = space; t.anisotropy = 4; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.needsUpdate = true; return t; }; p = { colour: make(a, name + ' colour', T.SRGBColorSpace), shape: make(b, name + ' shape', T.NoColorSpace) }; book.made.set(name, p); return p; }

// ---- on the card. uStand holds eight numbers-of-four for each figure: three rows of where it stands, how it moves (first row, steps, time now, turns a second), its tint, and the light round it
// (red, green, blue: from all sides, then how much more from +x, +y, +z). uPose holds three rows for each bone, one line for each step of a movement
// the step after the last one is the first again; not with mod(): on some cards mod(30.0, 30.0) is 30, a row too far, and the figure shrinks for a moment
const VERT = `attribute vec4 aBone, aWeight, aNor; attribute float aWho; uniform highp sampler2D uPose, uStand; uniform float uClock;
varying vec4 vR, vG, vB; varying vec4 vTint; varying float vOpen, vFade; vec3 figNormal, figAt;
void figure(vec3 p, vec4 nn) { int w = int(aWho + .01); vFade = fract(aWho + .01) - .01; vFade = vFade < .005 ? 0.0 : vFade < .48 ? vFade / .45 : (.5 - vFade) / .45 - 1e-4; vec4 go = texelFetch(uStand, ivec2(3, w), 0); float s = fract(go.z + uClock * go.w) * go.y, k = floor(s); int r0 = int(go.x + k + .5), r1 = int(go.x + (k + 1.5 > go.y ? 0.0 : k + 1.0) + .5); s -= k; vec4 a = vec4(0.0), b = vec4(0.0), c = vec4(0.0);
  for (int i = 0; i < 4; i++) { float q = aWeight[i]; if (q <= 0.0) continue; int x = int(aBone[i] + .5) * 3; a += q * mix(texelFetch(uPose, ivec2(x, r0), 0), texelFetch(uPose, ivec2(x, r1), 0), s); b += q * mix(texelFetch(uPose, ivec2(x + 1, r0), 0), texelFetch(uPose, ivec2(x + 1, r1), 0), s); c += q * mix(texelFetch(uPose, ivec2(x + 2, r0), 0), texelFetch(uPose, ivec2(x + 2, r1), 0), s); }
  vec4 P = vec4(p, 1.0); P = vec4(dot(a, P), dot(b, P), dot(c, P), 1.0); vec3 N = vec3(dot(a.xyz, nn.xyz), dot(b.xyz, nn.xyz), dot(c.xyz, nn.xyz)); a = texelFetch(uStand, ivec2(0, w), 0); b = texelFetch(uStand, ivec2(1, w), 0); c = texelFetch(uStand, ivec2(2, w), 0);
  figAt = vec3(dot(a, P), dot(b, P), dot(c, P)); figNormal = vec3(dot(a.xyz, N), dot(b.xyz, N), dot(c.xyz, N)); vTint = texelFetch(uStand, ivec2(4, w), 0); vR = texelFetch(uStand, ivec2(5, w), 0); vG = texelFetch(uStand, ivec2(6, w), 0); vB = texelFetch(uStand, ivec2(7, w), 0); vOpen = nn.w; }
`;
// the light round a figure, falling on n; and a shine where most of it comes from
// aWho: which figure, and behind the point how far it has gone over to its other model (split). The two models share the dots between them
const PROBE = `varying vec4 vR, vG, vB; varying vec4 vTint; varying float vOpen, vFade;
void figFade() { if (vFade == 0.0) return; float q = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); if (vFade > 0.0 ? q < vFade : q >= 1.0 + vFade) discard; }
vec3 figLight(vec3 n) { vec4 q = vec4(1.0, n); return max(vec3(dot(vR, q), dot(vG, q), dot(vB, q)), vec3(0.0)); }
vec3 figShine(vec3 n, vec3 e, float rough, vec3 tone) { vec3 d = vR.yzw * .3 + vG.yzw * .59 + vB.yzw * .11 + vec3(0.0, .0005, 0.0), l = normalize(d), h = normalize(l + e); float p = mix(90.0, 5.0, sqrt(rough)), s = pow(max(dot(n, h), 0.0), p) * mix(1.5, .12, rough), f = pow(1.0 - max(dot(n, e), 0.0), 4.0) * (1.0 - rough * .8); vec3 r = reflect(-e, n); return tone * (figLight(l) * s + figLight(r) * (f * .5 + .5 * (1.0 - rough) * (1.0 - rough))); }
`;
export const FIGURE = { VERT, PROBE };

const AT = new T.Vector3(), BACK = new T.Matrix4();
export class Cast {
  // many: how many of them. rows: how many steps of movement there is room for (each figure moved by hand needs one). glow: how strongly what glows does. sway: a slow shifting of weight, for those who stand
  // sphere: [x, y, z, r], where all of them always are, seen from what they are hung on; without it they are drawn whether in view or not
  // light: nothing (the lamps of the scene, and the light given with lit()), or { head, body, uniforms }: a surface of the place's own (body sets `vec3 c` from: vec3 base, n, e, at; float rough, metal, glow, open)
  constructor(book, name, { many = 1, rows = many, clock, glow = 1.6, light = null, far = 0, sphere = null, layer = null, keep = true, label = name } = {}) {
    const f = this.f = book.list.figs.find(q => q.name === name); if (!f) throw new Error('no figure called ' + name); Object.assign(this, { book, name, many, clock, farAt: far, label }); const b = this.wide = f.bones.length;
    this.poses = new Float32Array(b * 3 * rows * 4); this.stands = new Float32Array(8 * many * 4); this.rows = rows; this.used = 0; this.names = new Map(f.bones.map((q, i) => [q[0], i])); for (let r = 0; r < rows; r++) for (let i = 0; i < b; i++) { const o = (r * b + i) * 12; this.poses[o] = this.poses[o + 5] = this.poses[o + 10] = 1; }
    const tex = (a, w, h) => { const t = new T.DataTexture(a, w, h, T.RGBAFormat, T.FloatType); t.needsUpdate = true; return t; }; this.pose = tex(this.poses, b * 3, rows); this.stand = tex(this.stands, 8, many);
    for (let i = 0; i < many; i++) { const o = i * 32; this.stands.set([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, Math.min(i, rows - 1), 1, 0, 0, 1, 1, 1, 0, .4, 0, 0, 0, .4, 0, 0, 0, .4, 0, 0, 0], o); }
    this.uniforms = { uPose: { value: this.pose }, uStand: { value: this.stand }, uClock: clock }; this.opts = { glow, light, sphere, layer }; this.seen = true; this.gone = 0; this.eye = new T.Vector3(1e6, 0, 0); this.farNow = new Uint8Array(many); this.fade = new Float32Array(many).fill(-1); this.last = 0;
  }
  // the drawing itself. Goes in slices; gives back this
  *make(root) {
    const { book, f, many } = this; let a = book.shapes.get(f.name); if (!a) { a = yield* unpack(book, f); book.shapes.set(f.name, a); } const pics = this.pics = pictureOf(book, f.pic || f.name), mat = this.material = this.opts.light ? this.own(pics) : this.common(pics), r = this.opts.sphere;
    this.meshes = [['near', a.near], ['far', this.farAt && a.far]].filter(q => q[1]).map(([which, ix]) => { const g = new T.InstancedBufferGeometry(); for (const k of ['position', 'aNor', 'uv', 'aBone', 'aWeight']) g.setAttribute(k, a[k]); g.setIndex(ix); const who = new T.InstancedBufferAttribute(Float32Array.from({ length: many }, (_, i) => i), 1); who.setUsage(T.DynamicDrawUsage); g.setAttribute('aWho', who); g.instanceCount = many; g.boundingSphere = r ? new T.Sphere(new T.Vector3(r[0], r[1], r[2]), r[3]) : new T.Sphere(new T.Vector3(), 1e5);
      const m = new T.Mesh(g, mat); m.name = this.label + (which === 'far' ? ', far off' : '') + ', moves'; m.userData.keepSep = m.userData.noShadow = true; m.figures = this; m.raycast = () => {}; m.frustumCulled = !!r; if (this.opts.layer !== null) m.layers.set(this.opts.layer); m.onBeforeRender = (r, sc, camera) => { this.eye.setFromMatrixPosition(camera.matrixWorld); this.seen = true; }; root.add(m); return m; }); this.split(); yield; return this;
  }
  common(pics) {
    const m = new T.MeshStandardMaterial({ map: pics.colour, normalMap: pics.shape, roughness: 1, metalness: 1, name: 'Figure ' + this.name }), glow = { value: this.opts.glow }; m.onBeforeCompile = sh => { Object.assign(sh.uniforms, this.uniforms, { uGlow: glow });
      sh.vertexShader = VERT + sh.vertexShader.replace('#include <beginnormal_vertex>', 'figure(position, aNor); vec3 objectNormal = figNormal;').replace('#include <begin_vertex>', 'vec3 transformed = figAt;');
      sh.fragmentShader = PROBE + 'uniform float uGlow; float figGlow, figRough, figMetal; vec3 figBase;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', 'figFade(); { vec4 q = texture2D(map, vMapUv); figGlow = (1.0 - q.a) / .9; figGlow *= figGlow; diffuseColor.rgb = q.rgb * vTint.rgb; figBase = diffuseColor.rgb; }')
        .replace('#include <normal_fragment_maps>', 'vec4 figShape = texture2D(normalMap, vNormalMapUv); { vec3 q = vec3(figShape.xy * 2.0 - 1.0, 0.0); q.z = sqrt(max(0.0, 1.0 - dot(q.xy, q.xy))); normal = normalize(tbn * q); }')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(.08, texture2D(normalMap, vNormalMapUv).z);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp((1.0 - texture2D(normalMap, vNormalMapUv).a) / .9, 0.0, 1.0);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ vec3 wn = inverseTransformDirection(normal, viewMatrix), e = inverseTransformDirection(normalize(vViewPosition), viewMatrix); totalEmissiveRadiance += (figBase * figLight(wn) * mix(1.0, .55, metalnessFactor) + figShine(wn, e, roughnessFactor, mix(vec3(.16), figBase * 1.6, metalnessFactor))) * vOpen + figBase * figGlow * uGlow * (1.0 + vTint.a); }')
        .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= .35 + .65 * vOpen; reflectedLight.directSpecular *= vOpen; reflectedLight.indirectDiffuse *= vOpen; reflectedLight.indirectSpecular *= vOpen * vOpen;'); };
    m.customProgramCacheKey = () => 'figure'; return m;
  }
  own(pics) { const l = this.opts.light;
    return new T.ShaderMaterial({ name: 'Figure ' + this.name, fog: false, uniforms: { ...this.uniforms, ...l.uniforms, uColour: { value: pics.colour }, uShape: { value: pics.shape }, uGlow: { value: this.opts.glow } }, vertexShader: VERT + `varying vec2 vUv2; varying vec3 vAt, vN, vEye; void main(){ figure(position, aNor); vUv2 = uv; vec4 w = modelMatrix * vec4(figAt, 1.0); vAt = w.xyz; vN = mat3(modelMatrix) * figNormal; vEye = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: PROBE + 'uniform sampler2D uColour, uShape; uniform float uGlow; varying vec2 vUv2; varying vec3 vAt, vN, vEye;\n' + l.head + `
      void main(){ figFade(); vec4 q = texture2D(uColour, vUv2), s = texture2D(uShape, vUv2); vec3 base = q.rgb * vTint.rgb, g = normalize(vN), at = vAt, e = normalize(vEye), dx = dFdx(at), dy = dFdy(at), n = g; vec2 ux = dFdx(vUv2), uy = dFdy(vUv2);
        { vec3 px = cross(dy, g), py = cross(g, dx), t = px * ux.x + py * uy.x, b = px * ux.y + py * uy.y; float k = max(dot(t, t), dot(b, b)); k = k > 0.0 ? inversesqrt(k) : 0.0; vec2 o = s.xy * 2.0 - 1.0; n = normalize(t * k * o.x + b * k * o.y + g * sqrt(max(0.0, 1.0 - dot(o, o)))); }
        float glow = (1.0 - q.a) / .9, rough = max(.08, s.z), metal = clamp((1.0 - s.a) / .9, 0.0, 1.0), open = vOpen; glow *= glow; vec3 c; ${l.body}
        gl_FragColor = vec4(c + base * glow * uGlow * (1.0 + vTint.a), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }); }
  bone(n) { return this.names.get(n); }
  // where figure i stands: a Matrix4
  at(i, m) { const e = m.elements, o = i * 32, s = this.stands; for (let j = 0; j < 3; j++) { s[o + 4 * j] = e[j]; s[o + 4 * j + 1] = e[4 + j]; s[o + 4 * j + 2] = e[8 + j]; s[o + 4 * j + 3] = e[12 + j]; } this.stand.needsUpdate = true; }
  away(i) { this.stands.fill(0, i * 32, i * 32 + 12); this.stand.needsUpdate = true; }
  // which movement: a clip from clip(), where in it, and how many times a second it comes round
  play(i, clip, phase = 0, pace = 0) { this.stands.set([clip.row, clip.steps, phase, pace], i * 32 + 12); this.stand.needsUpdate = true; }
  tint(i, c, more = 0) { this.stands.set([c.r, c.g, c.b, more], i * 32 + 16); this.stand.needsUpdate = true; }
  // the light round figure i: twelve numbers, red green blue in turn, each: from all sides, more from +x, +y, +z
  lit(i, p) { this.stands.set(p, i * 32 + 20); this.stand.needsUpdate = true; }
  row(n = 1) { const r = this.used; this.used += n; if (this.used > this.rows) throw new Error('no room for more movements of ' + this.name); return r; }
  // one line of poses: matrices, each from the figure as it was made to the figure as it is now
  set(row, bones) { const p = this.poses, w = this.wide; for (let i = 0; i < w; i++) { const e = bones[i].elements, o = (row * w + i) * 12; for (let j = 0; j < 3; j++) { p[o + 4 * j] = e[j]; p[o + 4 * j + 1] = e[4 + j]; p[o + 4 * j + 2] = e[8 + j]; p[o + 4 * j + 3] = e[12 + j]; } } this.pose.needsUpdate = true; }
  clip(steps, pose) { const row = this.row(steps); for (let k = 0; k < steps; k++) this.set(row + k, pose(k / steps)); return { row, steps }; }
  // near ones are drawn in full, far ones with the lighter model; asked once a frame, from where it was last looked at. farAt counts in the figure's own measure. Nothing changes over at once: for a third of a
  // second both are drawn, one coming in dot by dot as the other goes out. together: all of a kind near, or all of them far, whichever the nearest of them wants (one drawing instead of two)
  split(together = false, now = performance.now()) { if (this.meshes.length < 2) return; const s = this.stands, [n, f] = this.meshes, a = n.geometry.attributes.aWho, b = f.geometry.attributes.aWho, eye = AT.copy(this.eye).applyMatrix4(BACK.copy(n.matrixWorld).invert()), step = Math.min(.1, (now - this.last) / 1000) / .33; let i0 = 0, i1 = 0, same = true, all = 1e9; this.last = now;
    const off = i => { const o = i * 32, k = Math.hypot(s[o], s[o + 4], s[o + 8]); return k && Math.hypot(s[o + 3] - eye.x, s[o + 7] - eye.y, s[o + 11] - eye.z) / k; }; if (together) for (let i = 0; i < this.many; i++) all = Math.min(all, off(i) || 1e9);
    for (let i = 0; i < this.many; i++) { let d = off(i); if (!d) { this.fade[i] = -1; continue; } if (together) d = all; const want = this.farNow[i] = d > this.farAt * (this.farNow[i] ? .92 : 1) ? 1 : 0, was = this.fade[i], g = this.fade[i] = was < 0 ? want : want > was ? Math.min(want, was + step) : Math.max(want, was - step);
      if (this.gone) { const v = Math.fround(i + .45 * Math.min(1, this.gone)), [q, k] = g < .5 ? [a, i0++] : [b, i1++]; if (this.gone >= 1) { g < .5 ? i0-- : i1--; continue; } if (q.array[k] !== v) { q.array[k] = v; same = false; } continue; }   // coming or going altogether (gone: 0 to 1), in whichever of the two it is
      if (g < 1) { const v = Math.fround(i + .45 * g); if (a.array[i0] !== v) { a.array[i0] = v; same = false; } i0++; } if (g > 0) { const v = Math.fround(g < 1 ? i + .5 + .45 * (1 - g) : i); if (b.array[i1] !== v) { b.array[i1] = v; same = false; } i1++; } }
    if (!same) a.needsUpdate = b.needsUpdate = true; n.geometry.instanceCount = i0; f.geometry.instanceCount = i1; n.visible = i0 > 0; f.visible = i1 > 0; }
}

// ---- the light round a spot, from what falls on it from each of six sides: fall(nx, ny, nz) gives [r, g, b]
export function roundLight(fall, gain = 1, out = new Float32Array(12)) { const S = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(n => [...fall(...n)]); for (let c = 0; c < 3; c++) { let all = 0; for (const s of S) all += s[c] / 6; out[4 * c] = all * gain; for (let k = 0; k < 3; k++) out[4 * c + 1 + k] = (S[2 * k][c] - S[2 * k + 1][c]) / 2 * gain; } return out; }

// ---- a body with joints. turn() bends a joint, shift() moves it, solve() works the whole body out, reach() then puts a hand or a foot exactly where it should be. The matrices are what Cast.set wants
const BX = new T.Vector3(), BY = new T.Vector3(), BZ = new T.Vector3(), Q0 = new T.Vector3(), Q1 = new T.Vector3(), M0 = new T.Matrix4(), M1 = new T.Matrix4(), EU = new T.Euler();
const facing = (m, along, ahead) => { BY.copy(along).normalize(); BZ.copy(ahead).addScaledVector(BY, -BY.dot(ahead)); if (BZ.lengthSq() < 1e-8) BZ.set(BY.y, -BY.x, 0); BZ.normalize(); BX.crossVectors(BY, BZ); return m.makeBasis(BX, BY, BZ); };
export class Body {
  constructor(f) { const n = f.bones.length; this.names = new Map(f.bones.map((b, i) => [b[0], i])); this.up = f.bones.map(b => b[1]); this.at = f.bones.map(b => new T.Vector3(...b[2])); this.q = Array.from({ length: n }, () => new T.Quaternion()); this.d = Array.from({ length: n }, () => new T.Vector3()); this.m = Array.from({ length: n }, () => new T.Matrix4()); this.held = new Set(); }
  has(n) { return this.names.has(n); }
  rest() { for (const q of this.q) q.identity(); for (const d of this.d) d.set(0, 0, 0); this.held.clear(); return this; }
  turn(n, x = 0, y = 0, z = 0) { const i = this.names.get(n); if (i !== undefined) this.q[i].setFromEuler(EU.set(x, y, z, 'YXZ')); return this; }
  shift(n, x, y, z) { const i = this.names.get(n); if (i !== undefined) this.d[i].set(x, y, z); return this; }
  one(i) { const a = this.at[i], m = this.m[i].makeRotationFromQuaternion(this.q[i]).setPosition(a.x + this.d[i].x, a.y + this.d[i].y, a.z + this.d[i].z).multiply(M0.makeTranslation(-a.x, -a.y, -a.z)); if (this.up[i] >= 0) m.premultiply(this.m[this.up[i]]); }
  solve() { for (let i = 0; i < this.m.length; i++) if (!this.held.has(i)) this.one(i); return this; }
  joint(n, out = new T.Vector3()) { const i = this.names.get(n); return out.copy(this.at[i]).add(this.d[i]).applyMatrix4(this.up[i] >= 0 ? this.m[this.up[i]] : M0.identity()); }
  // the end of a limb goes to `to` (x, y, z, in the figure's own measure), the knee or elbow bending towards `ahead`; face: how the foot or hand itself is turned (Quaternion). Call solve() first; what hangs on it follows
  reach(upper, lower, end, to, ahead, face = null, ahead0 = null) { const a = this.names.get(upper), b = this.names.get(lower), c = this.names.get(end), P = this.joint(upper), A0 = this.at[a], B0 = this.at[b], C0 = this.at[c], l1 = A0.distanceTo(B0), l2 = B0.distanceTo(C0), goal = new T.Vector3().copy(to), v = goal.clone().sub(P); let d = v.length(); const most = (l1 + l2) * .999; if (d > most) { v.multiplyScalar(most / d); goal.copy(P).add(v); d = most; } v.divideScalar(d || 1);
    const out = Q0.copy(ahead).addScaledVector(v, -v.dot(ahead)).normalize(), k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)), mid = P.clone().addScaledVector(v, k).addScaledVector(out, h), lead = ahead0 || Q1.set(0, 0, upper.startsWith('arm') ? -1 : 1);
    const hang = (i, from, along, along0, at0) => { facing(this.m[i], along, ahead).multiply(M1.copy(facing(M0, along0, lead)).transpose()).setPosition(from).multiply(M0.makeTranslation(-at0.x, -at0.y, -at0.z)); this.held.add(i); };
    hang(a, P, new T.Vector3().subVectors(mid, P), new T.Vector3().subVectors(B0, A0), A0); hang(b, mid, new T.Vector3().subVectors(goal, mid), new T.Vector3().subVectors(C0, B0), B0); if (face) { this.m[c].makeRotationFromQuaternion(face).setPosition(goal).multiply(M0.makeTranslation(-C0.x, -C0.y, -C0.z)); this.held.add(c); } return this.solve(); }
}
// a walk: u is how far through a pace (0 to 1, both feet once). A foot that is down goes back exactly as fast as the figure goes on (one `pace` each time round), so played at speed / pace turns a second nothing slides
// arms: how far the arms swing; drop: how far they hang down from how the figure was made; more(body, u): anything of its own, before the feet are set
const FQ = new T.Quaternion(), FE = new T.Euler(), FT = new T.Vector3(), FA = new T.Vector3();
export function stride(b, u, { pace, stance = .6, lift = .09, bob = .02, lean = .04, arms = .4, drop = .42, bend = .25, sway = .02, twist = .08, low = .01, tip = .5, wide = 1, more = null } = {}) {
  const w = u * Math.PI * 2, c = Math.cos(w), s = Math.sin(w); b.rest().shift('hips', c * -sway, bob * Math.cos(2 * w - 2.4) - bob - low, 0).turn('hips', 0, twist * s, c * -.03).turn('spine', lean * .5, -twist * s * .8, c * .02).turn('chest', lean * .5, -twist * s * 1.2, c * .015).turn('head', -lean * .6 + .015 * Math.cos(2 * w), twist * s, 0);
  for (const [k, e] of [['.L', 1], ['.R', -1]]) { const q = c * e * arms; b.turn('arm' + k, q, 0, -e * drop); b.turn('fore' + k, -bend - Math.max(0, -q) * .5, 0, -e * .1); } if (more) more(b, u); b.solve();
  for (const [k, o] of [['.L', 0], ['.R', .5]]) { const p = u + o - Math.floor(u + o), on = p < stance, v = on ? 0 : (p - stance) / (1 - stance), f = v * v * (3 - 2 * v), z = (on ? stance / 2 - p : -stance / 2 + f * stance) * pace, a = b.at[b.names.get('foot' + k)], heel = on ? Math.max(0, (p - stance * .72) / (stance * .28)) : 0, t = on ? tip * heel * heel * (3 - 2 * heel) : tip + (-.32 - tip) * Math.min(1, v * 1.25) * (3 - 2 * Math.min(1, v * 1.25)) * Math.min(1, v * 1.25), r = v > .8 ? t * (1 - (v - .8) / .2) : t, up = on ? 0 : Math.sin(v * Math.PI) * lift, ball = Math.max(.02, b.has('toes' + k) ? b.at[b.names.get('toes' + k)].z - a.z : .12), y0 = a.y;
    FT.set(a.x * wide, y0 + up + (r > 0 ? ball * Math.sin(r) + y0 * (Math.cos(r) - 1) : -r * .04), z + a.z + (r > 0 ? ball * (1 - Math.cos(r)) + y0 * Math.sin(r) : 0)); b.reach('leg' + k, 'shin' + k, 'foot' + k, FT, FA.set(0, 0, 1), FQ.setFromEuler(FE.set(r, 0, 0))); if (b.has('toes' + k) && r > 0 && on) { b.turn('toes' + k, -r, 0, 0); b.solve(); } }
  return b.m;
}
