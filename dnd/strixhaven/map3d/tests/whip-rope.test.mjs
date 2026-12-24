// The whip has weight: it lags behind her turns, never folds into a corner, lies on the grass, and pulls straight when it has caught somebody.
import test from 'node:test'; import assert from 'node:assert/strict';
import { Rope, NODES, HELD, COIL, STEP, IDLE, FAT } from '../whip-rope.js';
const FLOOR = 0, at = (r, i) => [r.x[i * 3], r.x[i * 3 + 1], r.x[i * 3 + 2]], sub = (a, b) => a.map((v, k) => v - b[k]), len = a => Math.hypot(...a), dot = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0);
const fist = yaw => ({ hand: [Math.sin(yaw) * .9 - Math.cos(yaw) * .5, 2.4, Math.cos(yaw) * .9 + Math.sin(yaw) * .5], dir: (d => d.map(v => v / len(d)))([Math.sin(yaw) * .7, -.6, Math.cos(yaw) * .7]) });
const start = () => { const r = new Rope(), f = fist(0); r.reset(f.hand, f.dir, [0, -1], FLOOR); return r; };
const run = (r, secs, make) => { for (let i = 0, n = Math.round(secs / STEP); i < n; i++) r.step({ floor: FLOOR, body: [0, 0, .62, 3.3], ...make(i * STEP) }); return r; };
const length = r => { let s = 0; for (let i = 1; i < NODES; i++) s += len(sub(at(r, i), at(r, i - 1))); return s; };
const sharpest = r => { let worst = 0; for (let i = HELD; i < NODES - 1; i++) { const a = sub(at(r, i), at(r, i - 1)), b = sub(at(r, i + 1), at(r, i)); worst = Math.max(worst, Math.acos(Math.min(1, dot(a, b) / len(a) / len(b))) * 180 / Math.PI); } return worst; };
const whole = r => assert.ok(r.x.every(Number.isFinite), 'every point is a number');

test('at rest it curves down to the grass and lies there, with no corner in it', () => {
  const r = run(start(), 3, () => fist(0)); whole(r); assert.ok(sharpest(r) < 35, 'sharpest bend ' + sharpest(r).toFixed(0)); assert.ok(Math.abs(length(r) - IDLE) < IDLE * .03, 'length ' + length(r));
  let lying = 0; for (let i = 0; i < NODES; i++) { assert.ok(r.x[i * 3 + 1] > FLOOR + FAT - .01); if (r.x[i * 3 + 1] < FLOOR + FAT + .05) lying++; } assert.ok(lying > NODES / 4, lying + ' points lie on the grass'); assert.ok(Math.max(...r.v.map(Math.abs)) < .6, 'and it has come to rest');
});
test('when she turns about, the far end does not turn with her', () => {
  const r = run(start(), 2, () => fist(0)), tip = at(r, NODES - 1), near = at(r, HELD + 2), turn = t => fist(Math.PI * Math.min(1, t / .3)); run(r, .15, turn); const moved = len(sub(at(r, NODES - 1), tip)), hand = len(sub(at(r, HELD + 2), near));
  assert.ok(hand > 4 * moved, `near the hand ${hand.toFixed(2)}, at the tip ${moved.toFixed(2)}`); run(r, 2.5, () => turn(9)); whole(r); assert.ok(len(sub(at(r, NODES - 1), tip)) > .05, 'the pull reaches it in the end'); assert.ok(sharpest(r) < 45, 'sharpest bend ' + sharpest(r).toFixed(0));
});
test('when she runs it is drawn out behind her', () => {
  const r = start(), f = fist(0), go = t => ({ ...f, hand: [f.hand[0], f.hand[1], f.hand[2] + 9 * t], body: [0, 9 * t, .62, 3.3] }); run(r, 2, go); whole(r); const h = at(r, 0), e = at(r, NODES - 1); assert.ok(h[2] - e[2] > IDLE * .7, 'trails ' + (h[2] - e[2]).toFixed(1)); assert.ok(sharpest(r) < 35);
});
test('a blow catches on time, pulls straight and is let go again', () => {
  const r = run(start(), 1, () => fist(0)), f = fist(0), who = s => [1, 2.2, 10 - 5 * Math.min(1, Math.max(0, s - .3))], blow = s => ({ since: s, back: -.64, off: 1.1, target: who(s), catches: true }), T = -.64; f.hand[1] = 3; f.dir = [0, 0, 1];
  run(r, .64 + .2, t => ({ ...f, blow: blow(T + t) })); const last = who(.2); for (let i = NODES - COIL + 1; i < NODES; i++) { const p = at(r, i), d = Math.hypot(p[0] - last[0], p[2] - last[2]); assert.ok(d < 1.05, `point ${i} is ${d.toFixed(2)} from the one it caught`); }
  run(r, .4, t => ({ ...f, blow: blow(.2 + t) })); const a = at(r, 0), b = at(r, NODES - COIL), d = sub(b, a), L = len(d); for (let i = 1; i < NODES - COIL; i++) { const p = sub(at(r, i), a), q = dot(p, d) / L, off = Math.sqrt(Math.max(0, dot(p, p) - q * q)); assert.ok(off < .22, `the line is straight: ${off.toFixed(2)} at ${i}`); }
  run(r, 2, t => ({ ...fist(0), blow: t < .1 ? { ...blow(1.1 + t) } : null })); whole(r); assert.ok(Math.abs(length(r) - IDLE) < IDLE * .04, 'gathered in again: ' + length(r).toFixed(2)); assert.ok(sharpest(r) < 45);
});
test('the same movements always give the same whip, however long it goes on', () => {
  const wild = t => ({ ...fist(Math.sin(t * 2.3) * 3 + Math.sin(t * 7) * .6) }), a = run(start(), 12, wild), b = run(start(), 12, wild); whole(a); assert.deepEqual(a.x, b.x); assert.ok(Math.abs(length(a) - IDLE) < IDLE * .05);
});
test('no corner is ever drawn, not even in the backswing or the throw', () => {
  const point = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }), P = Array.from({ length: 110 }, point), r = run(start(), 1, () => fist(0)), target = [1, 2.2, 10]; let worst = 0, when = 0;
  for (let s = -.64; s < 1.8; s += 1 / 60) { run(r, 1 / 60, t => { const u = s + t, up = Math.min(1, Math.max(0, (u + .64) / .3)) * (u < -.18 ? 1 : Math.max(0, 1 - (u + .18) / .16)); return { hand: [-.5, 2.4 + 2 * up, .9 - 1.2 * up], dir: fist(0).dir, blow: { since: u, back: -.64, off: 1.1, target, catches: true } }; }); r.trace(P);
    for (let i = 4; i < 106; i++) { const a = [P[i].x - P[i - 2].x, P[i].y - P[i - 2].y, P[i].z - P[i - 2].z], b = [P[i + 2].x - P[i].x, P[i + 2].y - P[i].y, P[i + 2].z - P[i].z], w = Math.acos(Math.min(1, dot(a, b) / len(a) / len(b))) * 180 / Math.PI; if (w > worst) { worst = w; when = s; } } }
  assert.ok(worst < 60, `sharpest drawn bend ${worst.toFixed(0)} degrees at ${when.toFixed(2)}`);
});
