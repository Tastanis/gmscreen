import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Brandon, November 29, 2026, forced movement from another point: whoever used the ability places it, with the
// squares drawn from the new origin; each leg after a collision is one more placement; lifting uses the height the
// game already has ("pick a z height and movement").

async function run({ automation, name = 'Ability', forceMove, targets = [{ id: 'goblin', name: 'Goblin' }], areaSelections, tokens = {} }) {
  const harness = await createAbilityAutomationHarness({});
  const moves = [];
  try {
    const result = await harness.runAutomation({
      automation, action: { id: 'a', name }, hero: { name: 'Cal', stats: { might: 2 } }, heroName: 'Cal',
      sourcePlacement: { id: 'cal', name: 'Cal' }, attributes: { Might: 2 },
      targetSelections: targets.map((t) => ({ ...t, placement: { ...t } })),
      ...(areaSelections ? { areaSelections } : {}),
      contextOverrides: {
        getPlacementById: (id) => tokens[id] || { id, name: id },
        forceMove: async (payload) => { moves.push(payload); return forceMove ? forceMove(payload, moves.length) : { movedDistance: payload.distance, name: payload.target?.name }; },
      },
    });
    return { result, moves, chat: result.calls.postChat.map((c) => c.message).join('\n') };
  } finally { harness.close(); }
}

const twoGroups = (effect) => ({ schema: 'ability-automation/v3', keywords: ['Magic', 'Ranged', 'Strike'], cards: [
  { type: 'target', name: 'primary', mode: 'token', predicate: 'enemy', count: 1, distance: { form: 'ranged', value: 10 } },
  { type: 'target', name: 'others', mode: 'token', predicate: 'enemy', count: { value: 2, mode: 'upTo' }, distance: { form: 'ranged', value: 10 } },
  { type: 'effect', target: 'others', effects: [effect] }] });

test('"each enemy adjacent to the target is pushed away from it": measured from the target, placed by the user', async () => {
  const { moves, chat } = await run({ automation: twoGroups({ kind: 'forcedMovement', verb: 'push', distance: 2, from: 'primary' }), name: 'Excommunication',
    targets: [{ id: 'boss', name: 'Boss' }, { id: 'goblin', name: 'Goblin' }, { id: 'orc', name: 'Orc' }] });
  assert.deepEqual(moves.map((m) => [m.targetId, m.origin, m.sourcePlacement.id]), [['goblin', { id: 'boss', name: 'Boss' }, 'cal'], ['orc', { id: 'boss', name: 'Boss' }, 'cal']]);
  assert.match(chat, /Goblin is pushed 2 squares away from Boss\./);
});

test('the creature it is measured from is not moved by it', async () => {
  const automation = twoGroups({ kind: 'forcedMovement', verb: 'push', distance: 2, from: 'primary' });
  automation.cards[2].target = 'primary';
  const { moves } = await run({ automation, targets: [{ id: 'boss', name: 'Boss' }] });
  assert.deepEqual(moves, []);
});

test('with no "from" nothing changes: no origin is sent', async () => {
  const { moves } = await run({ automation: twoGroups({ kind: 'forcedMovement', verb: 'push', distance: 2 }), targets: [{ id: 'boss', name: 'Boss' }, { id: 'goblin', name: 'Goblin' }] });
  assert.equal('origin' in moves[0], false);
});

test('a ricochet: after a collision the creature it hit is pushed in turn, from the one that was moved', async () => {
  const automation = { schema: 'ability-automation/v3', keywords: ['Melee', 'Strike', 'Weapon'], cards: [
    { type: 'target', name: 'primary', mode: 'token', predicate: 'enemy', count: 1, distance: { form: 'melee', value: 1 } },
    { type: 'effect', target: 'primary', effects: [{ kind: 'forcedMovement', verb: 'push', distance: 4,
      onCollision: [{ kind: 'forcedMovement', verb: 'push', distance: 2, target: 'collided', from: 'moved' }, { kind: 'damage', amount: 3, target: 'collided' }] }] }] };
  const hit = await run({ automation, name: 'Lines of Force', tokens: { orc: { id: 'orc', name: 'Orc' } },
    forceMove: (payload, count) => (count === 1
      ? { movedDistance: 2, name: 'Goblin', collidedIds: ['orc'], stoppedBy: 'creature', collision: { targetName: 'Goblin', collidedName: 'Orc', damage: 2 } }
      : { movedDistance: 2, name: 'Orc' }) });
  assert.deepEqual(hit.moves.map((m) => [m.targetId, m.distance, m.origin || null]), [['goblin', 4, null], ['orc', 2, { id: 'goblin', name: 'Goblin' }]]);
  assert.deepEqual((hit.result.calls.applyDamage || []).map((c) => [c.placementId || c.targetId, c.amount]), [['orc', 3]]);
  const clean = await run({ automation, name: 'Lines of Force' });
  assert.equal(clean.moves.length, 1, 'no collision: nothing follows');
});

test('"lifted 3 squares" goes up with no question, and the target\'s own Might can shorten a push', async () => {
  const lift = { schema: 'ability-automation/v3', cards: [
    { type: 'target', name: 'primary', mode: 'token', predicate: 'enemy', count: 1, distance: { form: 'ranged', value: 10 } },
    { type: 'effect', target: 'primary', effects: [{ kind: 'forcedMovement', verb: 'verticalPush', distance: 3, up: 'all' }, { kind: 'forcedMovement', verb: 'push', distance: 5, targetAttribute: 'Might' }] }] };
  const { moves } = await run({ automation: lift, name: 'Meteor' });
  assert.equal(moves[0].verticalAll, true);
  assert.equal(moves[0].verb, 'verticalPush');
  assert.deepEqual(moves[1].targetAdjust, { attribute: 'Might', multiplier: -1 });
  assert.equal('verticalAll' in moves[1], false);
});

test('the board measures from the origin it is given, changes the distance by the target\'s score, and lifts without asking', () => {
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /const lineFrom = forcedMoveLineFrom\(payload\.origin, targetPlacement\) \|\| sourcePlacement;/);
  assert.match(board, /sourcePlacement: lineFrom,\s+targetPlacement,/);
  assert.match(board, /by: sourcePlacement\.id,/, 'the move is still written down as made by the user, who places what is added to it');
  assert.match(board, /requestedDistance = Math\.max\(0, requestedDistance \+ score \* \(Number\(payload\.targetAdjust\.multiplier\) \|\| -1\)\);/);
  assert.match(board, /const answer = payload\.verticalAll === true \? \{ up: effectiveDistance \}/);
});

test('the schema reads the new fields clean', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = twoGroups({ kind: 'forcedMovement', verb: 'pull', distance: 3, from: { area: 'zone' }, up: 'all', targetAttribute: 'M', targetMultiplier: -1,
      onCollision: [{ kind: 'forcedMovement', verb: 'slide', distance: 2, target: 'moved' }] });
    assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []);
  } finally { harness.close(); }
});
