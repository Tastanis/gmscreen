// The dead city under the Sanguine Sluice: its throne, its arena, and the lights that wander its streets (December 2026).
import * as T from 'three';
import { Cast, openFigures, roundLight } from './figures.js?v=1';
import { CITY_FOLK, DYES, KINDS, learn, linesOf } from './city-folk.js?v=1';

// a bone or a tusk: a tube that follows the points and narrows from r0 to r1
export function tusk(points, r0, r1, seg = 10, sides = 6) {
  const line = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p))), geo = new T.TubeGeometry(line, seg, 1, sides, false), at = geo.attributes.position, c = new T.Vector3();
  for (let i = 0; i <= seg; i++) { line.getPointAt(i / seg, c); const r = r0 + (r1 - r0) * i / seg; for (let j = 0; j <= sides; j++) { const k = i * (sides + 1) + j; at.setXYZ(k, c.x + (at.getX(k) - c.x) * r, c.y + (at.getY(k) - c.y) * r, c.z + (at.getZ(k) - c.z) * r); } }
  return geo;
}
// a flat piece with a pointed arch for a head, standing on y = 0
const lancet = (w, h, d) => { const s = new T.Shape(), e = h - w * .9; s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, e); s.quadraticCurveTo(w * .42, h - w * .2, 0, h); s.quadraticCurveTo(-w * .42, h - w * .2, -w / 2, e); s.closePath(); return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 5 }); };
// a flat oval ring with a thickness: a tier of seats
const tier = (ax, az, bx, bz, h, seg = 44) => { const s = new T.Shape(), hole = new T.Path(); s.absellipse(0, 0, bx, bz, 0, Math.PI * 2); hole.absellipse(0, 0, ax, az, 0, Math.PI * 2); s.holes.push(hole);
  const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: seg }).rotateX(-Math.PI / 2), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 9, uv.getY(i) / 9); return g; };
const box = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z);

