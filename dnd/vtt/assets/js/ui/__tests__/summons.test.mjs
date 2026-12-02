import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { findLibraryToken, newSummonRequest, withSummonRequest, openSummonRequests, withSummonResult, readSummonResult, summonSquares, summonedFields, isBanished } from '../summons.js';
import { createAbilityAutomationHarness } from '../../../../../character_sheet/ability-automation/__tests__/support/automation-harness.mjs';

// Brandon, November 30, 2026: a summoned creature "should just link to the token. The token has to exist, and it
// should be named the same thing." "Summoned creatures are always controlled by the summoner." Banished: "a hidden
// condition... that only shows up in the side character sheet thing... it just makes them invisible basically."

const library = [{ id: 't1', name: 'Faithful Friend', size: '1M', hp: '20' }, { id: 't2', name: 'Statue of Power' }];

test('the token is the library\'s token of the same name, in any case, and nothing else', () => {
  assert.equal(findLibraryToken(library, 'faithful  friend').id, 't1');
  assert.equal(findLibraryToken(library, 'Faithful'), null, 'a part of the name is not the name');
  assert.equal(findLibraryToken(library, ''), null);
  assert.equal(findLibraryToken(null, 'Faithful Friend'), null);
});

test('a player\'s summon is asked for on the summoner\'s token and answered there', () => {
  const request = newSummonRequest({ name: 'Faithful Friend', column: 12, row: 7, count: 2, ability: 'Faithful Friend', by: 'cal' }, { now: 1000 });
  assert.deepEqual([request.name, request.column, request.row, request.count, request.at], ['Faithful Friend', 12, 7, 2, 1000]);
  assert.equal(newSummonRequest({ name: '', column: 1, row: 1 }), null);
  assert.equal(newSummonRequest({ name: 'x', column: 'a', row: 1 }), null);
  const pending = withSummonRequest([], request);
  assert.deepEqual(openSummonRequests(pending, {}, { now: 2000 }).map((r) => r.id), [request.id]);
  const results = withSummonResult({}, request.id, { placed: 2, name: 'Faithful Friend' }, { now: 3000 });
  assert.deepEqual(openSummonRequests(pending, results, { now: 4000 }), [], 'answered: not made twice');
  assert.deepEqual(readSummonResult(results, request.id), { placed: 2, missing: false, name: 'Faithful Friend' });
  assert.equal(readSummonResult(results, 'other'), null);
  assert.deepEqual(openSummonRequests(pending, {}, { now: 1000 + 6 * 60 * 1000 }), [], 'too old: dropped');
});

test('several creatures stand beside each other; the creature is on its summoner\'s side', () => {
  assert.deepEqual(summonSquares({ column: 5, row: 5, count: 1 }), [{ column: 5, row: 5 }]);
  assert.deepEqual(summonSquares({ column: 5, row: 5, count: 3 }), [{ column: 5, row: 5 }, { column: 6, row: 5 }, { column: 5, row: 6 }]);
  assert.deepEqual(summonSquares({ column: 5, row: 5, count: 2, width: 2, height: 2 }), [{ column: 5, row: 5 }, { column: 7, row: 5 }]);
  assert.deepEqual(summonedFields({ summonerId: 'cal', summonerName: 'Cal', summonerIsHero: true, ability: 'Faithful Friend' }),
    { hidden: false, team: 'ally', combatTeam: 'ally', summonedBy: 'cal', summonedByName: 'Cal', summonedWith: 'Faithful Friend' });
  assert.equal('team' in summonedFields({ summonerId: 'lich', summonerIsHero: false }), false, 'a monster\'s summon keeps the token\'s own side');
});

test('banished is read from the effect\'s rider', () => {
  assert.equal(isBanished({ conditions: [{ name: 'hiddenEffect', label: 'Banished', rider: { type: 'banished' } }] }), true);
  assert.equal(isBanished({ conditions: [{ name: 'hiddenEffect', label: 'Banished' }] }), false);
  assert.equal(isBanished({}), false);
});

