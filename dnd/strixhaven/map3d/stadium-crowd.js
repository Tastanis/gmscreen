// The stands of Strixhaven Stadium: every seat holder is a person. They sit, lean, clap, wave pennants, follow the play with their eyes, leap up when their side does well (mage-match.js tells
// how each side feels) and send a wave round the ring in the quiet moments. All of it is worked out on the graphics card; the page only picks how finely each person is drawn.
import * as T from 'three';
import { miniature } from './student-sculpt.js';
import { mood, focus, LOOP } from './mage-match.js?v=match-4';
import { night, layer, tau } from './campus-craft.js';
const { sin, cos, min, max, floor, sqrt, PI } = Math;
// the seats as they stand in stadium-2.glb: twelve tiers, twenty blocks, an aisle at each end of a block
const R0 = 83, NT = 12, NS = 20, AISLE = .030, SQUASH = .95, UNIT = 1.8, ORDER = ['s', 's', 's', 'l', 'l', 'l', 'l', 'p', 'p', 'p', 'p', 'p', 'p', 'q', 'q', 'q', 'q', 'w', 'w', 'w'];
const CLOTH = { l: [[0x8a1f22, 0xe9b45c], [0x5d2243, 0xffad55], [0xb2432c, 0xf0dcb0]], p: [[0x2450a8, 0xef5940], [0x3a6fd0, 0xf4d27a], [0xb5392f, 0x9fc4ff]], q: [[0x0f7a68, 0x9ff0c4], [0x183d52, 0x64dfb8], [0x2b9a72, 0xe6f2c0]], s: [[0x262038, 0xf1e6d7], [0xe4dac8, 0x3a2f55], [0x4b3c78, 0xf6ecd8]], w: [[0x2f6a37, 0xd8a55e], [0x264632, 0xc6e07a], [0x5a7a2c, 0x3b2a44]] }, PLAIN = [[0x3b3664, 0xd7b457], [0x6b4a34, 0xe2cfa4], [0x8d8478, 0x4a3f58], [0xd9c9a8, 0x7a4636]];
const SKIN = [0x874c36, 0xedb68b, 0xb06d4b, 0xf0cab2, 0x633825, 0xc2895b, 0xb77c69, 0xddae7d], HAIR = [0x291722, 0x4c2925, 0x9d512c, 0x171222, 0xcc953f, 0xbfb9b5, 0x62233a, 0x8a5a33];

