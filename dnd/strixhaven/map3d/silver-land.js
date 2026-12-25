// The land round Silverquill (December 2026; Brandon said yes to it on December 25). It stays what it always was: big, flat, open and dry.
// What is new is on it, not under it: proper scrub (sagebrush, thorn, dry grass, stones, patches of cracked earth, a few tumbleweeds), a little sand blown in from the desert to the south, and one shallow
// dry wash with a faint side arm. The paved city, the roads, the places and the dark wood are untouched, but for the few trees that stood in the wash.
import * as T from 'three';
import { openLand, heights, raise, at } from './lorehold-canyons.js?v=1';
import { Plant, leafMat } from './woods.js?v=1';
import { clump, tuft, stoneShape } from './cover.js?v=1';
import { inWard, inset, local } from './civic-plan.js';
const { PI, sin, cos, abs, min, max, hypot, floor } = Math, TAU = PI * 2, mix = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const seeded = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

let field = null;
async function read() { const d = await openLand('./terrain/silverquill-land-1.bin.gz'); if (!d) return null; const v = new DataView(d); if (v.getUint32(0) !== 0x53494c31) return null;
  const f = { ni: v.getUint16(4, true), nj: v.getUint16(6, true), step: v.getFloat32(8, true), x0: v.getFloat32(12, true), z0: v.getFloat32(16, true) }, n = f.ni * f.nj, u = new Uint8Array(d, 20); if (u.length !== n * 7) return null;
  f.rise = heights(u, f.ni, f.nj); ['sand', 'wash', 'scrub', 'own', 'space'].forEach((k, i) => { f[k] = u.slice((2 + i) * n, (3 + i) * n); }); return f; }   // scrub: 0 bare and cracked, a quarter bare, all of it thick
export const silverLand = read().catch(() => read()).catch(() => null).then(f => field = f);   // if the file cannot be had, the land is simply as it was before
export const sculptSilver = grid => { if (field) raise(grid, field); };
export function silverMap(THREE, tex) { const f = field; if (!f) return new THREE.Vector4(0, 0, 0, 0); const n = f.ni * f.nj, d = new Uint8Array(n * 4); for (let k = 0; k < n; k++) { d[k * 4] = f.sand[k]; d[k * 4 + 1] = f.wash[k]; d[k * 4 + 2] = f.scrub[k]; d[k * 4 + 3] = f.own[k] * step(0, 1, (-6 - inset(...local(f.x0 + k % f.ni * f.step, f.z0 + floor(k / f.ni) * f.step))) / 30); }
  tex.image = { data: d, width: f.ni, height: f.nj }; tex.needsUpdate = true; return new THREE.Vector4(f.x0 - f.step / 2, f.z0 - f.step / 2, 1 / (f.ni * f.step), 1 / (f.nj * f.step)); }
