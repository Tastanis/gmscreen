// The dead who work and rest here. On the page each is a light model cut from a sculpt (models/figures-city-1.bin), so what is carved here is only a stand-in: it keeps the ground free, casts the soft dark, and is left out of the file.
// Each stands in a frame with its feet at y = 0 and looks along z; all measures are shares of its height.
import { T, tube, sheet, turned, seed, lerp, clamp, once, shade, blend, mix3, add3, sin, cos, pi, TAU, two, MATTE, METAL, LAMP, WET, FIRE, EYE } from './kit.mjs';
export const SKIN = [0x93a57c, 0x7f9488, 0xaaa38a, 0x71866c, 0x9a8f9c, 0x84a08f], RAG = [0x5a3b2c, 0x3f4a4c, 0x4c4a2e, 0x5b3340, 0x39404e, 0x6b5a3c], STEEL = 0x7e868f, IRON = 0x3f444b, GOLD = 0xe2b04a;
const limb = (f, c, a, k, b, r0, r1, n = 5) => f.tube(c, [a, k, b], t => lerp(r0, r1, t), 4, n);
const bend = (a, b, out) => add3(mix3(a, b, .5), out);
// who: which figure stands here on the page ('worker' unless told); do: { k: what it is about, ... } (city-crew.js); by, turn: moved and turned a little from its frame. Gives back its number, for what it carries
// arms, tool, hat: the stand-in's own
const ABOUT = /^(scatter|way|push|tread)$/;
export function ghoul(b, at, rnd, o = {}) {
  const h = o.h || 4.5 + rnd() * .5, f = at.in(0, 0, 0, 0, 0, 0, h), skin = o.skin ?? SKIN[rnd() * SKIN.length | 0], rag = o.rag ?? RAG[rnd() * RAG.length | 0], dark = shade(skin, .62), lean = o.lean ?? .06, step = o.step || 0, crouch = o.crouch || 0, y = -crouch;
  b.stand(ABOUT.test(o.do?.k) || b.now ? 3 : 2, () => {
  for (const s of two) { const hip = [s * .085, .42 + y, 0], ank = [s * .11, .05, s * step * .5], knee = [s * .14, .24 + y * .6, .07 + s * step * .28 + crouch * .5]; limb(f, skin, hip, knee, ank, .062, .042); f.ball(dark, s * .115, .032, s * step * .5 + .05, .05, .034, .095, 6); }
  f.geo(once('kilt', () => { const g = turned([[.0, 0], [.2, .0], [.185, .1], [.15, .2], [0, .21]], 8), a = g.attributes.position; for (let i = 0; i < a.count; i++) if (a.getY(i) < .01) a.setY(i, -.05 * (i % 3)); g.computeVertexNormals(); return g; }), rag, 0, .3 + y, 0, 1, 1, .86, 0, rnd() * 6);
  f.tube(o.shirt ?? skin, [[0, .42 + y, -.01], [0, .58 + y, .0 + lean * .3], [0, .72 + y, .035 + lean], [0, .8 + y, .06 + lean]], t => lerp(.135, .172, sin(clamp(t * 1.25) * pi / 2)) * (t > .8 ? 1 - (t - .8) * 1.9 : 1), 6, 7, { flat: .8, up: [0, 0, 1] });
  if (o.apron !== undefined) { f.box(o.apron, 0, .5 + y, .15 + lean * .4, .24, .34, .03, 0, .12); f.box(shade(o.apron, .6), 0, .56 + y, .172 + lean * .4, .14, .1, .02, 0, .12); } else for (let i = 0; i < 2; i++) f.ring(shade(rag, 1.3), 0, .5 + y + i * .03, .01, .152, .016, 10, pi / 2 + .1, 0, TAU, 4);
  const H = f.in(0, .885 + y, .13 + lean * 1.5, o.look || 0, o.nod || 0, o.tilt || 0); H.ball(skin, 0, .01, 0, .098, .1, .108, 8); H.ball(skin, 0, -.05, .05, .07, .045, .075, 7); H.box(0x1c1512, 0, -.038, .112, .085, .016, .03); for (const s of two) { H.ball(0x1c1512, s * .038, .018, .083, .028, .026, .026, 6); b.as(LAMP, () => H.ball(o.eyes ?? 0xffe08a, s * .038, .018, .1, .0135, .0135, .012, 5)); H.geo(once('ear', () => new T.ConeGeometry(1, 1, 5).scale(1, 1, .4)), skin, s * .145, .045, -.02, .042, .17, .042, -.25, 0, -s * 1.1); H.box(0xeee3c4, s * .024, -.028, .128, .013, .024, .01); }
  if (o.hat === 'pot') b.as(METAL, () => { H.geo(once('halfpot', () => new T.SphereGeometry(1, 10, 4, 0, TAU, 0, pi / 2)), STEEL, 0, .03, -.005, .114, .115, .118); H.drum(IRON, 0, .034, -.005, .135, .016, 12); }); else if (o.hat === 'cap') { H.ball(o.hatC ?? 0x6b3a2a, 0, .055, -.02, .108, .07, .112, 8); H.box(o.hatC ?? 0x6b3a2a, 0, .045, .11, .13, .014, .08); } else if (o.hat === 'rag') { H.ball(o.hatC ?? 0x8a2f2c, 0, .045, -.015, .106, .075, .115, 8); H.ball(o.hatC ?? 0x8a2f2c, 0, .02, -.13, .03, .025, .06, 5); } else if (o.hat === 'tall') { H.drum(0x231d22, 0, .09, 0, .15, .015, 12); H.drum(0x231d22, 0, .19, 0, .09, .2, 12, .105); H.drum(0x7a2430, 0, .12, 0, .096, .035, 12); } else if (o.hat === 'fez') { H.drum(0x8a2333, 0, .13, -.01, .078, .11, 10, .062); H.rod(GOLD, [0, .185, -.01], [.05, .13, -.09], .008, 4); }
  const sh = s => [s * .165, .755 + y, .045 + lean], arms = () => { const hands = o.arms || [[.2, .4, .12], [-.2, .4, .12]]; hands.forEach((q, i) => { const s = i ? -1 : 1, a = sh(s), e = bend(a, q, [s * .07, -.05, -.05]); limb(f, o.sleeve ?? skin, a, e, q, .052, .036); f.ball(dark, ...q, .042, .042, .05, 6); }); o.tool?.(f); };
  arms(); });
  return b.body(o.who || 'worker', at.in(...(o.by || [0, 0, 0]), o.turn || 0, 0, 0, h / 1.76), { do: o.do || { k: 'loop', mv: 'stand', s: 11 }, c: b.folk.length * 5 % 8 });
}
export const axis = (f, v) => { const a = f.p(0, 0, 0), q = f.p(...v), d = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], l = Math.hypot(...d); return d.map(t => +(t / l).toFixed(4)); };
// a hammer held in both hands before the body
export const sledge = f => { f.rod(0x8a6236, [.0, .5, .2], [.0, .62, .62], .016, 5); f.b.as(METAL, () => f.box(IRON, 0, .635, .66, .2, .085, .085, 0, -.28)); };