// one person, cut down from the campus students' sculpt to what a spectator needs, with a pennant and a wand to hold
const DROP = new Set([14, 15, 16, 18, 19, 24, 30]);
function figure(level) {
  const P = [], C = [], J = [], N = [], I = [];
  if (level !== 'far') { const g = miniature(level), a = g.attributes, seen = new Map(); for (let i = 0; i < g.index.count; i += 3) { if (DROP.has(a.jointTone.getX(g.index.getX(i)))) continue; for (let k = 0; k < 3; k++) { const v = g.index.getX(i + k); if (!seen.has(v)) { seen.set(v, P.length / 3); P.push(a.position.getX(v), a.position.getY(v), a.position.getZ(v)); N.push(a.normal.getX(v), a.normal.getY(v), a.normal.getZ(v)); C.push(a.color.getX(v), a.color.getY(v), a.color.getZ(v)); J.push(a.jointTone.getX(v), a.jointTone.getY(v)); } I.push(seen.get(v)); } } }
  const tube = (j, tone, rings, n, shade = 1) => { const b = P.length / 3; rings.forEach(([y, w, d, x = 0, z = 0], r) => { for (let h = 0; h < n; h++) { const a = (h + .5) / n * tau; P.push(x + sin(a) * w, y, z + cos(a) * d); N.push(sin(a), r === rings.length - 1 && w < .06 ? .8 : .1, cos(a)); C.push(shade, shade, shade); J.push(j, tone); if (r) { const q = b + (r - 1) * n, k = (h + 1) % n; I.push(q + h, q + k, q + h + n, q + h + n, q + k, q + k + n); } } }); };
  if (level === 'far') { tube(0, 1, [[.86, .17, .13], [1.12, .16, .12], [1.36, .21, .11], [1.47, .06, .06]], 5); tube(1, 3, [[1.46, .05, .06], [1.56, .105, .11], [1.68, .09, .10]], 5); tube(1, 4, [[1.58, .118, .125, 0, -.02], [1.70, .10, .11, 0, -.015], [1.77, .01, .01]], 5);
    for (const d of [-1, 1]) { const s = d < 0 ? 0 : 4; tube(3 + s, 1, [[1.09, .05, .05, .27 * d], [1.40, .066, .066, .212 * d]], 3); tube(4 + s, 1, [[.84, .04, .04, .27 * d], [1.12, .055, .055, .27 * d]], 3); tube(4 + s, 3, [[.72, .035, .045, .27 * d], [.84, .035, .035, .27 * d]], 3); tube(5 + s, 0, [[.46, .065, .065, .108 * d], [.90, .085, .085, .108 * d]], 3, .10); tube(6 + s, 0, [[.05, .06, .09, .108 * d], [.48, .06, .06, .108 * d]], 3, .10); } }
  // the pennant: a stick and a long tail of cloth; and the lit tip of a wand
  const stick = (j, tone, y0, y1, r, shade) => tube(j, tone, [[y0, r, r, .27, .06], [y1, r, r, .27, .06]], 3, shade); stick(40, 0, .60, 1.62, .014, .5);
  { const b = P.length / 3, K = level === 'far' ? 2 : 5; for (let i = 0; i <= K; i++) for (const s of [1, -1]) { const u = i / K; P.push(.27, 1.46 + s * .15 * (1 - .88 * u), .07 + u * .62); N.push(1, 0, 0); C.push(1, 1, 1); J.push(40, 2); } for (let i = 0; i < K; i++) { const a = b + i * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }
  stick(41, 0, .60, 1.02, .013, .4); tube(41, 5, [[1.0, .012, .012, .27, .06], [1.045, .04, .04, .27, .06], [1.09, .012, .012, .27, .06]], 4);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setAttribute('jointTone', new T.Float32BufferAttribute(J, 2)); g.setIndex(I); return g;
}
const POSE = `
attribute vec2 jointTone; attribute vec4 who; attribute vec2 seat; attribute vec3 coatTint, trimTint, skinTint, hairTint;
uniform float uTime, uWave, uWaveOn, uNight; uniform vec2 uMood; uniform vec3 uFocus; varying float vTip;
mat3 rx(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
mat3 ry(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 rz(float a){ float c = cos(a), s = sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
void bend(inout vec3 p, inout vec3 n, vec3 o, mat3 m){ p = o + m * (p - o); n = m * n; }
// who: phase, hair style, side (-1 Silverquill .. 1 Quandrix), temper 0..1; seat: angle round the ring, what is in the hand
void spectator(inout vec3 p, inout vec3 n) {
  float j = jointTone.x, style = who.y, temper = who.w, t = uTime * (.86 + .28 * temper) + who.x * 9.;
  bool curls = style == 0., specs = fract(who.x * 1.91) < .2; bool pennant = seat.y == 1., wand = seat.y == 2.;
  if ((j == 40. && !pennant) || (j == 41. && !wand) || (j == 20. && !curls) || (j == 23. && curls) || (j == 22. && !specs) || (j == 11. && style != 1.) || (j == 12. && style != 2.) || (j == 13. && style != 3.)) { p = vec3(0., .6, 0.); return; }
  // how this one feels just now
  float side = mix(uMood.x, uMood.y, clamp(.5 + .5 * who.z, 0., 1.)), glad = smoothstep(.12 + .55 * temper, .34 + .60 * temper, side + .06 * sin(t * .6));
  float gap = abs(mod(seat.x - uWave + 3.14159, 6.28318) - 3.14159), wave = exp(-gap * gap * 34.) * uWaveOn;
  float own = smoothstep(.90, .99, sin(t * .23 + who.x * 40.)) * .8, up = max(wave, glad * smoothstep(.72, .40, temper) * (.82 + .18 * sin(t * .9))), armsUp = max(max(wave, glad * step(temper, .56)), pennant ? max(.75 * glad, own) : own * step(.86, fract(who.x * 7.3)));
  float claps = (1. - armsUp) * max(glad, .8 * smoothstep(.55, .85, sin(t * .17 + who.x * 25.)) * step(.35, temper));
  float hop = glad * up * abs(sin(t * 5.2)) * .09, beat = sin(t * 8.8), breath = sin(t * 1.9), sway = sin(t * .9 + who.x * 5.);
  // eyes on the play
  vec3 to = transpose(mat3(instanceMatrix)) * (uFocus - instanceMatrix[3].xyz); float look = clamp(atan(to.x, to.z), -1.05, 1.05) + .10 * sin(t * .7), tip = clamp(atan(to.y - 1.4 * dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), length(to.xz)), -.5, .6);
  bool shoe = j == 28. || j == 29.; if (shoe) j = j == 28. ? 6. : 10.;
  if (j >= 20. && j <= 23.) j = 1.;
  if (j == 17.) { float lids = smoothstep(.016, .09, abs(mod(t + 1., 4.86) - 2.43)); p.y = 1.611 + (p.y - 1.611) * (.06 + .94 * lids); j = 1.; }
  if (j == 25.) { float low = clamp((1.005 - p.y) / .247, 0., 1.), front = smoothstep(-.012, .076, p.z) * (1. - up); p.y = mix(p.y, 1.018 - .012 * low, front); p.z += .132 * front * low; j = 0.; }
  if (j == 2.) { p.y = mix(1.414 + (p.y - 1.414) * .50, p.y, up); p.z = mix(-.142 + (p.z + .151) * .36, p.z, up); p.x *= mix(.83, 1., up); j = 0.; }
  bool held = j == 40. || j == 41.; if (j == 26.) j = 4.; if (j == 27. || held) j = 8.;
  if (held && jointTone.y == 2.) { float u = (p.z - .07) / .62; p.x += u * (.07 * sin(t * 7. - u * 6.) + .10 * sin(t * 3.1)); p.y -= u * u * .10; }
  bool torso = j < 5. || j == 7. || j == 8. || j > 10.;
  if (j == 1. || j == 11. || j == 12. || j == 13.) bend(p, n, vec3(0., 1.474, 0.), ry(look * .72) * rx(-tip * .8 + .06 * breath * .4 - .14 * glad * up) * rz(.05 * sway));
  else if (j == 3. || j == 4. || j == 7. || j == 8.) { float d = j < 5. ? -1. : 1.; bool fore = j == 4. || j == 8.;
    // hands on the lap; clapping; thrown up and waving
    float a1 = -.42 + .05 * breath, e1 = -1.02, i1 = .30, meet = .5 + .5 * beat, a2 = -.78 - .12 * temper, e2 = -1.12, i2 = .34 + .20 * meet;
    float wavee = sin(t * (4.4 + 2. * temper) + d * step(.5, fract(who.x * 3.7)) * 1.57), a3 = -2.62 + .22 * wavee, e3 = -.30 - .26 * wavee, o3 = .30 + .24 * wavee; if (pennant || wand) { if (d < 0.) { a3 = mix(a3, a1, step(temper, .3)); e3 = mix(e3, e1, step(temper, .3)); } else { a3 = -2.25; e3 = -.45 + .1 * wavee; o3 = .10 + .55 * wavee; } }
    float A = mix(mix(a1, a2, claps), a3, armsUp), E = mix(mix(e1, e2, claps), e3, armsUp), In = mix(i1, i2, claps) * (1. - armsUp), O = o3 * armsUp;
    if (held) { bend(p, n, vec3(.27, .77, .02), rx(1.45 - 1.05 * armsUp)); }
    if (fore) bend(p, n, vec3(.27 * d, 1.102, .012), rx(E)); bend(p, n, vec3(.212 * d, 1.396, 0.), ry(-d * In) * rx(A)); bend(p, n, vec3(.212 * d, 1.396, 0.), rz(-d * O)); bend(p, n, vec3(.212 * d, 1.396, 0.), rz(d * .10 * (1. - armsUp))); }
  else if (j == 5. || j == 6. || j == 9. || j == 10.) { float d = j < 7. ? -1. : 1.; float knee = mix(1.50, .05, up), hip = mix(-1.50, -.02, up) + .05 * d * sway * (1. - up) * step(.7, temper); if (j == 6. || j == 10.) bend(p, n, vec3(.108 * d, .474, 0.), rx(knee)); bend(p, n, vec3(.108 * d, .88, 0.), ry(d * .16 * (1. - up)) * rx(hip)); }
  if (torso) bend(p, n, vec3(0., .91, 0.), ry(look * .22) * rx(mix(.10 + .10 * temper * glad, -.05, up) + .02 * breath) * rz(.055 * sway + .05 * glad * sin(t * 4.4)));
  p.y += mix(-.44, 0., up) + hop; p.z += mix(0., .22, up);
}
`;
export function stadiumCrowd({ stadium, camera, anim, time }) {
  if (!stadium) return; const root = layer(stadium.group, 'Mage Tower • the stands', [0, 0, 0]); root.userData.keepHall = true;
  let n = 7; const rnd = () => { n = (n * 16807) % 2147483647; return n / 2147483647; }, pick = a => a[floor(rnd() * a.length)], people = [], col = new T.Color(), M = new T.Matrix4(), Q = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), S = new T.Vector3(), P = new T.Vector3();
  for (let b = 0; b < NS; b++) for (let t = 0; t < NT; t++) { const r = (R0 + .55 + t * 2) / UNIT, a0 = b * tau / NS + AISLE, a1 = (b + 1) * tau / NS - AISLE, count = floor((a1 - a0) * r / 1.04), y = (29 + 2.3 * t) / UNIT + .02;
    for (let i = 0; i < count; i++) { const gone = rnd() < .07, a = a0 + (i + .5 + (rnd() - .5) * .22) / count * (a1 - a0), k = 1.20 + rnd() * .20, o = ORDER[b], loyal = rnd() < .78, [coat, trim] = pick(loyal ? CLOTH[o] : PLAIN), x = sin(a) * r, z = cos(a) * r * SQUASH, side = o === 'q' ? 1 : o === 's' ? -1 : max(-1, min(1, (rnd() - .5) * 2.6)), q = rnd(), hold = q < .13 ? 1 : q < .24 ? 2 : 0, d = new Float32Array(34);
      Q.setFromAxisAngle(UP, Math.atan2(-x, -z) + (rnd() - .5) * .14); M.compose(P.set(x, y, z), Q, S.set(k * (.94 + .12 * rnd()), k, k)); d.set(M.elements, 0); d.set([rnd(), floor(rnd() * 4), side, rnd(), a, hold], 16); let at = 22; for (const [h, f] of [[coat, .82 + .3 * rnd()], [trim, 1], [pick(SKIN), 1], [pick(HAIR), 1]]) { col.set(h).multiplyScalar(f); d.set([col.r, col.g, col.b], at); at += 3; } if (!gone) people.push({ x, y: y + .9, z, d, lv: 3 }); } }
  const U = { uTime: time, uNight: night, uWave: { value: 0 }, uWaveOn: { value: 0 }, uMood: { value: new T.Vector2() }, uFocus: { value: new T.Vector3() } }, NP = people.length;
  const m = new T.MeshStandardMaterial({ roughness: .84, vertexColors: true, side: T.DoubleSide }); m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = POSE + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 seated = position; spectator(seated, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = seated;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nfloat tone = jointTone.y; if (tone == 1.) vColor.rgb *= coatTint; if (tone == 2.) vColor.rgb *= trimTint; if (tone == 3.) vColor.rgb *= skinTint; if (tone == 4.) vColor.rgb *= hairTint; vTip = tone == 5. ? 1. : 0.;');
    s.fragmentShader = 'uniform float uNight; varying float vTip;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1., .80, .56) * mix(.03, .42, uNight) + vTip * vec3(1.5, 1.15, .6) * mix(.35, 1.6, uNight);'); }; m.customProgramCacheKey = () => 'stadium-crowd';
  // four levels of finish, each its own batch, refilled as the camera moves
  const level = ['near', 'mid', 'low', 'far'].map((name, l) => { const src = [() => figure(true), () => figure(false), () => figure('distant'), () => figure('far')][l], cap = [90, 700, NP, NP][l]; let made = null; return { cap, get mesh() { if (made) return made; const g = src(); for (const [key, size] of [['who', 4], ['seat', 2], ['coatTint', 3], ['trimTint', 3], ['skinTint', 3], ['hairTint', 3]]) g.setAttribute(key, new T.InstancedBufferAttribute(new Float32Array(cap * size), size).setUsage(T.DynamicDrawUsage)); made = new T.InstancedMesh(g, m, cap); made.instanceMatrix.setUsage(T.DynamicDrawUsage); made.name = 'Spectators • ' + name; made.raycast = () => {}; made.frustumCulled = false; made.castShadow = false; made.receiveShadow = l < 2; root.add(made); return made; }, get ready() { return made; } }; });
  const KEYS = [['who', 16, 4], ['seat', 20, 2], ['coatTint', 22, 3], ['trimTint', 25, 3], ['skinTint', 28, 3], ['hairTint', 31, 3]], eye = new T.Vector3(), centre = new T.Vector3(), clip = new T.Frustum(), pm = new T.Matrix4(), was = new T.Matrix4(), ball = new T.Sphere(new T.Vector3(), 1.6), LIMIT = [95, 38, 19];
  function fill() { root.updateWorldMatrix(true, false); eye.copy(camera.position); root.worldToLocal(eye); pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(root.matrixWorld); clip.setFromProjectionMatrix(pm); const px = camera.projectionMatrix.elements[5] * max(600, min(1440, window.innerHeight || 900)) * .5 * 2.0, use = [0, 0, 0, 0];
    for (const p of people) { ball.center.set(p.x, p.y, p.z); if (!clip.intersectsSphere(ball)) continue; const h = px / max(.5, sqrt((p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2)); let l = 0; while (l < 3 && h < LIMIT[l] * (p.lv <= l ? .88 : 1)) l++; while (l < 3 && use[l] >= level[l].cap) l++; p.lv = l; const g = level[l].mesh, i = use[l]++; g.instanceMatrix.array.set(p.d.subarray(0, 16), i * 16); for (const [key, at, size] of KEYS) g.geometry.attributes[key].array.set(p.d.subarray(at, at + size), i * size); }
    level.forEach((v, l) => { const g = v.ready; if (!g) return; g.count = use[l]; g.visible = use[l] > 0; if (!use[l]) return; for (const a of [g.instanceMatrix, ...KEYS.map(k => g.geometry.attributes[k[0]])]) { a.clearUpdateRanges(); a.addUpdateRange(0, use[l] * a.itemSize); a.needsUpdate = true; } }); }
  let feel = [0, 0], last = 0; root.userData.population = NP;
  anim.push(t => { centre.setFromMatrixPosition(stadium.group.matrixWorld); const far = camera.position.distanceTo(centre); root.visible = far < 1500 && stadium.group.visible !== false; if (!root.visible) return;
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (!pm.equals(was)) { was.copy(pm); fill(); }
    const step = min(1, max(0, t - last) * 2.6); last = t; const want = mood(t); feel = feel.map((v, i) => v + (want[i] - v) * (step || 0)); U.uMood.value.set(...feel); focus(t, U.uFocus.value);
    // a wave goes twice round, once in every quiet spell
    const c = t % LOOP, w = [12.6, 62.6].map(s => c - s).find(s => s >= 0 && s < 5.6); U.uWaveOn.value = w === undefined ? 0 : min(1, w * 2, (5.6 - w) * 2); U.uWave.value = ((w || 0) * tau / 5.4) % tau; });
  return { people, level };
}
