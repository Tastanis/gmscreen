import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newForcedMoveRecord, isForcedMoveRecord, forcedMoveRecordFresh, squaresMovedSince, forcedMoveTotal, forcedMoveAllowed,
  amendForcedMoveRecord, describeAmendedForcedMove, unplacedForcedMoveAddition, FORCED_MOVE_RECORD_IDLE_MS,
} from '../forced-move-record.js';

// Brandon, November 25, 2026, of Explosive Assistance: "PC 1 uses a push 3 ... The monster has a stability of 2. so PC 1
// can choose to push them 1 square away ... Now pc 2 gets to push them 6 more ... but it will get blocked by the 2
// stability so only push them 4 even though they should push them the full 6. But if you make it ignore stability, then
// if i push them 1. and they have stability 3. then it ignores the 2 remaining stability it should apply... So there
// needs to be some sort of memory." And: "they all add together (push plus push plus push) - stability".

const push = (extra = {}) => newForcedMoveRecord({ verb: 'push', requested: 3, stability: 2, from: { column: 10, row: 10 }, by: 'frunk', byName: 'Frunk', byUser: 'frunk', ability: 'Brutal Slam', round: 2, turn: 'frunk', ...extra });
const at = (column, row, levelId = 'level-0') => ({ column, row, levelId });

test('the move as it is first made: push 3 against Stability 2 moves 1', () => {
  const record = push();
  assert.equal(isForcedMoveRecord(record), true);
  assert.equal(forcedMoveTotal(record), 3);
  assert.equal(forcedMoveAllowed(record), 1);
});

test('Brandon\'s first case: push 3, Stability 2, 1 moved, then +6: the full 6 more', () => {
  const result = amendForcedMoveRecord(push(), { amount: 6, by: 'zepha', byName: 'Zepha', ability: 'Explosive Assistance' }, at(11, 10));
  assert.equal(result.total, 9);
  assert.equal(result.allowed, 7, 'Stability comes off the whole move once');
  assert.equal(result.moved, 1);
  assert.equal(result.remaining, 6);
  assert.equal(describeAmendedForcedMove(result), 'Push 3 + 6 = 9, Stability 2: moves 7; 1 moved, 6 squares to place.');
  assert.deepEqual(result.record.bonuses, [{ amount: 6, by: 'zepha', byName: 'Zepha', ability: 'Explosive Assistance' }]);
});

test('Brandon\'s second case: push 1, Stability 3, nothing moved, then +6: the 2 points left over still count', () => {
  const record = push({ requested: 1, stability: 3 });
  assert.equal(forcedMoveAllowed(record), 0, 'the first push is all taken by Stability');
  const result = amendForcedMoveRecord(record, { amount: 6 }, at(10, 10));
  assert.equal(result.total, 7);
  assert.equal(result.allowed, 4);
  assert.equal(result.remaining, 4);
});

test('a second bonus adds to the same total; Stability is still taken off once', () => {
  const first = amendForcedMoveRecord(push(), { amount: 3, by: 'zepha' }, at(11, 10));
  const second = amendForcedMoveRecord(first.record, { amount: 2, by: 'cal' }, at(14, 10));
  assert.equal(second.total, 8);
  assert.equal(second.allowed, 6);
  assert.equal(second.moved, 4);
  assert.equal(second.remaining, 2);
});

test('the mover chose to move it less than allowed: what was not used is still there to place', () => {
  const record = push({ stability: 0 });               // push 3, could have moved 3, moved 1
  const result = amendForcedMoveRecord(record, { amount: 2 }, at(11, 10));
  assert.equal(result.allowed, 5);
  assert.equal(result.remaining, 4);
});

test('an ability that left Stability out keeps leaving it out; one that left part out keeps that part', () => {
  const all = amendForcedMoveRecord(push({ ignoreStability: true }), { amount: 2 }, at(13, 10));
  assert.equal(all.allowed, 5);
  assert.equal(all.stabilityUsed, 0);
  const part = amendForcedMoveRecord(push({ stability: 3, ignoreStability: 1 }), { amount: 2 }, at(11, 10));
  assert.equal(part.allowed, 3, '5 squares, 2 of the 3 points of Stability count');
});

