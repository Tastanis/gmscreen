import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';
import { partitionEndOfTurnConditions } from '../../../vtt/assets/js/combat/combat-effects.js';
import { normalizePlacementCondition } from '../../../vtt/assets/js/ui/token-conditions.js';

// "Until the start of your next turn" and "until the end of your next turn" (November 26, 2026). The format had the
// book's EoT only: the end of the BEARER's turn. Half the Elementalist's effects count the user's turn instead
// (Acolyte of Earth, No More Than a Breeze, Swarm of Spirits, Shared Void Sense).

const ally = { id: 'sharon', name: 'Sharon', placement: { id: 'sharon', name: 'Sharon' } };

async function payloads(effects) {
  const harness = await createAbilityAutomationHarness({});
  try {
    const automation = { schema: 'ability-automation/v3', keywords: ['Magic'], cards: [
      { type: 'target', name: 'friend', predicate: 'ally', count: { value: 1, mode: 'exact' }, distance: { form: 'ranged', value: 10 } },
      { type: 'effect', target: 'friend', effects }] };
    const validation = harness.validateAutomation(automation, { strict: false });
    const result = await harness.runAutomation({
      automation, action: { id: 'a', name: 'Breeze' }, hero: { name: 'Zepha', resource: { value: 0 } }, heroName: 'Zepha',
      sourcePlacement: { id: 'zepha', name: 'Zepha' }, targetSelections: [ally],
    });
    return { issues: validation.issues, conditions: result.calls.applyCondition.map((call) => call.condition), normalized: validation.normalized.cards[1].effects };
  } finally { harness.close(); }
}

test('the recipe says whose turn and which end of it', async () => {
  const { issues, conditions, normalized } = await payloads([
    { kind: 'buff', label: 'No More Than a Breeze', ignoreDifficultTerrain: true, noOpportunityAttacks: true, duration: 'start of next turn' },
    { kind: 'condition', name: 'slowed', duration: 'endOfTurn' },
    { kind: 'condition', name: 'weakened', duration: 'endOfTurn', turnOf: 'source' },
    { kind: 'condition', name: 'dazed', duration: 'startOfTurn', turnOf: 'target' },
  ]);
  assert.deepEqual(issues, []);
  assert.equal(normalized[0].duration, 'startOfTurn');
  const [breeze, slowed, weakened, dazed] = conditions;
  assert.deepEqual([breeze.duration, breeze.durationAt, breeze.turnOf], ['end-of-turn', 'start', 'source'], 'until the start of YOUR next turn');
  assert.deepEqual([slowed.duration, slowed.durationAt, slowed.turnOf], ['end-of-turn', undefined, undefined], 'the book\'s EoT: the bearer\'s turn');
  assert.deepEqual([weakened.duration, weakened.turnOf], ['end-of-turn', 'source'], 'until the end of YOUR next turn');
  assert.deepEqual([dazed.durationAt, dazed.turnOf], ['start', 'target']);
});

const eot = (name, linked, extra = {}) => ({ name, duration: { type: 'end-of-turn', targetTokenId: linked, ...extra } });

test('the end of a turn leaves what lasts to the start of a turn, and passes over "your next turn" once', () => {
  const conditions = [
    eot('slowed', 'sharon'),                                  // the bearer's own EoT
    eot('breeze', 'zepha', { at: 'start' }),                  // until the start of Zepha's next turn
    eot('swarm', 'zepha', { skipTurn: true }),                // until the end of Zepha's NEXT turn, put on during her turn
    eot('weakened', 'zepha'),                                 // until the end of Zepha's turn
    { name: 'prone', duration: { type: 'save-ends' } },
  ];
  // Zepha's turn (the one she cast on) ends.
  const first = partitionEndOfTurnConditions(conditions, 'zepha');
  assert.deepEqual(first.removed.map((c) => c.name), ['weakened']);
  assert.equal(first.changed, true);
  const swarm = first.remaining.find((c) => c.name === 'swarm');
  assert.equal(swarm.duration.skipTurn, undefined, 'passed over once: the mark is gone');
  assert.equal(conditions[2].duration.skipTurn, true, 'the list handed in is not changed');
  // Her next turn starts: what lasts to its start ends, nothing else.
  const start = partitionEndOfTurnConditions(first.remaining, 'zepha', { at: 'start' });
  assert.deepEqual(start.removed.map((c) => c.name), ['breeze']);
  // Her next turn ends.
  const second = partitionEndOfTurnConditions(start.remaining, 'zepha');
  assert.deepEqual(second.removed.map((c) => c.name), ['swarm']);
  assert.deepEqual(second.remaining.map((c) => c.name), ['slowed', 'prone']);
  // Nothing of Sharon's ends at the START of her turn.
  assert.equal(partitionEndOfTurnConditions(conditions, 'sharon', { at: 'start' }).changed, false);
  assert.deepEqual(partitionEndOfTurnConditions(conditions, 'sharon').removed.map((c) => c.name), ['slowed']);
});

test('the marks survive a save and a reload', () => {
  const kept = normalizePlacementCondition({ name: 'hiddenEffect', label: 'Breeze', duration: { type: 'end-of-turn', targetTokenId: 'zepha', at: 'start' } });
  assert.equal(kept.duration.at, 'start');
  const passed = normalizePlacementCondition({ name: 'weakened', duration: { type: 'end-of-turn', targetTokenId: 'zepha', skipTurn: true } });
  assert.equal(passed.duration.skipTurn, true);
  assert.equal(normalizePlacementCondition({ name: 'slowed', duration: { type: 'end-of-turn', targetTokenId: 'x' } }).duration.at, undefined);
  const placements = readFileSync(new URL('../../../vtt/assets/js/state/normalize/placements.js', import.meta.url), 'utf8');
  assert.match(placements, /if \(durationSource\?\.at === 'start'\) normalized\.duration\.at = 'start';/);
  assert.match(placements, /if \(durationSource\?\.skipTurn === true\) normalized\.duration\.skipTurn = true;/);
});

test('the board links the condition to the user and clears it as that turn starts', () => {
  const board = readFileSync(new URL('../../../vtt/assets/js/ui/board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /const ofApplier = conditionPayload\.turnOf === 'source' && applierId && getPlacementFromStore\(applierId\);/);
  assert.match(board, /if \(conditionPayload\.durationAt === 'start'\) condition\.duration\.at = 'start';\s*else if \(ofApplier && getActiveCombatantIdForAutomation\(\) === linkedId\) condition\.duration\.skipTurn = true;/);
  assert.match(board, /clearEndOfTurnConditionsForTarget\(combatantId, 'start'\)\.forEach/);
});