// ---- the ground: the same dry tan as before, given grain. A dusk lies over all Silverquill (GRADE in index.php), so what is added is painted lighter and greener than it is meant to look. Asks for sxT(uv), the map's shared noise
export const scrubland = `
uniform sampler2D uSilvTex; uniform vec4 uSilv;
float svH(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float svCrack(vec2 p){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.; for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++){ vec2 g = vec2(float(x),float(y)), o = g + .12 + .76*vec2(svH(i+g),svH(i+g+7.7)) - f; float d = dot(o,o); if (d<a){ b = a; a = d; } else if (d<b) b = d; } return sqrt(b)-sqrt(a); }
vec3 svGround(vec3 c, vec3 p, vec3 n, float px, inout float rough){
  if (uSilv.z <= 0.) return c; vec2 u = (p.xz - uSilv.xy) * uSilv.zw; if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) return c; vec4 m = texture2D(uSilvTex, u); if (m.a < .01) return c;
  float a2 = sxT(p.xz/104.+.43), a3 = sxT(p.xz/29.+.6), a4 = mix(.5, sxT(p.xz/6.3+.1), 1.-smoothstep(1.2,5.,px)), a5 = mix(.5, sxT(p.xz/1.7+.3), 1.-smoothstep(.3,1.4,px)), far = smoothstep(.7,2.4,px);
  float dens = clamp((m.b-.25)/.75,0.,1.), pan = smoothstep(.45,.95,1.-m.b*4.+.35*(a3-.5));
  // packed earth with a scatter of grit, straw-coloured where dry grass has died back, duller under the brush
  vec3 g = c * (.80 + .22*a4 + .20*a5 + .22*(a3-.5)); g = mix(g, vec3(.640,.560,.270)*(.7+.6*a4), .34*smoothstep(.46,.66,.6*a2+.4*a3)*(.35+.65*dens)); g = mix(g, vec3(.390,.375,.185)*(.7+.6*a4), .24*dens*smoothstep(.35,.62,a3*.6+a4*.4));
  // from far off, where the bushes themselves are no longer drawn, their dark dots remain
  g = mix(g, vec3(.215,.285,.125), far*.72*dens*smoothstep(.50,.62,.55*sxT(p.xz/17.+.21)+.45*sxT(p.xz/43.+.9)));
  // cracked earth: pale plates that curl a little at the edges
  if (pan > .01) { vec2 w = p.xz + 1.6*(vec2(a3,a4)-.5); float k = 1.-smoothstep(.25,1.1,px), e = svCrack(w/3.1), f = svCrack(w/1.15+9.); float line = 1.-smoothstep(.03,.10+.05*px,e), hair = 1.-smoothstep(.02,.09,f);
    vec3 crust = mix(c*1.12, vec3(.640,.560,.320), .5)*(.86+.24*a4+.10*svH(floor(w/3.1))) * (1.+.10*k*smoothstep(.30,.12,e)); crust *= 1.-k*(.62*line+.20*hair*(1.-line)); g = mix(g, crust, .78*pan); }
  // blown sand: the desert's own colour, faintly rippled across the wind
  float s = smoothstep(.16,.62,m.r+.22*(a3-.5)+.14*(a4-.5)); if (s > .01) { float r = sin(dot(p.xz,vec2(.34,.94))*2.3+7.*a3+2.*a4); vec3 sand = vec3(.900,.640,.255)*(.93+.10*a4+.05*r*(1.-smoothstep(.25,1.,px))); g = mix(g, sand, .86*s); }
  // the bed of the wash: pale silt combed along by old water, and gravel
  float b = smoothstep(.22,.55,m.g+.20*(a4-.5)); if (b > .01) { float peb = smoothstep(.55,.72,a5)*(1.-far); vec3 bed = mix(c*1.22, mix(vec3(.660,.570,.330), vec3(.520,.480,.310), smoothstep(.4,.62,a3)), .5); bed *= .86+.26*a4+.22*(a5-.5); bed = mix(bed, vec3(.420,.400,.290), .5*peb); g = mix(g, bed, .76*b); }
  g = mix(g, g*vec3(.80,.78,.74), .7*smoothstep(.04,.20,m.g)*(1.-b));
  rough = mix(rough, .97, m.a); return mix(c, g, m.a);
}`;
// the wood keeps every tree but those that stood in the wash
export function wild(groups) { const f = field; if (!f) return groups; const dry = t => at(f, f.wash, t.x, t.z) < 60; f.trees = []; return groups.map(([k, l]) => { const q = l.filter(dry); for (const t of q) if (t.x > f.x0 && t.z > f.z0 && t.x < f.x0 + f.ni * f.step && t.z < f.z0 + f.nj * f.step) f.trees.push(t); return [k, q]; }).filter(g => g[1].length); }

// ---- the plants
const twig = [1.25, 1.02, .86];
function sage(seed, c, R = 2.1, H = 1.75, n = 19) { const g = new Plant(seed), r = g.r; for (let k = 0; k < 3; k++) { const a = k * 2.1 + r(), d = R * (.35 + .3 * r()); g.limb([[cos(a) * .15, -.25, sin(a) * .15, .16], [cos(a) * d * .6, H * .38, sin(a) * d * .6, .09], [cos(a) * d, H * .85, sin(a) * d, .02]], 3, twig, .1); }
  g.crown([0, H * .72, 0], R * .84, H * .52, n, 1.45, 'lance', c, { inner: .45, flat: .5, sway: .25 }); return g.shape(); }
