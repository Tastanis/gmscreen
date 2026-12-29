import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tokenBehindCover,tokenCameraOrder,createTokenCoverTest} from '../../../../board3d/token-camera.mjs';

const actor = {x: 4.5, y: 6.5, z: 0, width: 1, height: 1};
const upper = {...actor, z: 6};

test('a solid deck blocks only the lower actor, a cutaway exposes the same actor', () => {
  const deck = p => p.z >= 6;
  assert.equal(tokenBehindCover(actor, 1, deck), true);
  assert.equal(tokenBehindCover(upper, 7, deck), false);
  assert.equal(tokenBehindCover(actor, 1, () => true), false);
  assert.equal(tokenBehindCover(actor, 1, deck), true);
});

test('a visible lower actor in an opening keeps its hit area even at the same elevation as a covered one', () => {
  const opening = p => p.x < 5;
  assert.equal(tokenBehindCover(actor, 1, opening), false);
  assert.equal(tokenBehindCover({...actor, x: 6.5}, 1, opening), true);
});

test('a railing, bridge edge or partial screen crop leaves an exposed head, base or side usable', () => {
  assert.equal(tokenBehindCover(actor, 2, p => p.z > 1.5), false);
  assert.equal(tokenBehindCover(actor, 1, p => p.z < .25), false);
  const large = {...actor, width: 3, height: 3};
  for (const testPoint of [p => p.x < 4, p => p.x > 5, p => p.y < 6, p => p.y > 7]) {
    assert.equal(tokenBehindCover(large, 2, testPoint), false);
    assert.equal(tokenBehindCover(actor, 2, testPoint), true);
  }
  assert.equal(tokenBehindCover(actor, 1, p => p.x > 4.75 ? true : null), false);
});

test('unknown depth is not proof of solid cover and does not erase a token', () => {
  assert.equal(tokenBehindCover(actor, 1, null), false);
  assert.equal(tokenBehindCover(actor, 1, () => null), false);
  assert.equal(tokenBehindCover(actor, 1, p => p.x > 4 ? false : null), true);
});

test('the current animation position, mini height and squeezed footprint determine the sampled points', () => {
  const body = {...actor, x: 1.5, y: 3, z: 3.5, width: 1, height: 2};
  const samples = [];
  assert.ok(tokenBehindCover(body, 4.5, p => { samples.push(p); return false; }));
  assert.ok(samples.every(p => p.z > 3.5 && p.z < 4.5 && p.x >= 1 && p.x <= 2 && p.y >= 2 && p.y <= 4));
  assert.equal(tokenBehindCover(body, undefined, p => p.z > 5), false);
  let calls = 0;
  assert.equal(tokenBehindCover(body, 4.5, () => { calls++; return true; }), false);
  assert.equal(calls, 1);
});

test('a nearer base wins an overlap from above or from the side, same-square order remains usable', () => {
  const above = {2: 0, 6: 1, 10: 0, 14: -20};
  const side = {2: -1, 6: 0, 10: 0, 14: -10};
  assert.ok(tokenCameraOrder(upper, above) > tokenCameraOrder({...actor, y: 10}, above));
  assert.ok(tokenCameraOrder(actor, side) > tokenCameraOrder({...upper, x: 10}, side));
  assert.ok(tokenCameraOrder(actor, above, 1) > tokenCameraOrder(actor, above, 0));
});

test('only a new pose, a newly loaded mini or a new picture needs fresh probes', () => {
  let calls = 0;
  const check = createTokenCoverTest(p => { calls++; return p.z >= .6; });
  assert.equal(check(actor, 1), false);
  const initial = calls;
  for (let i = 0; i < 100; i++) assert.equal(check(actor, 1), false);
  assert.equal(calls, initial);
  assert.equal(check({...actor, z: -1}, 0), true);
  assert.equal(check({...actor, z: -1}, 1), false, 'a taller actor still has an exposed head');
  assert.equal(check(actor, .4), true);
  assert.equal(createTokenCoverTest(() => true)(actor, .4), false);
});

test('a three-square actor just below the next deck cannot borrow the door-frame allowance', () => {
  const tall = {...actor, width: 3, height: 3};
  const deck = (p, allowance) => p.z + allowance >= 3;
  assert.equal(tokenBehindCover(tall, 3, deck), true);
  assert.equal(tokenBehindCover({...tall, z: 3}, 6, deck), false);
});
