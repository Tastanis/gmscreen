import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Brandon, November 25, 2026, of Black Ash Teleport's "1 additional square for each insight spent": show the squares
// and what each costs, ask at the landing, and say what was spent. On a board that draws the price on the map the
// runner asks nothing before the map; it hands the board the price, and spends what the landing cost afterwards.

const blackAsh = {
  schema: 'ability-automation/v3',
  cards: [{ type: 'effect', target: 'self', effects: [{ kind: 'teleport', distance: 5,
    spend: { resource: 'Insight', amount: 1, maxAmount: 'available', perAmount: 1, prompt: 'Spend Insight to teleport 1 extra square per Insight?' } }] }],
};

async function run({ peek, landing, onMap = true, spends = [] }) {
  const harness = await createAbilityAutomationHarness();
  try {
    return await harness.runAutomation({
      automation: blackAsh,
      action: { id: 'bat', name: 'Black Ash Teleport', target: 'Self' },
      heroName: 'Sharon',
      sourcePlacement: { id: 'sharon', name: 'Sharon' },
      peekHeroicResourceResult: peek,
      spendHeroicResourceResults: spends,
      contextOverrides: {
        ...(onMap ? { teleportPaysByDistance: true } : {}),
        applyTeleport: (payload) => ({ name: 'Sharon', movedDistance: landing.moved, ...(landing.paid ? { paid: landing.paid } : {}), seen: payload }),
      },
    });
  } finally { harness.close(); }
}
const chat = (result) => result.calls.postChat.map((c) => c.message).join('\n');

test('a free landing: nothing is asked and nothing is spent', async () => {
  const result = await run({ peek: { resource: 'Insight', current: 4, capacity: 4 }, landing: { moved: 5 } });
  assert.equal(result.calls.spendHeroicResource.length, 0);
  assert.doesNotMatch(chat(result), /Spent/);
});

test('a landing two squares past the free distance: 2 Insight spent after it, with no question from the runner', async () => {
  const result = await run({
    peek: { resource: 'Insight', current: 4, capacity: 4 },
    landing: { moved: 7, paid: { spend: 2, squares: 2, short: 0, resource: 'Insight' } },
    spends: [{ spent: 2, resource: 'Insight', current: 2 }],
  });
  assert.equal(result.calls.spendHeroicResource.length, 1);
  assert.deepEqual({ amount: result.calls.spendHeroicResource[0].amount, exact: result.calls.spendHeroicResource[0].exact, resource: result.calls.spendHeroicResource[0].resource },
    { amount: 2, exact: true, resource: 'Insight' }, 'the agreed amount, taken without a second question');
  assert.match(chat(result), /Spent 2 Insight to teleport 2 squares farther\./);
  assert.deepEqual(result.calls.showTokenNotice.map((c) => c.text), ['-2 Insight'], 'and it is shown over the token');
});

test('landing past what can be paid: what there is is spent, and the line says how far short it was', async () => {
  const result = await run({
    peek: { resource: 'Insight', current: 1, capacity: 1 },
    landing: { moved: 8, paid: { spend: 1, squares: 3, short: 2, resource: 'Insight' } },
    spends: [{ spent: 1, resource: 'Insight', current: 0 }],
  });
  assert.match(chat(result), /Spent 1 Insight/);
  assert.match(chat(result), /2 Insight past what could be spent/);
});

test('a board that does not draw the price asks before the map, as before', async () => {
  const result = await run({ peek: { resource: 'Insight', current: 4, capacity: 4 }, landing: { moved: 7 }, onMap: false, spends: [{ spent: 2, resource: 'Insight' }] });
  assert.equal(result.calls.peekHeroicResource.length, 0);
  assert.equal(result.calls.spendHeroicResource.length, 1);
  assert.equal(result.calls.spendHeroicResource[0].exact, undefined);
  assert.equal(result.calls.spendHeroicResource[0].maxAmount, 'available');
  assert.match(chat(result), /spent 2 Insight to increase teleport to 7/);
});

test('no Insight at all: the map is still shown with the free distance, and nothing is asked', async () => {
  const result = await run({ peek: { resource: 'Insight', current: 0, capacity: 0 }, landing: { moved: 5 } });
  assert.equal(result.calls.spendHeroicResource.length, 0);
  assert.match(chat(result), /teleports 5 squares/, 'the teleport itself still happens');
});

test('another hero\'s resource named: asked the old way, which says so', async () => {
  const result = await run({ peek: { skipped: true, reason: 'resource-mismatch', resource: 'Wrath' }, landing: { moved: 5 }, spends: [{ skipped: true, reason: 'resource-mismatch', resource: 'Wrath' }] });
  assert.equal(result.calls.spendHeroicResource.length, 1, 'falls back to the question before the map');
});
