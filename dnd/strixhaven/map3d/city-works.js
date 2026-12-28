// Three places of work and leisure in the city under the Sanguine Sluice (December 2026): the dragon yard, where a dracolich lies on its side in a cradle and is bolted back together as a weapon,
// the stitch works and the blood baths. Each was carved beforehand (tools/city-works), with its light and its soft dark worked into every point, so here each is one drawing with one surface.
// Those who work and bathe there, the giant on the slab and the beast itself are models of their own (figures.js, city-folk.js, city-crew.js); the file says where they stand and what light falls on them.
// What moves is told apart by a number on every point: the piece it belongs to. A small picture holds where each piece is; pose() below works that out, and nothing else about them changes.
import * as T from 'three';
import { Cast, Body, openFigures } from './figures.js?v=1';
import { CITY_FOLK, DYES, KINDS, learn, linesOf } from './city-folk.js?v=1';
import { doer, movesOf, capstanAt, leverAt } from './city-crew.js?v=1';

const FILE = './models/city-works-1.bin.gz', { sin, cos, PI, abs, min, max, floor, hypot, atan2 } = Math, TAU = PI * 2;
const lerp = (a, b, k) => a + (b - a) * k, clamp = v => v < 0 ? 0 : v > 1 ? 1 : v, ease = v => { v = clamp(v); return v * v * (3 - 2 * v); };
// up from a to b, held, and down again from c to d
export const swell = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)));

// ---- where they stand: along the channel, on the far side of it as one looks in. at2(a, b): the city's own measure, a along the water and b away from it
export const LOTS = [{ id: 'dragon-yard', a: 850, b: 121, w: 214, d: 168 }, { id: 'stitch-works', a: 512, b: 91, w: 72, d: 108 }, { id: 'blood-baths', a: 328, b: 91, w: 72, d: 108 }];
// the lots laid out, and a question: does something of this size stand in one of them?
export function lots(at2) {
  const all = LOTS.map(l => { const p = at2(l.a, l.b), q = at2(l.a, l.b - 10), face = atan2(q.x - p.x, q.z - p.z); return { ...l, x: p.x, z: p.z, face, c: cos(face), s: sin(face) }; });
  return { all, taken: (x, z, r = 0) => all.some(l => { const dx = x - l.x, dz = z - l.z; return abs(dx * l.c - dz * l.s) < l.w / 2 + r && abs(dx * l.s + dz * l.c) < l.d / 2 + r; }) };
}

// ---- the file: fetched as soon as the city is begun, unpacked a slice at a time
let coming = null, book = null;
export function fetchWorks() { return coming ||= (async () => { try { if (typeof DecompressionStream === 'undefined') return book = false; const r = await fetch(globalThis.fresh?.(new URL(FILE, import.meta.url).href) ?? new URL(FILE, import.meta.url)); if (!r.ok) return book = false;
  const b = new Blob([await r.arrayBuffer()]), m = new Uint8Array(await b.slice(0, 2).arrayBuffer()); return book = m[0] === 31 && m[1] === 139 ? await new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : await b.arrayBuffer(); } catch { return book = false; } })(); }
export function contents(buffer) { const v = new DataView(buffer); if (v.getUint32(0) !== 0x43495459) return null; const n = v.getUint32(4, true); return { places: JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n))), at: 8 + n }; }
// one place's points, unpacked: a little, then a pause
export function* unpack(buffer, at, h) {
  const { n, t, lo, step } = h, P = new Uint8Array(buffer, at + h.P, n * 6), I = new Uint8Array(buffer, at + h.I, t * 3), V = new Uint8Array(buffer, at + h.V, n * 13), pos = new Float32Array(n * 3 + 12), nor = new Int8Array(n * 4 + 16), col = new Uint8Array(n * 4 + 16), lit = new Uint8Array(n * 4 + 16), mix = new Uint8Array(n * 4 + 16), ix = new Uint32Array(t + 6), S = 60000;
  for (let k = 0; k < 3; k++) { let v = 0; const a = 2 * k * n, b = a + n, o = lo[k]; for (let i = 0; i < n; i++) { v = v + (P[a + i] | P[b + i] << 8) & 65535; pos[3 * i + k] = o + v * step; } yield; }
  for (let i = 0, v = 0; i < t; i++) { const z = I[i] | I[i + t] << 8 | I[i + 2 * t] << 16; v += z & 1 ? -(z + 1 >> 1) : z >> 1; ix[i] = v; if (i % (S * 3) === S * 3 - 1) yield; }
  for (let i = 0; i < n; i++) { const j = 4 * i; nor[j] = V[i] << 24 >> 24; nor[j + 1] = V[n + i] << 24 >> 24; nor[j + 2] = V[2 * n + i] << 24 >> 24; col[j] = V[3 * n + i]; col[j + 1] = V[4 * n + i]; col[j + 2] = V[5 * n + i]; lit[j] = V[6 * n + i]; lit[j + 1] = V[7 * n + i]; lit[j + 2] = V[8 * n + i]; mix[j + 2] = V[9 * n + i]; mix[j + 3] = V[10 * n + i]; mix[j + 1] = V[11 * n + i]; mix[j] = V[12 * n + i]; if (i % S === S - 1) yield; }
  // the paving: four corners more, lit by its own small picture
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, z], k) => { const i = n + k; pos.set([x * h.w / 2, 0, z * h.d / 2], 3 * i); nor.set([0, 127, 0, 0], 4 * i); mix.set([0, 5, 255, 0], 4 * i); }); ix.set([n, n + 2, n + 1, n, n + 3, n + 2], t);
  const m = h.nx * h.nz, F = new Uint8Array(buffer, at + h.F, m * 5), map = new Uint8Array(m * 8); for (let i = 0; i < m; i++) { map[4 * i] = F[m + i]; map[4 * i + 1] = F[2 * m + i]; map[4 * i + 2] = F[3 * m + i]; map[4 * i + 3] = F[i]; map[4 * (m + i)] = F[4 * m + i]; } yield;
  return { pos, nor, col, lit, mix, ix, map };
}

