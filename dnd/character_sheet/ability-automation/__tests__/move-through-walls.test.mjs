import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// "Until the start of your next turn, the target can move through solid matter, they ignore difficult terrain, and
// their movement can't provoke opportunity attacks" (No More Than a Breeze). November 26, 2026: the first of the
// three had no word in the format. A walk a wall is in the way of now goes straight through, made as a put is.

const ally = { id: 'sharon', name: 'Sharon', placement: { id: 'sharon', name: 'Sharon' } };

test('a buff can let its bearer move through solid matter, with the other two, until the start of the user\'s turn', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = { schema: 'ability-automation/v3', keywords: ['Magic', 'Ranged', 'Void'], cards: [
      { type: 'target', name: 'friend', predicate: 'ally', count: { value: 1, mode: 'exact' }, distance: { form: 'ranged', value: 10 } },
      { type: 'effect', target: 'friend', effects: [{ kind: 'buff', label: 'No More Than a Breeze', moveThroughWalls: true, ignoreDifficultTerrain: true, noOpportunityAttacks: true, duration: 'startOfTurn' }] }] };
    const validation = harness.validateAutomation(automation, { strict: false });
    assert.deepEqual(validation.issues, []);
    const effect = validation.normalized.cards[1].effects[0];
    assert.deepEqual([effect.moveThroughWalls, effect.ignoreDifficultTerrain, effect.noOpportunityAttacks, effect.consume], [true, true, true, 'duration']);
    const result = await harness.runAutomation({
      automation, action: { id: 'a', name: 'No More Than a Breeze' }, hero: { name: 'Zepha', resource: { value: 0 } }, heroName: 'Zepha',
      sourcePlacement: { id: 'zepha', name: 'Zepha' }, targetSelections: [ally],
    });
    const [call] = result.calls.applyCondition;
    assert.equal(call.placementId, 'sharon');
    assert.equal(call.condition.rider.moveThroughWalls, true);
    assert.deepEqual([call.condition.durationAt, call.condition.turnOf], ['start', 'source']);
    assert.ok(result.calls.postChat.some((entry) => entry.message === "Zepha - No More Than a Breeze: applies No More Than a Breeze (until the start of the user's next turn)."), result.calls.postChat.map((entry) => entry.message).join(' | '));
  } finally { harness.close(); }
});

test('the board reads it as a movement rule and sends a blocked walk straight through', () => {
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /\['ignoreDifficultTerrain', 'noOpportunityAttacks', 'moveThroughCreatures', 'moveThroughWalls'\]\.forEach\(\(flag\) => \{ if \(source\[flag\] === true\) rules\[flag\] = true; \}\);/);
  assert.match(board, /const throughWalls=\['walk','shift'\]\.includes\(movementKind\)&&movementRulesFor\(original\)\.moveThroughWalls===true\s*&&Boolean\(window\.wallPrototype\?\.wallMet\?\.\(original,/, 'only when a wall is on the straight line there');
  assert.match(board, /if\(throughWalls&&\['walk','shift'\]\.includes\(movementKind\)\)\{\s*movementKind='teleport';waypoints=\[\];/, 'made as a put is, which walls do not stop');
  assert.match(board, /&&!movementRulesFor\(original\)\.moveThroughWalls\)blocked=blockedText\(met\.edge,true\);/, 'and the preview does not call it blocked');
  assert.match(board, /if\(!waypoints\.length&&\['walk','shift'\]\.includes\(movementKind\)&&!throughWalls\)\{/, 'no route round the wall is planned');
});
