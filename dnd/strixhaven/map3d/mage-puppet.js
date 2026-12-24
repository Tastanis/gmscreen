// The Mage Tower players on foot. Three sculpted mages (models/mage-*.glb, 22 bones each, dressed in either team's cloth) share one set of movements: a pose says which way every
// limb points, never how a bone is turned, so the same run fits all three whatever stance they were sculpted in. Feet are always set on the ground by the solver, and coats and capes trail
// behind the movement. Everything is worked out from the time alone, so the match looks the same however the clock gets there.
import * as T from 'three';

// a pose is 42 numbers: directions of hips, chest, head (3 each), left then right upper arm and forearm, then for each leg thigh, shin and the tip of the foot;
// then the turns of hips, chest and head, how far off the ground, the bend of each hand, and a tumble of the whole body about its middle
const HIPS = 0, CHEST = 3, HEAD = 6, ARM = [9, 15], LEG = [21, 28], YAWH = 35, YAWC = 36, YAWN = 37, LIFT = 38, HAND = 39, TUMBLE = 41, N = 42;
const { sin, cos, abs, min, max, PI } = Math, TAU = PI * 2;
export const ease = x => (x = min(1, max(0, x)), x * x * (3 - 2 * x));
// a natural run and walk, twelve moments of one stride each (stride: ground covered, in leg lengths)
const CLIPS = {
  run: { stride: 4.29, rows: [
    [0,1,0,-0,.96,.26,-.03,1,-.02,.32,.36,-.87,.62,-.71,-.34,-.6,-.77,-.21,-.08,-.16,.98,.11,-.8,.59,-.06,.03,-1,.09,-0,-.99,-.16,.08,-.71,-.7,.37,-.08,.19,0,.01],
    [0,1,0,0,.98,.21,.01,1,0,.19,.47,-.86,.62,-.71,-.35,-.71,-.69,-.17,.23,.15,.96,.08,-.68,.73,-.01,-.76,-.65,.5,.03,-.87,-.5,.02,-.6,-.8,.37,-.07,.27,0,.14],
    [0,1,0,.01,.98,.19,.03,1,-.03,.1,.32,-.94,.59,-.73,-.34,-.7,-.66,-.27,.31,-.02,.95,.07,-.76,.64,-.03,-1,-.07,-.17,.02,-.85,-.52,.02,-.16,-.99,-.12,-.07,.3,0,.11],
    [0,1,0,.02,.98,.2,.05,1,-.05,.16,.02,-.99,.52,-.85,-.02,-.65,-.53,-.54,.14,-.51,.85,.07,-.84,.53,-.11,-.98,.18,-.41,.02,-.93,-.37,.01,.38,-.92,-.62,.01,.22,0,.09],
    [0,1,0,.02,.97,.24,.02,1,-.07,.38,-.36,-.85,.33,-.69,.65,-.54,-.28,-.8,-.28,-.86,.43,.06,-.88,.47,-.18,-.97,-.18,-.09,-.05,-1,-.02,.07,.67,-.74,-.72,.11,.09,0,.01],
    [0,1,0,0,.95,.31,-.01,1,-.03,.54,-.74,-.4,.09,-.14,.99,-.34,.03,-.94,-.54,-.84,.02,.11,-.98,.17,-.24,-.82,-.52,-.09,-.06,-.79,.61,.01,.4,-.92,-.29,.11,-.07,0,0],
    [0,1,0,.01,.96,.27,.01,1,-0,.6,-.8,.06,-.02,.29,.96,-.22,.36,-.9,-.58,-.8,-.15,.1,-.94,-.32,-.24,-.68,-.69,.48,-.02,-.66,.75,-.07,-.18,-.98,.24,.13,-.22,0,.03],
    [0,1,0,0,.98,.21,0,1,.01,.67,-.71,.22,-.25,.52,.82,-.05,.52,-.86,-.58,-.77,-.27,.03,-.78,-.62,-.2,-.49,-.85,.27,-.02,-.62,.78,-.06,-.74,-.67,.37,.15,-.28,0,.21],
    [0,1,0,-.01,.98,.2,-.01,1,-.02,.72,-.69,-.03,-.35,.24,.91,.09,.35,-.93,-.6,-.77,-.23,.03,-.8,-.6,-.16,.03,-.99,-.29,-0,-.75,.66,-.03,-1,-.08,-.09,.16,-.26,0,.1],
    [0,1,0,-.02,.98,.2,-.01,1,-.07,.69,-.54,-.48,-.12,-.41,.9,0,.04,-1,-.59,-.81,0,.03,-.86,-.5,-.14,.52,-.84,-.7,.02,-.85,.53,.02,-.93,.36,-.12,.14,-.19,0,.08],
    [0,1,0,-.04,.96,.27,-.01,1,-.05,.55,-.24,-.8,.32,-.87,.38,-.24,-.32,-.91,-.5,-.8,.32,.09,-.94,-.32,-.16,.81,-.57,-.66,-0,-.87,.49,.07,-1,-.05,-.06,.02,-.07,0,0],
    [0,1,0,-.03,.95,.3,-.02,1,-.04,.42,.06,-.9,.56,-.8,-.18,-.46,-.7,-.55,-.37,-.62,.69,.15,-.98,.14,-.15,.69,-.7,-.42,-.02,-.95,.3,.09,-.85,-.52,.05,-.07,.05,0,0] ] },
  walk: { stride: 2.06, rows: [
    [0,1,0,-.01,.99,.11,-.01,1,.06,.57,-.73,-.37,.67,-.74,.05,-.54,-.79,-.3,-.64,-.74,.22,.13,-.92,.36,-.14,-.82,-.56,.54,-.02,-.99,.16,.01,-.97,-.24,-.02,.04,-.11,0,.01],
    [0,1,0,-0,.99,.11,.03,1,.05,.45,-.64,-.63,.65,-.71,-.25,-.68,-.73,-.11,-.57,-.63,.53,.09,-.9,.43,-.06,-.99,.14,-.14,-.03,-1,-.06,.02,-.95,-.32,-.02,-.01,-.01,0,.01],
    [0,1,0,.01,.99,.1,.05,1,.01,.3,-.57,-.76,.59,-.65,-.49,-.77,-.63,.1,-.52,-.48,.71,.06,-.81,.59,.04,-.89,.45,-.67,-.06,-.98,-.2,.05,-.87,-.5,.03,-.08,.07,0,0],
    [0,1,0,.03,1,.08,.06,1,-.02,.26,-.61,-.75,.57,-.63,-.53,-.78,-.62,.13,-.57,-.46,.68,.04,-.84,.54,-.01,-.93,.36,-.26,-.04,-.92,-.4,0,-.8,-.61,.3,-.08,.13,0,.01],
    [0,1,0,.04,1,.05,.07,1,-.04,.37,-.68,-.64,.64,-.69,-.34,-.73,-.68,-.04,-.66,-.58,.48,.06,-.83,.56,-.08,-1,.01,-0,-.12,-.95,-.28,.04,-.54,-.84,.59,-.05,.11,0,0],
    [0,1,0,.02,1,.05,.07,1,-.03,.47,-.76,-.45,.66,-.75,-.02,-.64,-.74,-.22,-.73,-.65,.2,.05,-.89,.45,-.1,-.97,-.2,-0,-.17,-.98,.11,.1,-.42,-.9,.43,-.01,0,0,.01],
    [0,1,0,0,1,.04,.04,1,.01,.56,-.8,-.22,.55,-.75,.37,-.5,-.74,-.45,-.73,-.67,-.13,.02,-.97,.22,-.06,-.96,-.28,0,-.16,-.89,.43,.1,-.7,-.71,.61,.04,-.13,0,.01],
    [0,1,0,-.01,1,.06,-0,1,.03,.65,-.76,.01,.26,-.63,.73,-.36,-.68,-.64,-.66,-.66,-.36,.01,-1,-.03,-.03,-.94,-.34,0,-.12,-.77,.62,.04,-.97,-.23,-.01,.09,-.24,0,0],
    [0,1,0,-.02,1,.07,-.02,1,.01,.71,-.67,.2,-.01,-.46,.89,-.24,-.61,-.75,-.58,-.64,-.51,.01,-.96,-.28,-.02,-.9,-.43,.05,-.06,-.83,.55,-.05,-.94,.33,-.48,.15,-.31,0,0],
    [0,1,0,-.02,1,.08,-.03,1,-.01,.73,-.64,.24,-.03,-.44,.9,-.22,-.62,-.76,-.56,-.63,-.54,-.01,-.89,-.45,.03,-.83,-.56,.33,-.04,-.83,.56,-.01,-.97,.23,-.26,.14,-.34,0,.01],
    [0,1,0,-.02,1,.07,-.05,1,-.02,.7,-.71,.04,.21,-.61,.76,-.33,-.69,-.64,-.64,-.68,-.36,.11,-.96,-.27,-.08,-.52,-.85,.62,-.06,-.83,.56,.06,-.99,-.08,-.02,.11,-.33,0,0],
    [0,1,0,-.01,1,.09,-.05,1,.02,.64,-.76,-.12,.52,-.74,.43,-.43,-.76,-.48,-.68,-.73,-.1,.15,-.98,.11,-.13,-.47,-.87,.65,-.05,-.91,.42,.07,-.97,-.22,-.02,.08,-.21,0,.01] ] },
};
function make(o, base) { const p = new Float32Array(N); if (base) p.set(base); const put = (i, v) => { for (let k = 0; k < v.length; k++) p[i + k] = v[k]; };
  if (o.hips) put(HIPS, o.hips); if (o.chest) put(CHEST, o.chest); if (o.head) put(HEAD, o.head); if (o.L) { put(ARM[0], o.L[0]); put(ARM[0] + 3, o.L[1]); } if (o.R) { put(ARM[1], o.R[0]); put(ARM[1] + 3, o.R[1]); }
  if (o.lL) { put(LEG[0], o.lL[0]); put(LEG[0] + 3, o.lL[1]); p[LEG[0] + 6] = o.lL[2] || 0; } if (o.lR) { put(LEG[1], o.lR[0]); put(LEG[1] + 3, o.lR[1]); p[LEG[1] + 6] = o.lR[2] || 0; }
  if (o.yaw) put(YAWH, o.yaw); if (o.lift !== undefined) p[LIFT] = o.lift; if (o.hands) put(HAND, o.hands); if (o.tumble !== undefined) p[TUMBLE] = o.tumble; return p; }
