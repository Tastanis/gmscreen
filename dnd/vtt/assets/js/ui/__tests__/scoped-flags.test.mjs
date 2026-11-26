import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scopedFlagWhen, scopedFlagKey, standingScopedFlags, withScopedFlag, withoutScopedFlag } from '../scoped-flags.js';

// "The first time on a turn" was remembered by each page for itself: Burning Ash fired from Sharon's page and again
// from the Director's. In a fight the mark is written on the token, for every page.

const now = { round: 3, turn: 'goblin-1', encounterId: 'enc-7' };
const burn = { scope: 'turn', key: 'burning-ash', sourceId: 'sharon', targetId: 'sharon' };

test('a mark names when it was made', () => {
  assert.equal(scopedFlagWhen('round', now), 'round:3@enc-7');
  assert.equal(scopedFlagWhen('turn', now), 'turn:3.goblin-1@enc-7');
  assert.equal(scopedFlagWhen('encounter', now), 'encounter:enc-7');
  assert.equal(scopedFlagWhen('round', { round: 3 }), 'round:3', 'outside a fight there is no fight to name');
  assert.equal(scopedFlagKey(burn, now), 'turn:3.goblin-1@enc-7:sharon:sharon:burning-ash');
  assert.equal(scopedFlagKey({ ...burn, key: '' }, now), '', 'not enough to be a mark');
});

test('the same mark on another turn, round or fight is a different mark', () => {
  const key = scopedFlagKey(burn, now);
  assert.notEqual(scopedFlagKey(burn, { ...now, turn: 'sharon' }), key);
  assert.notEqual(scopedFlagKey(burn, { ...now, round: 4 }), key);
  const fight = { scope: 'encounter', key: 'once', sourceId: 'a', targetId: 'b' };
  assert.notEqual(scopedFlagKey(fight, now), scopedFlagKey(fight, { ...now, encounterId: 'enc-8' }));
  // The same round and turn of the NEXT fight: a mark left on the token by the last fight does not count. (It did:
  // round and turn marks did not name their fight.)
  assert.notEqual(scopedFlagKey(burn, { ...now, encounterId: 'enc-8' }), key);
  assert.notEqual(scopedFlagKey({ ...burn, scope: 'round' }, { ...now, encounterId: 'enc-8' }), scopedFlagKey({ ...burn, scope: 'round' }, now));
  assert.deepEqual(standingScopedFlags([key], { ...now, encounterId: 'enc-8' }), [], 'and it is dropped at the next write');
});

test('written on the token: old marks are dropped, standing ones kept, no doubles', () => {
  const old = ['turn:3.sharon@enc-7:sharon:sharon:burning-ash', 'round:2@enc-7:x:y:z', 'encounter:enc-6:a:b:c', 'round:3:from:an:older-build'];
  const standing = ['round:3@enc-7:cal:cal:judgment', 'encounter:enc-7:a:b:once'];
  const key = scopedFlagKey(burn, now);
  assert.deepEqual(standingScopedFlags([...old, ...standing], now), standing);
  assert.deepEqual(withScopedFlag([...old, ...standing], key, now), [...standing, key]);
  assert.deepEqual(withScopedFlag([...standing, key], key, now), [...standing, key]);
  assert.deepEqual(withoutScopedFlag([...standing, key], key, now), standing);
  assert.deepEqual(withScopedFlag(undefined, key, now), [key]);
});
