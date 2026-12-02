import test from 'node:test';
import assert from 'node:assert/strict';

import { getPowerRollSuggestions, __testing } from '../power-roll-suggestions.js';

// Brandon, December 1, 2026: Indigo put Remote Assistance on Sharon, "then an enemy attacked sharon and the enemy got
// remote assistance on his attack." A buff that says "rolls against this creature gain an edge" can say whose rolls
// (rider.rolledBy, counted from the creature that put it there): its allies, it and its allies, or its enemies.
// Whoever bears it, the other side's roll window never has it.

const token = (id, team, column, extra = {}) => ({ id, name: id, team, column, row: 0, width: 1, height: 1, ...extra });
const against = (rolledBy, extra = {}) => ({ name: 'hiddenEffect', hidden: true, shown: true, label: 'Remote Assistance', sourceId: 'indigo',
  rider: { type: 'rollBuff', modifier: 'edge', side: 'against', appliesTo: { rollEvent: 'powerRoll' }, consume: 'nextMatchingRoll', ...(rolledBy ? { rolledBy } : {}) }, ...extra });
const context = { keywords: ['Ranged', 'Magic'], rollEvent: 'powerRoll' };

function table(condition, bearerId) {
  const all = [token('indigo', 'ally', 0), token('sharon', 'ally', 5), token('cal', 'ally', 10), token('gob', 'enemy', 15), token('orc', 'enemy', 20)];
  const byId = Object.fromEntries(all.map((item) => [item.id, item]));
  byId[bearerId].conditions = [condition];
  // What the buff gives a roll by `actorId` against `targetId`: [label, kind, ticked, how it is used up] or null.
  return (actorId, targetId, options = {}) => {
    const found = getPowerRollSuggestions({ actor: byId[actorId], targets: [byId[targetId]], placements: options.placements || all, context, ...options })
      .find((entry) => entry.id.startsWith('hidden-effect'));
    return found ? [found.label, found.kind, found.active, found.consume] : null;
  };
}
const TICKED = ['Remote Assistance', 'edge', true, 'nextMatchingRoll'];

test('"ally": on an enemy, the giver\'s allies have it ticked and named; the giver and the enemy\'s own side do not', () => {
  const roll = table(against('ally'), 'gob');
  assert.deepEqual(roll('sharon', 'gob'), TICKED);
  assert.deepEqual(roll('cal', 'gob'), TICKED);
  assert.equal(roll('indigo', 'gob'), null, 'the giver is not their own ally');
  assert.equal(roll('orc', 'gob'), null, 'a creature of the goblin\'s own side rolling against it');
  assert.equal(roll('gob', 'sharon'), null, 'and never on the bearer\'s own rolls');
});

test('"ally": on one of the giver\'s own side, an enemy that attacks the bearer is not given it', () => {
  const roll = table(against('ally'), 'sharon');
  assert.equal(roll('gob', 'sharon'), null, 'the goblin attacking Sharon');
  assert.equal(roll('orc', 'sharon'), null);
  assert.equal(roll('sharon', 'gob'), null, 'Sharon\'s own roll is not a roll against Sharon');
  assert.deepEqual(roll('cal', 'sharon'), TICKED, 'it is for the giver\'s allies\' rolls against the bearer, as the book has it');
});

test('"selfOrAlly" counts the giver too; "enemy" is for the giver\'s enemies; nothing said is anybody\'s, as before', () => {
  const mark = table(against('selfOrAlly'), 'gob');
  assert.deepEqual(mark('indigo', 'gob'), TICKED);
  assert.deepEqual(mark('sharon', 'gob'), TICKED);
  assert.equal(mark('orc', 'gob'), null);

  const shield = table({ ...against('enemy'), rider: { ...against('enemy').rider, modifier: 'bane' } }, 'sharon');
  assert.deepEqual(shield('gob', 'sharon'), ['Remote Assistance', 'bane', true, 'nextMatchingRoll']);
  assert.equal(shield('cal', 'sharon'), null);
  assert.equal(shield('indigo', 'sharon'), null);

  const anybody = table(against(''), 'sharon');
  assert.deepEqual(anybody('gob', 'sharon'), TICKED);
  assert.deepEqual(anybody('cal', 'sharon'), TICKED);
});