async function run({ automation, board = {}, areaTemplate = { column: 12, row: 7, width: 1, height: 1, levelId: 'level-0' } }) {
  const harness = await createAbilityAutomationHarness({});
  try {
    const result = await harness.runAutomation({ automation, action: { id: 'a', name: 'Faithful Friend' }, hero: { name: 'Cal', stats: { presence: 2 } }, heroName: 'Cal', sourcePlacement: { id: 'cal', name: 'Cal', column: 3, row: 3, width: 1 },
      attributes: { Presence: 2 }, targetSelections: [{ id: 'goblin', name: 'Goblin', placement: { id: 'goblin', name: 'Goblin' } }],
      contextOverrides: { getPlacementById: (id) => (id === 'cal' ? { id: 'cal', name: 'Cal', column: 3, row: 3, width: 1, levelId: 'level-0' } : { id, name: id }), ...board } });
    return { result, chat: result.calls.postChat.map((c) => c.message).join('\n'), put: (result.calls.applyCondition || []).map((c) => [c.placementId, c.condition]) };
  } finally { harness.close(); }
}

test('the summon asks the board for the token by name, beside the summoner when no square was picked', async () => {
  const asked = [];
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [{ kind: 'summon', name: 'Faithful Friend' }] }] };
  await run({ automation, board: { summonToken: async (payload) => { asked.push(payload); return { placed: 1, name: 'Faithful Friend' }; } } });
  assert.deepEqual(asked, [{ name: 'Faithful Friend', count: 1, column: 4, row: 3, levelId: 'level-0', summonerId: 'cal', abilityName: 'Faithful Friend' }]);
});

test('no such token, or the Director\'s page not open: chat says which', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [{ kind: 'summon', name: 'Divine Dragon' }] }] };
  assert.match((await run({ automation, board: { summonToken: async () => ({ placed: 0, missing: true, name: 'Divine Dragon' }) } })).chat, /no token named "Divine Dragon" is in the token library/);
  assert.match((await run({ automation, board: { summonToken: async () => ({ waiting: true }) } })).chat, /waiting for the Director's page to be open/);
});

test('banish puts the quiet effect on the target, not shown over its head', async () => {
  const automation = { schema: 'ability-automation/v3', cards: [
    { type: 'target', name: 'target', mode: 'token', predicate: 'enemy', count: 1, distance: { form: 'ranged', value: 10 } },
    { type: 'effect', target: 'target', effects: [{ kind: 'banish', duration: 'saveEnds' }] }] };
  const harness = await createAbilityAutomationHarness({});
  try { assert.deepEqual(harness.validateAutomation(automation, { strict: false }).issues, []); } finally { harness.close(); }
  const { put, chat } = await run({ automation });
  assert.deepEqual([put[0][0], put[0][1].name, put[0][1].label, put[0][1].rider, put[0][1].shown], ['goblin', 'hiddenEffect', 'Banished', { type: 'banished' }, undefined]);
  assert.match(chat, /Goblin is off the map until it ends/);
});

test('the board: made at once on the Director\'s page, asked for from a player\'s; banished is not drawn or hit', () => {
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /if \(isGmUser\(\)\) \{\s+const result = createSummonedTokens\(request, summoner\);/);
  assert.match(board, /updatePlacementById\(summoner\.id, \(target\) => \{ target\.pendingSummons = withSummonRequest\(target\.pendingSummons, request\); \}\);/);
  assert.match(board, /maybeFulfilSummons\(wholePlacement\);/);
  assert.match(board, /function maybeFulfilSummons\(placement\) \{[\s\S]{0,700}?if \(!isGmUser\(\) \|\| !Array\.isArray\(placement\?\.pendingSummons\)/, 'only the Director\'s page makes them');
  assert.match(board, /function buildPlacementFromTemplate\(template, column, row, size = parseTokenSize\(template\.size\)\) \{/);
  assert.match(board, /placement\.flags = \{ \.\.\.placement\.flags, hidden: false \};/, 'a library monster is built hidden; a summon is shown to the players');
  assert.match(board, /placement\.levelId = request\.levelId \|\| resolvePlacementLevelId\(summoner\)/, 'and it stands on a floor');
  assert.match(board, /if \(isBanished\(placement\)\) return true;/);
  assert.match(board, /if \(isBanished\(placement\)\) return false;/);
});