test('a larger creature\'s +1 is part of the total', () => {
  const result = amendForcedMoveRecord(push({ sizeBonus: 1 }), { amount: 2 }, at(12, 10));
  assert.equal(result.total, 6);
  assert.equal(result.allowed, 4);
  assert.equal(result.remaining, 2);
});

test('moved diagonally counts one a square; on another floor it cannot be told', () => {
  assert.equal(squaresMovedSince(push(), at(12, 12)), 2);
  assert.equal(squaresMovedSince(push(), at(12, 12, 'level-1')), null);
  const result = amendForcedMoveRecord(push({ stability: 0 }), { amount: 2 }, at(12, 12, 'level-1'));
  assert.equal(result.moved, null);
  assert.equal(result.remaining, 5, 'nothing is taken off when it cannot be told');
});

test('a record is added to only in the turn it was made', () => {
  const record = push();
  assert.equal(forcedMoveRecordFresh(record, { combatActive: true, round: 2, turn: 'frunk' }).fresh, true);
  assert.deepEqual(forcedMoveRecordFresh(record, { combatActive: true, round: 2, turn: 'goblin' }), { fresh: false, reason: 'earlier-turn' });
  assert.deepEqual(forcedMoveRecordFresh(record, { combatActive: true, round: 3, turn: 'frunk' }), { fresh: false, reason: 'earlier-turn' });
  assert.deepEqual(forcedMoveRecordFresh(record, { combatActive: false }), { fresh: false, reason: 'fight-over' });
  assert.deepEqual(forcedMoveRecordFresh(null, {}), { fresh: false, reason: 'none' });
});

test('with no fight running a record lasts two minutes', () => {
  const record = push({ round: 0, turn: '', now: 1000 });
  assert.equal(forcedMoveRecordFresh(record, { combatActive: false, now: 1000 + FORCED_MOVE_RECORD_IDLE_MS }).fresh, true);
  assert.deepEqual(forcedMoveRecordFresh(record, { combatActive: false, now: 1001 + FORCED_MOVE_RECORD_IDLE_MS }), { fresh: false, reason: 'too-long-ago' });
});

test('nothing added, or nothing left: said plainly', () => {
  const none = amendForcedMoveRecord(push(), { amount: 0 }, at(11, 10));
  assert.deepEqual(none.record.bonuses, []);
  assert.equal(none.remaining, 0);
  assert.equal(describeAmendedForcedMove(none), 'Push 3, Stability 2: moves 1; 1 moved, nothing more to place.');
  assert.equal(amendForcedMoveRecord(null, { amount: 3 }, at(1, 1)), null);
});

// Brandon, December 1, 2026: "when zepha tried to use it himself a second time it didnt offer the move". An ability
// clicked again while squares it added are still unplaced is offered those squares again, not a second addition.
test('squares an ability added and has not placed are found again; another creature\'s, or none left, are not', () => {
  const added = amendForcedMoveRecord(push(), { amount: 3, by: 'zepha', byName: 'Zepha', ability: 'Explosive Assistance' }, at(11, 10)).record;
  const left = unplacedForcedMoveAddition(added, at(11, 10), { by: 'zepha', ability: 'explosive assistance' });
  assert.equal(left.added, 3);
  assert.equal(left.remaining, 3);
  assert.equal(left.record.bonuses.length, 1, 'nothing is added by looking');
  assert.equal(describeAmendedForcedMove(left), 'Push 3 + 3 = 6, Stability 2: moves 4; 1 moved, 3 squares to place.');
  assert.equal(unplacedForcedMoveAddition(added, at(14, 10), { by: 'zepha', ability: 'Explosive Assistance' }), null, 'all placed');
  assert.equal(unplacedForcedMoveAddition(added, at(11, 10), { by: 'cal', ability: 'Explosive Assistance' }), null, 'not Cal\'s to place');
  assert.equal(unplacedForcedMoveAddition(added, at(11, 10), { by: 'zepha', ability: 'Something Else' }), null);
  assert.equal(unplacedForcedMoveAddition(push({ stability: 0 }), at(11, 10), { by: 'zepha' }), null, 'a push not moved all the way, with nothing added to it');
  assert.equal(unplacedForcedMoveAddition(null, at(1, 1), { by: 'zepha' }), null);
});