// ---- the throne of the empire. A stepped pyramid of five tiers with skulls walled into its faces, a stair up the front between two stone rails, and on the top, under four great ribs that lean together,
// a seat of black stone and bone. Lord Droxen sits in it (droxen.js). put(geometry, material) stands a piece in place, front towards +z; skull(size, material, x, y, z, [dx, dz]) sets a skull facing that way
export function throne({ put, skull, light, flame, seed, m }) {
  const H = 7, half = s => 46 - s * 8;
  for (let s = 0; s < 5; s++) { const w = half(s) * 2, y = s * H, a = half(s);
    put(box(w, H, w, 0, y + H / 2, 0), s % 2 ? m.stoneD : m.stone); put(box(w + 2, 1.1, w + 2, 0, y + H - .5, 0), m.marble); put(box(w + 1.2, .8, w + 1.2, 0, y + .4, 0), m.marble);
    if (s > 3) continue; const n = Math.floor((w - 10) / 9);
    for (const [fx, fz] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) for (let q = 0; q < n; q++) { const u = (q - (n - 1) / 2) * 9; if (fz === 1 && Math.abs(u) < 14) continue;
      const x = fx * a + fz * u, z = fz * a + fx * u, turn = Math.atan2(fx, fz); put(lancet(4.2, 4.6, .5).rotateY(turn).translate(x - fx * .3, y + 1, z - fz * .3), m.dark);
      if (fz !== -1 && seed() < .85) skull(1.05, m.boneD, x + fx * .7, y + 2.3, z + fz * .7, [fx, fz]); } }
  // the stair, standing clear of the tiers all the way up
  const N = 18, z0 = 58, z1 = 14, run = (z0 - z1) / N;
  for (let s = 0; s < N; s++) { const top = 35 * (s + 1) / N, deep = Math.min(top, 9); put(box(15, deep, run + .05, 0, top - deep / 2, z0 - (s + .5) * run), m.marble); }
  const slope = Math.atan2(35, z0 - z1), long = Math.hypot(35, z0 - z1);
  for (const sd of [-1, 1]) { put(new T.BoxGeometry(2.2, 6, long).rotateX(slope).translate(sd * 8.6, 17.2, (z0 + z1) / 2), m.stoneD); put(new T.BoxGeometry(2.8, .9, long + 1).rotateX(slope).translate(sd * 8.6, 20.9, (z0 + z1) / 2), m.marble);
    put(box(5.4, 9, 5.4, sd * 9, 4.5, z0 + 1), m.stone); put(box(6.4, 1.2, 6.4, sd * 9, 9.4, z0 + 1), m.marble); skull(3, m.bone, sd * 9, 13, z0 + 1, [0, 1]);
    for (let q = 0; q < 4; q++) put(tusk([[sd * (9 + (q % 2 ? 2 : -2)), 10, z0 + (q < 2 ? 3 : -1)], [sd * (9 + (q % 2 ? 4.6 : -4.6)), 14, z0 + (q < 2 ? 4 : -2)], [sd * (9 + (q % 2 ? 3.4 : -3.4)), 18.5, z0 + 1]], .5, .1, 7, 5), m.bone); }
  // the seat: a dais, a block of black stone with a red cushion, bone arms that end in skulls, and a tall back that ribs reach round from
  const y = 35; put(box(18, 1.4, 16, 0, y + .7, -3), m.marble); put(box(14.6, 1.4, 12.6, 0, y + 2.1, -4), m.stoneD); const b = y + 2.8;
  put(box(9.4, 4.8, 7.6, 0, b + 2.4, -5.4), m.dark); put(box(10.4, .7, 8.6, 0, b + 4.6, -5.2), m.marble); put(box(7.8, .9, 6.6, 0, b + 5.4, -4.9), m.cloth);
  put(lancet(11.4, 21, 1.8).translate(0, b + 1, -11.2), m.dark); put(lancet(12.8, 22.4, .9).translate(0, b + 1, -12), m.marble); put(lancet(7.4, 14.6, .4).translate(0, b + 5.8, -9.5), m.cloth);
  for (const sd of [-1, 1]) { put(tusk([[sd * 5.9, b, .2], [sd * 6.7, b + 5, .4], [sd * 5.9, b + 8.6, -.8], [sd * 5.3, b + 9.4, -9.4]], 1, .7, 12), m.bone); skull(1.35, m.bone, sd * 5.9, b + 9.4, .3, [0, 1]);
    for (let q = 0; q < 3; q++) put(tusk([[sd * 5.6 + (q - 1) * .8, b + .2, .6], [sd * 5.6 + (q - 1) * 1.2, b + .7, 2], [sd * 5.6 + (q - 1) * 1.3, b, 3]], .5, .12, 5, 5), m.bone);   // clawed feet
    for (let q = 0; q < 5; q++) { const h = b + 10.4 + q * 2.1, r = 1 - q * .11; put(tusk([[sd * 4.9, h, -10.4], [sd * (5.2 + 4 * r), h + 1.5, -8.6], [sd * (5 + 3.6 * r), h + .7, -4.6], [sd * (4 + 1.8 * r), h - .2, -2.6]], .6, .12, 10, 5), m.bone); } }
  for (let q = 0; q < 11; q++) { const a = Math.PI * (.08 + .84 * q / 10), l = q % 2 ? 10 : 15.5; put(tusk([[Math.cos(a) * 3, b + 16.5 + Math.sin(a) * 4, -11.6], [Math.cos(a) * l * .62, b + 16.5 + Math.sin(a) * l * .7, -12.6], [Math.cos(a) * l * .92, b + 16.5 + Math.sin(a) * l, -11.4]], .75, .08, 8, 5), m.bone); }
  skull(3.1, m.bone, 0, b + 21.4, -9.6, [0, 1]);
  // the four ribs that lean over it, and the caged fire hung where they meet
  for (const sd of [-1, 1]) { put(tusk([[sd * 12.4, y, -11.5], [sd * 17, y + 14, -12], [sd * 13, y + 31, -8], [sd * 1.2, y + 41, 0]], 1.7, .5, 16, 7), m.bone); put(tusk([[sd * 12.4, y, 11.5], [sd * 17, y + 14, 11], [sd * 13, y + 30, 7], [sd * 1.2, y + 41, 1]], 1.6, .5, 16, 7), m.bone);
    for (const z of [-11.5, 11.5]) put(new T.CylinderGeometry(2.4, 3, 2.2, 8).translate(sd * 12.4, y + 1.1, z), m.stoneD); }
  put(new T.CylinderGeometry(.12, .12, 9, 4).translate(0, y + 36.5, .5), m.iron); for (let q = 0; q < 6; q++) { const a = q / 6 * Math.PI * 2; put(new T.CylinderGeometry(.12, .12, 4.4, 3).translate(Math.cos(a) * 1.5, y + 30, .5 + Math.sin(a) * 1.5), m.iron); }
  for (const h of [27.8, 32.2]) put(new T.CylinderGeometry(1.8, 1.8, .4, 8).translate(0, y + h, .5), m.iron); put(new T.SphereGeometry(1.05, 10, 8).scale(1, 1.4, 1).translate(0, y + 30, .5), m.fire);
  light(0, y + 27, 4, 0x60ff90, 2.2, 190); light(0, b + 12, 6, 0xff7a58, .7, 60);
  // braziers of green fire at the corners of the lowest tier
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { put(new T.CylinderGeometry(3.6, 1.7, 3.4, 10).translate(sx * 41, 10.4, sz * 41), m.iron); put(new T.CylinderGeometry(1, 2, 2, 8).translate(sx * 41, 8, sz * 41), m.iron); put(new T.SphereGeometry(2.9, 10, 5).scale(1, .5, 1).translate(sx * 41, 12.1, sz * 41), m.fire); flame(sx * 41, 12.6, sz * 41, 2.5); light(sx * 41, 18, sz * 41, 0x40ff80, 2, 150); }
}