// ---- the surface. Kinds: 0 plain, 1 metal, 2 green fire, 3 lamp, 4 what lights up when the lightning comes, 5 the paving, 6 glazed, 7 the eye, 8 a pool, 9 a fall
// (the kind is the same at all three corners of a triangle; it is not called 'flat', because through Direct3D that costs a whole extra stage, 3 ms a frame)
const VERTEX = `attribute vec4 aCol, aLit, aMix; uniform sampler2D uParts; varying vec3 vAt, vRest, vN, vCol, vLit, vEye; varying float vDark, vFire; varying float vKind;
  void main(){ int k = int(aMix.x + .5); vec4 p = vec4(position, 1.), a = texelFetch(uParts, ivec2(0, k), 0), b = texelFetch(uParts, ivec2(1, k), 0), c = texelFetch(uParts, ivec2(2, k), 0);
    vec3 q = vec3(dot(a, p), dot(b, p), dot(c, p)); vN = mat3(modelMatrix) * vec3(dot(a.xyz, normal), dot(b.xyz, normal), dot(c.xyz, normal)); vRest = position; vec4 w = modelMatrix * vec4(q, 1.); vAt = q; vEye = cameraPosition - w.xyz;
    vCol = aCol.rgb * aCol.rgb; vLit = aLit.rgb * aLit.rgb * 4.; vDark = aMix.z / 255.; vFire = aMix.w / 255.; vFire *= vFire * 4.; vKind = aMix.y; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAGMENT = `uniform sampler2D uNoise, uFloor; uniform vec4 uBox; uniform float uTime, uBeat, uEye, uSpark, uGain; uniform vec3 uSun; varying vec3 vAt, vRest, vN, vCol, vLit, vEye; varying float vDark, vFire; varying float vKind;
  float n1(vec2 p){ return texture2D(uNoise, p).r; }
  void main(){ int k = int(vKind + .5); vec3 n = normalize(vN), e = normalize(vEye), c = vCol; float dark = vDark, fire = vFire, shine = 0., rough = 24.; vec3 lit = vLit;
    if (k == 2) { float f = .8 + .35 * n1(vec2(vRest.x + vRest.z, vRest.y * .5 - uTime * 6.) * .09) + .25 * (uBeat - 1.); c *= 1.75 * f; }
    else if (k == 3) c *= 1.45 + .3 * sin(uTime * 9. + vRest.x * 3.) * n1(vec2(uTime * .21, vRest.x * .13));
    else if (k == 4) c *= .22 + 3.4 * uSpark;
    else if (k == 7) { float d = max(dot(n, e), 0.); c = mix(vec3(.0, .3, .09), vec3(.16, .92, .36), d * d) * (.72 + .28 * uEye) + vec3(.5, .8, .55) * pow(d, 14.) * .5 * uEye; }
    else if (k == 8 || k == 9) { vec2 p = vAt.xz * .06; float t = uTime * .03, a, b;
      if (k == 8) { a = n1(p + vec2(t, -t * .7)); b = n1(p * 2.1 + vec2(-t * 1.3, t) + a * .18); float r = smoothstep(.42, .75, a * .55 + b * .45); c = mix(c * .34, c * 1.15, r); vec3 m = normalize(vec3((a - .5) * .5, 1., (b - .5) * .5)); shine = pow(max(dot(m, normalize(e + uSun)), 0.), 60.) * 1.1 + pow(1. - max(dot(m, e), 0.), 3.) * .32; c += vec3(1., .62, .55) * shine + vec3(1., .5, .45) * smoothstep(.66, .8, b) * .13; }
      else { a = n1(vec2(vRest.x * .32 + vRest.z * .1, vRest.y * .05 + uTime * .55)); b = n1(vec2(vRest.x * .9, vRest.y * .1 + uTime * .8)); c = c * (.45 + a) + vec3(1., .6, .55) * smoothstep(.52, .78, b) * .34; } }
    else { if (k == 5) { // flagstones, worn and stained
        vec2 g = vec2(vAt.x / 5.2, vAt.z / 3.4); g.x += .5 * mod(floor(g.y), 2.) + .11 * sin(floor(g.y) * 7.); vec2 id = floor(g), f = fract(g); float j = min(min(f.x, 1. - f.x) * 5.2, min(f.y, 1. - f.y) * 3.4), px = fwidth(vAt.x) + fwidth(vAt.z), tone = mix(fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5), .5, smoothstep(1., 3., px)), stain = n1(vAt.xz * .011), grit = n1(vAt.xz * .15);
        c = mix(vec3(.19, .175, .155), vec3(.27, .245, .21), tone) * (.62 + .7 * stain) * (.82 + .36 * grit); c *= mix(mix(.42, 1., smoothstep(.05, .2 + px * .5, j)), .92, smoothstep(.2, .8, px));   // from far off the joints melt together instead of breaking into dots
         vec2 u = clamp((vAt.xz - uBox.xy) * uBox.zw, 0., 1.); vec4 q = texture2D(uFloor, vec2(u.x, clamp(u.y * .5, .003, .497))); lit = q.rgb * q.rgb * 4.; dark = q.a; fire = texture2D(uFloor, vec2(u.x, .5 + clamp(u.y * .5, .003, .497))).r; fire *= fire * 4.; }
      else { float a = n1((vRest.xz + vRest.y * vec2(.61, .37)) * .071), b = n1((vRest.xy + vRest.z * vec2(.43, .71)) * .23); c *= (k == 1 || k == 6 ? .88 + .2 * a : .7 + .36 * a + .26 * b) * mix(vec3(.84, .76, .62), vec3(1.), smoothstep(.12, .8, vDark)); if (k == 1) { shine = .8; rough = 34.; float sky = reflect(-e, n).y; c *= .8 + .9 * smoothstep(.1, .95, sky) + .25 * smoothstep(-.2, -.9, sky); } else if (k == 6) { shine = .8; rough = 60.; } else shine = .07; }
      vec3 l = lit + vec3(.25, 1., .45) * fire * uBeat; float up = .62 + .38 * n.y, sun = max(dot(n, uSun), 0.), h = pow(max(dot(n, normalize(uSun + e)), 0.), rough), edge = pow(1. - max(dot(n, e), 0.), 3.);
      c = c * (vec3(.17, .2, .19) * dark * up * 2. + vec3(.16, .17, .15) * sun * dark * 2.4 + l) + (vec3(.3) * dark + l) * (h * shine * (k == 1 ? c * 2. + .1 : vec3(.5)) + edge * .05 * dark) + c * uSpark * vec3(.5, .75, 1.1) * (.35 + .65 * max(n.y, 0.)) * dark; }
    gl_FragColor = vec4(c * uGain, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
// the glow round every lamp and fire
const HALO = `uniform float uScale, uTime, uBeat; attribute vec4 aAt; attribute vec4 aTone; varying vec4 vTone; void main(){ vec4 m = modelViewMatrix * vec4(aAt.xyz, 1.); gl_Position = projectionMatrix * m; gl_PointSize = clamp(aAt.w * uScale / -m.z, 1., 260.); vTone = vec4(aTone.rgb * mix(.92 + .08 * sin(uTime * 7. + aAt.x), uBeat, aTone.a), min(1., aAt.w * uScale / -m.z / 5.)); }`;
// light without a body: the skin of light between the fingers of the wing (0), the pouring fire (1), lightning (2)
const LIGHT = `attribute vec3 aWay; varying vec3 vWay; varying float vRise; void main(){ vWay = aWay; vRise = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const GLOWS = `uniform sampler2D uNoise; uniform float uTime, uBeat, uPour, uSpark, uWing; varying vec3 vWay; varying float vRise; void main(){ vec2 u = vWay.xy; vec3 c; float a;
    if (vWay.z < .5) { float n = texture2D(uNoise, u * vec2(.5, .33) + vec2(uTime * .035, -uTime * .02)).r, v = abs(sin(u.x * 9. + n * 5.)), ribs = pow(1. - v, 5.), rim = smoothstep(.8, 1., u.y) * .8 + smoothstep(.9, 1., abs(u.x * 2. - 1.)) * .5; a = (.17 + .3 * n + ribs * .5 + rim) * (.42 + .58 * uWing) * smoothstep(1.02, .9, u.y + .16 * n); c = mix(vec3(.12, .95, .42), vec3(.6, 1., .8), ribs * .6 + rim * .4); a *= .62; }
    else if (vWay.z < 1.5) { float n = texture2D(uNoise, vec2(u.x * .6, u.y * .7 - uTime * 1.1)).r; a = uPour * (.55 + .6 * n); c = mix(vec3(.3, 1., .55), vec3(.95, 1., .97), n); }
    else { a = uSpark; c = vec3(.62, .82, 1.) * 1.7; }
    gl_FragColor = vec4(c * a * (vWay.z < .5 ? .9 + .3 * (uBeat - 1.) : 1.), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// ---- how the pieces move. pose(place, seconds, out) writes three rows for every piece and returns how the light stands. Everything comes round without a jump
export const YARD = 42;   // seconds from one waking of the beast to the next
const M = new T.Matrix4(), R = new T.Matrix4(), V = new T.Vector3(), Y = new T.Vector3(0, 1, 0), at0 = [0, 0, 0];
const strike = t => { const u = (t % 13 + 13) % 13; return max(u > 3 ? Math.exp(-(u - 3) * 5) : 0, u > 3.25 ? Math.exp(-(u - 3.25) * 3.4) : 0, u > 9.4 ? .8 * Math.exp(-(u - 9.4) * 5) : 0) * (.72 + .28 * sin(t * 61)); };
const unit = v => { const l = hypot(...v) || 1; return v.map(q => q / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => a.map((v, i) => v - b[i]);
export function rig(h) { const parts = h.parts, of = n => parts.findIndex(p => p.n === n), world = parts.map(() => new T.Matrix4()), r = { parts, world, h, out: new Float32Array(parts.length * 12), light: { beat: 1, eye: 1, spark: 0, pour: 0, wing: 0 } };
  if (h.id === 'dragon-yard') { const p = parts[of('upperarm')].at, { elbow, wrist, wingEnds } = h.keys, neck = Array.from({ length: 8 }, (_, i) => of('neck' + i)), a = parts[neck[0]].at, z = parts[of('head')].at; r.wing = { arm: of('upperarm'), fore: of('forearm'), f: [0, 1, 2].map(i => of('finger' + i)), flat: unit(cross(sub(elbow, p), sub(wrist, elbow))), lift: unit(cross(sub(wingEnds[1], p), [0, 1, 0])), spread: unit(cross(sub(wingEnds[0], wrist), sub(wingEnds[2], wrist))) }; r.neck = neck; r.raise = unit(cross(sub(z, a), [0, 1, 0])); r.head = of('head'); r.jaw = of('jaw'); }
  if (h.marks.rail) { const { x, z0, z1, r: q } = h.marks.rail, w = 2 * (x - q), d = z1 - z0 - 2 * q, c = PI * q / 2, L = 2 * w + 2 * d + 4 * c, arc = (cx, cz, a, t) => [cx + cos(a + t / q) * q, cz + sin(a + t / q) * q]; r.rail = s => { s = (s % 1 + 1) % 1 * L; if (s < w) return [-w / 2 + s, z0]; s -= w; if (s < c) return arc(x - q, z0 + q, -PI / 2, s); s -= c; if (s < d) return [x, z0 + q + s]; s -= d; if (s < c) return arc(x - q, z1 - q, 0, s); s -= c; if (s < w) return [w / 2 - s, z1]; s -= w; if (s < c) return arc(-x + q, z1 - q, PI / 2, s); s -= c; if (s < d) return [-x, z1 - q - s]; s -= d; return arc(-x + q, z0 + q, PI, s); }; r.railLength = L; }
  return r; }
const about = (m, at, axis, a, dx = 0, dy = 0, dz = 0) => { R.makeRotationAxis(V.set(...axis), a); m.multiply(M.makeTranslation(at[0] + dx, at[1] + dy, at[2] + dz)).multiply(R).multiply(M.makeTranslation(-at[0], -at[1], -at[2])); };
const X3 = [1, 0, 0], Y3 = [0, 1, 0], Z3 = [0, 0, 1];
export function pose(r, t) { const { parts, world, out, light } = r, u = (t % YARD + YARD) % YARD, wake = swell(u, 20, 21.6, 31, 34), haul = swell(u, 1.5, 15, 25, 38), tip = swell(u, 4.5, 6.5, 12.5, 14.5), spark = r.h.marks.coils ? strike(t) : 0;
  light.pour = clamp((tip - .72) / .2); light.spark = spark; light.eye = 1.05 + .18 * sin(t * 1.7) + wake * 1.2; light.beat = .92 + .1 * sin(t * 2.1) + .06 * sin(t * 5.3) + light.pour * .3 + wake * (.5 + .16 * sin(t * 9));
  // the working half of the wing hangs, then lifts, stretches, shakes itself and beats twice before it drops
  const up = swell(u, 20.8, 23.6, 28.6, 31.4), beatW = up * (sin((u - 23.6) * 2.5) * swell(u, 24, 24.6, 27.8, 28.8)), shiver = up * .012 * sin(t * 23) * swell(u, 22, 23, 24, 25) + .006 * sin(t * .9); light.wing = up;
  const head = swell(u, 20.4, 22, 30, 33), snap = swell(u, 21.4, 22.2, 22.5, 22.75) + swell(u, 25.1, 26, 26.3, 26.5) + swell(u, 28.2, 28.8, 29.4, 29.7), start = swell(u, 20, 20.25, 20.4, 20.9);
  for (let i = 0; i < parts.length; i++) { const p = parts[i], m = world[i], v = p.mv, a = p.at, side = p.side || X3; if (p.up !== undefined) m.copy(world[p.up]); else m.identity();
    if (r.wing) { const w = r.wing; if (i === w.arm) { about(m, a, w.lift, -.31 + .46 * up + .15 * beatW + shiver); about(m, a, w.flat, .05 * up); continue; } if (i === w.fore) { about(m, a, w.flat, .16 - .4 * up - .06 * beatW); about(m, a, w.lift, .09 * beatW); continue; } const f = w.f.indexOf(i); if (f >= 0) { about(m, a, w.spread, [-.02, .05, .08][f] * (1 - up) * 1.6 + [-.1, 0, .06][f] * up + shiver); about(m, a, w.lift, .12 * beatW - .04 * (1 - up)); continue; }
      const k = r.neck.indexOf(i); if (k >= 0) { about(m, a, r.raise, (.017 * head + .004 * start) * (1 + .3 * sin(t * 2.4 + k))); about(m, a, Y3, .008 * head * sin(t * 1.9 + k * .5)); continue; } if (i === r.head) { about(m, a, r.raise, .07 * head + .03 * start); about(m, a, side, -.05 * snap); continue; } if (i === r.jaw) { about(m, a, side, -.24 * snap + .05 * head - .02 * sin(t * 1.1)); continue; } }
    if (v) { const ph = v.ph || 0; switch (v.k) {
      case 'tread': about(m, a, side, t * .5); break;
      case 'swing': about(m, a, side, v.a * sin(t * v.sp)); about(m, a, Z3, v.a * .7 * sin(t * v.sp * 1.3 + 1)); break;
      case 'tip': about(m, a, side, .74 * tip + .012 * sin(t * 1.3)); break;
      case 'sway': about(m, a, p.side || Z3, v.a * sin(t * v.sp)); break;
      case 'hoist': { const s = haul * v.up; about(m, a, Y3, .16 * sin(t * .5) * (.3 + .7 * haul), 0, s, 0); about(m, a, Z3, .03 * sin(t * .8)); break; }
      case 'rope': { const s = 1 - haul * r.hoist; m.multiply(M.makeTranslation(...a)).multiply(R.makeScale(1, s, 1)).multiply(M.makeTranslation(-a[0], -a[1], -a[2])); break; }
      case 'capstan': about(m, a, Y3, -capstanAt(t)); break;
      case 'rail': { const [x, z] = r.rail(v.i / r.h.marks.hooks + t * 2.3 / r.railLength); about(m, a, Z3, .035 * sin(t * 1.6 + v.i * 1.7), x - a[0], 0, z - a[2]); about(m, a, X3, .05 * sin(t * 1.25 + v.i * 2.3)); break; }
      case 'jerk': { const w = (t % 13 + 13) % 13, j = Math.max(w > 3.05 ? swell(w, 3.05, 3.2, 3.5, 5.2) : 0, w > 9.45 ? .7 * swell(w, 9.45, 9.6, 9.8, 11) : 0); about(m, a, side, .42 * j + .05 * j * sin(t * 34) + .012 * max(0, sin(t * 1.3)) ** 8); break; }
      case 'lever': about(m, a, side, -.45 + .95 * leverAt(t)); break;
      case 'spin': about(m, a, side, -t * v.sp); break;
      case 'wheel': about(m, a, side, -t * v.sp); break;
      case 'bob': about(m, a, Z3, .16 * sin(t * .9 + ph) * (v.a ? .3 : 1), 0, (v.a ?? .5) * sin(t * 1.15 + ph), 0); about(m, a, Y3, .4 * sin(t * .31 + ph) * (v.a ? .3 : 1)); break;
      case 'sew': about(m, a, side, -.32 * (.5 + .5 * sin(t * v.sp))); break;
      case 'drift': { const w = t * v.sp; about(m, a, Y3, -w - PI / 2 * Math.sign(v.sp) + .3 * sin(t * .7), v.r * cos(w), .1 * sin(t * 1.4), v.r * .6 * sin(w)); break; }
    } } }
  for (let i = 0, k = 0; i < parts.length; i++) { const e = world[i].elements; for (let j = 0; j < 3; j++) { out[k++] = e[j]; out[k++] = e[4 + j]; out[k++] = e[8 + j]; out[k++] = e[12 + j]; } } return light; }

// ---- light without a body, for one place: shapes whose corners follow the pieces
function glows(h) { const pos = [], way = [], ix = [], webs = [], arcs = [];
  for (const [A, B] of h.marks.webs?.slice(0, 1) || []) { const nt = 8, first = pos.length / 3, w = nt + 1, ns = 2 * 5, spots = [], along = (L, s) => { const q = s * (L.length - 1), i = min(L.length - 2, floor(q)); return [L[i], L[i + 1], q - i]; }; for (let i = 0; i <= ns; i++) for (let j = 0; j <= nt; j++) { const t2 = j / nt, s = i / ns * (1 - .24 * sin(PI * t2)); spots.push([along(A, s), along(B, s), t2]); pos.push(0, 0, 0); way.push(t2, i / ns, 0); if (i < ns && j < nt) { const q = first + i * w + j; ix.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); } } webs.push({ first, spots }); }
  if (h.marks.pour) { const [a, b] = h.marks.pour, first = pos.length / 3, n = 12, m = 7; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const s = i / n, k = j / m * TAU, r = .75 + .55 * s + .5 * (1 - s) ** 6; pos.push(lerp(a[0], b[0], s ** .5) + cos(k) * r, lerp(a[1], b[1], s ** 1.35), lerp(a[2], b[2], s ** .5) + sin(k) * r); way.push(j / m, s, 1); if (i < n && j < m) { const q = first + i * (m + 1) + j; ix.push(q, q + m + 1, q + 1, q + 1, q + m + 1, q + m + 2); } } }
  if (h.marks.coils) { const { coils: c, rods: r, bolt } = h.marks; for (const [a, b, w] of [[r[0], c[0], 1], [r[1], c[1], 1], [c[0], c[1], 1], [c[0], bolt, .7], [r[1], r[0], 1.2]]) { const n = 11, first = pos.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j < 3; j++) { pos.push(...a); way.push(j, i / n, 2); if (i < n) { const q = first + i * 3, l = (j + 1) % 3; ix.push(q + j, q + 3 + j, q + l, q + l, q + 3 + j, q + 3 + l); } } arcs.push({ a, b, w, n, first }); } }
  if (!pos.length) return null; const g = new T.BufferGeometry(), P = new T.BufferAttribute(new Float32Array(pos), 3); P.setUsage(T.DynamicDrawUsage); g.setAttribute('position', P); g.setAttribute('aWay', new T.BufferAttribute(new Float32Array(way), 3)); g.setIndex(ix); return { g, P, webs, arcs, last: -1 }; }
function shapeGlows(q, r, t) { const at = q.P.array, W = r.world, A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3(), spot = ([a, b, k], to) => { to.set(...a.p).applyMatrix4(W[a.n]); C.set(...b.p).applyMatrix4(W[b.n]); return to.lerp(C, k); }; let any = false;
  for (const w of q.webs) { any = true; w.spots.forEach(([a, b, k], i) => { spot(a, A); spot(b, B); A.lerp(B, k); const s = sin(PI * k); A.x += .8 * s * sin(t * 1.3 + k * 4); A.z += 2.6 * s; at[3 * (w.first + i)] = A.x; at[3 * (w.first + i) + 1] = A.y; at[3 * (w.first + i) + 2] = A.z; }); }
  const beat = floor(t * 17); if (q.arcs.length && r.light.spark > .03 && beat !== q.last) { q.last = beat; any = true; let s = beat * 7919 + 13; const rnd = () => (s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296 - .5; for (const c of q.arcs) { const l = hypot(...sub(c.b, c.a)); for (let i = 0; i <= c.n; i++) { const k = i / c.n, e = sin(PI * k) ** .6 * l * .2, x = lerp(c.a[0], c.b[0], k) + rnd() * e, y = lerp(c.a[1], c.b[1], k) + rnd() * e, z = lerp(c.a[2], c.b[2], k) + rnd() * e; for (let j = 0; j < 3; j++) { const o = 3 * (c.first + 3 * i + j), v = j / 3 * TAU, th = .34 * c.w * (1 - .5 * k); at[o] = x + cos(v) * th; at[o + 1] = y + sin(v) * th; at[o + 2] = z + sin(v * 2 + 1) * th; } } } }
  if (any) q.P.needsUpdate = true; }

// ---- the people of one place, its giant and its beast: figures from the city's file, in the same light as the carved things about them (FRAGMENT's plain surface and metal)
const SKIN_HEAD = `uniform float uBeat, uEye, uSpark, uGain; uniform vec3 uSun; vec3 worksLight(vec3 base, vec3 n, vec3 e, vec3 lit, float fire, float dark, float rough, float metal, float glow){ vec3 l = lit + vec3(.25, 1., .45) * fire * uBeat; float up = .62 + .38 * n.y, sun = max(dot(n, uSun), 0.), edge = pow(1. - max(dot(n, e), 0.), 3.), h = pow(max(dot(n, normalize(uSun + e)), 0.), mix(70., 12., sqrt(rough))) * mix(mix(.7, .04, rough), .9, metal);
    if (metal > .02) { float sky = reflect(-e, n).y; base *= mix(1., .8 + .9 * smoothstep(.1, .95, sky) + .25 * smoothstep(-.2, -.9, sky), metal); }
    return (base * (vec3(.17, .2, .19) * dark * up * 2. + vec3(.16, .17, .15) * sun * dark * 2.4 + l) + (vec3(.3) * dark + l) * (h * mix(vec3(.5), base * 2. + .1, metal) + edge * .05 * dark) + base * uSpark * vec3(.5, .75, 1.1) * (.35 + .65 * max(n.y, 0.)) * dark + base * glow * (.7 + .5 * uBeat + .4 * uEye)) * uGain; }`;
// (dark clothes are lifted a little and all of it lit half as much again, or a worker is a black shape on the paving)
// one who is small has one light all round, and how open it is where they stand (in the tint's fourth number). The green in it is the fire's, and beats with it
const SMALL = `{ vec3 l = figLight(n) * open; float m = max(l.r, l.b), f = clamp((l.g - m) / (.55 * l.g + .0001), 0., 1.) * l.g; base = pow(base, vec3(.76)); c = worksLight(base, n, e, l - vec3(.25, 1., .45) * f, f, (1. + vTint.a) * open, rough, metal, glow) * 1.5; }`;
// one who is great has the light worked into every corner, as the carved things have
const GREAT = `{ float a = texture2D(uNoise, (vRest.xz + vRest.y * vec2(.61, .37)) * uFine).r, b = texture2D(uNoise, (vRest.xy + vRest.z * vec2(.43, .71)) * uFine * 3.7).r; base *= .74 + .3 * a + .24 * b; rough = clamp(rough * (.8 + .4 * b), .08, 1.); vec3 l = vLit.rgb * vLit.rgb * 4.; c = worksLight(base, n, e, l * open, vFire * vFire * 4. * open, vLit.a * sqrt(open), rough, metal, glow); }`;
const HALF = new T.Matrix4(), HOME = new T.Matrix4(), S = new T.Vector3(), O = new T.Vector3();
const HAT = { bone: 1, empty: 1, push: 0, read: 1, mend: 0, teeter: 1, hang: 1, carry: 1, rail: 1 }, HELD = { worker: /^(hammer|swing|gape)/, waiter: /^(walk|turn|stand|bow)/, lord: /^(sip|sit|stand|talk)/, mummy: /^(sip|sit|stand|talk)/, skeleton: /^scrub/ };
const from12 = (m, a) => m.set(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8], a[9], a[10], a[11], 0, 0, 0, 1), three = [0, 1, 2];
export function* folk(book, root, { h, r, u, l }, clock, ball) {
  if (!book) return null; const actors = new Map(), light = body => ({ head: SKIN_HEAD, body, uniforms: { uBeat: u.uBeat, uEye: u.uEye, uSpark: u.uSpark, uGain: u.uGain, uSun: u.uSun } }), casts = [], opts = { clock, glow: 0, sphere: ball, light: light(SMALL) }, c = cos(l.face), s = sin(l.face), world = r.world;
  // measured light turned with the lot: twelve numbers for Cast.lit
  const round = (q, i, from, to, k, cast, dye) => { const a = q[from], b = q[to], o = i * 32, S = cast.stands, m = j => a[j] + (b[j] - a[j]) * k; for (let t = 0; t < 3; t++) { const x = m(2 + 4 * t), z = m(4 + 4 * t), p = o + 20 + 4 * t; S[p] = m(1 + 4 * t); S[p + 1] = x * c + z * s; S[p + 2] = m(3 + 4 * t); S[p + 3] = z * c - x * s; } S[o + 16] = dye.r; S[o + 17] = dye.g; S[o + 18] = dye.b; S[o + 19] = min(1, m(0)) - 1; };
  const kinds = new Map(); h.folk.forEach((q, i) => { if (!kinds.has(q.who)) kinds.set(q.who, []); kinds.get(q.who).push({ q, i }); }); const all = [];
  for (const [who, list] of kinds) { const f = book.list.figs.find(f => f.name === who); if (!f) continue; const actor = KINDS[who](f), need = [...new Set(list.flatMap(({ q }) => movesOf(q)))], hide = {}; for (const n of need) hide[n] = (n.endsWith('|bare') || HAT[n.split(' ')[0]] ? 'hat ' : '') + (HELD[who]?.test(n) ? '' : 'tool');
    const cast = new Cast(book, who, { ...opts, many: list.length, rows: linesOf(actor, need.map(n => n.split('|')[0])), far: 24, label: 'City works, ' + who }); yield* cast.make(root); const moves = yield* learn(cast, actor, need, hide); actors.set(who, actor); casts.push(cast);
    list.forEach(({ q, i }, n) => { const o = { q, n, cast, moves, at: doer(q, moves), m: from12(new T.Matrix4(), q.m), dye: DYES[q.c % DYES.length], now: new T.Matrix4(), v: null }; all[i] = o; }); }
  // what they carry goes with the bone it is held by: between the same two steps, and by the same share, as the card shows
  const held = h.parts.map((p, i) => ({ p, i })).filter(({ p }) => p.hang && all[p.hang[0]]).map(({ p, i }) => { const o = all[p.hang[0]]; return { i, o, bone: o.cast.bone(p.hang[1]), back: o.m.clone().invert() }; });
  const boneOf = (o, bone, out) => { const m = o.moves[o.v.mv], s = o.v.p * m.steps, k = floor(s), a = m.row + k, b = m.row + (k + 1) % m.steps, w = o.cast.wide, P = o.cast.poses, f = s - k, e = out.elements; for (const j of three) for (let i = 0; i < 4; i++) e[4 * i + j] = lerp(P[(a * w + bone) * 12 + 4 * j + i], P[(b * w + bone) * 12 + 4 * j + i], f); return out; };
  const people = t => { for (const o of all) { if (!o) continue; const v = o.v = o.at(t), q = o.q; if (v.moved) o.now.makeRotationY(v.turn).scale(S.setScalar(v.scale)).setPosition(v.x, v.y, v.z); else if (q.on) o.now.multiplyMatrices(world[q.on], o.m); else if (!o.set) { o.now.copy(o.m); } if (!o.set || v.moved || q.on) { o.cast.at(o.n, o.now); round(q.lit, o.n, min(v.from, q.lit.length - 1), min(v.to, q.lit.length - 1), v.k, o.cast, o.dye); o.set = true; } o.cast.play(o.n, o.moves[v.mv], v.p); }
    for (const p of held) { world[p.i].copy(p.o.now).multiply(boneOf(p.o, p.bone, HALF)).multiply(p.back); const e = world[p.i].elements, k = p.i * 12; for (const j of three) for (let i = 0; i < 4; i++) r.out[k + 4 * j + i] = e[4 * i + j]; } };
  // the great ones: the light on every corner comes with the place
  const great = function* (g) { const cast = new Cast(book, g.who, { ...opts, light: { ...light(GREAT), head: 'varying vec4 vLit; varying float vFire; varying vec3 vRest; uniform sampler2D uNoise; uniform float uFine;\n' + SKIN_HEAD, uniforms: { ...opts.light.uniforms, uNoise: u.uNoise, uFine: { value: g.who === 'dragon' ? 9 : 2.2 } } }, far: g.who === 'dragon' ? 7 : 6.5, label: 'City works, ' + g.who }), f = cast.f; if (f.n !== g.n) return null; yield* cast.make(root); const m = cast.material; m.vertexShader = 'attribute vec4 aLit; attribute float aFire; varying vec4 vLit; varying float vFire; varying vec3 vRest;\n' + m.vertexShader.replace('void main(){', 'void main(){ vLit = aLit; vFire = aFire; vRest = position;');
    const V = new Uint8Array(g.lit), L = new Uint8Array(g.n * 4); for (let j = 0; j < 4; j++) for (let i = 0; i < g.n; i++) L[4 * i + j] = V[j * g.n + i]; const A = new T.BufferAttribute(L, 4, true), F = new T.BufferAttribute(V.slice(4 * g.n), 1, true); for (const e of cast.meshes) { e.geometry.setAttribute('aLit', A); e.geometry.setAttribute('aFire', F); } yield; const at = from12(new T.Matrix4(), g.m); cast.at(0, at); casts.push(cast); return { cast, at, back: at.clone().invert() }; };
  const moving = [];
  for (const g of h.great) { const b = yield* great(g); if (!b) continue; const { cast, at, back } = b, f = cast.f;
    if (g.who === 'dragon') { const of = f.bones.map(q => h.parts.findIndex(p => p.n === q[0])), bones = f.bones.map(() => new T.Matrix4()); moving.push(() => { of.forEach((k, i) => { if (k > 0) bones[i].copy(back).multiply(world[k]).multiply(at); }); cast.set(0, bones); }); }
    // he breathes, looks about a little, and his arm jumps when the lightning strikes; his spare foot stands where it was put
    else { const body = new Body(f), arm = h.parts.findIndex(p => p.n === 'hand'), [fx, fy, fz, fa] = h.marks.foot; moving.push(t => { const j = Math.asin(max(-1, min(1, world[arm].elements[1]))); body.rest().shift('chest', 0, .005 * sin(t * 1.1), 0).turn('head', .09 * sin(t * .37) * sin(t * .11), .05 * sin(t * .23), .02 * sin(t * 1.1) - .12 * j).turn('fore', 0, 0, j).turn('hand', 0, .25 * j * sin(t * 34), .5 * j + .05 * sin(t * .8)).shift('foot', fx, fy, fz).turn('foot', 0, fa, 0).solve(); cast.set(0, body.m); }); } }
  // spare limbs: four to a drawing, each hanging from a piece of its own
  if (h.limbs?.length) { const n = h.sets.length, cast = new Cast(book, 'parts', { ...opts, many: n, rows: n, far: 9, label: 'City works, spare limbs' }), w = cast.wide; yield* cast.make(root); casts.push(cast); const none = new T.Matrix4().makeScale(0, 0, 0), white = DYES[0], sets = h.sets.map(lit => ({ lit: [lit], bones: Array.from({ length: w }, () => none.clone()), on: [], rail: null, go: new T.Matrix4() }));
    for (const [name, on, i, m] of h.limbs) { const q = sets[i], p = h.parts[on]; q.on.push({ bone: cast.bone(name), on, m: from12(new T.Matrix4(), m) }); if (p?.mv?.k === 'rail') { q.rail = q.rail || []; q.rail.push(p.mv.i); } } sets.forEach((q, i) => { const e = q.on[0].m.elements; q.size = hypot(e[0], e[1], e[2]); q.still = q.on.every(p => !p.on); q.i = i; q.done = false; if (q.rail) q.mid = q.rail.reduce((a, b) => a + b) / q.rail.length / h.marks.hooks; });
    moving.push(t => { for (const q of sets) { if (q.done) continue; O.set(0, 0, 0); for (const p of q.on) { p.to = p.to || new T.Matrix4(); p.to.copy(p.m); if (p.on) p.to.premultiply(world[p.on]); const a = cast.f.bones[p.bone][2]; O.add(S.set(a[0], a[1], a[2]).applyMatrix4(p.to)); } O.divideScalar(q.on.length); q.go.makeScale(q.size, q.size, q.size).setPosition(O); HOME.copy(q.go).invert(); for (const p of q.on) q.bones[p.bone].multiplyMatrices(HOME, p.to); cast.at(q.i, q.go); cast.set(q.i, q.bones); cast.play(q.i, { row: q.i, steps: 1 });
      if (q.rail) { const s = (q.mid + t * 2.3 / r.railLength) % 1 * h.line.length, a = floor(s); round(h.line, q.i, a % h.line.length, (a + 1) % h.line.length, s - a, cast, white); } else round(q.lit, q.i, 0, 0, 0, cast, white); q.done = q.still; } }); }
  return { casts, all, run(t) { people(t); for (const f of moving) f(t); }, split() { for (const c of casts) c.split(); } }; }

// ---- the three of them, stood in the city. o: plan (from lots), floor, clock, grain, scale, gain, mist(x, z, options), animate, running
export function* works(g, K, { plan, floor: y0, clock, grain, scale, mist, animate, running, gain = 1 }) {
  fetchWorks(); const from = performance.now(); while (book === null && performance.now() - from < 12000) yield; if (!book) return null;
  const figures = yield* openFigures(CITY_FOLK), { places, at } = contents(book), halo = { at: [], tone: [] }, made = [], sun = new T.Vector3(-.4, .8, .55).normalize(), beat = { value: 1 };
  for (const l of plan.all) { const h = places.find(p => p.id === l.id); if (!h) continue; const d = yield* unpack(book, at, h); yield;
    const r = rig(h); r.hoist = h.id === 'dragon-yard' ? taken(h) : 0; pose(r, clock.value); h.great = h.big.map(q => ({ ...q, lit: book.slice(at + q.L, at + q.L + q.n * 5) })); const rows = new T.DataTexture(r.out, 3, h.parts.length, T.RGBAFormat, T.FloatType); rows.needsUpdate = true; const map = new T.DataTexture(d.map, h.nx, h.nz * 2); map.magFilter = map.minFilter = T.LinearFilter; map.needsUpdate = true;
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(d.pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(d.nor, 4, true)); geo.setAttribute('aCol', new T.BufferAttribute(d.col, 4, true)); geo.setAttribute('aLit', new T.BufferAttribute(d.lit, 4, true)); geo.setAttribute('aMix', new T.BufferAttribute(d.mix, 4)); geo.setIndex(new T.BufferAttribute(d.ix, 1));
    geo.boundingSphere = new T.Sphere(new T.Vector3(0, h.hi[1] * .4, 0), hypot(h.w / 2 + 12, h.d / 2 + 12, h.hi[1] * .62)); geo.boundingBox = new T.Box3(new T.Vector3(-h.w / 2 - 12, -1, -h.d / 2 - 12), new T.Vector3(h.w / 2 + 12, h.hi[1] + 12, h.d / 2 + 12));
    const u = { uParts: { value: rows }, uFloor: { value: map }, uBox: { value: new T.Vector4(h.x0, h.z0, 1 / (h.nx * h.cell), 1 / (h.nz * h.cell)) }, uNoise: grain, uTime: clock, uBeat: { value: 1 }, uEye: { value: 1 }, uSpark: { value: 0 }, uSun: { value: sun.clone() }, uGain: { value: gain }, uPour: { value: 0 }, uWing: { value: 0 } };
    const root = new T.Group(); root.name = 'City works moves ' + h.id; root.position.set(l.x, y0, l.z); root.rotation.y = l.face; const mesh = new T.Mesh(geo, new T.ShaderMaterial({ uniforms: u, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: false })); mesh.name = 'City works moves'; mesh.userData.keepSep = mesh.userData.noShadow = true; mesh.raycast = () => {}; u.uSun.value.applyAxisAngle(Y, l.face); root.add(mesh); yield;
    const q = glows(h); if (q) { const e = new T.Mesh(q.g, new T.ShaderMaterial({ uniforms: u, vertexShader: LIGHT, fragmentShader: GLOWS, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false })); e.name = 'City works moves light'; e.frustumCulled = false; e.raycast = () => {}; e.userData.keepSep = true; root.add(e); shapeGlows(q, r, clock.value); q.mesh = e; }
    const place = { h, l, r, u, q, rows, mesh, seen: true, spot: (x, z) => [l.x + x * l.c + z * l.s, l.z - x * l.s + z * l.c] }; mesh.onBeforeRender = () => { place.seen = true; }; place.folk = yield* folk(figures, root, place, clock, [...geo.boundingSphere.center, geo.boundingSphere.radius]); if (place.folk) { place.folk.run(clock.value); place.folk.split(); } made.push(place); g.add(root);
    const c = new T.Color(); for (const [x, y, z, w, tint, k, fire] of h.glow) { const [X, Z] = place.spot(x, z); halo.at.push(X, y0 + y, Z, w); c.set(tint).multiplyScalar(.34 * k); halo.tone.push(c.r, c.g, c.b, fire); }
    const [mx, mz] = place.spot(0, h.id === 'dragon-yard' ? 4 : 0); K.mark(h.id, mx, y0 + (h.id === 'dragon-yard' ? 26 : 8), mz); yield; }
  if (!made.length) return null;
  { const e = new T.BufferGeometry(), n = halo.at.length / 4; e.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); e.setAttribute('aAt', new T.BufferAttribute(new Float32Array(halo.at), 4)); e.setAttribute('aTone', new T.BufferAttribute(new Float32Array(halo.tone), 4)); const p = new T.Points(e, new T.ShaderMaterial({ uniforms: { uScale: scale, uTime: clock, uBeat: beat }, vertexShader: HALO, fragmentShader: `varying vec4 vTone; void main(){ float r = length(gl_PointCoord - .5) * 2., a = max(0., 1. - r); gl_FragColor = vec4(vTone.rgb * (a * a * .8 + pow(a, 7.) * .9) * vTone.a, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false })); p.name = 'City works lamps'; p.frustumCulled = false; p.raycast = () => {}; g.add(p); }
  // air: green breath from the ribs and the pot, smoke of the forge, steam over the pools
  for (const { h, spot } of made) if (h.id === 'dragon-yard') { mist(...spot(21, 3), { n: 34, seed: 8101, r0: 0, r1: 16, y0: y0 + 22, y1: y0 + 92, rise: .07, spin: .22, size: 17, alpha: .07, col: [.35, 1.5, .7] }); mist(...spot(21, 3), { n: 14, seed: 8102, r0: 0, r1: 5, y0: y0 + 26, y1: y0 + 42, rise: .5, spin: .8, size: 11, alpha: .2, col: [.35, 1.6, .75] }); }
    else if (h.marks.steam) for (const [i, [x, y, z, r]] of h.marks.steam.entries()) mist(...spot(x, z), { n: 26, seed: 8110 + i, r0: 0, r1: r, y0: y0 + y, y1: y0 + y + 13, rise: .06, spin: .06, sx: 1, sz: .7, size: 13, alpha: .05, col: [1.25, .92, .88] });
    else for (const [i, [x, z, c]] of [[24.4, 39, [.6, 1.5, .8]], [30, 29.6, [1.4, 1, .4]]].entries()) mist(...spot(x, z), { n: 12, seed: 8120 + i, r0: 0, r1: 3.4, y0: y0 + 7, y1: y0 + 19, rise: .14, spin: .3, size: 7, alpha: .11, col: c });
  const run = t => { for (const p of made) { if (!p.seen) continue; p.seen = false; const l = pose(p.r, t); p.folk?.run(t); p.folk?.split(); p.rows.needsUpdate = true; p.u.uBeat.value = l.beat; p.u.uEye.value = l.eye; p.u.uSpark.value = l.spark; p.u.uPour.value = l.pour; p.u.uWing.value = l.wing; if (p.h.id === 'dragon-yard') beat.value = l.beat; if (p.q) { shapeGlows(p.q, p.r, t); p.q.mesh.visible = p.q.webs.length > 0 || l.spark > .03; } } };
  animate.push(t => { if (running()) run(t); }); return { made, run };
}
// how much of the rope is taken in when the ribs are all the way up
function taken(h) { const a = h.parts.find(p => p.n === 'ribs rope').at[1], b = h.parts.find(p => p.n === 'ribs load'); return b.mv.up / (a - 32); }