test('the side is the tracker\'s when the board gives one, and a giver nobody can place leaves it unticked for the table', () => {
  // The Director moved the orc to the heroes' side on the tracker: it is the giver's ally now.
  const roll = table(against('ally'), 'gob');
  const getTeam = (id) => (id === 'orc' ? 'ally' : id === 'gob' ? 'enemy' : 'ally');
  assert.deepEqual(roll('orc', 'gob', { getTeam }), TICKED);
  // The giver is hidden from this page's list of tokens: the board still knows its side.
  const hiddenGiver = ['sharon', 'gob', 'orc'].map((id) => token(id, id === 'sharon' ? 'ally' : 'enemy', 0));
  assert.deepEqual(roll('sharon', 'gob', { placements: hiddenGiver, getTeam: (id) => (id === 'gob' || id === 'orc' ? 'enemy' : 'ally') }), TICKED);
  assert.equal(roll('orc', 'gob', { placements: hiddenGiver, getTeam: (id) => (id === 'gob' || id === 'orc' ? 'enemy' : 'ally') }), null);
  // Nobody can say whose side the giver was on (no tracker, not on the scene), or the buff does not say who gave it:
  // it is offered unticked, with why, and the table decides.
  const unknown = getPowerRollSuggestions({ actor: token('sharon', 'ally', 0), targets: [token('gob', 'enemy', 5, { conditions: [against('ally')] })], placements: [], context })
    .find((entry) => entry.id.startsWith('hidden-effect'));
  assert.equal(unknown.active, false);
  assert.match(unknown.reason, /who gave it is not on the map/);
  const unsigned = table(against('ally', { sourceId: '' }), 'gob');
  assert.deepEqual(unsigned('sharon', 'gob').slice(0, 3), ['Remote Assistance', 'edge', false]);
});

test('an aura\'s rule about rolls against those inside it can be for one side too ("enemies take a bane...")', () => {
  const censor = token('cal', 'ally', 10);
  const sharon = token('sharon', 'ally', 11);
  const gob = token('gob', 'enemy', 12);
  const friend = token('zepha', 'ally', 13);
  const standingFor = (placement) => (placement.id === 'sharon' ? [{ label: 'Behold a Shield of Faith!', sourceId: 'cal', rules: { modifier: 'bane', side: 'against', rolledBy: 'enemy' } }] : []);
  const aura = (actor) => getPowerRollSuggestions({ actor, targets: [sharon], placements: [censor, sharon, gob, friend], context, standingFor })
    .filter((entry) => entry.id.startsWith('aura-vs')).map((entry) => [entry.label, entry.kind, entry.active]);
  assert.deepEqual(aura(gob), [['Behold a Shield of Faith!', 'bane', true]]);
  assert.deepEqual(aura(friend), [], 'an ally\'s roll against an ally in the aura takes no bane');
  // An aura that does not say whose: anybody's, as before.
  const open = getPowerRollSuggestions({ actor: friend, targets: [sharon], placements: [censor, sharon, gob, friend], context,
    standingFor: () => [{ label: 'Blessing of Steel', sourceId: 'cal', rules: { modifier: 'bane', side: 'against' } }] }).filter((entry) => entry.id.startsWith('aura-vs'));
  assert.equal(open.length, 1);
});

test('rollerFitsRule: true, false, or null when it cannot be told', () => {
  const { rollerFitsRule } = __testing;
  const teamOf = (id) => ({ indigo: 'ally', sharon: 'ally', gob: 'enemy' }[id] || null);
  assert.equal(rollerFitsRule('', { id: 'gob' }, 'indigo', teamOf), true);
  assert.equal(rollerFitsRule('ally', { id: 'sharon' }, 'indigo', teamOf), true);
  assert.equal(rollerFitsRule('ally', { id: 'indigo' }, 'indigo', teamOf), false);
  assert.equal(rollerFitsRule('selfOrAlly', { id: 'indigo' }, 'indigo', teamOf), true);
  assert.equal(rollerFitsRule('ally', { id: 'gob' }, 'indigo', teamOf), false);
  assert.equal(rollerFitsRule('enemy', { id: 'gob' }, 'indigo', teamOf), true);
  assert.equal(rollerFitsRule('enemy', { id: 'sharon' }, 'indigo', teamOf), false);
  assert.equal(rollerFitsRule('ally', { id: 'sharon' }, '', teamOf), null);
  assert.equal(rollerFitsRule('ally', { id: 'sharon' }, 'gone', teamOf), null);
});