const STAND = make({ hips: [0, 1, 0], chest: [0, 1, .04], head: [0, 1, .02], L: [[.28, -1, 0], [.1, -.9, .45]], R: [[-.28, -1, 0], [-.1, -.9, .45]], lL: [[.10, -1, .05], [.04, -1, -.04]], lR: [[-.10, -1, .05], [-.04, -1, -.04]] });
const READY = make({ chest: [.02, .96, .22], head: [0, 1, .02], L: [[.42, -.8, .42], [-.15, .25, 1]], R: [[-.5, -.8, .05], [.18, .2, .95]], lL: [[.24, -.86, .5], [.04, -.92, -.36], .02], lR: [[-.32, -.88, -.08], [-.08, -.84, -.5], .05], yaw: [-.15, .1, .05], hands: [-.3, -.2] }, STAND);
const GATHER = make({ chest: [0, .88, .42], head: [0, .95, .3], L: [[.5, -.8, -.35], [.35, -.75, .5]], R: [[-.5, -.8, -.35], [-.35, -.75, .5]], lL: [[.28, -.7, .68], [.06, -.86, -.5], .03], lR: [[-.28, -.7, .68], [-.06, -.86, -.5], .03], hands: [.3, .3] }, STAND);
const RAISE = make({ chest: [0, 1, -.13], head: [0, .93, -.34], L: [[.62, .72, .28], [.18, .95, .22]], R: [[-.62, .72, .28], [-.18, .95, .22]], lL: [[.24, -.95, .12], [.06, -.98, -.12]], lR: [[-.24, -.95, .12], [-.06, -.98, -.12]], hands: [-.5, -.5] }, STAND);
const WIND = make({ chest: [-.12, .97, -.08], head: [0, 1, .06], L: [[.25, -.1, 1], [-.1, .2, 1]], R: [[-.75, .15, -.62], [-.25, .85, .35]], lL: [[.16, -.86, .5], [.03, -.96, -.18]], lR: [[-.22, -.84, -.2], [-.05, -.78, -.6], .1], yaw: [-.35, -.55, .85], hands: [-.4, -.7] }, STAND);
const CAST = make({ chest: [.05, .9, .42], head: [0, .98, .12], L: [[.6, -.55, -.55], [.55, -.35, -.4]], R: [[-.06, .1, 1], [.02, .12, 1]], lL: [[.14, -.6, .82], [.02, -1, .06]], lR: [[-.12, -.76, -.66], [-.03, -.62, -.78], .55], yaw: [.12, .5, -.55], hands: [0, -.55] }, STAND);
const BEAM = make({ chest: [0, .9, .40], head: [0, .98, .1], L: [[.28, -.12, 1], [-.14, .16, 1]], R: [[-.28, -.12, 1], [.14, .16, 1]], lL: [[.16, -.66, .74], [.03, -.99, -.06]], lR: [[-.18, -.78, -.58], [-.03, -.66, -.74], .45], yaw: [0, 0, 0], hands: [-.7, -.7] }, STAND);
const GUARD = make({ chest: [.05, .88, .36], head: [0, .96, .26], L: [[.22, .2, 1], [-.35, .75, .6]], R: [[-.35, -.3, .85], [.3, .7, .65]], lL: [[.22, -.62, .75], [.05, -.93, -.28]], lR: [[-.26, -.75, .1], [-.05, -.66, -.74], .25], yaw: [-.2, 0, .1], hands: [-.6, -.6] }, STAND);
const FLOAT = make({ chest: [0, 1, .02], head: [0, .97, .24], L: [[.95, .02, .2], [.85, .3, .3]], R: [[-.95, .02, .2], [-.85, .3, .3]], lL: [[.12, -.8, .6], [.02, -.86, -.5], .5], lR: [[-.1, -.98, -.05], [-.02, -.93, -.36], .7], hands: [-.5, -.5] }, STAND);
const LAND = make({ hips: [0, .96, .2], chest: [0, .74, .66], head: [0, .9, .42], L: [[.75, -.4, .1], [.6, -.5, .5]], R: [[-.2, -.75, .65], [.05, -.95, .25]], lL: [[.3, -.32, .9], [.05, -.9, -.42]], lR: [[-.25, -.62, .4], [-.05, -.25, -.96], .75], hands: [0, -.6] }, STAND);
const FLUNG = make({ hips: [0, 1, -.1], chest: [0, .88, .46], head: [0, .85, .5], L: [[.55, .15, .8], [.4, .1, .9]], R: [[-.55, .15, .8], [-.4, .1, .9]], lL: [[.2, -.45, .88], [.05, -.6, .78], .3], lR: [[-.2, -.55, .8], [-.05, -.85, .5], .3], tumble: -.75 }, STAND);
const LYING = make({ chest: [0, 1, .10], head: [0, 1, .22], L: [[.8, -.6, .12], [.6, -.75, .3]], R: [[-.85, -.45, .1], [-.7, .5, .3]], lL: [[.16, -.75, .62], [.02, -.92, -.35], .1], lR: [[-.14, -1, .06], [-.04, -1, 0], .3], tumble: -1.48 }, STAND);
const REACH = make({ chest: [.1, .97, .16], head: [0, .9, -.32], L: [[.6, -.5, -.3], [.6, .1, .4]], R: [[-.12, .95, .35], [0, .96, .25]], lL: [[.1, -.86, .5], [.02, -.85, -.52], .4], lR: [[-.06, -.98, -.2], [-.02, -.93, -.35], .8], yaw: [.1, .35, -.2], hands: [0, -.2] }, STAND);

