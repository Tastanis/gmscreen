// Lord Droxen, the vampire lord whose city this is, on his throne (December 2026). One light model cut from a full sculpt (tools/figures/droxen.py), made after Brandon's own picture of him: the staff with the
// wheel of a sluice gate, the crimson cloak crusted with salt, the white streak, and a ribbon of blood that hangs from the fingers of his right hand and never falls.
//   yield* droxen(root, { place, light, clock, animate, running })
//   place: a Matrix4 from the seat's own frame (throne() in dead-city.js: x across, y up, front towards +z) to root.   clock: { value: seconds }.   animate: what runs every frame, t => {}.   running(): is anybody looking
//   light: nothing (the green fire over him and the red glow before him); or [[x, y, z, colour, power, reach], ...], lamps in root, as crowd() takes them. To both he adds a pale light and a red one of his own.
//   Or, as it is and nothing added: (nx, ny, nz) => [r, g, b], or twelve numbers for Cast.lit
import * as T from 'three';
import { Body, Cast, openFigures, roundLight } from './figures.js?v=1';

export const DROXEN_FOLK = './models/figures-droxen-1.bin';
export const SEAT = { step: 37.8, scale: 10 };   // he is kept in metres; the step under his boots, and how many of the seat's units go to the metre
export const ROUND = 60;   // seconds until everything he does begins again
const TAU = Math.PI * 2, KNOTS = 12, { sin, cos, min, max, atan2, hypot } = Math, ease = x => { x = min(1, max(0, x)); return x * x * (3 - 2 * x); }, bump = (t, from, to, soft) => ease((t - from) / soft) * ease((to - t) / soft);

// where he looks, second by second: [from, how far to his left, how far down, how much he looks at you instead]. He turns slowly and rests long
const LOOKS = [[0, 0, 0, 1], [9, .30, .05, 0], [19, .12, .10, 0], [25, 0, 0, 1], [35, -.34, .04, 0], [44, 0, 0, 1], [60, 0, 0, 1]], TURN = 3.4;
export function gaze(t) { t = ((t % ROUND) + ROUND) % ROUND; let i = LOOKS.length - 1; while (LOOKS[i][0] > t) i--; const b = LOOKS[i], a = LOOKS[max(0, i - 1)], k = i ? ease((t - b[0]) / TURN) : 1; return [1, 2, 3].map(j => a[j] + (b[j] - a[j]) * k); }
export const flare = t => { t = ((t % ROUND) + ROUND) % ROUND; return bump(t, 48.5, 53.5, 1.1); };   // once in a round he lifts his chin, and his eyes burn up

const V = new T.Vector3(), W = new T.Vector3(), Q = new T.Quaternion();
// his bones, and what he does with them. you: [turn, nod] towards whoever is looking, worked out by the page
export class Lord {
  constructor(f) {
    this.f = f; this.body = new Body(f); const at = n => this.body.at[this.body.names.get(n)]; this.arms = ['.L', '.R'].map(s => { const a = at('arm' + s), b = at('fore' + s), c = at('hand' + s), d = V.copy(c).sub(a).normalize().clone(), out = b.clone().sub(a); return { s, hand: c.clone(), out: out.addScaledVector(d, -out.dot(d)).normalize() }; });
    this.tips = f.tips.slice(0, 2).map(p => new T.Vector3(...p));
  }
  pose(t, you = [0, 0]) {
    const b = this.body.rest(), u = ((t % ROUND) + ROUND) % ROUND, breath = .5 - .5 * cos(u * TAU / 5), [side, down, on] = gaze(u), up = flare(u), beat = sin(u * TAU / 6), slow = sin(u * TAU / 15);
    b.shift('belly', 0, .001 * breath, .0025 * breath).turn('chest', -.012 * breath, 0, .003 * slow).shift('chest', 0, .0065 * breath, .0035 * breath).turn('neck', .006 * breath - .05 * up + (down + you[1] * on) * .35, (side + you[0] * on) * .35, 0)
      .turn('head', -.10 * up + (down + you[1] * on) * .65, (side + you[0] * on) * .65 + .010 * slow, .012 * slow);
    // the fingers over the ribbon stir one after another; the first finger of the other hand drums on the staff, three times and then not for a while
    for (let i = 0; i < 4; i++) b.turn(`f${i + 1}.R`, .055 * sin(u * TAU / 6 - i * .75) + .09 * bump(u, 14 + i * .35, 17 + i * .35, 1) + .07 * bump(u, 50 + i * .2, 54, 1), 0, 0);
    { let a = 0; for (const s of [21, 41]) for (let k = 0; k < 3; k++) { const v = (u - s - k * .55) / .42; if (v > 0 && v < 1) a = max(a, sin(v * Math.PI) ** 2); } b.turn('f1.L', 0, .30 * a, 0); }
    b.solve(); for (const { s, hand, out } of this.arms) { const free = s === '.R'; b.reach('arm' + s, 'fore' + s, 'hand' + s, free ? V.copy(hand).add(W.set(.004 * slow, .006 * beat + .012 * up, 0)) : hand, out, Q.identity(), out); }
    // the ribbon: its head hangs on two fingertips, and a slow wave runs down it from there and grows on its way
    V.set(0, 0, 0); this.tips.forEach((p, i) => V.addScaledVector(W.copy(p).applyMatrix4(b.m[b.names.get(`f${i + 1}.R`)]).sub(p), .5)); const hx = V.x, hy = V.y, hz = V.z;
    for (let k = 0; k < KNOTS; k++) { const s = min(1, max(0, (k - 1) / (KNOTS - 3))), a = .046 * ease(s * 1.25) * (1 + .5 * up), w = TAU * (1.35 * s - u / 5), h = (1 - s) ** 2; b.shift('r' + k, hx * h + a * .55 * sin(w + .9), hy * h + a * sin(w) + a * .35 * sin(TAU * (.6 * s - u / 7.5)), hz * h + a * .7 * cos(w)); b.one(b.names.get('r' + k)); }
    return b.m;
  }
}

