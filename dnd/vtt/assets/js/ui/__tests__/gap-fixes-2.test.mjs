import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { summonLifetime, newSummonRequest, withSummonResult, readSummonResult, summonedFields, summonsDueAt, summonsOf } from '../summons.js';
import { getPowerRollSuggestions } from '../power-roll-suggestions.js';
import { payloadPrimaryTokenId } from '../automation-trigger-predicate.js';

// Brandon, November 30, 2026: "More gaps first". The board's side of the second round of gaps.

const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');

// ---------- summoned tokens: a handle, a lifetime, removal ----------
test('a summon carries how long it stays, and the answer carries the tokens that were made', () => {
  assert.deepEqual(summonLifetime({ lasts: 'endOfEncounter', atZero: 'remove', withSummoner: true, replaces: true }), { lasts: 'encounter', atZero: 'remove', withSummoner: true, replaces: true });
  assert.deepEqual(summonLifetime({ lasts: 'forever' }), {});
  const request = newSummonRequest({ name: 'Faithful Friend', column: 4, row: 3, life: { lasts: 'turn' } }, { now: 1000 });
  assert.deepEqual(request.life, { lasts: 'turn' });
  assert.equal('life' in newSummonRequest({ name: 'Faithful Friend', column: 4, row: 3 }, { now: 1000 }), false, 'no lifetime: the request is as it was');
  const results = withSummonResult({}, request.id, { placed: 2, name: 'Faithful Friend', ids: ['a', 'b'] }, { now: 2000 });
  assert.deepEqual(readSummonResult(results, request.id), { placed: 2, missing: false, name: 'Faithful Friend', ids: ['a', 'b'] });
  assert.deepEqual(readSummonResult(withSummonResult({}, 'x', { placed: 1, name: 'Y' }, { now: 1 }), 'x'), { placed: 1, missing: false, name: 'Y' });
});

test('the token is marked with its lifetime; "turn" on the summoner\'s own turn stays through the end of it', () => {
  const fields = summonedFields({ summonerId: 'cal', summonerName: 'Cal', summonerIsHero: true, ability: 'Faithful Friend', life: { lasts: 'turn', atZero: 'remove', withSummoner: true }, duringOwnTurn: true });
  assert.equal(fields.summonLasts, 'turn');
  assert.equal(fields.summonSkipsTurnEnd, true);
  assert.equal(fields.summonGoneAtZero, true);
  assert.equal(fields.summonGoesWithSummoner, true);
  const quiet = summonedFields({ summonerId: 'cal', summonerIsHero: true });
  assert.equal('summonLasts' in quiet || 'summonGoneAtZero' in quiet || 'summonGoesWithSummoner' in quiet, false, 'nothing said: it stays until the Director removes it');
});

test('what leaves at each boundary', () => {
  const tokens = [
    { id: 'round', summonedBy: 'cal', summonLasts: 'round' },
    { id: 'enc', summonedBy: 'cal', summonLasts: 'encounter' },
    { id: 'turn-new', summonedBy: 'cal', summonLasts: 'turn', summonSkipsTurnEnd: true },
    { id: 'turn-old', summonedBy: 'cal', summonLasts: 'turn' },
    { id: 'turn-other', summonedBy: 'sharon', summonLasts: 'turn' },
    { id: 'fragile', summonedBy: 'cal', summonGoneAtZero: true },
    { id: 'bound', summonedBy: 'cal', summonGoesWithSummoner: true },
    { id: 'forever', summonedBy: 'cal' },
    { id: 'goblin', summonLasts: 'round' },
  ];
  assert.deepEqual(summonsDueAt(tokens, 'roundEnd').remove, ['round']);
  assert.deepEqual(summonsDueAt(tokens, 'combatEnd').remove, ['round', 'enc', 'turn-new', 'turn-old', 'turn-other']);
  assert.deepEqual(summonsDueAt(tokens, 'turnEnd', 'cal'), { remove: ['turn-old'], keep: ['turn-new'] });
  assert.deepEqual(summonsDueAt(tokens, 'dying', 'fragile').remove, ['fragile'], 'at 0 Stamina, when the ability says it is destroyed');
  assert.deepEqual(summonsDueAt(tokens, 'dying', 'cal').remove, ['bound'], 'its summoner is dying');
  assert.deepEqual(summonsDueAt(tokens, 'dying', 'forever').remove, [], 'a summoned creature at 0 is the Director\'s otherwise');
});

