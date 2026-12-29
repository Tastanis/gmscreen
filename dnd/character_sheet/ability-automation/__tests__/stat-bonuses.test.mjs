import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';
import { statBonusesOf, statBonusNote, signed, standingSaveBonuses } from '../../../vtt/assets/js/ui/stat-bonuses.mjs';

test('Vexatious Litigation checks current Presence at save time, with a one-use ruling only for missing stats', async () => {
  const occupants = { saveBonus: -2, ifBelow: { attribute: 'Presence', threshold: 3 } };
  const { issues, normalized } = await run([{ kind: 'aura', enabled: true, affects: 'creature', radius: 10, occupants }]);
  assert.deepEqual(issues, []);
  const rules = normalized.cards[0].effects[0].occupants;
  assert.deepEqual(rules, occupants);
  const standing = [{ label: 'Vexatious Litigation', rules }];
  const calls = [];
  const test = async (stats, accept = true, active = standing) => statBonusesOf([
    { label: 'Helpful buff', rider: { saveBonus: 1 } },
    ...await standingSaveBonuses(active, stats, check => { calls.push(check); return accept; }),
  ]);
  assert.equal((await test({ presence: 2 })).save, -1);
  assert.equal((await test({ Presence: 0 })).save, -1);
  assert.equal((await test({ presence: 3 })).save, 1);
  assert.equal((await test({ presence: 4 })).save, 1);
  assert.equal((await test({ presence: 1 }, true, [])).save, 1);
  assert.deepEqual(calls, []);
  assert.equal((await test({})).save, -1);
  assert.equal((await test({ presence: '' }, false)).save, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].threshold, 3);
});

// Timed changes to a creature's own numbers (November 26, 2026): Stability (Acolyte of Earth), saving throws and
// resisting potencies (Swarm of Spirits). A `buff` carries them; they last the buff's duration and add up.

async function run(effects, { attributes = { Reason: 2 } } = {}) {
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = { schema: 'ability-automation/v3', keywords: ['Earth', 'Magic'], cards: [{ type: 'effect', target: 'self', effects }] };
    const validation = harness.validateAutomation(automation, { strict: false });
    const result = await harness.runAutomation({
      automation, action: { id: 'a', name: 'Motivate Earth' }, hero: { name: 'Zepha', resource: { value: 0 }, stats: { reason: 2 } }, heroName: 'Zepha',
      sourcePlacement: { id: 'zepha', name: 'Zepha' }, attributes,
    });
    return { result, issues: validation.issues, normalized: validation.normalized };
  } finally { harness.close(); }
}

test('a buff can raise Stability, saves and potency resistance for its duration', async () => {
  const { result, issues, normalized } = await run([
    { kind: 'buff', label: 'Acolyte of Earth', stabilityBonus: 1, duration: 'startOfNextTurn' },
    { kind: 'buff', label: 'Swarm of Spirits', saveBonus: 1, potencyResist: 1, duration: 'endOfTurn' },
  ]);
  assert.deepEqual(issues, []);
  const [earth, swarm] = normalized.cards[0].effects;
  assert.equal(earth.consume, 'duration', 'it lasts its duration, not one roll');
  assert.equal(swarm.consume, 'duration');
  const [first, second] = result.calls.applyCondition.map((call) => call.condition);
  assert.equal(first.name, 'hiddenEffect');
  assert.equal(first.label, 'Acolyte of Earth');
  assert.equal(first.rider.stabilityBonus, 1);
  assert.equal(first.consume, 'manual');
  assert.equal(second.rider.saveBonus, 1);
  assert.equal(second.rider.potencyResist, 1);
});

test('a bonus equal to a characteristic is the user\'s score when the buff is applied', async () => {
  const { result, issues } = await run([{ kind: 'buff', label: 'Stone skin', stabilityBonus: 0, attribute: 'Reason', duration: 'endOfTurn' }], { attributes: { Reason: 3 } });
  assert.deepEqual(issues, []);
  assert.equal(result.calls.applyCondition[0].condition.rider.stabilityBonus, 3);
  const plus = await run([{ kind: 'buff', label: 'Stone skin', stabilityBonus: 1, attribute: 'R', duration: 'endOfTurn' }], { attributes: { Reason: 3 } });
  assert.equal(plus.result.calls.applyCondition[0].condition.rider.stabilityBonus, 4, '1 + Reason');
});