// ---- the arena: an oval of sand between four rising tiers of stone, a wall with a broken arcade round the back, a barred gate at either end. It gives back where the crowd sits: [x, y, z, facing]
export function arena({ put, skull, light, flame, seed, m, ex, ez }) {
  const TAU = Math.PI * 2, seats = [], inner = .6, wide = .1;
  put(new T.CylinderGeometry(1, 1, .5, 44).scale(ex * .62, 1, ez * .62).translate(0, .5, 0), m.sand);
  for (let q = 0; q < 6; q++) { const a = seed() * TAU, r = seed() * .42, s = 1.4 + seed() * 2.6; put(new T.CircleGeometry(s, 12).rotateX(-Math.PI / 2).scale(1, 1, .7).translate(Math.cos(a) * r * ex, .78 + q * .004, Math.sin(a) * r * ez), m.stain); }
  for (let t = 0; t < 4; t++) { const a = inner + t * wide, b = a + wide + .006, h = 4.4 + t * 2.3; put(tier(ex * a, ez * a, ex * b, ez * b, h - .5), t % 2 ? m.stone : m.stoneD); put(tier(ex * a - .35, ez * a - .35, ex * b, ez * b, .5).translate(0, h - .5, 0), m.marble);
    const n = Math.round(TAU * (ex + ez) / 2 * (a + .05) / 3.1); for (let q = 0; q < n; q++) { const u = (q + seed() * .5) / n * TAU; if (Math.abs(Math.sin(u)) < .3 || seed() < .34) continue; const x = Math.cos(u) * ex * (a + .055), z = Math.sin(u) * ez * (a + .055); seats.push([x, h, z, Math.atan2(-x, -z)]); } }
  const out = inner + 4 * wide, top = 4.4 + 3 * 2.3; put(tier(ex * out, ez * out, ex * (out + .035), ez * (out + .035), top + 1.6), m.stone);
  const n = 30; for (let q = 0; q < n; q++) { const u = q / n * TAU, x = Math.cos(u) * ex * (out + .02), z = Math.sin(u) * ez * (out + .02), turn = Math.atan2(x / ex, z / ez), tall = seed() < .22 ? 2 + seed() * 2.5 : 6.4; put(new T.CylinderGeometry(.75, .95, tall, 6).translate(x, top + 1.6 + tall / 2, z), m.marble);
    if (tall > 6) { const v = (q + .5) / n * TAU, w = TAU / n * (ex + ez) / 2 * (out + .02); if (seed() < .72) put(new T.BoxGeometry(w + .6, 1.4, 1.9).rotateY(Math.atan2(Math.cos(v), Math.sin(v))).translate(Math.cos(v) * ex * (out + .02), top + 8.6, Math.sin(v) * ez * (out + .02)), m.stoneD); } }
  for (const sd of [-1, 1]) { const x = sd * ex * (inner + .02); put(box(2.6, 8.6, 9.4, x, 4.8, 0), m.stoneD); put(box(3.2, 1.2, 10.6, x, 9.4, 0), m.marble); put(lancet(7.8, 9.2, .5).rotateY(-sd * Math.PI / 2).translate(x - sd * 1.2, .8, 0), m.marble); put(lancet(5.8, 7.4, .5).rotateY(-sd * Math.PI / 2).translate(x - sd * 1.5, .8, 0), m.dark); for (let q = -2; q <= 2; q++) put(new T.CylinderGeometry(.16, .16, 6.4, 4).translate(x - sd * 1.9, 4, q * 1.1), m.iron); for (const h of [2.6, 5.2]) put(box(.3, .3, 5.6, x - sd * 1.9, h, 0), m.iron); skull(1.3, m.bone, x - sd * 1.7, 9.6, 0, [-sd, 0]);
    for (const z of [-1, 1]) { put(new T.CylinderGeometry(1.5, .8, 1.4, 8).translate(x - sd * 1.6, 10.8, z * 5.2), m.iron); put(new T.SphereGeometry(1.25, 8, 4).scale(1, .5, 1).translate(x - sd * 1.6, 11.5, z * 5.2), m.fire); flame(x - sd * 1.6, 11.8, z * 5.2, 1.3); } }
  // on the sand: a post with chains, a ribcage left where it fell, bones, skulls and dropped spears
  put(new T.CylinderGeometry(.7, .95, 6.4, 8).translate(0, 3.8, 0), m.stoneD); put(new T.TorusGeometry(1.1, .16, 5, 14).rotateX(Math.PI / 2).translate(0, 6, 0), m.iron); for (const [dx, dz] of [[3.6, 1.2], [-2.8, 2.6]]) put(tusk([[dx * .25, 5.9, dz * .25], [dx * .6, 2, dz * .6], [dx, .9, dz], [dx * 1.6, .85, dz * 1.3]], .13, .13, 9, 4), m.iron);
  { const cx = ex * .27, cz = -ez * .2; for (let q = 0; q < 6; q++) for (const sd of [-1, 1]) put(tusk([[cx + q * 1.05, .8, cz], [cx + q * 1.05, 2.6 - q * .16, cz + sd * 1.9], [cx + q * 1.05 + .2, 3.7 - q * .24, cz + sd * .5]], .2, .08, 6, 4), m.bone); put(tusk([[cx - 1.6, .95, cz], [cx + 6.4, .95, cz]], .3, .16, 5, 5), m.bone); skull(1.2, m.bone, cx - 2.6, 1.5, cz, [-1, .3]); }
  for (let q = 0; q < 26; q++) { const a = seed() * TAU, r = .1 + seed() * .44, x = Math.cos(a) * r * ex, z = Math.sin(a) * r * ez; if (q % 5 === 0) skull(.62, m.boneD, x, 1.15, z, [Math.cos(a * 3), Math.sin(a * 3)]); else put(new T.CylinderGeometry(.13, .17, 1.4 + seed() * 1.5, 4).rotateZ(Math.PI / 2).rotateY(seed() * 3).translate(x, .92, z), m.bone); }
  for (let q = 0; q < 4; q++) { const a = seed() * TAU, r = .2 + seed() * .3; put(new T.CylinderGeometry(.1, .1, 6, 4).rotateZ(.3 + seed() * 1.1).rotateY(seed() * 6).translate(Math.cos(a) * r * ex, 2.2, Math.sin(a) * r * ez), m.iron); }
  light(0, 17, 0, 0x7dffa8, 1.5, 120);
  return seats;
}