export function* droxen(root, { place, light = null, clock, animate, running }) {
  const book = yield* openFigures(DROXEN_FOLK); if (!book) return null; const f = book.list.figs.find(q => q.name === 'droxen'), stand = new T.Matrix4().copy(place).multiply(new T.Matrix4().makeTranslation(0, SEAT.step, 0)).scale(new T.Vector3(SEAT.scale, SEAT.scale, SEAT.scale)), k = stand.getMaxScaleOnAxis(), size = V.set(f.hi[0] - f.lo[0], f.hi[1] - f.lo[1], f.hi[2] - f.lo[2]).length() / 2, mid = V.set((f.lo[0] + f.hi[0]) / 2, (f.lo[1] + f.hi[1]) / 2, (f.lo[2] + f.hi[2]) / 2).applyMatrix4(stand).clone();
  const cast = new Cast(book, 'droxen', { clock, glow: 1.35, far: 24, layer: 3, sphere: [mid.x, mid.y, mid.z, (size + .15) * k], label: 'Lord Droxen' }), lord = new Lord(f); yield; yield* cast.make(root); cast.at(0, stand); cast.set(0, lord.pose(0)); cast.play(0, { row: 0, steps: 1 }, 0, 0); cast.tint(0, new T.Color(1, 1, 1), 0);
  // the light on him, from every side
  const lamps = Array.isArray(light) && Array.isArray(light[0]) ? light : !light && [[0, 62, 4, new T.Color(0x60ff90), 2.6, 60], [0, 50, 6, new T.Color(0xff4a30), 1.5, 40]].map(([x, y, z, ...q]) => { V.set(x, y, z).applyMatrix4(place); return [V.x, V.y, V.z, ...q]; }), heart = V.set(0, 1.15, -.1).applyMatrix4(stand).clone();
  // and two lights that are his alone, or he would drown in the green: a pale one from in front and above, which keeps his face the colour of bone and the cloak crimson, and a red one from below, off the blood
  const ahead = new T.Vector3(0, .62, 1).transformDirection(place), below = new T.Vector3(0, -1, .5).transformDirection(place), wrap = (n, l, k) => max(0, (n[0] * l.x + n[1] * l.y + n[2] * l.z + k) / (1 + k));
  const fall = lamps && ((a, b, c) => { const p = wrap([a, b, c], ahead, .35), q = wrap([a, b, c], below, .15); let R = .13 + .02 * b + .66 * p + .50 * q, G = .14 + .03 * b + .50 * p + .05 * q, B = .14 + .03 * b + .54 * p + .05 * q; for (const [x, y, z, col, power, reach] of lamps) { const dx = x - heart.x, dy = y - heart.y, dz = z - heart.z, d = hypot(dx, dy, dz); if (d > reach) continue; const g = power * (1 - d / reach) ** 2 * (.3 + .7 * max(0, (a * dx + b * dy + c * dz) / (d || 1))) * .3 / (1 + d * .02); R += col.r * g; G += col.g * g; B += col.b * g; } return [R, G, B]; });
  cast.lit(0, fall || typeof light === 'function' ? roundLight(fall || light) : light); yield;
  // he looks at whoever looks at him, as far as a neck will go; and slowly, however fast they move
  const home = new T.Matrix4(), white = new T.Color(1, 1, 1), eyes = new T.Vector3().fromArray(f.eyes[0]).add(W.fromArray(f.eyes[1])).multiplyScalar(.5), you = [0, 0]; let was = null;
  const step = t => { const wait = was === null ? 1 : 1 - Math.exp(-min(.2, max(0, t - was)) * 1.6); was = t; home.copy(cast.meshes[0].matrixWorld).multiply(stand).invert(); V.copy(cast.eye).applyMatrix4(home).sub(eyes); const flat = hypot(V.x, V.z), behind = V.z < 0 || flat > 1e4, turn = behind ? 0 : max(-.46, min(.40, atan2(V.x, V.z) - .10)), nod = behind ? 0 : max(-.30, min(.16, -atan2(V.y, flat) - .02)); you[0] += (turn - you[0]) * wait; you[1] += (nod - you[1]) * wait;
    cast.set(0, lord.pose(t, you)); cast.tint(0, white, .10 * sin(t * TAU / 5) + 1.9 * flare(t)); };
  step(clock?.value ?? 0); cast.split(); animate.push(t => { if (!running()) return; step(t); cast.split(); }); return cast;
}
