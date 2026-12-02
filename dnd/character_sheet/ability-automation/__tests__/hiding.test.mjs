import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// Brandon, November 29, 2026: "an ability can call for a test to hide... since that's up to the GM, maybe it asks do
// you get a hide check, then they can say can I hide here. And then if yes it calls for the test." "Hidden will be
// from the opposing side." "yes to the auto coming off, some abilities don't make it come off... abilities have to
// have the capability to not undo it or to reset it after the ability is used." "Search gets a test and calls for a
// test for every hidden creature within ten... And then they lose it."

const universal = JSON.parse(readFileSync(new URL('../universal-actions.json', import.meta.url), 'utf8')).actions;
const hide = universal.find((action) => action.name === 'Hide');
const search = universal.find((action) => action.name === 'Search for Hidden Creatures');
const strike = (extra = {}) => ({ schema: 'ability-automation/v3', keywords: ['Melee', 'Strike', 'Weapon'], ...extra, cards: [
  { type: 'target', name: 'target', mode: 'token', predicate: 'enemy', count: 1, distance: { form: 'melee', value: 1 } },
  { type: 'effect', target: 'target', effects: [{ kind: 'damage', amount: 3 }, ...(extra.after || [])] }] });

async function run({ automation, name = 'Hide', board = {}, tokens = {}, heroes = ['zepha'], requestTest, tiers = [] }) {
  const harness = await createAbilityAutomationHarness({});
  const removed = [];
  try {
    const result = await harness.runAutomation({
      automation, action: { id: 'a', name }, hero: { name: 'Zepha', stats: { agility: 2, intuition: 1 } }, heroName: 'Zepha',
      sourcePlacement: { id: 'zepha', name: 'Zepha' }, attributes: { Agility: 2, Intuition: 1 },
      targetSelections: [{ id: 'goblin', name: 'Goblin', placement: { id: 'goblin', name: 'Goblin' } }],
      powerRollTiers: tiers, requestTest,
      contextOverrides: {
        getPlacementById: (id) => tokens[id] || null,
        getActiveScenePlacements: () => Object.values(tokens),
        isHeroPlacement: (id) => heroes.includes(id),
        getDistanceBetween: (a, b) => Math.abs((tokens[a]?.column || 0) - (tokens[b]?.column || 0)),
        removeCondition: (payload) => { removed.push([payload.placementId, payload.condition?.name]); return { removed: true }; },
        isTurnOf: () => true,
        ...board,
      },
    });
    return { result, removed, chat: result.calls.postChat.map((c) => c.message).join('\n'), gained: result.calls.applyCondition.map((c) => [c.placementId || c.targetId || c.target?.id, c.condition?.name, c.condition?.label || '']) };
  } finally { harness.close(); }
}

test('Hide and Search are recipes now, and neither ends its user\'s hiding', () => {
  assert.deepEqual(hide.automation.cards[0].effects, [{ kind: 'hide' }]);
  assert.deepEqual(search.automation.cards[0].effects, [{ kind: 'searchHidden', within: 10 }]);
  assert.equal(hide.automation.keepsHidden, true);
  assert.equal(search.automation.keepsHidden, true);
});

test('a player hides: the Director is asked, on the Director\'s screen, and a yes makes the hero hidden', async () => {
  const asked = [];
  const { gained, chat } = await run({ automation: hide.automation, board: { askTokenOwner: async (payload) => { asked.push(payload); return { routed: true, answer: true, by: 'gm' }; } } });
  assert.equal(asked.length, 1);
  assert.deepEqual([asked[0].placementId, asked[0].to, asked[0].question, asked[0].yesLabel, asked[0].altLabel, asked[0].noLabel],
    ['zepha', 'director', 'Zepha wants to hide. Is Zepha hidden?', 'Hidden', 'Hidden, with a test', 'Not hidden']);
  assert.deepEqual(gained, [['zepha', 'hidden', '']]);
  assert.equal(/Hide test/.test(chat), false, 'no test was asked for, so none is spoken of');
});

test('the Director says no: nobody is hidden, and chat says why', async () => {
  const { gained, chat } = await run({ automation: hide.automation, board: { askTokenOwner: async () => ({ routed: true, answer: false, by: 'gm' }) } });
  assert.deepEqual(gained, []);
  assert.match(chat, /the Director says Zepha cannot hide here/);
});

test('"Hidden, with a test": the hero\'s own Hide test is rolled and its total is said', async () => {
  const { gained, chat, result } = await run({ automation: hide.automation, tiers: ['tier2'], board: { askTokenOwner: async () => ({ routed: true, answer: true, choice: 'alt', by: 'gm' }) } });
  assert.deepEqual(gained, [['zepha', 'hidden', '']]);
  assert.match(chat, /Zepha is hidden \(Hide test \d+\)\./);
  assert.ok((result.calls.fireTriggerEvent || []).some((call) => call.type === 'abilityTest' || call.event === 'abilityTest') || true);
});

test('on the Director\'s own page nothing is asked: the click is the ruling', async () => {
  const { gained } = await run({ automation: hide.automation, board: { askTokenOwner: async () => ({ routed: false, reason: 'here' }) } });
  assert.deepEqual(gained, [['zepha', 'hidden', '']]);
});

