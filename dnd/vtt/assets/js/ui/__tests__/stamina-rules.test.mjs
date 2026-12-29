import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { staminaFloorFor, damageAllowed, protectorFor, splitDamage, staminaValueFor, staminaAtMost } from '../stamina-rules.js';
import { getPowerRollSuggestions } from '../power-roll-suggestions.js';
import { ensurePlacementCondition } from '../token-conditions.js';

// Brandon, November 29, 2026: "dying is different than the dead condition in this. Dead is for monsters only."
// "it would need to move it to the protector so abilities that do that need to get moved onto the protector but only
// if they take the full hit or it says they take the ability damages." "Can't be reduced below 1": the damage is
// applied and stops at 1, for damage put in by hand too.

const floor = (amount) => ({ name: 'hiddenEffect', hidden: true, label: `Can't drop below ${amount} Stamina`, rider: { type: 'staminaFloor', amount } });
const guard = (extra = {}, rider = {}) => ({ name: 'hiddenEffect', hidden: true, sourceId: 'cal', sourceName: 'Cal', sourceAbility: 'Sacred Bond', rider: { type: 'damageRedirect', share: 'all', ...rider }, ...extra });

test('"can\'t be reduced below N": the highest such rule on the creature', () => {
  assert.equal(staminaFloorFor([floor(1)]), 1);
  assert.equal(staminaFloorFor([floor(1), { name: 'slowed' }, floor(5)]), 5);
  assert.equal(staminaFloorFor([{ name: 'slowed' }]), 0);
  assert.equal(staminaFloorFor(null), 0);
});

test('the damage lands until the floor, temporary Stamina first', () => {
  assert.deepEqual(damageAllowed({ current: 12, amount: 20, floor: 1 }), { amount: 11, stopped: 9 });
  assert.deepEqual(damageAllowed({ current: 12, amount: 5, floor: 1 }), { amount: 5, stopped: 0 });
  assert.deepEqual(damageAllowed({ current: 12, temp: 4, amount: 20, floor: 1 }), { amount: 15, stopped: 5 });
  assert.deepEqual(damageAllowed({ current: 1, amount: 8, floor: 1 }), { amount: 0, stopped: 8 });
  assert.deepEqual(damageAllowed({ current: -3, amount: 8, floor: 1 }), { amount: 0, stopped: 8 }, 'already under it: no further');
  assert.deepEqual(damageAllowed({ current: 12, amount: 20, floor: 0 }), { amount: 20, stopped: 0 });
});

test('who takes a creature\'s damage, and how much of it', () => {
  assert.deepEqual(protectorFor([guard()], 'sharon'), { id: 'cal', name: 'Cal', share: 'all', whole: false, label: 'Sacred Bond' });
  assert.equal(protectorFor([guard({}, { whole: true })], 'sharon').whole, true);
  assert.equal(protectorFor([guard({}, { share: 'half' })], 'sharon').share, 'half');
  assert.equal(protectorFor([guard({}, { share: 3 })], 'sharon').share, 3);
  assert.equal(protectorFor([guard()], 'cal'), null, 'nobody protects themself');
  assert.equal(protectorFor([{ name: 'slowed' }], 'sharon'), null);
  assert.deepEqual(splitDamage(9, 'all'), { kept: 0, moved: 9 });
  assert.deepEqual(splitDamage(9, 'half'), { kept: 5, moved: 4 });
  assert.deepEqual(splitDamage(9, 3), { kept: 6, moved: 3 });
  assert.deepEqual(splitDamage(2, 3), { kept: 0, moved: 2 });
});

test('"its Stamina becomes its winded value", and "at or below N"', () => {
  assert.equal(staminaValueFor('winded', 45), 22);
  assert.equal(staminaValueFor(10, 45), 10);
  assert.equal(staminaAtMost({ current: 22, max: 45 }, 'winded'), true);
  assert.equal(staminaAtMost({ current: 23, max: 45 }, 'winded'), false);
  assert.equal(staminaAtMost({ current: 9, max: 45 }, 10), true);
  assert.equal(staminaAtMost({ current: 40, max: 45 }, undefined), true, 'no limit named');
});

test('both rules stay whole when kept on a token, and the roll window leaves them alone', () => {
  const kept = ensurePlacementCondition({ ...guard({}, { whole: true }), duration: { type: 'end-of-encounter' } });
  assert.deepEqual(kept.rider, { type: 'damageRedirect', share: 'all', whole: true });
  assert.equal(kept.sourceId, 'cal');
  assert.deepEqual(ensurePlacementCondition({ ...floor(1), duration: { type: 'end-of-turn' } }).rider, { type: 'staminaFloor', amount: 1 });
  const hero = { id: 'sharon', name: 'Sharon', column: 0, row: 0, width: 1, height: 1, conditions: [guard(), floor(1)] };
  const foe = { id: 'goblin', name: 'Goblin', column: 1, row: 0, width: 1, height: 1 };
  const chips = getPowerRollSuggestions({ actor: hero, targets: [foe], placements: [hero, foe], getTeam: (id) => id, context: { keywords: ['Melee', 'Strike'], rollEvent: 'powerRoll', targetIds: ['goblin'] } });
  assert.equal(chips.some((chip) => /drop below|Sacred Bond|Hidden effect/i.test(chip.label || '')), false, 'neither is an edge or a bane');
});

test('the board: every damage path stops at the floor, and a protector is sent their part first', () => {
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  // (`byHand`: the Director's Damage/Heal tool, which heals a minion squad's pool. It changes nothing about damage.)
  assert.match(board, /function applyDamageHealToPlacement\(placementId, mode, amount, \{ allowTempHp = false, fireStaminaTriggers = true, ignoreFloor = false, byHand = false, strike = null, excessToTemp = false \} = \{\}\)/);
  assert.match(board, /const floor = staminaFloorFor\(conditionsOfToken\(now\)\);/);
  assert.match(board, /normalizedAmount = allowed\.amount;/);
  assert.match(board, /let amount = askedAmount;\s*if \(payload\.redirected !== true\) \{\s*try \{\s*amount = await damageKeptAfterProtector\(payload\.placementId, askedAmount,/);
  assert.match(board, /placementId: toId, amount: part, redirected: true \}\),\s*Boolean\(payload\.confirmSceneId\)\);/, 'zone damage confirms the protector’s share');
  assert.match(board, /const originalAmount = redirected \? askedAmount : await damageKeptAfterProtector\(placementId, askedAmount,/);
  assert.match(board, /if \(!originalAmount\) return getZeroDamageResult\(placementId\);/);
  assert.match(board, /const markedDead = !hero && isGmUser\(\) && !getMinionSquadForPlacement\(token\.id\);/, 'Dead is for monsters only, and the Director\'s to mark');
  assert.match(board, /applyDamageHealToPlacement\(token\.id, 'damage', left, \{ ignoreFloor: true \}\)/, 'a kill is not damage: no floor stops it');
});