test('what an ability takes back: its summoner\'s, from that ability or of that name', () => {
  const tokens = [
    { id: 'a', name: 'Faithful Friend', summonedBy: 'cal', summonedWith: 'Faithful Friend' },
    { id: 'b', name: 'Statue of Power', summonedBy: 'cal', summonedWith: 'Statue of Power' },
    { id: 'c', name: 'Faithful Friend', summonedBy: 'sharon', summonedWith: 'Faithful Friend' },
    { id: 'd', name: 'Faithful Friend' },
  ];
  assert.deepEqual(summonsOf(tokens, { summonerId: 'cal', ability: 'faithful friend' }), ['a']);
  assert.deepEqual(summonsOf(tokens, { summonerId: 'cal' }), ['a', 'b']);
  assert.deepEqual(summonsOf(tokens, { summonerId: 'cal', name: 'Statue of Power' }), ['b']);
  assert.deepEqual(summonsOf(tokens, { summonerId: '' }), []);
});

test('the board: removal is the Director\'s page; another page marks the token; boundaries and 0 Stamina are wired', () => {
  const body = board.slice(board.indexOf('function endSummonedTokens('), board.indexOf('function createSummonedTokens('));
  assert.match(body, /if \(!isGmUser\(\)\) \{\s*wanted\.forEach\(\(id\) => updatePlacementById\(id, \(target\) => \{ target\.summonGone = true; \}\)\);/);
  assert.match(body, /type: 'placement\.remove'/);
  assert.match(body, /getPlacementFromStore\(id\)\?\.summonedBy/, 'only a summoned token is ever removed this way');
  assert.match(board, /placement\?\.summonGone === true && placement\.summonedBy/);
  assert.match(board, /\['roundEnd', 'turnEnd', 'combatEnd'\]\.includes\(eventType\)\) \{\s*try \{ endSummonsAtBoundary\(/);
  assert.match(board, /summonsDueAt\(getPlacementsForActiveScene\(\), 'dying', placementId\)/);
  assert.match(board, /dismissSummons: function \(payload\)/);
  assert.match(board, /return \{ placed, missing: false, name: template\.name, ids \};/);
});

// ---------- a standing rule for whoever is inside an aura ----------
const actor = { id: 'hero', name: 'Cal', column: 1, row: 1, width: 1, height: 1 };
const target = { id: 'goblin', name: 'Goblin', column: 2, row: 1, width: 1, height: 1 };
const strike = { rollEvent: 'powerRoll', keywords: ['Melee', 'Strike', 'Weapon'], actionKind: 'main', dealsDamage: true };
const suggest = (standing, context = strike) => getPowerRollSuggestions({ actor, targets: [target], placements: [actor, target], context,
  standingFor: (placement) => standing[placement.id] || [] });

test('inside an aura: a bane on your own rolls, an edge on rolls against you, each named for the ability', () => {
  const own = suggest({ hero: [{ label: 'Dread Presence', rules: { modifier: 'bane', side: 'own' } }] }).filter((s) => s.label === 'Dread Presence');
  assert.equal(own.length, 1);
  assert.equal(own[0].kind, 'bane');
  assert.equal(own[0].active, true);
  const against = suggest({ goblin: [{ label: 'Faerie Fire', rules: { modifier: 'doubleEdge', side: 'against' } }] }).filter((s) => s.label === 'Faerie Fire');
  assert.equal(against.length, 1);
  assert.equal(against[0].kind, 'edge');
  assert.equal(against[0].count, 2);
  assert.equal(suggest({ goblin: [{ label: 'Dread Presence', rules: { modifier: 'bane', side: 'own' } }] }).some((s) => s.label === 'Dread Presence'), false, 'the target\'s own bane is not the roller\'s');
  assert.equal(suggest({ hero: [{ label: 'Faerie Fire', rules: { modifier: 'edge', side: 'against' } }] }).some((s) => s.label === 'Faerie Fire'), false);
});

test('"appliesTo" narrows which rolls; concealment inside an aura conceals as an area does', () => {
  const tests = { hero: [{ label: 'Calm', rules: { modifier: 'edge', side: 'own', appliesTo: 'tests' } }] };
  assert.equal(suggest(tests).some((s) => s.label === 'Calm'), false, 'not on a strike');
  assert.equal(suggest(tests, { rollEvent: 'abilityTest', keywords: [] }).some((s) => s.label === 'Calm'), true);
  const withFog = suggest({ goblin: [{ label: 'Mist', rules: { concealed: true } }] });
  const without = suggest({});
  assert.ok(withFog.filter((s) => s.kind === 'bane').length > without.filter((s) => s.kind === 'bane').length, 'a strike at a creature the aura conceals takes the Concealed bane');
});

test('the board: an aura with only a standing rule is kept, read live for whoever is inside, and feeds movement and rolls', () => {
  assert.match(board, /const standing = normalizeAuraStanding\(payload\.occupants\);\s*if \(\(!effects\.length \|\| !triggers\.length\) && !hasPotency && !standing && payload.marker !== true\) return null;/);
  const rules = board.slice(board.indexOf('function auraStandingRulesFor('), board.indexOf('function automationAuraPotencyChange('));
  assert.match(rules, /getActiveAutomationAuras\(\)/);
  assert.match(rules, /isPlacementInsideAutomationAura\(owner, aura, placement\)/);
  assert.match(board, /auraStandingRulesFor\(placement\)\.forEach\(\(\{ label, rules \}\) => \{ if \(rules\.speedBonus \|\| rules\.ignoreDifficultTerrain\) take\(rules, label\); \}\);/);
  assert.match(board, /standingFor: \(placement\) => auraStandingRulesFor\(placement\)/);
});

// ---------- effects that end together; reacting to a roll ----------
test('the board: when an effect with a link ends, the others with that link end with it', () => {
  const body = board.slice(board.indexOf('function endLinkedConditions('), board.indexOf('function fireWindedAndDying('));
  assert.match(body, /const link = ended\?\.rider\?\.link;/);
  assert.match(body, /\.filter\(\(condition\) => condition\?\.rider\?\.link === link\)/);
  assert.ok((board.match(/endLinkedConditions\(placementId, /g) || []).length >= 3, 'both ways an effect is removed call it');
});

test('rollMade is the roller\'s event, and a "tierShift" on the roller is a chip', () => {
  assert.equal(payloadPrimaryTokenId('rollMade', { actorId: 'cal', targetId: 'goblin' }), 'cal');
  assert.match(board, /event === 'abilityRoll' \|\| event === 'rollMade' \|\| event === 'actionUsed'/);
  const withBuff = { ...actor, conditions: [{ name: 'hiddenEffect', label: 'Inspired Strike', rider: { type: 'rollBuff', tierShift: 1, consume: 'nextRoll' } }] };
  const chips = getPowerRollSuggestions({ actor: withBuff, targets: [target], placements: [withBuff, target], context: strike });
  const chip = chips.find((s) => s.kind === 'tiershift');
  assert.ok(chip, 'the buff shows in the roll window');
  assert.equal(chip.amount, 1);
  assert.equal(chip.label, 'Inspired Strike');
});
