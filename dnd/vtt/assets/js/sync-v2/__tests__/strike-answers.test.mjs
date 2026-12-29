import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerStrike, placementStaminaChange, strikeReceipt } from '../placement-stamina.js';
import { rebasePlacementPatch } from '../placement-rebase.js';

const token = () => ({ id: 'target', hp: { current: '40', max: '40' }, tempStamina: 5, overlays: { hitPoints: { value: {} } } });
const strike = { id: 'strike-1', sourceId: 'attacker' };
const damage = (amount, track = strike) => ({ mode: 'damage', amount, strike: track });
const hit = (target, amount, track) => Object.assign(target, placementStaminaChange(target, damage(amount, track)).patch);
const decide = (target, mode) => {
  const answer = answerStrike(target, { ...strike, mode });
  assert.ok(answer.patch);
  Object.assign(target, answer.patch);
  return answer;
};
const pools = target => [Number(target.hp.current), Number(target.tempStamina) || 0];

for (const [mode, expected] of [['half', [39, 0]], ['redirect', [40, 3]], ['bane', [40, 3]]]) {
  test(mode + ' after a hit preserves subsequent damage and cannot give any of it back twice', () => {
    const target = token();
    hit(target, 9);
    hit(target, 2, { ...strike, id: 'strike-2' });
    assert.deepEqual(pools(target), [34, 0]);
    const answer = decide(target, mode);
    assert.equal(answer.amount, 9);
    assert.equal(answer.refunded, mode === 'half' ? 5 : 9);
    assert.deepEqual(pools(target), expected);
    assert.deepEqual(target.overlays.hitPoints.value, target.hp);
    assert.equal(answerStrike(target, { ...strike, mode }).duplicate, true);
    assert.deepEqual(pools(target), expected);
  });
  test(mode + ' before damage, including a rebase from a competing tab', () => {
    const original = token(), current = token();
    const intent = damage(9);
    const before = placementStaminaChange(original, intent).patch;
    decide(current, mode);
    const rebased = rebasePlacementPatch(original, current, before, intent);
    assert.deepEqual(rebased.patch, placementStaminaChange(current, intent).patch);
    Object.assign(current, rebased.patch);
    assert.deepEqual(pools(current), mode === 'half' ? [40, 1] : [40, 5]);
    assert.equal(strikeReceipt(current, strike).mode, mode);
    hit(current, 2, { ...strike, id: 'strike-2' });
    assert.deepEqual(pools(current), expected);
  });
}

test('an early bane that was seen in the roll window allows the adjusted strike to land', () => {
  const target = token();
  decide(target, 'bane');
  hit(target, 9, { ...strike, baneConsidered: true });
  assert.deepEqual(pools(target), [36, 0]);
});

test('separate types and surges round once, before, between and after damage', () => {
  for (const step of [0, 1, 2]) {
    const target = token();
    if (step === 0) decide(target, 'half');
    hit(target, 7);
    if (step === 1) decide(target, 'half');
    hit(target, 5);
    if (step === 2) decide(target, 'half');
    assert.deepEqual(pools(target), [39, 0]);
  }
});

test('no guessing after a replacement temp grant and no history on unrelated hits', () => {
  const target = token();
  hit(target, 1, null);
  assert.equal(target.recentStrikes, undefined);
  hit(target, 7);
  target.tempStamina = 8;
  assert.equal(answerStrike(target, { ...strike, mode: 'redirect' }).needsReview, true);
  assert.deepEqual(pools(target), [37, 8]);
  for (let index = 0; index < 100; index++) hit(target, 1, { ...strike, id: String(index) });
  assert.equal(target.recentStrikes.length, 12);
});
