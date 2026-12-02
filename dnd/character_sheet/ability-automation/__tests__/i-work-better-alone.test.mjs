import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Brandon, December 1, 2026: "I work better alone should have its wording to say is there an ally adjacent to the
// enemy, not to sharon." The book: "If the target has none of your allies adjacent to them, you gain 1 surge before
// making the power roll." The recipe asked "Does {target} have any of your allies adjacent to them?" from an effect
// aimed at the user, so the popup named Sharon. It now reads the board: the user's allies (not the user, not an
// object) within 1 square of the target, floor heights counted by the board's own distance. Nobody is asked while the
// board can tell; chat says what it found. When it can't tell, the question is asked, about the target.

const catalog = JSON.parse(readFileSync(new URL('../../builder/ability-catalog.json', import.meta.url), 'utf8'));
const recipe = catalog.abilities['shadow-i-work-better-alone'];

const token = (id, name, team, column, row, extra = {}) => ({ id, name, team, column, row, width: 1, height: 1, ...extra });
const sharon = token('sharon', 'Sharon', 'ally', 5, 5);
const goblin = token('gob', 'Goblin', 'enemy', 6, 5);
const squares = (a, b) => Math.max(Math.abs(a.column - b.column), Math.abs(a.row - b.row));

async function strike(others, { board = {}, promptAnswers = [] } = {}) {
  const tokens = [sharon, goblin, ...others];
  const byId = Object.fromEntries(tokens.map((item) => [item.id, item]));
  const harness = await createAbilityAutomationHarness({ targets: tokens });
  try {
    const result = await harness.runAutomation({
      automation: recipe.automation,
      action: { id: 'shadow-i-work-better-alone', name: recipe.name, actionLabel: 'Main Action' },
      sourcePlacement: sharon,
      heroName: 'Sharon',
      hero: { name: 'Sharon', stats: { agility: 2 }, surges: 0 },
      attributes: { Agility: 2 },
      choiceSelections: ['melee'],
      targetSelections: [goblin],
      powerRollTiers: ['tier1'],
      promptAnswers,
      contextOverrides: {
        getActiveScenePlacements: () => tokens.map((item) => ({ ...item })),
        getDistanceBetween: (a, b) => (byId[a] && byId[b] ? squares(byId[a], byId[b]) : null),
        getTargetFacts: (id) => ({ kind: byId[id]?.object ? 'object' : 'creature' }),
        ...board,
      },
    });
    return { ...result, chat: result.calls.postChat.map((entry) => entry.message).join('\n') };
  } finally { harness.close(); }
}
const surges = (result) => result.calls.applySurgeGain.map((gain) => [gain.placementId, gain.amount]);

test('the catalog recipe checks the target, not the user, and asks nobody while the board can tell', () => {
  const [check] = recipe.automation.cards.find((card) => card.type === 'effect').effects;
  assert.equal(check.kind, 'ifTarget');
  assert.equal(check.target, 'target', 'the creature struck is the one checked');
  assert.deepEqual(check.nearby, { predicate: 'ally', within: 1, min: 1 });
  assert.deepEqual(check.then, [], 'an ally is next to it: nothing');
  assert.deepEqual(check.else, [{ kind: 'surgeGain', amount: 1, target: 'self' }], 'none: the user gains the surge');
  assert.ok(!JSON.stringify(recipe.automation).includes('ifPrompt'), 'no question of its own');
});

test('nobody of Sharon\'s is next to the target: 1 surge before the roll, no popup, and chat says why', async () => {
  // Sharon herself is next to the goblin, and Cal is next to Sharon: neither is "an ally adjacent to the target".
  const cal = token('cal', 'Cal', 'ally', 4, 5);
  const orc = token('orc', 'Orc', 'enemy', 7, 5);
  const result = await strike([cal, orc]);
  assert.deepEqual(surges(result), [['sharon', 1]]);
  assert.match(result.chat, /Sharon - I Work Better Alone: Goblin is not next to an ally of Sharon\./);
  assert.doesNotMatch(result.chat, /adjacent to/, 'the question was not asked');
  const order = result.callLog.map((entry) => (entry.name === 'fireTriggerEvent' ? entry.payload.eventType : entry.name));
  assert.ok(order.includes('powerRoll'), 'the strike was rolled');
  assert.ok(order.indexOf('applySurgeGain') < order.indexOf('powerRoll'), 'the surge is gained before the power roll');
  assert.deepEqual(result.calls.applyDamage.map((hit) => [hit.placementId, hit.amount]), [['gob', 5]], '3 + Agility 2');
});

test('an ally of Sharon\'s next to the target: no surge, and chat names the target', async () => {
  const cal = token('cal', 'Cal', 'ally', 7, 6);
  const result = await strike([cal]);
  assert.deepEqual(surges(result), []);
  assert.match(result.chat, /Sharon - I Work Better Alone: Goblin is next to an ally of Sharon\./);
  assert.doesNotMatch(result.chat, /Sharon is/, 'the check is never about Sharon');
});

test('a crate on the heroes\' side next to the target is nobody\'s ally; a hidden ally is not counted either', async () => {
  const crate = token('crate', 'Crate', 'ally', 7, 5, { object: true });
  const unseen = token('zepha', 'Zepha', 'ally', 6, 4, { hidden: true });
  const result = await strike([crate, unseen]);
  assert.deepEqual(surges(result), [['sharon', 1]]);
});

test('the board cannot tell: the question is asked about the target, and No gives the surge', async () => {
  for (const board of [
    { getActiveScenePlacements: undefined },                    // no list of who is on the scene
    { getDistanceBetween: undefined },                          // no distances
    { getDistanceBetween: (a, b) => (b === 'cal' || a === 'cal' ? null : 1) },   // an ally whose distance it can't measure
  ]) {
    const cal = token('cal', 'Cal', 'ally', 9, 9);
    const no = await strike([cal], { board, promptAnswers: [false] });
    assert.match(no.chat, /\(Is any ally of yours adjacent to Goblin\? \(Not counting you\. No: you gain 1 surge before the roll\.\) No\)/);
    assert.doesNotMatch(no.chat, /adjacent to Sharon/);
    assert.deepEqual(surges(no), [['sharon', 1]]);
    const yes = await strike([cal], { board, promptAnswers: [true] });
    assert.deepEqual(surges(yes), [], 'Yes: an ally is next to it, no surge');
  }
});
