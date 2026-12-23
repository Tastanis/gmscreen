// The two big walkers of the campus: the Wanderer on its round of Prismari, and Nanny Sugarmire's house on its root legs round the
// Detention Bog. long-walk.js plans where each foot comes down and how the body is carried; here that plan is put onto the
// sculpted models' bones, and each gets what is its own: the Wanderer's fire, ice and hanging moss; the house's green lights.
import * as T from 'three';
import { planWalk, roundPath, clamp } from './long-walk.js?v=walk-1';
import { night } from './campus-craft.js';
const TAU = Math.PI * 2, V = (x, y, z) => new T.Vector3(x, y, z), AHEAD = V(1, 0, 0), UP = V(0, 1, 0), RIGHT = V(0, 0, 1);

// ---- a model's bones, moved by the turns they make away from rest, all in the body's own frame (x ahead, y up, z to the right)
function skeleton(body, model) {
  body.updateMatrixWorld(true);
  const back = body.getWorldQuaternion(new T.Quaternion()).invert(), inv = body.matrixWorld.clone().invert(), bones = new Map();
  model.traverse(o => { if (o.isBone) bones.set(o.name, { o, q: o.getWorldQuaternion(new T.Quaternion()).premultiply(back), p: o.getWorldPosition(V()).applyMatrix4(inv), d: new T.Quaternion(), up: null }); });
  for (const b of bones.values()) b.up = bones.get(b.o.parent?.name) || null;
  const a = new T.Quaternion(), still = new T.Quaternion(), root = model.getObjectByName('rig')?.getWorldQuaternion(new T.Quaternion()).premultiply(back) ?? still;
  // d: how far the bone is turned from rest, seen from the body
  const set = (b, d) => { b.d.copy(d); a.copy(b.up ? b.up.d : still).multiply(b.up ? b.up.q : root).invert(); b.o.quaternion.copy(a).multiply(d).multiply(b.q); };
  const q = new T.Quaternion(), r = new T.Quaternion();
  const bend = (b, ...turns) => { q.copy(b.up ? b.up.d : still); for (let i = 0; i < turns.length; i += 2) q.multiply(r.setFromAxisAngle(turns[i], turns[i + 1])); set(b, q); };   // turned further than the bone it hangs from
  return { bones, get: n => bones.get(n), set, bend };
}
const frame = (d, p, out, m, x, y, z) => { x.copy(d).normalize(); y.copy(p).addScaledVector(x, -p.dot(x)).normalize(); z.crossVectors(x, y); return out.setFromRotationMatrix(m.makeBasis(x, y, z)); };

// puts the plan's legs on the bones; the way each leg folds is read from the model, so nothing twists
function legRig(sk, legs, names, side) {
  const m = new T.Matrix4(), x = V(), y = V(), z = V(), q = new T.Quaternion(), back = new T.Quaternion(), at = V(), h = V(), k = V(), e = V(), pole = V(), f = V(), u = V(), toBody = (a, o) => o.fromArray(a).sub(at).applyQuaternion(back), dir = (a, o) => o.fromArray(a).applyQuaternion(back);
  for (const [i, leg] of legs.entries()) { const [A, B, C] = ['thigh_', 'shin_', 'foot_'].map(n => sk.get(n + names[i])), p = side ? side(leg) : B.p.clone().sub(A.p);
    leg.bones = { A, B, C, a: frame(V().subVectors(B.p, A.p), p, new T.Quaternion(), m, x, y, z).invert(), b: frame(V().subVectors(C.p, B.p), p, new T.Quaternion(), m, x, y, z).invert() }; }
  return (leg, r, body) => { at.copy(body.position); back.copy(body.quaternion).invert(); toBody(r.H, h); toBody(r.K, k); toBody(r.E, e); dir(r.P, pole); const { A, B, C, a, b } = leg.bones;
    sk.set(A, frame(k.clone().sub(h), pole, q, m, x, y, z).multiply(a)); sk.set(B, frame(e.sub(k), pole, q, m, x, y, z).multiply(b));
    dir(r.F, f); dir(r.U, u); z.crossVectors(f, u); sk.set(C, q.setFromRotationMatrix(m.makeBasis(f, u, z))); };
}
// how a model's joints sit in the body's frame
const jointsOf = (sk, names) => names.map(n => { const [h, k, a] = ['thigh_', 'shin_', 'foot_'].map(q => sk.get(q + n).p); return { n, h, k, a, upper: h.distanceTo(k), lower: k.distanceTo(a) }; });

