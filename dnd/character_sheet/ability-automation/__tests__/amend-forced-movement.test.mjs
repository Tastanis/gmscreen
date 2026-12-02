import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Brandon, November 25, 2026, of Explosive Assistance ("the forced movement distance gains a bonus equal to your
// Reason score; spend 1 essence: twice your Reason"): the bonus must be added to the ally's push itself, with the
// creature's Stability taken off once, and the ally who pushed places the extra squares. It was written as a second
// slide that left Stability out. The effect `amendForcedMovement` hands the board the squares to add; the board keeps
// what the push was (forced-move-record.js) and answers how it adds up.

const explosiveAssistance = {
  schema: 'ability-automation/v3',
  keywords: ['Triggered', 'Fire', 'Magic', 'Ranged'],
  cards: [
    { type: 'trigger', condition: 'You or an ally within 10 squares force moves a creature or object.',
      match: { event: 'forcedMovementDealt', filter: { whose: 'ally', withinSquares: 10, includeResisted: true } } },
    { type: 'effect', target: 'eventTarget', effects: [
      { kind: 'amendForcedMovement', attribute: 'Reason', spend: { resource: 'Essence', amount: 1, multiplier: 2 } }] },
  ],
};

async function run({ automation = explosiveAssistance, amend, spends = [], forceMove, withBoard = true }) {
  const harness = await createAbilityAutomationHarness({ attributes: { Reason: 3 } });
  const seen = [];
  try {
    const result = await harness.runAutomation({
      automation,
      action: { id: 'ea', name: 'Explosive Assistance' },
      heroName: 'Zepha',
      sourcePlacement: { id: 'zepha', name: 'Zepha' },
      spendHeroicResourceResults: spends,
      triggerPayload: { placementId: 'goblin', targetId: 'goblin', targetName: 'Goblin', sourceId: 'frunk', sourceName: 'Frunk', movedDistance: 1, requestedDistance: 3, verb: 'push' },
      forceMove,
      contextOverrides: {
        getPlacementById: (id) => ({ id, name: id === 'goblin' ? 'Goblin' : id }),
        ...(withBoard ? { amendForcedMove: (payload) => { seen.push(payload); return amend(payload); } } : {}),
      },
    });
    return { result, seen };
  } finally { harness.close(); }
}
const chat = (result) => result.calls.postChat.map((c) => c.message).join('\n');

test('the bonus goes to the creature that was moved, with no target to pick, and the board is handed the squares', async () => {
  const { result, seen } = await run({
    spends: [{ canceled: true }],
    amend: () => ({ applied: true, name: 'Goblin', remaining: 3, sentence: 'Push 3 + 3 = 6, Stability 2: moves 4; 1 moved, 3 squares to place.', placedBy: 'mover', mover: 'Frunk' }),
  });
  assert.equal(result.calls.selectTarget.length, 0, 'nothing is picked by hand');
  assert.equal(seen.length, 1);
  assert.deepEqual({ targetId: seen[0].targetId, bonus: seen[0].bonus }, { targetId: 'goblin', bonus: 3 });
  assert.match(chat(result), /Goblin: \+3\. Push 3 \+ 3 = 6, Stability 2: moves 4; 1 moved, 3 squares to place\./);
  assert.match(chat(result), /Frunk places the 3 more\./);
  assert.equal(result.calls.forceMove.length, 0, 'no second move of its own');
});

test('1 Essence spent: twice the Reason is added, in one go', async () => {
  const { result, seen } = await run({
    spends: [{ spent: 1, resource: 'Essence' }],
    amend: () => ({ applied: true, name: 'Goblin', remaining: 6, sentence: 'Push 3 + 6 = 9, Stability 2: moves 7; 1 moved, 6 squares to place.', placedBy: 'mover', mover: 'Frunk' }),
  });
  assert.equal(result.calls.spendHeroicResource.length, 1);
  assert.equal(seen.length, 1, 'one addition, not two');
  assert.equal(seen[0].bonus, 6);
  assert.match(chat(result), /moves 7; 1 moved, 6 squares to place/);
});

test('placed on this page: the line says how far it went', async () => {
  const { result } = await run({
    spends: [{ canceled: true }],
    amend: () => ({ applied: true, name: 'Goblin', remaining: 3, sentence: 'Push 3 + 3 = 6: moves 6; 3 moved, 3 squares to place.', placedBy: 'here', placed: { skipped: false, movedDistance: 3 } }),
  });
  assert.match(chat(result), /Goblin is moved 3 more squares\./);
});

test('nothing left to place (Stability takes it all, or it already stands that far): said, and nobody is asked', async () => {
  const { result } = await run({
    spends: [{ canceled: true }],
    amend: () => ({ applied: true, name: 'Goblin', remaining: 0, sentence: 'Push 1 + 3 = 4, Stability 5: moves 0; 0 moved, nothing more to place.', placedBy: 'nobody' }),
  });
  assert.match(chat(result), /nothing more to place/);
  assert.doesNotMatch(chat(result), /places the/);
});

test('no move written down for it: never a dead end, the squares are placed as a move of their own', async () => {
  const { result } = await run({
    spends: [{ canceled: true }],
    amend: () => ({ applied: false, reason: 'earlier-turn', name: 'Goblin' }),
    forceMove: (payload) => ({ name: 'Goblin', movedDistance: payload.distance }),
  });
  assert.equal(result.calls.forceMove.length, 1);
  assert.deepEqual({ verb: result.calls.forceMove[0].verb, distance: result.calls.forceMove[0].distance, upTo: result.calls.forceMove[0].upTo },
    { verb: 'slide', distance: 3, upTo: true });
  assert.match(chat(result), /the move was in an earlier turn, so the 3 squares are placed as a move of their own/);
});

test('a board that keeps no record (an older page): the same fallback', async () => {
  const { result } = await run({ spends: [{ canceled: true }], withBoard: false, forceMove: (payload) => ({ name: 'Goblin', movedDistance: payload.distance }) });
  assert.equal(result.calls.forceMove.length, 1);
});

test('the schema keeps the effect and warns when it adds nothing', async () => {
  const harness = await createAbilityAutomationHarness();
  try {
    const normal = harness.window.AbilityAutomationSchema.normalizeAutomation(explosiveAssistance);
    const effect = normal.cards[1].effects[0];
    assert.deepEqual(effect, { kind: 'amendForcedMovement', distance: 0, attribute: 'Reason', spend: { resource: 'Essence', amount: 1, multiplier: 2, prompt: '' } });
    assert.deepEqual(normal.warnings, []);
    const empty = harness.window.AbilityAutomationSchema.normalizeAutomation({ schema: 'ability-automation/v3', cards: [{ type: 'effect', effects: [{ kind: 'amendForcedMovement' }] }] });
    assert.ok(empty.warnings.some((w) => /nothing is added to the forced move/.test(w)));
  } finally { harness.close(); }
});