// Sharon's own: the whip raised behind her, let go, and hauled in; crouched to go under the ground; and what it looks like to be caught by the ankles
const WHIPUP = make({ chest: [-.10, .97, -.16], head: [0, 1, .08], L: [[.45, -.45, .75], [-.1, .15, 1]], R: [[-.45, .85, -.30], [-.05, .62, -.78]], lL: [[.18, -.84, .52], [.03, -.96, -.18]], lR: [[-.24, -.84, -.26], [-.06, -.78, -.6], .1], yaw: [-.3, -.5, .7], hands: [-.3, -.5] }, STAND);
const SNAP = make({ chest: [.06, .88, .46], head: [0, .98, .12], L: [[.6, -.55, -.5], [.5, -.35, -.3]], R: [[-.06, .16, 1], [.03, .05, 1]], lL: [[.16, -.58, .82], [.02, -1, .05]], lR: [[-.14, -.76, -.64], [-.03, -.62, -.78], .5], yaw: [.12, .5, -.5], hands: [0, .1] }, STAND);
const HAUL = make({ hips: [0, .97, -.22], chest: [.05, .90, -.44], head: [0, .98, .2], L: [[.28, -.5, .8], [-.35, .1, .95]], R: [[-.5, -.55, -.62], [.12, .12, 1]], lL: [[.2, -.62, .78], [.05, -.94, .30], -.25], lR: [[-.26, -.60, .30], [-.08, -.86, -.5], .1], yaw: [.1, -.45, .4], hands: [0, 0] }, STAND);
const SUNK = make({ chest: [0, .82, .52], head: [0, .9, .42], L: [[.35, -.6, .7], [-.6, -.1, .7]], R: [[-.35, -.6, .7], [.6, -.1, .7]], lL: [[.26, -.55, .8], [.06, -.78, -.6], .1], lR: [[-.26, -.55, .8], [-.06, -.78, -.6], .1], hands: [.2, .2] }, STAND);
const TRIP = make({ hips: [0, 1, .1], chest: [0, .95, .3], head: [0, .95, -.3], L: [[.5, .35, .8], [.2, .75, .6]], R: [[-.5, .35, .8], [-.2, .75, .6]], lL: [[.12, -.95, -.2], [.03, -.8, -.6], .5], lR: [[-.12, -.95, -.3], [-.03, -.85, -.5], .5], tumble: .8 }, STAND);
const PRONE = make({ hips: [0, 1, .02], chest: [0, 1, -.12], head: [0, .95, -.3], L: [[.75, .55, .25], [.05, .95, .3]], R: [[-.75, .4, .25], [-.2, .95, .3]], lL: [[.16, -1, -.02], [.05, -1, -.06], .9], lR: [[-.16, -1, .0], [-.05, -.96, -.25], .9], tumble: 1.5 }, STAND);
// astride a broom, both hands well down the handle
export const RIDE = make({ hips: [0, .95, .30], chest: [0, .76, .65], head: [0, .97, .22], L: [[.26, -.62, .74], [-.42, -.42, .80]], R: [[-.26, -.70, .66], [.40, -.36, .84]], lL: [[.30, -.40, .86], [-.12, -.62, -.78], .7], lR: [[-.30, -.46, .82], [.12, -.55, -.83], .75], hands: [.3, .3] }, STAND);