// ---- the people of the city, standing about: six kinds of them, in several dyes, each breathing, looking round, talking or cheering in its own time. All of that is worked out beforehand (city-folk.js) and played
// on the graphics card, so they cost the page nothing but a look at who is near. places: [x, y, z, facing, height, where]; lamps: [x, y, z, colour, power, reach]; o: clock, animate, running
const WHO = { gallows: ['townsman', 'worker', 'skeleton', 'mummy', 'worker', 'townsman', 'lord', 'skeleton'], arena: ['worker', 'skeleton', 'townsman', 'mummy', 'skeleton', 'lord', 'worker', 'townsman', 'mummy'], market: ['townsman', 'worker', 'waiter', 'mummy', 'skeleton', 'lord', 'townsman'] };
const DOING = { gallows: ['stand', 'talk', 'cheer', 'stand', 'talk', 'stand', 'cheer'], arena: ['cheer', 'stand', 'cheer', 'talk', 'stand', 'cheer', 'talk'], market: ['talk', 'stand', 'talk', 'stand', 'talk'] };
export function* crowd(root, places, lamps, { clock, animate, running }) {
  const book = yield* openFigures(CITY_FOLK); if (!book || !places.length) return null; const kinds = new Map(), chance = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  places.forEach((p, i) => { const list = WHO[p[5]] || WHO.market, do2 = DOING[p[5]] || DOING.market, who = list[i % list.length]; let mv = do2[Math.floor(chance(i, 1) * do2.length)]; if (who === 'waiter') mv = mv === 'talk' ? 'bow' : 'stand'; if (!kinds.has(who)) kinds.set(who, []); kinds.get(who).push({ i, p, mv: mv + ((who === 'worker' || who === 'townsman') && chance(i, 2) < .4 ? '|bare' : '') }); });
  const casts = [], at = new T.Matrix4(), size = new T.Vector3(), light = new Float32Array(12);
  for (const [who, list] of kinds) { const f = book.list.figs.find(q => q.name === who); if (!f) continue; const actor = KINDS[who](f), need = [...new Set(list.map(q => q.mv))], hide = {}, box = new T.Box3(); for (const n of need) hide[n] = (n.endsWith('|bare') ? 'hat ' : '') + (who === 'worker' || who === 'skeleton' ? 'tool' : ''); for (const { p } of list) box.expandByPoint(size.set(p[0], p[1] + 2, p[2])); const ball = box.getBoundingSphere(new T.Sphere());
    const cast = new Cast(book, who, { many: list.length, rows: linesOf(actor, need.map(n => n.split('|')[0])), clock, glow: .9, far: 24, layer: 3, sphere: [ball.center.x, ball.center.y, ball.center.z, ball.radius + 5], label: 'City dead, ' + who }); yield* cast.make(root); for (const m of cast.meshes) m.visible = false; const moves = yield* learn(cast, actor, need, hide);
    list.forEach(({ i, p: [x, y, z, face, h], mv }, n) => { const s = h / 1.76, m = moves[mv]; cast.at(n, at.makeRotationY(face).scale(size.setScalar(s)).setPosition(x, y, z)); cast.play(n, m, chance(i, 3), 1 / ((mv.startsWith('cheer') ? 4 : 9) + 4 * chance(i, 4))); cast.tint(n, DYES[Math.floor(chance(i, 5) * DYES.length)]);
      roundLight((a, b, c) => { let R = .13, G = .165, B = .14; const k = b * .04; for (const [lx, ly, lz, col, power, reach] of lamps) { const dx = lx - x, dy = ly - y - h * .6, dz = lz - z, d = Math.hypot(dx, dy, dz); if (d > reach) continue; const turn = (a * dx + b * dy + c * dz) / (d || 1), g = power * (1 - d / reach) ** 2 * (.35 + .65 * Math.max(0, turn)) * .3 / (1 + d * .02); R += col.r * g; G += col.g * g; B += col.b * g; } return [R + k, G + k, B + k]; }, 1, light); cast.lit(n, light); });
    casts.push(cast); yield; }
  for (const c of casts) c.split(); animate.push(() => { if (running()) for (const c of casts) c.split(); }); return casts;
}