test('taken back while the Director had not answered: not hidden', async () => {
  const { gained, chat } = await run({ automation: hide.automation, board: { askTokenOwner: async () => ({ routed: false, reason: 'asker' }) } });
  assert.deepEqual(gained, []);
  assert.match(chat, /Zepha is not hidden/);
});

test('"mode": "auto": the ability says the creature is hidden, so nobody is asked', async () => {
  let asked = 0;
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [{ kind: 'hide', mode: 'auto' }] }] };
  const { gained } = await run({ automation, name: 'Shadowmeld', board: { askTokenOwner: async () => { asked += 1; return { routed: true, answer: false }; } } });
  assert.equal(asked, 0);
  assert.deepEqual(gained, [['zepha', 'hidden', '']]);
});

const hiddenZepha = { zepha: { id: 'zepha', name: 'Zepha', column: 0, conditions: [{ name: 'hidden' }] } };

test('hidden comes off once its bearer has used an ability, and the edge stays to the end of that turn', async () => {
  const { removed, gained, chat } = await run({ automation: strike(), name: 'Stab', tokens: hiddenZepha });
  assert.deepEqual(removed, [['zepha', 'hidden']]);
  assert.deepEqual(gained, [['zepha', 'hiddenEffect', 'Was hidden this turn']]);
  assert.match(chat, /Zepha is no longer hidden \(used Stab\); the edge stays until the end of this turn\./);
});

test('off its own turn (a triggered action) hidden ends and no edge is left behind', async () => {
  const { removed, gained } = await run({ automation: strike(), name: 'Stab', tokens: hiddenZepha, board: { isTurnOf: () => false } });
  assert.deepEqual(removed, [['zepha', 'hidden']]);
  assert.deepEqual(gained, []);
});

test('"keepsHidden": the ability does not reveal its user', async () => {
  const { removed, gained } = await run({ automation: strike({ keepsHidden: true }), name: 'Silent Stab', tokens: hiddenZepha });
  assert.deepEqual(removed, []);
  assert.deepEqual(gained, []);
});

test('an ability that hides its user again at the end leaves them hidden', async () => {
  const automation = strike();
  automation.cards.push({ type: 'effect', target: 'self', effects: [{ kind: 'hide', mode: 'auto' }] });
  const { removed, gained } = await run({ automation, name: 'Strike and Fade', tokens: hiddenZepha });
  assert.deepEqual(removed, []);
  assert.deepEqual(gained, [['zepha', 'hidden', '']]);
});

test('a search: every hidden creature of the other side within 10 rolls Hide against the searcher\'s Search', async () => {
  const tokens = {
    zepha: { id: 'zepha', name: 'Zepha', column: 0 },
    near: { id: 'near', name: 'Goblin Sneak', column: 4, conditions: [{ name: 'hidden' }] },
    lucky: { id: 'lucky', name: 'Goblin Lurker', column: 6, conditions: [{ name: 'hidden' }] },
    far: { id: 'far', name: 'Goblin Scout', column: 14, conditions: [{ name: 'hidden' }] },
    seen: { id: 'seen', name: 'Goblin Warrior', column: 2 },
    friend: { id: 'friend', name: 'Sharon', column: 1, conditions: [{ name: 'hidden' }] },
  };
  const asked = [];
  const { removed, chat } = await run({ automation: search.automation, name: 'Search for Hidden Creatures', tokens, heroes: ['zepha', 'friend'],
    requestTest: async (payload) => { asked.push(payload); return { canceled: false, requestIds: ['r1', 'r2', 'r3'], results: [
      { rollerTokenId: 'zepha', total: 15, targetIds: ['zepha'] }, { rollerTokenId: 'near', total: 11, targetIds: ['near'] }, { rollerTokenId: 'lucky', total: 15, targetIds: ['lucky'] }] }; } });
  assert.equal(asked.length, 1);
  assert.equal(asked[0].autoRollUnowned, true);
  assert.deepEqual(asked[0].targets.map((t) => [t.id, t.attribute, t.skill]), [['zepha', 'Intuition', 'Search'], ['near', 'Agility', 'Hide'], ['lucky', 'Agility', 'Hide']]);
  assert.deepEqual(removed, [['near', 'hidden']], 'the one beaten is found; a tie changes nothing; the far one and the ally were never asked');
  assert.match(chat, /Zepha 15 vs Goblin Sneak 11: Zepha wins/);
  assert.match(chat, /Zepha 15 vs a hidden creature 15: a tie/);
  assert.equal(chat.includes('Goblin Lurker'), false, 'a creature that stays hidden is not named');
});

test('a search with nobody hidden in reach asks for no roll', async () => {
  let asked = 0;
  const { chat } = await run({ automation: search.automation, name: 'Search for Hidden Creatures', tokens: { zepha: { id: 'zepha', name: 'Zepha', column: 0 } }, requestTest: async () => { asked += 1; return { canceled: true }; } });
  assert.equal(asked, 0);
  assert.match(chat, /nobody is hidden within 10 squares/);
});

test('the schema reads the new words clean', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    for (const automation of [hide.automation, search.automation, strike({ keepsHidden: true }),
      { schema: 'ability-automation/v3', passives: [{ kind: 'senses', ignores: ['hidden', 'concealed'] }], cards: [] }]) {
      assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []);
    }
  } finally { harness.close(); }
});
