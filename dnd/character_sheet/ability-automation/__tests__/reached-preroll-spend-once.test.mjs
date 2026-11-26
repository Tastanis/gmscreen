import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// November 2026. A "preRoll" spend in an ability with no roll of its own is asked when it is reached. When what it
// buys opens a roll (Sharon's In All This Confusion: 5 Insight for Too Slow's free strike), that roll offers every
// preRoll spend not yet decided, and so asked for, and charged, the same 5 Insight a second time. A spend is now
// written down the moment it is asked, so it is asked once.

const ability = JSON.parse(readFileSync(new URL('../../../ai-reference/characters/uploads/sharon-in-all-this-confusion.json', import.meta.url), 'utf8'));

async function runConfusion(spendHeroicResourceResults) {
  const tokens = {
    sharon: { id: 'sharon', name: 'Sharon', team: 'ally', column: 5, row: 5 },
    gob: { id: 'gob', name: 'Goblin', team: 'enemy', column: 4, row: 5 },
  };
  const harness = await createAbilityAutomationHarness({ attributes: { Agility: 3, Might: 0 } });
  try {
    return await harness.runAutomation({
      automation: ability.automation,
      action: { id: 'iatc', name: ability.fields.name, target: 'Self' },
      heroName: 'Sharon',
      hero: { name: 'Sharon', resource: { title: 'Insight', value: 9 } },
      sourcePlacement: { id: 'sharon', name: 'Sharon' },
      spendHeroicResourceResults,
      promptAnswers: [false, false],
      randomValues: [0.5, 0.5, 0.5, 0.5],
      targetSelections: [{ id: 'gob', name: 'Goblin' }, { done: true }, { done: true }],
      triggerPayload: { placementId: 'sharon', targetId: 'sharon', sourceId: 'gob', amount: 6 },
      contextOverrides: {
        getPlacementById: (id) => (tokens[id] ? { ...tokens[id] } : null),
        getActiveScenePlacements: () => Object.values(tokens).map((t) => ({ ...t })),
        getDistanceBetween: () => 1,
        applyTeleport: (p) => { Object.assign(tokens[p.placementId], { column: 8, row: 1 }); return { name: 'Sharon', movedDistance: 4 }; },
      },
    });
  } finally { harness.close(); }
}

const fiveInsightAsks = (result) => result.calls.spendHeroicResource.filter((call) => call.amount === 5 && call.resource === 'Insight');

test('Too Slow accepted: the 5 Insight is asked for once, though its free strike opens a roll', async () => {
  const result = await runConfusion([{ spent: 5, resource: 'Insight' }, { spent: 0 }, { spent: 0 }, { spent: 0 }]);
  assert.equal(fiveInsightAsks(result).length, 1, 'one question for the 5 Insight');
  const spentLines = result.calls.postChat.map((c) => c.message).filter((m) => /spent 5 Insight/i.test(m));
  assert.equal(spentLines.length, 1, 'and it is spent once');
});

test('Too Slow declined: still one question, and no free strike', async () => {
  const result = await runConfusion([{ canceled: true }, { spent: 0 }, { spent: 0 }]);
  assert.equal(fiveInsightAsks(result).length, 1);
});