test('the board adds the bonuses on a token up, with what gave each', () => {
  const conditions = [
    { name: 'hiddenEffect', label: 'Acolyte of Earth', rider: { type: 'rollBuff', stabilityBonus: 1 } },
    { name: 'hiddenEffect', label: 'Acolyte of Earth', rider: { type: 'rollBuff', stabilityBonus: 1 } },   // cumulative
    { name: 'hiddenEffect', label: 'Swarm of Spirits', rider: { type: 'rollBuff', saveBonus: 1, potencyResist: 1 } },
    { name: 'slowed' },
    { name: 'hiddenEffect', label: 'Edge', rider: { type: 'rollBuff', modifier: 'edge' } },
  ];
  const bonuses = statBonusesOf(conditions);
  assert.equal(bonuses.stability, 2);
  assert.equal(bonuses.save, 1);
  assert.equal(bonuses.potencyResist, 1);
  assert.equal(statBonusNote(bonuses, 'stability'), '+2 (Acolyte of Earth)');
  assert.equal(statBonusNote(bonuses, 'save'), '+1 (Swarm of Spirits)');
  assert.equal(statBonusNote(statBonusesOf([]), 'save'), '');
  assert.deepEqual(statBonusesOf(null).labels.stability, []);
});

test('a cumulative buff says so, and the board adds its numbers to the one already there', async () => {
  const { result, issues, normalized } = await run([{ kind: 'buff', label: 'Acolyte of Earth', stabilityBonus: 1, stacks: true, duration: 'startOfTurn' }]);
  assert.deepEqual(issues, []);
  assert.equal(normalized.cards[0].effects[0].stacks, true);
  assert.equal(result.calls.applyCondition[0].condition.stacks, true);
  const plain = await run([{ kind: 'buff', label: 'Stone skin', stabilityBonus: 1, duration: 'startOfTurn' }]);
  assert.equal(plain.result.calls.applyCondition[0].condition.stacks, undefined, 'unsaid: a second one changes nothing');
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /const stacked = conditionPayload\.stacks === true && condition\.rider \? stackBuffOnPlacement\(placementId, condition\) : null;/);
  assert.match(board, /if \(add\) \{ rider\[field\] = \(Number\.parseInt\(rider\[field\], 10\) \|\| 0\) \+ add; didChange = true; \}/);
});

test('every one of them can be a penalty: a negative number takes off', async () => {
  const { result, issues } = await run([
    { kind: 'buff', label: 'Shaken', stabilityBonus: -1, saveBonus: -2, potencyResist: -1, duration: 'endOfTurn' },
    { kind: 'buff', label: 'Sapped', potencyBonus: -1, damageBonus: -2, duration: 'endOfTurn' },
  ]);
  assert.deepEqual(issues, []);
  const [shaken, sapped] = result.calls.applyCondition.map((call) => call.condition.rider);
  assert.deepEqual([shaken.stabilityBonus, shaken.saveBonus, shaken.potencyResist], [-1, -2, -1]);
  assert.deepEqual([sapped.potencyBonus, sapped.damageBonus], [-1, -2]);
  const bonuses = statBonusesOf([{ label: 'Shaken', rider: shaken }, { label: 'Acolyte of Earth', rider: { stabilityBonus: 2 } }]);
  assert.deepEqual([bonuses.stability, bonuses.save, bonuses.potencyResist], [1, -2, -1], 'a bonus and a penalty are added up');
  assert.equal(statBonusNote(bonuses, 'save'), '-2 (Shaken)');
  assert.deepEqual([signed(-2), signed(3), signed(0)], ['-2', '+3', '+0']);
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /text \+= ` Current \$\{state\.modifier < 0 \? 'penalty' : 'bonus'\}: \$\{signed\(state\.modifier\)\}\.`;/, 'the save window says a penalty');
  assert.match(board, /`Result: \$\{state\.roll\} \$\{state\.modifier < 0 \? '-' : '\+'\} \$\{Math\.abs\(state\.modifier\)\} = \$\{total\}`/);
});

test('Stability, the save window and the potency check all read them', () => {
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /\+ statBonusesFor\(placement\)\.stability;/, 'forced movement: Stability');
  assert.match(board, /getAutomationStatValue\(targetStats, payload\.attribute\) \+ resist\.potencyResist;/, 'the potency check');
  assert.match(board, /modifier: saveBonus\.save,\s*baseModifier: saveBonus\.save,/, 'the save window opens with the bonus in it');
  assert.match(board, /state\.modifier = state\.baseModifier \|\| 0;/, 'and keeps it for the next condition');
  assert.match(readFileSync(new URL('../../../vtt/assets/js/ui/character-summary-panel.js', import.meta.url), 'utf8'), /\+ statBonusesOf\(token\?\.conditions\)\.stability;/, 'the hero panel shows it');
});