// crooked bare boughs and a few small leaves
function thorn(seed) { const g = new Plant(seed), r = g.r, tips = []; for (let k = 0; k < 6; k++) { const a = k * 1.05 + r() * .5, l = mix(2.2, 3.4, r()), e = mix(.75, 1.35, r()), p = [[cos(a) * .12, -.3, sin(a) * .12, .22], [cos(a + .3) * l * .38, l * .42 * e, sin(a + .3) * l * .38, .13], [cos(a - .1) * l * .72, l * .72 * e, sin(a - .1) * l * .72, .08], [cos(a + .25) * l, l * .92 * e, sin(a + .25) * l, .015]]; g.limb(p, 4, twig, .1); tips.push(p[3], p[2]);
    for (let q = 0; q < 2; q++) { const s = p[1 + q], b = a + (q ? 1 : -1) * (.7 + .5 * r()), m = l * .42; g.limb([[s[0], s[1], s[2], .07], [s[0] + cos(b) * m, s[1] + m * (.45 + .4 * r()), s[2] + sin(b) * m, .01]], 3, twig, .15); tips.push([s[0] + cos(b) * m, s[1] + m * .5, s[2] + sin(b) * m]); } }
  tips.forEach((p, k) => { if (k % 3 === 2) return; for (let q = 0; q < 2; q++) { const a = r() * TAU, w = mix(.8, 1.5, r()), t = r() * 1.2 - .6; g.card([p[0] + (r() - .5) * .5, p[1] - .12, p[2] + (r() - .5) * .5], [cos(a) * w, t * w, sin(a) * w], [-sin(a) * w * .5, w * .55, cos(a) * w * .5], 'cypress', [1.55, 1.30, .95], .3, null); } }); return g.shape(); }
// a ball of dry stalks, round enough to roll
function weed() { const g = new Plant(83), r = g.r, B = [1.75, 1.45, 1.0]; for (let k = 0; k < 15; k++) { const y = 1 - 2 * (k + .5) / 15, a = k * 2.39996, h = Math.sqrt(1 - y * y), u = new T.Vector3(cos(a) * h, y, sin(a) * h), v = new T.Vector3(r() - .5, r() - .5, r() - .5).cross(u).normalize(), P = []; for (let q = 0; q < 5; q++) { const t = (q / 4 - .5) * 2.6, d = u.clone().multiplyScalar(cos(t)).addScaledVector(v, sin(t)).multiplyScalar(mix(.86, 1.05, r())); P.push([d.x, d.y, d.z, q % 4 ? .045 : .012]); } g.limb(P, 3, B); g.limb([[0, 0, 0, .05], [u.x * .55, u.y * .55, u.z * .55, .035], [u.x * .97, u.y * .97, u.z * .97, .012]], 3, B); }
  for (let k = 0; k < 10; k++) { const a = r() * TAU, b = r() * TAU; g.card([0, 0, 0], [cos(a) * 1.7, sin(a) * 1.7, 0], [-sin(a) * cos(b) * 1.7, cos(a) * cos(b) * 1.7, sin(b) * 1.7], 'fan', [.95, .78, .55], 0, null); } return g.shape(); }

