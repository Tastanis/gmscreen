// The two mascots on the mage towers, alive. Silverquill's inkling is a single drop of living ink: it bobs, blinks, looks about, hops, spins itself into a twist, melts to a puddle and squirts
// ink. Quandrix's is 4B (serial 2514B), a cluster of crystal pyramids with two bright eyes and broken gilded rings; each pyramid buds smaller copies of itself, and now and then the whole
// creature sorts itself into a perfect fractal pyramid and falls back together. Both watch the match below (mage-match.js) and answer to it.
import * as T from 'three';
import { night, lights, layer, tau } from './campus-craft.js';
import { alarm, place } from './broom-duel.js?v=match-3';
const { sin, cos, abs, min, max, sqrt, floor, PI } = Math;
const clamp = x => min(1, max(0, x)), ease = x => (x = clamp(x), x * x * (3 - 2 * x)), bump = (t, a, b, soft = .3) => ease((t - a) / soft) * (1 - ease((t - b) / soft));
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), rnd = i => { const s = sin(i * 127.1 + 11.7) * 43758.5453; return s - floor(s); };
const quiet = o => { o.raycast = () => {}; o.castShadow = o.receiveShadow = false; o.frustumCulled = false; return o; };

// ------------------------------------------------------------------ the inkling
// What it does, and when, through one round of the match. Between these it bobs, blinks and looks about
const INK = [['hop', 3], ['squirt', 7.5], ['spin', 13], ['melt', 18], ['alarm', 28.5], ['spray', 30.3], ['spray', 31.7], ['joy', 33.4], ['squirt', 43.2], ['spin', 47], ['hop', 52], ['melt', 61.4], ['squirt', 66.9], ['spin', 69.6]];
const LAST = { hop: 2.6, squirt: 2.4, spin: 3.2, melt: 5.2, alarm: 5.2, spray: 1.3, joy: 3.2 };
export function inkling(root, { time, camera, at, loop, deck = 0 }) {
  const home = layer(root, 'Silverquill inkling', at), body = new T.Group(); home.add(body);
  const U = { uTime: time, uNight: night, uSquash: { value: 1 }, uSwell: { value: 1 }, uTwist: { value: 0 }, uMelt: { value: 0 }, uJig: { value: 0 }, uBend: { value: new T.Vector2() }, uLook: { value: new T.Vector2() }, uOpen: { value: new T.Vector2(1, 0) }, uSlant: { value: 0 } };
  // a drop: round below, drawn up to a curled point
  const prof = [], H = 8.2; for (let i = 0; i <= 46; i++) { const u = i / 46, a = u * PI, y = (1 - cos(a)) / 2, r = 3.35 * sin(a) ** .94 * (1 - .80 * ease((y - .34) / .62) * y ** .55); prof.push(new T.Vector2(max(0, r), y * H * (.93 + .07 * y))); }
  const g = new T.LatheGeometry(prof, 56), m = new T.MeshStandardMaterial({ color: 0x0b0714, roughness: .15, metalness: 0, envMapIntensity: .55 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U);
    s.vertexShader = `uniform float uTime, uSquash, uSwell, uTwist, uMelt, uJig; uniform vec2 uBend; varying vec3 vRest; varying float vRim;
      vec3 drop(vec3 p) { float h = clamp(p.y / ${H.toFixed(1)}, 0., 1.), a = atan(p.x, p.z);
        float wob = 1. + (.018 + .11 * uJig) * sin(p.y * 1.7 - uTime * 5.2 + a) + (.012 + .07 * uJig) * sin(a * 3. + uTime * 3.1 + p.y); p.xz *= wob * mix(uSwell, 1., h * h);
        float t = uTwist * h * h * 5.; p.xz = mat2(cos(t), sin(t), -sin(t), cos(t)) * p.xz; p.xz *= 1. - .22 * abs(uTwist) * h * (1. - h) * 3.; p.xz *= 1. + abs(uTwist) * .16 * h * sin(a * 3. + t);
        float curl = h * h * h; p.x += curl * (uBend.x + 1.15 + .5 * sin(uTime * 1.3)); p.z += curl * (uBend.y + .35 * sin(uTime * 1.7 + 1.)); p.y -= curl * curl * 1.0 * (1. - abs(uTwist));
        p.y *= uSquash; p.xz /= sqrt(max(.3, uSquash));
        float edge = 1. + .13 * sin(a * 5. + 1.7) + .08 * sin(a * 9. + uTime * 2.) ; p.xz *= mix(1., 1.36 * edge, uMelt); p.y = mix(p.y, p.y * .085 + .10 * sin(length(p.xz) * 2.4 - uTime * 5.) * h, uMelt); return p; }\n` + s.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal; { vec3 T0 = normalize(cross(vec3(0., 1., .001), vec3(normal.x, 0., normal.z) + vec3(1e-4, 0., 0.))), B0 = normalize(cross(normal, T0)), o = drop(position); vec3 a = drop(position + T0 * .05) - o, b = drop(position + B0 * .05) - o; objectNormal = normalize(cross(a, b)); vec3 outw = vec3(o.xz * 1.0, 0.).xzy; outw.y = (position.y - 2.6) * .35; if (dot(objectNormal, outw) < 0. && uMelt < .5) objectNormal = -objectNormal; if (uMelt >= .5) objectNormal.y = abs(objectNormal.y); }`)
      .replace('#include <begin_vertex>', 'vec3 transformed = drop(position); vRest = position;');
    s.fragmentShader = `uniform float uTime, uNight, uSlant, uMelt; uniform vec2 uLook, uOpen; varying vec3 vRest;
      float eye(vec3 r, float side) { vec2 c = vec2(side * 1.18, 4.02) + uLook, q = r.xy - c; q.y += side * q.x * uSlant; float open = max(.05, uOpen.x); vec2 e = q / vec2(.80, 1.06 * open); float d = length(e), w = fwidth(d) + .02; float on = smoothstep(1. + w, 1. - w, d);
        float cut = length(q / vec2(1.0, 1.0) - vec2(0., -.72)); on *= mix(1., smoothstep(.80 - .04, .80 + .04, cut), uOpen.y); return on * smoothstep(.4, .9, r.z); }\n` + s.fragmentShader
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float eyes = max(eye(vRest, 1.), eye(vRest, -1.)), halo = 0.; { vec2 a = (vRest.xy - vec2(1.18, 4.02) - uLook) / 1.5, b = (vRest.xy - vec2(-1.18, 4.02) - uLook) / 1.5; halo = (exp(-dot(a, a) * 1.4) + exp(-dot(b, b) * 1.4)) * step(0., vRest.z); }
        float rim = pow(clamp(1. - dot(normalize(normal), normalize(vViewPosition)), 0., 1.), 2.6); vec3 V_ = normalize(vViewPosition), R_ = reflect(-V_, normalize(normal)); float sheen = smoothstep(.55, .8, R_.y) * smoothstep(.98, .86, R_.y);
        totalEmissiveRadiance += vec3(.24, .15, .50) * rim * mix(.55, 1.2, uNight) + vec3(.5, .45, .7) * sheen * .22 + vec3(.95, .75, .42) * halo * .16 * uOpen.x + vec3(1.95, 1.72, 1.12) * eyes;`); };
  m.customProgramCacheKey = () => 'inkling-drop'; const mesh = quiet(new T.Mesh(g, m)); body.add(mesh);
  // its puddle, the drops it throws and the splashes they leave
  const inkM = new T.MeshStandardMaterial({ color: 0x130d20, roughness: .14, metalness: .1, emissive: 0x2a1d4c, emissiveIntensity: .55 }), blot = new T.CircleGeometry(1, 40).rotateX(-PI / 2); { const p = blot.attributes.position; for (let i = 1; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + .13 * sin(a * 5) + .09 * sin(a * 8 + 1) + .05 * sin(a * 13); p.setXYZ(i, p.getX(i) * k, 0, p.getZ(i) * k); } }
  const pool = quiet(new T.Mesh(blot, inkM)); pool.position.y = .07; home.add(pool);
  const ND = 150, drops = quiet(new T.InstancedMesh(new T.IcosahedronGeometry(1, 2), inkM, ND)), splats = quiet(new T.InstancedMesh(blot, inkM, ND)); home.add(drops, splats); drops.count = splats.count = 0;
  // every throw is written down once: when, from where, how fast, and what it lands on
  const thrown = []; { let n = 0; const throwInk = (t0, count, fn) => { for (let i = 0; i < count; i++) { const o = fn(i, n++); thrown.push({ t: t0 + o.dt, p: o.p, v: o.v, r: o.r }); } };
    for (const [act, t] of INK) {
      if (act === 'squirt') throwInk(t + .95, 46, (i, n) => { const a = rnd(n) * tau, h = 3.2 + rnd(n + .3) * 5.2; return { dt: i * .013, p: V(.4, 8.0, 0), v: V(cos(a) * h * .62, 12 + rnd(n + .7) * 11, sin(a) * h * .62), r: .16 + .34 * rnd(n + .9) ** 2 }; });
      if (act === 'spin') throwInk(t + .7, 40, (i, n) => { const a = i * .9; return { dt: i * .045, p: V(cos(a) * 2.9, 3 + rnd(n) * 2.5, sin(a) * 2.9), v: V(cos(a + 1) * 8.5, 3 + rnd(n + .4) * 5, sin(a + 1) * 8.5), r: .13 + .20 * rnd(n + .8) }; });
      if (act === 'melt') throwInk(t + 3.55, 24, (i, n) => { const a = i / 24 * tau; return { dt: 0, p: V(cos(a) * 3.4, .5, sin(a) * 3.4), v: V(cos(a) * 5, 9 + rnd(n) * 6, sin(a) * 5), r: .15 + .2 * rnd(n + .5) }; });
      if (act === 'spray') throwInk(t + .45, 40, (i, n) => { const a = (rnd(n) - .5) * .5 - 1.02; return { dt: i * .012, p: V(2.2, 6.6, -1.4), v: V(cos(a) * (13 + 7 * rnd(n + .2)), 2 + rnd(n + .6) * 7, sin(a) * (13 + 7 * rnd(n + .2))), r: .16 + .26 * rnd(n + .4) }; }); } }
  const pose = new T.Object3D(), G = 26, dir = V(), look = V(), S = {}; let yaw = PI / 2;
  // from the left of the field it looks to the right along +x; its face is on +z
  return (clock, dt) => {
    const t = ((clock % loop) + loop) % loop, b = clock; Object.assign(S, { squash: 1 + .035 * sin(b * 2.4), swell: 1 - .02 * sin(b * 2.4), twist: 0, melt: 0, jig: .06, y: .35 + .22 * sin(b * 1.6), spin: 0, open: 1, smile: 0, slant: 0, lx: .42 * sin(b * .53) + .22 * sin(b * 1.31), ly: .12 * sin(b * .77), bx: .5 * sin(b * 1.1), bz: .4 * cos(b * .9), face: 0, pool: 1 });
    const bl = (b + 1.7) % 3.7, bl2 = (b + 4) % 9.1; const lid = max(1 - abs(bl - .11) / .11, 1 - abs(bl2 - .1) / .1, 0); S.open *= 1 - .95 * ease(lid * 1.6);
    for (const [act, t0] of INK) { const s = (t - t0 + loop) % loop, L = LAST[act]; if (s > L) continue; const out = 1 - ease((s - L + .5) / .5), after = x => s > x ? Math.exp(-(s - x) * 3.4) * cos((s - x) * 15) : 0;
      if (act === 'hop') for (const k of [0, 1.15]) { const u = s - k; if (u < 0 || u > 1.15) continue; const fly = clamp((u - .3) / .55), y = 4 * fly * (1 - fly) * 5.2; S.y += y; S.squash *= 1 - .34 * bump(u, .02, .24, .14) + .28 * bump(u, .32, .52, .12) - .30 * bump(u, .84, .92, .10); S.jig += .5 * bump(u, .9, 1.1, .15); S.smile = max(S.smile, bump(u, .3, 1.0, .15)); }
      if (act === 'squirt') { const inh = bump(s, .15, .85, .45), blow = bump(s, .93, 1.45, .12); S.swell *= 1 + .26 * inh - .12 * blow; S.squash *= 1 - .16 * inh + .24 * blow + .12 * after(1.6); S.open *= 1 - .75 * inh; S.jig += .6 * blow; S.bx *= 1 - blow; S.bz *= 1 - blow; S.smile = max(S.smile, bump(s, 1.7, 2.2, .2)); }
      if (act === 'spin') { const w = bump(s, .35, 2.2, .45); S.spin += ease(s / 2.9) * tau * 4; S.twist += 1.05 * w * out; S.squash *= 1 + .22 * w + .14 * after(2.45); S.y += 1.6 * w; S.jig += .25 * w; S.smile = max(S.smile, w); }
      if (act === 'melt') { const down = ease(s / 1.0) * (1 - ease((s - 3.5) / .22)); S.melt = down; S.y *= 1 - down; S.squash *= 1 + (s > 3.5 ? .42 * Math.exp(-(s - 3.5) * 2.6) * cos((s - 3.5) * 12) : 0); S.jig += .5 * bump(s, 3.5, 4.3, .2); S.lx += 1.0 * sin(s * 2.2) * down; S.open *= 1 - .3 * down; S.pool = 1 + .9 * down; }
      if (act === 'alarm') { const w = bump(s, .1, L - .4, .3); S.open *= 1 + .28 * w; S.lx += .06 * sin(s * 41) * w; S.bx += .3 * sin(s * 37) * w; S.squash *= 1 + .08 * w * abs(sin(s * 9)); S.y += .5 * w * abs(sin(s * 9)); S.face = max(S.face, w); S.ly -= .25 * w; S.jig += .2 * w; }
      if (act === 'spray') { const inh = bump(s, .0, .36, .2), blow = bump(s, .42, .95, .1); S.swell *= 1 + .24 * inh; S.squash *= 1 + .16 * blow; S.bx += 2.4 * blow; S.bz += 1.6 * blow; S.slant += .42 * bump(s, 0, 1.1, .15); S.jig += .45 * blow; S.face = 1; }
      if (act === 'joy') { const w = bump(s, .1, L - .5, .3), j = abs(sin(s * 5.4)); S.y += 2.6 * j * w; S.squash *= 1 + .18 * (j - .55) * w; S.smile = max(S.smile, w); S.spin += .5 * sin(s * 2.7) * w; S.jig += .2 * w * (1 - j); } }
    // a rider comes for it: it stares, shrinks back and shivers, and hops for joy once they are gone
    const A = alarm(b, 0), hopA = abs(sin(b * 5.4)); S.open *= 1 + .26 * A.fear; S.bx += .26 * sin(b * 37) * A.fear; S.squash *= (1 - .15 * A.fear) * (1 + .18 * (hopA - .55) * A.joy); S.y = S.y * (1 - A.fear) + 2.4 * hopA * A.joy; S.jig += .16 * A.fear; S.smile = max(S.smile, A.joy); S.ly += .16 * A.fear; S.lx *= 1 - A.fear;
    // it turns between the field and whoever is watching; when the stair grows toward it, it faces that
    home.worldToLocal(look.copy(camera.position)); const watch = Math.atan2(look.x, look.z), field = PI / 2, turnTo = .5 + .5 * sin(b * .21 + 1); let want = field + ease((turnTo - .35) / .3) * (((watch - field + PI * 3) % tau) - PI); want += (1.02 + PI / 2 - .9 - want) * S.face * .9; if (A.fear > .01) { place(b, A.who, look).sub(home.position); want += (((Math.atan2(look.x, look.z) - want + PI * 3) % tau) - PI) * A.fear; } const step = ((want - yaw + PI * 3) % tau) - PI; yaw += step * min(1, (dt || .016) * (2.6 + 5 * A.fear));
    body.rotation.y = yaw + S.spin; body.position.y = S.y + deck; U.uSquash.value = S.squash; U.uSwell.value = S.swell; U.uTwist.value = S.twist; U.uMelt.value = S.melt; U.uJig.value = min(1, S.jig); U.uBend.value.set(S.bx, S.bz); U.uLook.value.set(S.lx, S.ly); U.uOpen.value.set(S.open, S.smile); U.uSlant.value = S.slant;
    const low = clamp(1 - S.y / 4); pool.scale.setScalar((2.2 + .9 * low) * S.pool * (1 - .55 * S.melt)); pool.visible = S.melt < .6;
    let n = 0, k = 0; for (const d of thrown) { const s = ((t - d.t) % loop + loop) % loop; if (s > 4.6) continue; const floorY = Math.hypot(d.p.x + d.v.x * .9, d.p.z + d.v.z * .9) < 5.4 ? .1 : -60, land = (d.v.y + sqrt(d.v.y ** 2 + 2 * G * max(.01, d.p.y - floorY))) / G;
      if (s < land) { dir.set(d.v.x, d.v.y - G * s, d.v.z); const sp = dir.length(), x = d.p.x + d.v.x * s, y = d.p.y + d.v.y * s - G * s * s / 2, z = d.p.z + d.v.z * s, st = 1 + sp * .035, fade = floorY < 0 ? 1 - ease((s - 1.7) / .6) : 1; if (fade < .02) continue; pose.position.set(x, y, z); pose.quaternion.setFromUnitVectors(V.up, dir.divideScalar(sp)); pose.scale.set(d.r * fade / sqrt(st), d.r * st * fade, d.r * fade / sqrt(st)); pose.updateMatrix(); drops.setMatrixAt(n++, pose.matrix); if (n >= ND) break; }
      else if (floorY > 0) { const u = s - land, w = d.r * 2.4 * ease(u / .12) * (1 - ease((u - .6) / 1.6)); if (w < .02) continue; pose.position.set(d.p.x + d.v.x * land, .09 + (k % 9) * .004, d.p.z + d.v.z * land); pose.rotation.set(0, d.r * 40, 0); pose.scale.set(w, 1, w); pose.updateMatrix(); splats.setMatrixAt(k++, pose.matrix); } }
    drops.count = n; splats.count = k; drops.instanceMatrix.needsUpdate = splats.instanceMatrix.needsUpdate = true; };
}
V.up = V(0, 1, 0);