// ---- ghost-lights: a small bright heart with a soft glow, drawing a tail of paler lights behind it as it wanders. All of the wandering is worked out on the graphics card
export function wisps(spots, time, scale) {
  const TAIL = 7, at = [], own = []; spots.forEach(([x, y, z, seed, size]) => { for (let k = 0; k < TAIL; k++) { at.push(x, y, z); own.push(seed, k / (TAIL - 1), size); } });
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(at, 3)); geo.setAttribute('aOwn', new T.Float32BufferAttribute(own, 3)); geo.computeBoundingSphere(); geo.boundingSphere.radius += 30;
  const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending, uniforms: { uTime: time, uScale: scale },
    vertexShader: `attribute vec3 aOwn; uniform float uTime, uScale; varying float vK, vNear, vBeat;
      void main(){ float t = uTime - aOwn.y * 1.5, s = aOwn.x; vec3 p = position + vec3(sin(t * .31 + s) * 9. + sin(t * .83 + s * 3.) * 2.4, sin(t * .7 + s * 2.) * 3., cos(t * .24 + s) * 9. + cos(t * .71 + s * 5.) * 2.4);
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; vK = aOwn.y; vBeat = .78 + .22 * sin(uTime * 2.3 + s * 7.); vNear = smoothstep(6., 22., -mv.z);
        gl_PointSize = clamp(aOwn.z * mix(1., .34, aOwn.y) * uScale / max(1., -mv.z), 1., 220.); }`,
    fragmentShader: `varying float vK, vNear, vBeat;
      void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; float glow = pow(1. - d, 2.6), heart = smoothstep(.26, .04, d) * (1. - vK);
        gl_FragColor = vec4((vec3(.22, .95, .58) * glow * .62 + vec3(.9, 1., .93) * heart * 1.5) * vBeat * vNear * mix(1., .26, vK), 1.); }` });
  const pts = new T.Points(geo, mat); pts.name = 'City wisps'; pts.raycast = () => {}; pts.layers.set(3); return pts;
}