export function dressSilver({ scene, camera, anim, time, fill, heightAt, noise, stoneMat }) {
  const f = field; if (!f) return null; const get = (k, x, z) => at(f, f[k], x, z), r = seeded(417), lots = {}, CELL = 520, grid = new Map(), cellOf = (x, z) => floor(x / 24) + ',' + floor(z / 24); for (const t of f.trees || []) { const c = cellOf(t.x, t.z); if (!grid.has(c)) grid.set(c, []); grid.get(c).push(t); }
  const clearOf = (x, z, g) => { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const t of grid.get(cellOf(x + a * 24, z + b * 24)) || []) if (hypot(t.x - x, t.z - z) < g) return false; return true; }, out = (x, z) => !inWard(x, z, 30) && get('own', x, z) > 110, W = f.ni * f.step, D = f.nj * f.step;
  const put = (kind, x, z, s, tint, o) => { const k = kind + ' ' + floor(x / CELL) + ' ' + floor(z / CELL); (lots[k] = lots[k] || []).push({ x, y: heightAt(x, z), z, s, ry: r() * TAU, tint, ...o }); }, stone = (x, z, s, a) => { const e = .82 + .36 * r(); put(s < 1.05 ? 'rock' + 'DE'[floor(r() * 2)] : 'rock' + 'ABC'[floor(r() * 3)], x, z, 1, [e, e * .98, e * .94], { y: heightAt(x, z) + s * mix(-.04, .20, r()), sx: s * mix(1, 1.5, r()), sy: s * mix(.55, .9, r()), sz: s, ry: a + (r() - .5) * .8, rz: (r() - .5) * .16 }); };
  // stones: here and there a few together, half sunk
  let stands = 0; const seat = []; for (let n = 0; n < 9000 && stands < 72; n++) { const x = f.x0 + r() * W, z = f.z0 + r() * D; if (!out(x, z) || get('space', x, z) < 16 || get('wash', x, z) > 30 || !clearOf(x, z, 8) || seat.some(p => hypot(p[0] - x, p[1] - z) < 52)) continue; seat.push([x, z]); stands++; const m = 2 + floor(r() * 5), a0 = r() * PI, big = mix(1.1, 3.2, r() ** 1.6); for (let i = 0; i < m; i++) { const a = a0 + (i % 2 ? PI : 0) + (r() - .5) * 1.3, d = i ? big * (.9 + .6 * i * r()) + 1.4 : 0, X = x + cos(a) * d, Z = z + sin(a) * d; if (get('space', X, Z) > 8) stone(X, Z, i ? big * mix(.2, .6, r()) : big, a0); } }
  // everything that grows, in clumps with open ground between
  const N = 5.9; for (let gx = f.x0; gx < f.x0 + W; gx += N) for (let gz = f.z0; gz < f.z0 + D; gz += N) { const x = gx + (r() - .5) * N * 1.1, z = gz + (r() - .5) * N * 1.1; if (!out(x, z)) continue; const sp = get('space', x, z); if (sp < 7) continue; const edge = min(1, get('own', x, z) / 200), wash = get('wash', x, z), dens = max(0, (get('scrub', x, z) - 64) / 191) * edge, q = r(), e = 1.05 + .45 * r();
    if (wash > 110) { if (q < .42) for (let k = 0; k < 3; k++) stone(x + (r() - .5) * 7, z + (r() - .5) * 7, mix(.22, k ? .5 : 1.3, r() ** 2), r() * PI); continue; }
    const c = dens * mix(.30, 1.65, step(-.22, .30, noise(x / 44, z / 44, 2))); if (q > .07 + 1.05 * c) continue; const pick = r(), room = clearOf(x, z, 5.5);
    if (room && sp > 9 && pick < .46 * min(1, c * 2)) put(r() < .72 ? 'sage' : 'brush', x, z, mix(.62, 1.35, r()), [e * mix(.88, 1.1, r()), e, e * mix(.85, 1.05, r())]);
    else if (room && sp > 9 && pick < .52 * min(1, c * 2)) put('thorn', x, z, mix(.75, 1.45, r()), [e, e, e]);
    else if (pick > .55 || c > .35) { const dry = r(), t = [mix(1.45, 2.05, dry) * e, mix(1.06, 1.30, dry) * e, mix(.92, 1.10, dry) * e]; put(r() < .34 ? 'tall' : 'tuft', x, z, mix(.45, .95, r()), t); }
    if (r() < .06) stone(x + 3 * (r() - .5), z + 3 * (r() - .5), mix(.2, .7, r() ** 2), r() * PI); }
  // tumbleweeds: a few caught against something, and a few that still go where the wind sends them
  const going = [], wind = [.36, -.93]; for (let n = 0; n < 6000 && going.length < 5; n++) { const x = f.x0 + r() * W, z = f.z0 + r() * D, a = (r() - .5) * .9, d = [wind[0] * cos(a) - wind[1] * sin(a), wind[1] * cos(a) + wind[0] * sin(a)], L = 170 + 120 * r(); let ok = true; for (let s = 0; s <= L && ok; s += 6) { const X = x + d[0] * s, Z = z + d[1] * s; ok = out(X, Z) && get('space', X, Z) > 12 && clearOf(X, Z, 5); } if (ok && !going.some(g => hypot(g.x - x, g.z - z) < 260)) going.push({ x, z, d, L, R: mix(1.15, 1.7, r()), at: r(), v: mix(7, 11, r()) }); }
  for (let n = 0, m = 0; n < 4000 && m < 16; n++) { const x = f.x0 + r() * W, z = f.z0 + r() * D; if (!out(x, z) || get('space', x, z) < 12 || get('wash', x, z) > 20 || get('scrub', x, z) < 110) continue; const s = mix(1, 1.6, r()); put('weed', x, z, s, [1, 1, 1], { y: heightAt(x, z) + s * .86, rx: r() * TAU }); m++; }
  const shape = { tuft: tuft(), tall: clump(5, 'grass', 3, 3.6, 3.4, [1, 1, 1], { foot: .75, top: 1.35 }), sage: sage(21, [1.12, 1.50, .90]), brush: sage(29, [1.42, 1.50, .52], 1.7, 1.5, 15), thorn: thorn(35), weed: weed(), rockA: stoneShape(5, 0, [.300, .262, .165]), rockB: stoneShape(9, 0, [.375, .330, .215]), rockC: stoneShape(14, 0, [.235, .212, .145]), rockD: stoneShape(19, 0, [.300, .262, .165], 1), rockE: stoneShape(27, 0, [.375, .330, .215], 1) };
  const plants = leafMat(time, { name: 'cover', far: 620, glow: .06 }), far = leafMat(time, { name: 'bushes', far: 1300, glow: .06, sway: .4 }), near = [];
  for (const k in lots) { const kind = k.split(' ')[0], rock = kind.startsWith('rock'), low = kind === 'tuft' || kind === 'tall', m = fill(new T.InstancedMesh(shape[kind], rock ? stoneMat : low ? plants : far, lots[k].length), lots[k]); m.name = 'Silver land · ' + kind; m.castShadow = !low; m.receiveShadow = true; m.raycast = () => {}; m.matrixAutoUpdate = false; m.computeBoundingSphere(); scene.add(m); near.push([m, ((low ? 620 : 1300) + m.boundingSphere.radius) ** 2]); }
  const roll = going.length ? new T.InstancedMesh(shape.weed, far, going.length) : null, P = new T.Vector3(), Q = new T.Quaternion(), S = new T.Vector3(), A = new T.Vector3(), M = new T.Matrix4(); if (roll) { roll.name = 'Silver land · rolling'; roll.receiveShadow = true; roll.frustumCulled = false; roll.raycast = () => {}; scene.add(roll); }
  anim.push(t => { for (const [m, d] of near) m.visible = m.boundingSphere.center.distanceToSquared(camera.position) < d; if (!roll) return; let any = false;
    going.forEach((g, i) => { const mx = g.x + g.d[0] * g.L / 2, mz = g.z + g.d[1] * g.L / 2, close = hypot(camera.position.x - mx, camera.position.y, camera.position.z - mz) < 1000; if (!close) { M.makeScale(0, 0, 0); roll.setMatrixAt(i, M); return; } any = true; const span = g.L / g.v + 14, k = (t / span + g.at) % 1 * span, w = min(1, k * g.v / g.L), u = w - .045 * sin(w * TAU * 3) * (1 - w), s = u * g.L, x = g.x + g.d[0] * s, z = g.z + g.d[1] * s, big = g.R * step(0, 2.5, k) * step(span, span - 4, k), hop = abs(sin(s * .33)) * .9 * step(1, .85, w) * step(0, .1, w);   // it slows and picks up with the wind, and rests a while where it stops
      P.set(x, heightAt(x, z) + big * .9 + hop, z); Q.setFromAxisAngle(A.set(g.d[1], 0, -g.d[0]), s / g.R); S.setScalar(max(big, 1e-3)); roll.setMatrixAt(i, M.compose(P, Q, S)); });
    roll.visible = any; if (any) roll.instanceMatrix.needsUpdate = true; });
  return { stands, rolling: going.length };
}