// ------------------------------------------------------------------ 4B
// unfold: every pyramid opens and buds smaller copies; order: all of them sort into a fractal pyramid; whirl: rings and body race; slam: it throws off whoever grabs it
const ACTS = [['unfold', 5.2], ['grow', 12.7], ['whirl', 22.8], ['order', 27.9], ['unfold', 36.6], ['whirl', 45], ['alarm', 52], ['slam', 55], ['joy', 56.6], ['order', 61.7]];
const SPAN = { unfold: 7.5, order: 8.5, whirl: 5, grow: 4.2, alarm: 3.2, slam: 1.9, joy: 5 };
// one crystal and its glass, shared by 4B and by the stair the Quandrix players grow
export function crystal(time) {
  // one crystal: a square pyramid, gilded along its edges
  const P = [], Nn = [], A = [], tri = (a, b, c, uv, gold) => { const n = V().subVectors(b, a).cross(V().subVectors(c, a)).normalize(); for (const [i, p] of [a, b, c].entries()) { P.push(p.x, p.y, p.z); Nn.push(n.x, n.y, n.z); A.push(uv[i][0], uv[i][1], gold); } };
  const apex = V(0, .95, 0), Bc = [V(-.72, -.45, -.72), V(.72, -.45, -.72), V(.72, -.45, .72), V(-.72, -.45, .72)]; for (let i = 0; i < 4; i++) { const a = Bc[i], b = Bc[(i + 1) % 4]; tri(b, a, apex, [[-1, 0], [1, 0], [0, 1.9]], 0); } tri(Bc[0], Bc[1], Bc[2], [[-1, -.5], [1, -.5], [1, 1.5]], 0); tri(Bc[0], Bc[2], Bc[3], [[-1, -.5], [1, 1.5], [-1, 1.5]], 0);
  const bar = (a, b, r) => { const d = V().subVectors(b, a).normalize(), x = V().crossVectors(d, abs(d.y) < .9 ? V.up : V(1, 0, 0)).normalize(), y = V().crossVectors(d, x); const ring = p => [0, 1, 2].map(k => p.clone().addScaledVector(x, r * cos(k * tau / 3)).addScaledVector(y, r * sin(k * tau / 3))); const p = ring(a), q = ring(b), z = [[0, 0], [0, 0], [0, 0]]; for (let k = 0; k < 3; k++) { const j = (k + 1) % 3; tri(p[k], q[k], q[j], z, 1); tri(p[k], q[j], p[j], z, 1); } };
  for (let i = 0; i < 4; i++) { bar(Bc[i], Bc[(i + 1) % 4], .031); bar(Bc[i], apex, .031); }
  const shape = new T.BufferGeometry(); shape.setAttribute('position', new T.Float32BufferAttribute(P, 3)); shape.setAttribute('normal', new T.Float32BufferAttribute(Nn, 3)); shape.setAttribute('face', new T.Float32BufferAttribute(A, 3));
  const U = { uTime: time, uNight: night, uGlow: { value: 1 } };
  const glass = key => { const m = new T.MeshStandardMaterial({ roughness: .2, metalness: .25, envMapIntensity: .45, side: T.DoubleSide });
    m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = 'attribute vec3 face; varying vec3 vFace; varying float vWho;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvFace = face; ${key === 'glass' ? 'vWho = instanceColor.r * 7.0;' : 'vWho = 1.0;'}`).replace('#include <color_vertex>', '');
      s.fragmentShader = `uniform float uTime, uNight, uGlow; varying vec3 vFace; varying float vWho;
        // smaller and smaller copies of the face, folded into it and slowly turning
        vec2 nest(vec2 p, float t) { float l = 1e3, g = 0., k = 1.; for (int i = 0; i < 5; i++) { p.x = abs(p.x); float a = .52 + .10 * sin(t * .31 + float(i)); p = mat2(cos(a), -sin(a), sin(a), cos(a)) * (p - vec2(.30, .42)); p.y = abs(p.y) - .16; p *= 1.72; k *= 1.72; l = min(l, abs(p.y) / k); g += exp(-3. * abs(length(p) - .7)) / float(i + 1); } return vec2(l, g); }\n` + s.fragmentShader.replace('#include <color_fragment>', `
        bool gilt = vFace.z > .5; float px = max(fwidth(vFace.x), fwidth(vFace.y)); vec2 f = nest(vFace.xy * vec2(1., .9), uTime + vWho * 3.); float line = smoothstep(.006 + px, .001, f.x) * smoothstep(.09, .02, px), hueAt = fract(vWho * .618 + .06 * vFace.y);
        vec3 deep = mix(vec3(.004, .10, .085), vec3(.01, .10, .20), smoothstep(.55, .9, hueAt)), bright = mix(mix(vec3(.0, .56, .27), vec3(.22, .72, .05), smoothstep(.0, .3, hueAt) * smoothstep(.5, .3, hueAt)), vec3(.0, .40, .74), smoothstep(.6, .85, hueAt)); float up_ = clamp(vFace.y * .52, 0., 1.);
        float facet = fract(sin(dot(floor(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))) * 3.), vec3(3.1, 7.7, 5.3)) + vWho * 13.) * 91.7); vec3 cry = mix(deep, bright, clamp(.05 + .30 * facet + .55 * up_ * up_ + .17 * smoothstep(.55, 1.5, f.y) * smoothstep(.2, .04, px), 0., 1.)); diffuseColor.rgb = gilt ? vec3(.78, .50, .14) : cry * .42;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gilt ? .36 : .30;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gilt ? .85 : .12;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float fres = pow(max(0., 1. - abs(dot(normalize(normal), normalize(vViewPosition)))), 2.2); totalEmissiveRadiance += gilt ? vec3(.62, .40, .11) * mix(.34, .8, uNight) * uGlow : (cry * (.30 + .22 * sin(uTime * 1.4 + vWho * 9. - vFace.y * 2.)) + vec3(.80, .58, .18) * line * .24 + bright * fres * .30) * mix(.50, 1.15, uNight) * uGlow;`); };
    m.customProgramCacheKey = () => '4b-' + key; return m; };
  return { shape, glass, U };
}
export function fractal4B(root, { time, camera, at, loop }) {
  const home = layer(root, '4B, the Quandrix mascot', at), body = new T.Group(); home.add(body);
  const { shape, glass, U } = crystal(time);
  // the family: 14 great pyramids on a sphere, each with three buds, each of those with three more
  const kin = []; for (let i = 0; i < 14; i++) { const y = 1 - (i + .5) / 7, a = i * 2.39996 + .4, r = sqrt(1 - y * y), n = V(cos(a) * r, y, sin(a) * r), side = V(rnd(i) - .5, rnd(i + .2) - .5, rnd(i + .4) - .5).cross(n).normalize(), tip = n.clone().multiplyScalar(.72).addScaledVector(side, .75).normalize(), q = new T.Quaternion().setFromUnitVectors(V.up, tip).multiply(new T.Quaternion().setFromAxisAngle(V.up, rnd(i + .6) * tau)); kin.push({ lv: 0, n, q, s: 2.15 + .75 * rnd(i + .8), axis: tip, seed: rnd(i + .1) }); }
  for (let lv = 1; lv < 3; lv++) for (const p of kin.filter(k => k.lv === lv - 1)) { const i0 = kin.indexOf(p); for (let c = 0; c < 3; c++) { const off = [V(.72, -.1, .72), V(-.72, -.1, .5), V(0, 1.28, 0)][c]; kin.push({ lv, up: p, off, tilt: new T.Quaternion().setFromAxisAngle(V(rnd(i0 + c) - .5, .3, rnd(i0 + c + .5) - .5).normalize(), 1.1), s: .44, seed: rnd(i0 * 3 + c + .3) }); } }
  const N = kin.length; for (const k of kin) { k.P = V(); k.Q = new T.Quaternion(); k.S = 1; }
  // where each goes when they fall into order: five half-size copies at the corners and the top, and each of those the same again (125 places)
  const places = []; { const five = [V(-.72, -.45, -.72), V(.72, -.45, -.72), V(.72, -.45, .72), V(-.72, -.45, .72), V(0, .95, 0)], put = (c, s, d) => { if (!d) { places.push([c, s]); return; } for (const f of five) put(c.clone().addScaledVector(f, s / 2), s / 2, d - 1); }; put(V(0, -.7, 0), 6.3, 3); } places.sort((a, b) => a[0].y - b[0].y); { const free = kin.map((k, i) => i).sort((a, b) => kin[a].lv - kin[b].lv || a - b); free.forEach((i, j) => kin[i].place = places[j] || null); }
  const swarm = quiet(new T.InstancedMesh(shape, glass('glass'), N)); body.add(swarm); { const c = new T.Color(); kin.forEach((k, i) => swarm.setColorAt(i, c.setRGB(k.lv ? k.up.seed * .8 + k.seed * .2 : k.seed, 0, 0))); }
  // the heart, and its two bright eyes
  const heart = quiet(new T.Mesh(new T.IcosahedronGeometry(2.55, 0), new T.MeshStandardMaterial({ color: 0x06332c, roughness: .2, metalness: .3, emissive: 0x0b7a5c, emissiveIntensity: .55, flatShading: true }))); body.add(heart);
  const face = new T.Group(); home.add(face); const orb = new T.MeshBasicMaterial({ color: new T.Color(1.5, 2.6, 2.0), toneMapped: false }), eyes = [-1, 1].map(s => { const e = quiet(new T.Mesh(new T.SphereGeometry(.42, 14, 10), orb)); e.position.set(s * 1.32, .25, 3.75); face.add(e); return e; });
  const haloM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { k: { value: 1 } }, vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); c.xy += position.xy * length(modelMatrix[0].xyz); c.z += .9 * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * c; }', fragmentShader: 'varying vec2 v; uniform float k; void main(){ float d = length(v); gl_FragColor = vec4(vec3(.35, 1., .72) * k * (.9 * exp(-d * d * 7.) + .25 * max(0., 1. - d)) * smoothstep(1., .7, d), 1.); }' });
  for (const e of eyes) { const h = quiet(new T.Mesh(new T.PlaneGeometry(3.4, 3.4), haloM)); e.add(h); h.renderOrder = 5; }
  // broken rings: gilded arcs with a crystal at each end, every one on its own axis
  const arcs = [[6.1, 2.15, .35, .55, .2], [5.5, 1.75, 1.25, -.7, 2.6], [6.5, 1.5, -.75, .42, 4.1], [5.8, 1.9, 2.2, -.5, 5.3], [6.9, 1.1, -1.7, .62, 1.2]].map(([r, len, tilt, w, a0], i) => { const spin = new T.Group(), hold = new T.Group(); hold.rotation.set(tilt, i * 1.3, tilt * .4); hold.add(spin); body.add(hold);
    const p = [], n = [], fa = [], id = [], K = 22, sec = [[-.17, -.30, 0], [.17, -.30, 0], [.17, .30, 1], [-.17, .30, 1]]; for (let k = 0; k <= K; k++) { const a = k / K * len, thick = .35 + .65 * sin(min(1, k / 4, (K - k) / 4) * PI / 2); for (let e = 0; e < 4; e++) for (const f of [0, 1]) { const [u, v] = sec[f ? (e + 1) % 4 : e], rr = r + u * thick; p.push(cos(a) * rr, v * thick, sin(a) * rr); const s = [[0, -1], [1, 0], [0, 1], [-1, 0]][e]; n.push(cos(a) * s[0], s[1], sin(a) * s[0]); fa.push((k / K * 9) % 2 - 1, f, e % 2 ? 0 : 1); } if (k) for (let e = 0; e < 4; e++) { const b = (k - 1) * 8 + e * 2; id.push(b, b + 8, b + 1, b + 1, b + 8, b + 9); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); g.setAttribute('face', new T.Float32BufferAttribute(fa, 3)); g.setIndex(id); spin.add(quiet(new T.Mesh(g, band)));
    return { spin, r, len, w, a0, hold, beads: [[0, .75], [len * .52, .5], [len, .85]] }; });
  function band0() { return glass('band'); } var band = band || null; arcs.forEach(a => { a.spin.children[0].material = band = band || band0(); });
  const beads = quiet(new T.InstancedMesh(shape, swarm.material, 30)); body.add(beads); { const c = new T.Color(); for (let i = 0; i < 30; i++) beads.setColorAt(i, c.setRGB(rnd(i >> 1), 0, 0)); }
  const shock = quiet(new T.Mesh(new T.SphereGeometry(1, 32, 20), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { k: { value: 0 }, uTime: time }, vertexShader: 'varying vec3 n, e, p; void main(){ p = position; vec4 m = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); e = normalize(-m.xyz); gl_Position = projectionMatrix * m; }', fragmentShader: 'uniform float k; varying vec3 n, e, p; void main(){ float f = pow(max(0., 1. - abs(dot(normalize(n), normalize(e)))), 2.); vec3 q = abs(fract(p * 4.) - .5); float g = smoothstep(.06, .0, abs(min(q.x + q.y, min(q.y + q.z, q.x + q.z)) - .5)); gl_FragColor = vec4(vec3(.25, 1., .7) * k * (f * 1.3 + g * .5), 1.); }' }))); home.add(shock);
  lights(home, [[0, 0, 0, 15, 0x2ff0b0, .55]], time, .25, 3000, .05);
  const d = V(), q = new T.Quaternion(), q2 = new T.Quaternion(), M = new T.Matrix4(), sc = V(), look = V(), spinQ = new T.Quaternion(), Z = {}; let yaw = -PI / 2;
  return (clock, dt) => {
    const t = ((clock % loop) + loop) % loop, b = clock; Object.assign(Z, { open: .12 * sin(b * .9) + .10, bud: .0, order: 0, size: 1, rush: 0, spin: 0, wide: 1, y: .5 * sin(b * 1.1), shake: 0, glow: 1, face: 0, squint: 0 });
    for (const [act, t0] of ACTS) { const s = t - t0, L = SPAN[act]; if (s < 0 || s > L) continue; const w = bump(s, 0, L - 1.0, 1.0);
      if (act === 'unfold') { Z.open += 1.9 * w; Z.bud = max(Z.bud, ease((s - .6) / 1.6) * (1 - ease((s - L + 1.9) / 1.5))); Z.spin += ease(s / L) * tau; Z.glow += .25 * w; }
      if (act === 'order') { Z.order = max(Z.order, ease(s / 2.0) * (1 - ease((s - L + 1.8) / 1.6))); Z.glow -= .15 * w; }
      if (act === 'whirl') { Z.rush += ease(s / L) * tau * 3; Z.spin += ease(s / L) * tau * 2; Z.open += .5 * w; Z.y += 1.2 * w; }
      if (act === 'grow') { Z.size *= 1 - .52 * bump(s, .1, .9, .5) + .24 * bump(s, 1.7, 3.0, .5); Z.spin += ease(s / L) * tau; Z.bud = max(Z.bud, .8 * bump(s, 1.6, 3.0, .5)); }
      if (act === 'alarm') { const u = bump(s, .2, 3, .3); Z.shake = .10 * u; Z.wide = 1 + .35 * u; Z.face = u; Z.open -= .10 * u; Z.size *= 1 - .10 * u; }
      if (act === 'slam') { const u = ease(s / .16) * Math.exp(-max(0, s - .16) * 2.3); Z.open += 4.6 * u; Z.bud = max(Z.bud, min(1, u * 1.6)); Z.glow += 1.6 * u; Z.spin += ease(s / 1.9) * tau; Z.rush += ease(s / 1.6) * tau * 2; Z.squint = u; shock.scale.setScalar(4 + 26 * (1 - (1 - clamp(s / .9)) ** 2)); shock.material.uniforms.k.value = .9 * (1 - ease(s / .95)); shock.visible = s < .95; }
      if (act === 'joy') { const j = abs(sin(s * 4.4)); Z.y += 2.1 * j * w; Z.spin += ease(s / L) * tau * 3; Z.squint = max(Z.squint, .75 * w); Z.glow += .3 * w; } }
    if (t < 55 || t > 56) shock.visible = false;
    // a rider comes for it: it draws its crystals in and stares; saved, it bounces and spins its rings
    const A = alarm(b, 1); Z.shake = max(Z.shake, .09 * A.fear); Z.wide *= 1 + .34 * A.fear; Z.open *= 1 - .8 * A.fear; Z.size *= 1 - .09 * A.fear; Z.y += 1.9 * abs(sin(b * 4.4)) * A.joy; Z.squint = max(Z.squint, .75 * A.joy); Z.glow += .35 * A.joy; Z.open += .5 * A.joy;
    home.worldToLocal(look.copy(camera.position)); const watch = Math.atan2(look.x, look.z), field = -PI / 2, turnTo = .5 + .5 * sin(b * .17); let want = field + ease((turnTo - .3) / .3) * (((watch - field + PI * 3) % tau) - PI); want += (((-2.2 - want + PI * 3) % tau) - PI) * Z.face; if (A.fear > .01) { place(b, A.who, look).sub(home.position); want += (((Math.atan2(look.x, look.z) - want + PI * 3) % tau) - PI) * A.fear; } yaw += (((want - yaw + PI * 3) % tau) - PI) * min(1, (dt || .016) * (2.2 + 5 * A.fear));
    const o = Z.order, sx = Z.shake * sin(b * 53), sz = Z.shake * cos(b * 47); body.position.set(sx, Z.y, sz); body.scale.setScalar(Z.size); spinQ.setFromAxisAngle(d.set(.24, 1, .1).normalize(), b * .28 + Z.spin).multiply(q.setFromAxisAngle(d.set(1, 0, .3).normalize(), (.25 * sin(b * .37)) * (1 - o)));
    U.uGlow.value = Z.glow; heart.quaternion.copy(spinQ).multiply(q.setFromAxisAngle(V.up, -b * .5)); heart.scale.setScalar(max(.02, 1 - o));
    kin.forEach((k, i) => { let s;
      if (!k.lv) { k.P.copy(k.n).multiplyScalar(2.55 + Z.open * (1 + .5 * k.seed) + .13 * sin(b * 1.7 + k.seed * 20)); q.setFromAxisAngle(k.axis, .3 * sin(b * .6 + k.seed * 9) + Z.open * .55 * (k.seed > .5 ? 1 : -1)); k.Q.copy(q).multiply(k.q); k.S = k.s; k.P.applyQuaternion(spinQ); k.Q.premultiply(spinQ); s = 1; }
      else { const p = k.up, grow = ease(Z.bud * (k.lv === 1 ? 1.7 : 2.4) - (k.lv === 1 ? 0 : 1.0) - k.seed * .3), rest = k.lv === 1 ? .55 : 0; s = max(rest, grow); d.copy(k.off).multiplyScalar(p.S0 * (.62 + .75 * grow)).applyQuaternion(p.Q0); k.P.copy(p.P0).add(d); q.copy(k.tilt).slerp(q2.identity(), 0); q2.setFromAxisAngle(V.up, b * .7 * (k.seed > .5 ? 1 : -1) + grow * 2.4); k.Q.copy(p.Q0).multiply(q).multiply(q2); k.S = p.S0 * k.s * s; }
      k.P0 = (k.P0 || V()).copy(k.P); k.Q0 = (k.Q0 || new T.Quaternion()).copy(k.Q); k.S0 = max(.001, k.S);
      if (o > 0) { const u = ease(clamp(o * 1.6 - (k.place ? (k.place[0].y + 3) * .07 : 0) - k.seed * .22)); if (k.place) { q.setFromAxisAngle(V.up, b * .45 + Z.spin); d.copy(k.place[0]).applyQuaternion(q); d.y += 0; k.P.lerp(d, u); k.P.addScaledVector(d.normalize(), 1.6 * sin(u * PI)); k.Q.slerp(q, u); k.S += (k.place[1] * .985 - k.S) * u; } else k.S *= 1 - u; }
      swarm.setMatrixAt(i, M.compose(k.P, k.Q, sc.setScalar(max(.0001, k.S)))); }); swarm.instanceMatrix.needsUpdate = true;
    let n = 0; for (const a of arcs) { const an = a.a0 + b * a.w + Z.rush * Math.sign(a.w), push = 1 + .16 * o + .05 * Z.open; a.spin.rotation.y = an; a.spin.scale.setScalar(push); a.hold.updateMatrix(); a.spin.updateMatrix(); for (const [u, s] of a.beads) for (const f of [1, -1]) { d.set(cos(u) * a.r, 0, sin(u) * a.r); q.setFromAxisAngle(V(1, 0, 0), f > 0 ? 0 : PI); d.y += f * .45 * s; M.compose(d, q, sc.set(s, s * 1.15, s)); M.premultiply(a.spin.matrix).premultiply(a.hold.matrix); beads.setMatrixAt(n++, M); } } beads.count = n; beads.instanceMatrix.needsUpdate = true;
    const bl = (b + .6) % 4.3, lid = 1 - .93 * ease(1.6 * max(0, 1 - abs(bl - .1) / .1)); face.position.copy(body.position); face.rotation.y = yaw; face.scale.setScalar(Z.size); const out = 1.18 + Z.open * .16 + .25 * o; eyes.forEach((e, i) => { e.position.set((i ? 1 : -1) * 1.32 + .3 * sin(b * .6), .25 + .2 * sin(b * .43) + .4 * o, 3.75 * out); e.scale.set(Z.wide, Z.wide * lid * (1 - .6 * Z.squint), Z.wide); }); haloM.uniforms.k.value = (.55 + .45 * night.value) * lid; };
}