const tmp = new Float32Array(N), tmp2 = new Float32Array(N);
function clip(which, phase, out) { const r = CLIPS[which].rows, u = ((phase % 1) + 1) % 1 * 12, i = Math.floor(u) % 12, f = u - Math.floor(u), a = r[i], b = r[(i + 1) % 12]; for (let k = 0; k < 39; k++) out[k] = a[k] + (b[k] - a[k]) * f; out[HAND] = out[HAND + 1] = .25; out[TUMBLE] = 0; return out; }
const mix = (a, b, f, out) => { for (let k = 0; k < N; k++) out[k] = a[k] + (b[k] - a[k]) * f; return out; };
// what a move looks like at a moment: s, seconds since it began; gait, how far along its stride the player is
const breathe = (p, t, out) => { out.set(p); const b = sin(t * 2.1); out[CHEST + 1] += .01 * b; out[ARM[0] + 1] += .035 * b; out[ARM[1] + 1] += .03 * b; out[ARM[0] + 4] += .05 * sin(t * 1.7); out[YAWN] += .22 * sin(t * .8); return out; };
const MOVES = {
  ready: (s, t, m, out) => breathe(READY, t, out),
  stand: (s, t, m, out) => breathe(STAND, t, out),
  run: (s, t, m, out) => clip('run', m.gait, out),
  climb: (s, t, m, out) => { clip('run', m.gait, out); out[CHEST + 2] += .18; out[HEAD + 2] -= .1; return out; },
  dodge: (s, t, m, out) => { clip('run', m.gait, out); out[HIPS] += .3 * sin(m.gait * TAU); out[CHEST + 2] += .16; return out; },
  walk: (s, t, m, out) => clip('walk', m.gait, out),
  raise: (s, t, m, out) => { const u = ease((s - .35) / .55); mix(GATHER, RAISE, u, out); const w = u * .06 * sin(t * 19); out[ARM[0] + 3] += w; out[ARM[1] + 3] -= w; return out; },
  cast: (s, t, m, out) => mix(WIND, CAST, ease((s - .5) / .16), out),
  beam: (s, t, m, out) => { out.set(BEAM); const w = .03 * sin(t * 31) + .02 * sin(t * 47); out[CHEST + 2] += w; out[ARM[0] + 1] += w; out[ARM[1] + 1] -= w; return out; },
  guard: (s, t, m, out) => { out.set(GUARD); out[CHEST + 2] += .02 * sin(t * 23); return out; },
  drop: (s, t, m, out) => { out.set(FLOAT); const a = t * 11; for (const [i, d] of [[0, 1], [1, -1]]) { out[ARM[i] + 1] = .55 + .4 * sin(a + i * 2); out[ARM[i] + 2] = .5 * cos(a + i * 2); out[ARM[i] + 4] = .8; out[LEG[i] + 2] = .55 * sin(a * .8 + i * PI); out[LEG[i] + 5] = -.5; } out[CHEST + 2] = .25; out[TUMBLE] = .25 * sin(t * 2.3); return out; },
  float: (s, t, m, out) => { out.set(FLOAT); out[ARM[0] + 1] += .12 * sin(t * 3.1); out[ARM[1] + 1] += .12 * sin(t * 3.1 + .4); out[HIPS] = .06 * sin(t * 2.2); return out; },
  land: (s, t, m, out) => { mix(LAND, READY, ease((s - .55) / .6), out); return out; },
  flung: (s, t, m, out) => mix(FLUNG, LYING, ease((s - .45) / .3), out),
  lie: (s, t, m, out) => { out.set(LYING); out[CHEST + 2] += .03 * sin(t * 2.5); return out; },
  rise: (s, t, m, out) => { const a = ease(s / .55), b = ease((s - .5) / .6); mix(LYING, LAND, a, out); return mix(out, READY, b, out); },
  whip: (s, t, m, out) => { if (s < .62) return mix(READY, WHIPUP, ease(s / .34), out), s > .46 ? mix(WHIPUP, SNAP, ease((s - .46) / .16), out) : out; mix(SNAP, HAUL, ease((s - .84) / .26), out); const pull = ease((s - .84) / .2) * (1 - ease((s - 1.7) / .3)); out[CHEST + 2] += .05 * pull * sin(t * 21); return out; },
  sink: (s, t, m, out) => mix(READY, SUNK, ease(s / .3), out),
  emerge: (s, t, m, out) => MOVES.whip(max(0, s - .22), t, m, s < .22 ? out : out) && (s < .42 ? mix(SUNK, WHIPUP, ease((s - .05) / .37), out) : out),
  trip: (s, t, m, out) => { mix(TRIP, PRONE, ease((s - .16) / .24), out); const k = 1 - ease((s - .1) / .4); out[ARM[0] + 1] += .5 * k * sin(t * 23); out[ARM[1] + 1] -= .5 * k * sin(t * 23); return out; },
  prone: (s, t, m, out) => { out.set(PRONE); out[HEAD + 2] += .08 * sin(t * 2.7); return out; },
  getup: (s, t, m, out) => { const a = ease(s / .6), b = ease((s - .55) / .6); mix(PRONE, LAND, a, out); return mix(out, READY, b, out); },
  reach: (s, t, m, out) => { out.set(REACH); return out; },
  cheer: (s, t, m, out) => { mix(STAND, RAISE, .85, out); const j = s * 7.2, h = abs(sin(j)); out[LIFT] = .30 * h * h; const k = 1 - h; out[LEG[0] + 2] += .55 * k; out[LEG[0] + 5] -= .5 * k; out[LEG[1] + 2] += .55 * k; out[LEG[1] + 5] -= .5 * k; out[ARM[0] + 4] -= .9 * (1 - h); out[ARM[1] + 3] += .4 * sin(t * 9); out[HEAD + 2] = -.15; return out; },
  point: (s, t, m, out) => { breathe(READY, t, out); out.set([-.25, .2, 1, -.1, .3, 1], ARM[1]); out[YAWC] = .3; return out; } };