// at night a little of a walker's own colour comes back to the eye, strongest at its outline, so it can be made out against the dark
function ownLight(mat, self, rim, grain) {
  mat.onBeforeCompile = s => { if (grain) grain(s); s.uniforms.uNight = night; s.uniforms.uSelf = { value: new T.Color(...self) }; s.uniforms.uRim = { value: new T.Color(...rim) };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; uniform vec3 uSelf, uRim;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float edge = 1.0 - abs(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += uNight * diffuseColor.rgb * (uSelf + uRim * edge * edge * edge); }'); };
  mat.customProgramCacheKey = () => 'big-walker' + !!grain;
}
// old cracked bark over a model's painted wood: laid on from three sides in its rest pose, so it stays where it is however the limbs bend. Moss and lamps are left alone
function barkGrain(geo, size, strength) { geo.computeBoundingBox(); const b = geo.boundingBox, l = b.getSize(V()), k = size / Math.max(l.x, l.y, l.z), pic = new T.TextureLoader().load('images/grove-bark.webp?v=grove-1'); pic.wrapS = pic.wrapT = T.RepeatWrapping; pic.colorSpace = T.SRGBColorSpace; pic.anisotropy = 4;
  return s => { Object.assign(s.uniforms, { uBark: { value: pic }, uRest: { value: k } }); s.vertexShader = 'uniform float uRest; varying vec3 vRest, vRestN;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position * uRest; vRestN = normal;');
    s.fragmentShader = `uniform sampler2D uBark; varying vec3 vRest, vRestN;
      vec3 barkAt(vec3 p, vec3 w) { return texture2D(uBark, p.zy / vec2(13.0, 26.0)).rgb * w.x + texture2D(uBark, p.xz / vec2(13.0, 26.0)).rgb * w.y + texture2D(uBark, p.xy / vec2(13.0, 26.0) + 0.37).rgb * w.z; }\n` + s.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 bw = pow(abs(normalize(vRestN)), vec3(4.0)); bw /= bw.x + bw.y + bw.z; vec3 bk = barkAt(vRest, bw); float wood = ${strength.toFixed(2)} * smoothstep(0.06, 0.0, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * smoothstep(0.75, 0.45, diffuseColor.r); float bh = dot(bk, vec3(0.33));
        diffuseColor.rgb = mix(diffuseColor.rgb, (diffuseColor.rgb * 1.2 + vec3(0.035, 0.030, 0.026)) * (0.18 + bk * 2.9), wood);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); vec3 gr = sign(det) * (dFdx(bh) * r1 + dFdy(bh) * r2) * 1.1 * wood; normal = normalize(abs(det) * normal - gr); }`); }; }
// soft shade on the ground under each foot (the sun's own shadows are kept from one frame to the next, so a walker may not cast into them)
function footShade(scene, n, size, strength) {
  const g = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m = new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { uNight: night },
    vertexShader: 'varying vec2 vP; varying float vA; void main(){ vP = position.xz * 2.0; vA = instanceMatrix[3][3]; mat4 k = instanceMatrix; k[3][3] = 1.0; gl_Position = projectionMatrix * modelViewMatrix * k * vec4(position, 1.0); }',
    fragmentShader: `uniform float uNight; varying vec2 vP; varying float vA; void main(){ float a = smoothstep(1.0, 0.15, length(vP)); gl_FragColor = vec4(0.02, 0.02, 0.05, a * vA * ${strength.toFixed(2)} * (1.0 - 0.5 * uNight)); }` });
  const mesh = new T.InstancedMesh(g, m, n); mesh.frustumCulled = false; mesh.raycast = () => {}; mesh.renderOrder = 1; scene.add(mesh); const mat = new T.Matrix4(), x = V(), y = V(), z = V();
  return { mesh, put(i, px, py, pz, tx, tz, s, a) { y.set(-tx, 1, -tz).normalize(); x.set(1, tx, 0).normalize(); z.crossVectors(x, y).normalize(); mat.makeBasis(x.multiplyScalar(size * s), y, z.multiplyScalar(size * s)).setPosition(px, py + .5, pz); mat.elements[15] = a; mesh.setMatrixAt(i, mat); mesh.instanceMatrix.needsUpdate = true; } };
}
// How far a walker reaches round the middle of its body, in the mesh's own (packed, very fine) units: without that it would be left out of the picture as soon as its feet were. Called while the body stands at the origin.
const settle = (model, radius, done) => model.traverse(o => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = false; o.raycast = () => {}; o.updateWorldMatrix(true, false); o.boundingSphere = new T.Sphere(V(), radius * model.scale.x).applyMatrix4(o.matrixWorld.clone().invert()); o.computeBoundingSphere = () => {}; o.material.metalness = 0; o.material.side = T.FrontSide; done(o.material, o.geometry); });   // its bounds hold every stride, so it is never dropped while in view
const setBody = (body, P) => { const cp = Math.cos(P.pitch), sp = Math.sin(P.pitch), x = V(P.fx * cp, sp, P.fz * cp), z = V(-P.fz, 0, P.fx); body.position.set(P.x, P.y, P.z); body.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, V().crossVectors(z, x), z)).multiply(new T.Quaternion().setFromAxisAngle(AHEAD, P.roll)); };

// ================= the Wanderer =================
const box = (cx, cz, hx, hz, a) => { const c = Math.cos(a), s = Math.sin(a); return (x, z) => Math.max(0, Math.min(hx - Math.abs((x - cx) * c + (z - cz) * s), hz - Math.abs((z - cz) * c - (x - cx) * s))); }, disc = (cx, cz, r) => (x, z) => Math.max(0, r - Math.hypot(x - cx, z - cz));
// what it is careful not to step on, up by the players' workshop: the Draftfire House, the dome, the workshop itself, the rocks beside the ring, a spur of the mountain
const CAREFUL = [box(-1680, 367, 38, 33, 0), disc(-1693, 297, 20), box(-1757, 244, 90, 77, Math.atan2(-125, 103)), box(-1565, 452, 30, 28, 0), disc(-1582, 350, 26)];
export const carefulOf = (x, z) => { let m = 0; for (const k of CAREFUL) m = Math.max(m, k(x, z)); return m; };
// its round, from the points it always took, with room to turn at both ends: a wide bend on the open ground in the south, and in the north
// over the mountain between the Draftfire House and the workshop's gate, then down the shoulder at the edge of the map
export const wandererRound = P => [...P.slice(0, 19), [-972, 1572], [-945, 1640], [-890, 1676], [-838, 1645], [-822, 1575], ...P.slice(25, 46), [-1555, 655], [-1590, 585], [-1607, 505], [-1612, 440], [-1620, 394], [-1644, 354], [-1692, 326], [-1745, 326], [-1795, 337], [-1834, 366], [-1850, 405], [-1852, 460], [-1850, 520], [-1848, 600], [-1842, 660], [-1830, 712], ...P.slice(67)];
export const WANDERER = { size: 140, base: 112, foot: { ankle: [10, 22.6], toe: 14 }, stride: 128, period: 6.4, duty: .66, stand: .93, lift: 26, sole: 11, bob: 1.8, sway: 3.2, roll: .022, soften: 30, belly: 48, steepSlow: 1.3, phases: { FL: .75, FR: .25, HL: 0, HR: .5 } };
export function wanderer({ scene, loader, anim, heightAt, mist, points }) {
  const W = WANDERER, KS = W.size, root = new T.Group(), body = new T.Group(); root.add(body); scene.add(root); body.position.set(points[0][0], heightAt(...points[0]) + 147, points[0][1]);
  // embers rise from the burning barrel through a haze of its glow, cold wisps curl round the chest and neck, frost falls from the ice along the neck
  const k = KS / 175;
  for (const o of [{ n: 60, seed: 72, r0: 14, r1: 48, y0: 10, y1: 130, spin: .3, rise: .2, size: 6, alpha: .8, col: [2.2, .8, .15], add: true, at: [-5, -8] }, { n: 26, seed: 73, r0: 10, r1: 34, y0: 20, y1: 70, spin: .15, rise: .08, size: 34, alpha: .1, col: [1.6, .5, .1], add: true, at: [-5, -14] },
    { n: 40, seed: 71, r0: 16, r1: 44, y0: -20, y1: 80, spin: .5, rise: .12, size: 16, alpha: .11, col: [.25, .7, 1.3], add: true, at: [128, -18] }, { n: 18, seed: 75, r0: 8, r1: 30, y0: 0, y1: 60, spin: .15, rise: .08, size: 30, alpha: .05, col: [.3, .7, 1.4], add: true, at: [128, -14] },
    { n: 50, seed: 74, r0: 6, r1: 34, y0: 120, y1: -70, spin: .2, rise: .1, size: 3.2, alpha: .9, col: [1.5, 1.9, 2.6], add: true, at: [140, -40] }]) { const p = mist(o); p.position.set(o.at[0] * k, o.at[1] * k, 0); p.scale.setScalar(k); body.add(p); }
  const me = { body, root, plan: null, sk: null, step }, P = {}, Q = {}, A = new Float64Array(9), R = {}, names = ['FL', 'FR', 'HL', 'HR']; let mat = null, put = null, shade = null;
  loader.load('models/wanderer.glb?v=walk-1', gltf => { const m = gltf.scene; m.scale.setScalar(KS); m.rotation.y = Math.PI / 2; m.position.set(.27 * KS, -.30 * KS, 0); const at = body.position.clone(); body.position.set(0, 0, 0); body.quaternion.identity(); body.add(m);   // its front turned to the way it goes, the hips at the body's origin
    settle(m, 1.5, q => { mat = q; ownLight(q, [.035, .042, .07], [.16, .26, .60]); });
    const sk = me.sk = skeleton(body, m), legs = jointsOf(sk, names).map(j => ({ n: j.n, phase: W.phases[j.n], a: j.h.x, b: j.h.z, fa: j.h.x, fb: Math.sign(j.h.z) * 31, upper: j.upper, lower: j.lower, bend: [j.n[0] === 'F' ? 1 : -1, .12] }));
    me.plan = planWalk({ ...W, ground: heightAt, keep: carefulOf, points: wandererRound(points), legs }); put = legRig(sk, legs, names, leg => V(leg.bend[0], 0, leg.bend[1] * Math.sign(leg.b))); shade = footShade(scene, 4, 62, .5); body.position.copy(at); step(step.t ?? 0); }, undefined, () => console.warn('Wanderer model not loaded: models/wanderer.glb'));
  function step(t0) { const t = step.t = window.__wanderT ?? t0, w = me.plan; if (!w) return; const c = w.cycle(t), sk = me.sk; w.body(c, P); w.axes(P, A); setBody(body, P);
    // the body gives with the stride: shoulders and haunches turn against each other, the neck reaches with each foreleg, the head stays level and looks where the way is going
    const g = c * TAU, s = w.along(c), look = (d => d - TAU * Math.round(d / TAU))(w.headingAt(s + 105) - Math.atan2(P.fz, P.fx)), idle = .10 * Math.sin(t * .23) + .07 * Math.sin(t * .37 + 2), level = -P.pitch;
    sk.bend(sk.get('chest'), UP, .035 * Math.sin(g + 1.2), AHEAD, .025 * Math.sin(g + 2.6), RIGHT, .012 * Math.sin(g * 2 + .4)); sk.bend(sk.get('rear'), UP, -.04 * Math.sin(g + .4), AHEAD, .03 * Math.sin(g + 1.1), RIGHT, .014 * Math.sin(g * 2 + 1.9));
    const nod = Math.sin(g * 2 + 2.2); sk.bend(sk.get('neck1'), RIGHT, .3 * level + .035 * nod, UP, -.30 * look - .3 * idle); sk.bend(sk.get('neck2'), RIGHT, .25 * level + .025 * Math.sin(g * 2 + 1.7), UP, -.30 * look - .4 * idle); sk.bend(sk.get('head'), RIGHT, .3 * level - .055 * Math.sin(g * 2 + 1.9) + .03 * Math.sin(t * .31), UP, -.22 * look - .5 * idle, AHEAD, .04 * Math.sin(t * .19 + 1));
    // the moss hangs straight down whatever the body does, and swings a little behind it
    for (const [n, lag, amp] of [['moss_neck', .9, .10], ['moss_belly', .5, .07], ['moss_rear', .2, .09]]) sk.bend(sk.get(n), RIGHT, clamp(level, -.45, .45) * (n === 'moss_neck' ? .4 : .8) + amp * .7 * Math.sin(g * 2 - lag), AHEAD, -P.roll * .8 + amp * Math.sin(g - lag));
    for (const [i, leg] of w.legs.entries()) { w.legAt(leg, c, P, A, R); put(leg, R, body); const h = Math.max(0, R.y - heightAt(R.x, R.z)), f = 1 / (1 + h / 14); shade.put(i, R.x, heightAt(R.x, R.z), R.z, R.tx, R.tz, .75 + .25 * f, f); }
    if (mat) mat.emissiveIntensity = (1.5 + 1.0 * night.value) * (1 + .16 * Math.sin(t * 1.1) + .07 * Math.sin(t * 5.3) * Math.sin(t * 2.1)); }      // the fire and ice in its seams breathe
  anim.push(step); return me;
}

// ================= Nanny Sugarmire's house =================
export const HOUSE = { size: 42, base: 40, span: 62, steepest: .16, bank: .3, foot: { ankle: [0, 5.7], toe: 5 }, stride: 36, period: 4.8, duty: .70, stand: .87, fold: .5, lift: 13, sole: 5, bob: .9, sway: 1.7, roll: .03, soften: 14, belly: 14, heel: 34, tip: 16, early: .15, over: 0, phases: { FL: 0, HR: .25, FR: .5, HL: .75 } };
// strings of small lights: over the roof, along the rail [across, back, up] on the model
const ROOF = [[.205, .574, .346], [-.159, .576, .37], [-.452, .371, .367], [-.57, .042, .338], [.502, -.074, .331], [.442, .223, .387], [.227, .425, .424], [-.058, .465, .458], [-.307, .337, .462], [-.432, .096, .421], [-.397, -.165, .406], [-.222, -.352, .364], [.021, -.403, .356], [.241, -.307, .37], [.361, -.109, .418], [.345, .115, .458], [.208, .281, .529], [.007, .336, .554], [-.18, .268, .563], [-.289, .11, .541], [-.286, -.073, .5], [-.183, -.214, .485], [-.025, -.266, .466], [.126, -.22, .482], [.217, -.102, .504], [.222, .039, .563], [.149, .15, .635], [-.078, .164, .712], [-.146, .082, .674], [-.151, -.016, .622], [-.103, -.09, .605], [-.029, -.118, .604], [.039, -.099, .633], [.075, -.049, .629], [.073, .002, .693], [.044, .033, .744], [0, 0, .955]];
const GREENS = [[.35, 1.5, .32], [.62, 1.6, .22], [.18, 1.35, .7], [.45, 1.7, .4]];
function lights(n, pixels, time) { const g = new T.BufferGeometry(), a = (k, s) => { const q = new T.BufferAttribute(new Float32Array(n * s), s); g.setAttribute(k, q); return q; }, pos = a('position', 3), col = a('aC', 3), siz = a('aS', 2);
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending, uniforms: { uTime: time, uScale: pixels, uNight: night },
    vertexShader: 'attribute vec3 aC; attribute vec2 aS; uniform float uTime, uScale, uNight; varying vec3 vC; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float px = aS.x * uScale / -mv.z; gl_PointSize = clamp(px, 1.5, 300.0);' +
      ' vC = aC * (0.78 + 0.22 * sin(uTime * (1.7 + fract(aS.y * 7.3) * 3.0) + aS.y * 40.0)) * mix(0.42, 1.0, uNight) * min(1.0, px / 2.0 + 0.35); }',
    fragmentShader: 'varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0, a = pow(max(0.0, 1.0 - d), 2.2) * 0.75 + smoothstep(0.24, 0.10, d) * 1.1; gl_FragColor = vec4(vC * a, a); }' });
  const p = new T.Points(g, m); p.frustumCulled = false; p.raycast = () => {}; return { p, pos, set(i, x, y, z, c, s) { pos.setXYZ(i, x, y, z); col.setXYZ(i, ...c); siz.setXY(i, s, (i * .618) % 1); } }; }
export function sugarmireHouse({ scene, loader, anim, heightAt, mist, points, time, pixels }) {
  const W = HOUSE, KS = W.size, Z0 = -.17, floor = (x, z) => Math.max(heightAt(x, z), -2.4), hut = new T.Group(), up = new T.Group(); scene.add(hut); hut.add(up); hut.position.set(points[0][0], floor(...points[0]) + 34, points[0][1]);   // `up`: the house itself, which rides a little loose on its roots
  const on = (x, y, z) => V(-y * KS, (z - Z0) * KS, -x * KS);                                                                                    // a place on the model, in the body's frame
  { const smoke = mist({ n: 44, seed: 81, r0: 1, r1: 10, y0: 0, y1: 52, spin: .3, rise: .12, size: 11, alpha: .30, col: [.34, .92, .40] }); smoke.position.copy(on(.178, .168, .73)); up.add(smoke);      // green smoke from the chimney
    const motes = mist({ n: 44, seed: 82, r0: 17, r1: 36, y0: -26, y1: 30, spin: .2, rise: .05, size: 3, alpha: .95, col: [.6, 1.8, .45], add: true }); hut.add(motes);                                       // motes all round it
    const wisps = mist({ n: 13, seed: 83, r0: 24, r1: 44, y0: -24, y1: 26, spin: .34, rise: .028, size: 4.6, alpha: .9, col: [.4, 1.7, .55], add: true }); hut.add(wisps);                                      // will-o'-the-wisps that keep it company
    const haze = mist({ n: 26, seed: 84, r0: 6, r1: 48, y0: -34, y1: -22, spin: .12, rise: .06, size: 26, alpha: .07, col: [.25, 1.1, .35], add: true }); hut.add(haze); }                                      // a green haze low on the water
  // lanterns on cords: under the eaves and below the porch, each swinging as the house rocks
  const LN = []; for (let i = 0; i < 9; i++) { const a = (i + .35) / 9 * TAU; LN.push({ p: on(.605 * Math.cos(a), .605 * Math.sin(a), .285), l: 2.2 + 1.6 * ((i * .618) % 1), s: 1.15, i }); } for (let i = 0; i < 12; i++) { const a = (i + .1) / 12 * TAU; LN.push({ p: on(.64 * Math.cos(a), .64 * Math.sin(a), -.035), l: 3 + 7.5 * ((i * .618 + .3) % 1), s: 1, i: i + 9 }); }
  const cage = new T.InstancedMesh(lanternCage(), new T.MeshStandardMaterial({ color: 0x1c1a14, roughness: .7, metalness: .3 }), LN.length), glass = new T.InstancedMesh(new T.CylinderGeometry(.62, .44, 1.35, 6), new T.MeshBasicMaterial({ color: new T.Color(.42, 1.55, .34) }), LN.length), cord = new T.InstancedMesh(new T.CylinderGeometry(.09, .09, 1, 4).translate(0, -.5, 0), cage.material, LN.length);
  for (const m of [cage, glass, cord]) { m.frustumCulled = false; m.raycast = () => {}; up.add(m); }
  const RAIL = 40, L = lights(LN.length + ROOF.length + RAIL, pixels, time); up.add(L.p);
  ROOF.forEach((p, i) => { const q = on(...p); L.set(LN.length + i, q.x, q.y + .4, q.z, GREENS[i % 4], i === ROOF.length - 1 ? 9 : 3.6); });
  for (let i = 0; i < RAIL; i++) { const a = i / RAIL * TAU, q = on(.69 * Math.cos(a), .69 * Math.sin(a), .085 - .03 * Math.abs(Math.sin(a * 8))); L.set(LN.length + ROOF.length + i, q.x, q.y, q.z, GREENS[(i * 3) % 4], 2.6); }
  const lamp = new T.PointLight(0x7dff5a, 0, 230, 1.2); lamp.position.set(0, -4, 0); hut.add(lamp);                                               // what all that light does to the bog, the trees and its own legs
  // rings of light on the water where a root comes down
  const ringM = [0, 1, 2, 3].map(() => { const m = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uA: { value: 1 }, uNight: night },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xz * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uA, uNight; varying vec2 vP; void main(){ float d = length(vP), r = 0.15 + 0.8 * sqrt(uA), w = 0.03 + 0.04 * uA, a = exp(-pow((d - r) / w, 2.0)) + 0.6 * exp(-pow((d - r * 0.62) / w, 2.0)) + 0.35 * (1.0 - uA) * smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vec3(0.30, 1.15, 0.36) * a * (1.0 - uA) * (1.0 - uA) * mix(0.12, 0.50, uNight), 1.0); }' })); m.scale.setScalar(44); m.raycast = () => {}; m.visible = false; scene.add(m); return m; });
  const me = { hut, plan: null, sk: null, step }, P = {}, A = new Float64Array(9), R = {}, names = ['FL', 'FR', 'HL', 'HR'], M = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = V(1, 1, 1), v = V(), z = V(); let mat = null, put = null;
  loader.load('models/hut.glb?v=walk-1', gltf => { const m = gltf.scene; m.scale.setScalar(KS); m.rotation.y = Math.PI / 2; m.position.set(0, -Z0 * KS, 0); const at = hut.position.clone(); hut.position.set(0, 0, 0); hut.quaternion.identity(); hut.add(m);
    settle(m, 1.4, (k, geo) => { mat = k; ownLight(k, [.17, .27, .12], [.35, 1.1, .30], barkGrain(geo, 80, .9)); });
    const sk = me.sk = skeleton(hut, m), legs = jointsOf(sk, names).map(j => { const d = j.a.clone().sub(j.h).normalize(), p = j.k.clone().sub(j.h); p.addScaledVector(d, -p.dot(d)); return { n: j.n, phase: W.phases[j.n], a: j.h.x, b: j.h.z, fa: j.a.x * .92, fb: j.a.z * .92, upper: j.upper, lower: j.lower, bend: [p.x / p.length(), p.z / p.length() * Math.sign(j.h.z), p.y / p.length()] }; });
    me.plan = planWalk({ ...W, ground: floor, points, legs }); put = legRig(sk, legs, names, leg => V(leg.bend[0], leg.bend[2], leg.bend[1] * Math.sign(leg.b))); hut.position.copy(at); step(step.t ?? 0); }, undefined, () => console.warn('hut model not loaded: models/hut.glb'));
  function step(t0) { const t = step.t = window.__hutT ?? t0, w = me.plan, flick = .92 + .08 * Math.sin(t * 7.3) * Math.sin(t * 3.1); lamp.intensity = night.value * 620 * flick; if (!w) return; const c = w.cycle(t), g = c * TAU, sk = me.sk; w.body(c, P); w.axes(P, A); setBody(hut, P);
    // the legs do the climbing and the leaning; the house on top of them is held level, and only creaks and sways a degree or so like a boat at its mooring
    const h = sk.get('house'), rock = .014 * Math.sin(g - .9) + .005 * Math.sin(t * .7), dip = .009 * Math.sin(g * 2 - 1.1), twist = .022 * Math.sin(g - 1.6); sk.bend(h, AHEAD, -P.roll, RIGHT, -P.pitch, UP, twist, RIGHT, dip, AHEAD, rock);
    up.quaternion.copy(h.d); up.position.copy(h.p).sub(v.copy(h.p).applyQuaternion(h.d));
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, ax = z.set(-Math.sin(a), 0, -Math.cos(a)); sk.bend(sk.get('vine_' + i), RIGHT, -dip * .8 + .07 * Math.sin(g * 2 - 2 - i * .3), AHEAD, -rock * .9 + .10 * Math.sin(g - 2.1 - i * .25) + .03 * Math.sin(t * 1.3 + i * 2)); }
    for (const l of LN) { const sx = -dip + .16 * Math.sin(g * 2 - 1.9 - l.l * .12) * .6 + .05 * Math.sin(t * 1.9 + l.i * 2.4), sz = -rock + .20 * Math.sin(g - 1.9 - l.l * .1) * .7 + .05 * Math.sin(t * 1.5 + l.i * 1.7); q.setFromEuler(e.set(sz, l.i + t * .1, sx)); v.set(0, -l.l, 0).applyQuaternion(q).add(l.p);
      M.compose(v, q, z.setScalar(l.s)); cage.setMatrixAt(l.i, M); glass.setMatrixAt(l.i, M); M.compose(l.p, q, z.set(1, l.l, 1)); cord.setMatrixAt(l.i, M); v.y -= l.s; L.set(l.i, v.x, v.y, v.z, GREENS[l.i % 4], 11); }
    for (const m of [cage, glass, cord]) m.instanceMatrix.needsUpdate = true; for (const k in L.p.geometry.attributes) if (k === 'position' || !L.sent) L.p.geometry.attributes[k].needsUpdate = true; L.sent = true;
    for (const [i, leg] of w.legs.entries()) { w.legAt(leg, c, P, A, R); put(leg, R, hut);
      // the roots of a lifted foot draw together, open wide before it lands, and take hold
      const u = R.u, curl = u ? .85 * Math.sin(Math.PI * Math.min(1, u * 1.35)) ** 2 * (u < .74 ? 1 : 0) - .38 * Math.sin(Math.PI * clamp((u - .66) / .34, 0, 1)) ** 2 : 0, grip = R.p < W.duty ? .10 * Math.sin(Math.PI * clamp(R.p / .22, 0, 1)) : 0;
      for (let j = 0; j < 5; j++) { const a = j / 5 * TAU; sk.bend(sk.get(`root_${leg.n}_${j}`), z.set(Math.cos(a), 0, -Math.sin(a)), -(curl + grip) * (.85 + .15 * Math.sin(j * 2.4 + t))); }
      const ring = ringM[i], age = R.p * W.period / 2.6, wet = heightAt(R.x, R.z) < .4 && age < 1 && !u; ring.visible = wet; if (wet) { ring.position.set(R.x, .55, R.z); ring.material.uniforms.uA.value = age; } }
    if (mat) mat.emissiveIntensity = (1.5 + 1.1 * night.value) * flick * (1 + .12 * Math.sin(t * .9)); }
  anim.push(step); return me;
}
// a six-sided lantern: cap, foot, bars, ring
function lanternCage() { const parts = [new T.ConeGeometry(.95, .7, 6).translate(0, 1.0, 0), new T.CylinderGeometry(.62, .5, .2, 6).translate(0, -.75, 0), new T.ConeGeometry(.3, .5, 6).rotateX(Math.PI).translate(0, -1.05, 0)]; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6 * 0; parts.push(new T.BoxGeometry(.1, 1.5, .1).rotateX(0).translate(.58 * Math.sin(a), 0, .58 * Math.cos(a))); }
  const pos = [], nor = []; for (const p of parts) { const g = p.toNonIndexed(); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); return g; }
export { roundPath };