export const moves = Object.keys(MOVES);

// ------- the skeleton
const V = () => new T.Vector3(), Q = () => new T.Quaternion(), up = new T.Vector3(0, 1, 0), v1 = V(), v2 = V(), q1 = Q(), q2 = Q(), side = new T.Vector3(1, 0, 0);
const LIMBS = [['upperL', 'chest', ARM[0]], ['foreL', 'upperL', ARM[0] + 3], ['upperR', 'chest', ARM[1]], ['foreR', 'upperR', ARM[1] + 3], ['thighL', 'hips', LEG[0]], ['shinL', 'thighL', LEG[0] + 3], ['thighR', 'hips', LEG[1]], ['shinR', 'thighR', LEG[1] + 3]];
export class Puppet {
  // a private copy of the model's bones; the sculpt itself is shared
  constructor(source, material, height) {
    const root = this.model = source.clone(true); this.bones = {}; let mesh; root.updateMatrixWorld(true); root.traverse(o => { if (o.isSkinnedMesh) mesh = o; else if (o.isBone) this.bones[o.name] = o; });
    mesh.bind(new T.Skeleton(mesh.skeleton.bones.map(b => this.bones[b.name]), mesh.skeleton.boneInverses), mesh.bindMatrix); mesh.material = material; mesh.castShadow = mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.raycast = () => {}; this.mesh = mesh;
    const B = this.B = {}, from = (a, b) => V().subVectors(B[b].at, B[a].at);
    for (const [n, b] of Object.entries(this.bones)) { const at = V(), q = Q(); b.matrixWorld.decompose(at, q, v1); B[n] = { bone: b, at, q, R: Q(), W: Q(), pos: V(), up: B[b.parent?.name] ? b.parent.name : b.parent?.isBone ? b.parent.name : null }; }
    this.order = ['hips', 'spine', 'chest', 'head', 'upperL', 'foreL', 'handL', 'upperR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', ...Object.keys(B).filter(n => n.startsWith('cloth')).sort()];
    const tail = { head: V(), handL: V(), handR: V(), footL: V(), footR: V() };   // where the last bones end, read off the sculpt: a hand along its forearm, a toe on the ground ahead of its heel
    for (const s of ['L', 'R']) { tail['hand' + s].copy(from('fore' + s, 'hand' + s)).setLength(from('fore' + s, 'hand' + s).length() * .75); B['fore' + s].dir = from('fore' + s, 'hand' + s).normalize(); B['upper' + s].dir = from('upper' + s, 'fore' + s).normalize(); B['thigh' + s].dir = from('thigh' + s, 'shin' + s).normalize(); B['shin' + s].dir = from('shin' + s, 'foot' + s).normalize();
      const q = B['foot' + s].q, d = v1.set(0, 1, 0).applyQuaternion(q); tail['foot' + s].copy(d).multiplyScalar(.2); B['foot' + s].yaw = Math.atan2(d.x, d.z) - (s === 'L' ? .14 : -.14); B['hand' + s].dir = v2.set(0, 1, 0).applyQuaternion(B['hand' + s].q).clone(); }
    for (const n of this.order) if (n.startsWith('cloth')) B[n].dir = n.endsWith('a') ? from(n, n.slice(0, -1) + 'b').normalize() : B[n].dir = v2.set(0, 1, 0).applyQuaternion(B[n].q).clone();
    this.tail = tail; const len = (a, b) => from(a, b).length(); this.leg = (len('thighL', 'shinL') + len('shinL', 'footL') + len('thighR', 'shinR') + len('shinR', 'footR')) / 2;
    this.sole = max(.08, tail.footL.length() * .5 + .02); this.k = height / (this.leg + this.sole + len('hips', 'chest') + len('chest', 'head') + .27); this.reach = CLIPS.run.stride * this.leg * this.k; this.pace = CLIPS.walk.stride * this.leg * this.k;
    this.hipsFrame = this.bones.hips.parent.matrixWorld.clone().invert(); this.group = new T.Group(); this.group.add(root); root.scale.multiplyScalar(this.k); root.position.multiplyScalar(this.k); this.hands = [V(), V()];
  }
  // stand the body in a pose. vel: the way it is moving, in its own frame; air: 1 when nothing is underfoot
  pose(p, vel, t, air = 0) {
    const B = this.B, d = v1, at = i => d.set(p[i], p[i + 1], p[i + 2]).normalize(), spin = q2.setFromAxisAngle(side, p[TUMBLE]).clone();
    const lean = (n, i, yaw) => { B[n].R.setFromUnitVectors(up, at(i)).multiply(q1.setFromAxisAngle(up, yaw)); };
    lean('hips', HIPS, p[YAWH]); lean('chest', CHEST, p[YAWC]); B.spine.R.copy(B.hips.R).slerp(B.chest.R, .5); lean('head', HEAD, p[YAWC] * .35 + p[YAWN]);
    for (const [n, parent, i] of LIMBS) { const R = B[n].R, P = B[parent].R; v2.copy(B[n].dir).applyQuaternion(P); R.setFromUnitVectors(v2, at(i)).multiply(P); }
    for (const [k, s] of ['L', 'R'].entries()) { const F = B['fore' + s], H = B['hand' + s]; v2.copy(H.dir).applyQuaternion(F.R); d.copy(F.dir).applyQuaternion(F.R); H.R.setFromUnitVectors(v2, d).multiply(F.R); d.set(1, 0, 0).applyQuaternion(B.chest.R); H.R.premultiply(q1.setFromAxisAngle(d, p[HAND + k])); 
      B['foot' + s].R.setFromAxisAngle(up, p[YAWH] * .5).multiply(q1.setFromAxisAngle(side, p[LEG[k] + 6])).multiply(q1.setFromAxisAngle(up, -B['foot' + s].yaw)); }
    // cloth hangs from the body and is left behind by it
    const go = vel.length(), wag = .05 + min(1, go * .09) * .13;
    for (const n of this.order) if (n.startsWith('cloth')) { const c = B[n], low = n.endsWith('b'), i = +n[5], P = B[low ? n.slice(0, -1) + 'a' : c.up].R, f = low ? .085 : .042;
      v2.copy(c.dir).applyQuaternion(P); d.copy(v2).multiplyScalar(1.2); d.x -= max(-6, min(6, vel.x)) * f; d.y -= max(-9, min(9, vel.y)) * f * 1.3 + .12; d.z -= max(-5, min(12, vel.z)) * f; d.x += wag * sin(t * (5 + go * .5) + i * 2.1 - low * .9); d.z += wag * sin(t * (6.3 + go * .6) + i * 1.3 - low * 1.1) - (low ? .05 : 0); d.normalize(); c.R.setFromUnitVectors(v2, d).multiply(P); }
    // turn the whole body if it tumbles, then find what touches the ground
    let lowest = 1e9; const tip = (n, extra) => { v2.copy(this.tail[n]).applyQuaternion(B[n].R).add(B[n].pos); lowest = min(lowest, v2.y - extra); };
    for (const n of this.order) { const b = B[n]; if (p[TUMBLE]) b.R.premultiply(spin); if (!b.up) b.pos.set(0, 0, 0); else b.pos.copy(b.at).sub(B[b.up].at).applyQuaternion(B[b.up].R).add(B[b.up].pos); if (!n.startsWith('cloth')) lowest = min(lowest, b.pos.y - (n[0] === 'f' && n[1] === 'o' && n[2] === 'o' ? this.sole * .85 : .05)); }
    tip('footL', .025); tip('footR', .025); tip('handL', .0); tip('handR', .0); v2.set(0, .22, 0).applyQuaternion(B.head.R).add(B.head.pos); lowest = min(lowest, v2.y - .08);
    const h = (air ? this.leg * .95 + this.sole : 0) * air - lowest * (1 - air) + p[LIFT] * this.leg;
    for (const n of this.order) { const b = B[n]; b.W.copy(b.R).multiply(b.q); if (b.up) b.bone.quaternion.copy(B[b.up].W).invert().multiply(b.W); else { this.hipsFrame.decompose(v1, q1, v2); b.bone.quaternion.copy(q1).multiply(b.W); b.bone.position.set(0, h, 0).applyMatrix4(this.hipsFrame); } }
    for (const [k, n] of ['handL', 'handR'].entries()) { this.hands[k].copy(this.tail[n]).applyQuaternion(B[n].R).add(B[n].pos); this.hands[k].y += h; this.hands[k].multiplyScalar(this.k); }
    this.middle = h * this.k;
  }
  // play a list of cues ([time, move], sorted) at time t; gait: the run and walk phases
  play(cues, t, clock, m, vel, air) { let i = 0; while (i + 1 < cues.length && cues[i + 1][0] <= t) i++; const c = cues[i], o = cues[i - 1], f = ease((t - c[0]) / (c[2] ?? .28)); const go = (q, s, out) => MOVES[q[1]](s, clock, { gait: q[1] === 'walk' ? m.walk : m.run }, out);
    go(c, t - c[0], tmp); if (o && f < 1) { go(o, t - o[0], tmp2); mix(tmp2, tmp, f, tmp); } this.pose(tmp, vel, clock, air); return c[1]; }
}
