import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { squadForPlacement, squadPool, damageSquad, healSquad, squadMinionsAlive, describeSquadHeal } from '../minion-squads.mjs';

// Brandon, December 1, 2026: "I was trying to use heal on some minions from the sidebar heal option to heal them 15 hp
// and i just coudlnt click on them and heal them. it kept rejecting it."
//
// What refused it: applyDamageHealToPlacement returned nothing for any heal on a token in a minion squad (the book:
// minions "can't regain Stamina ... during a battle"), and the Damage/Heal tool then wrote "Unable to update hit
// points for that token." in the status line. Damage through the same tool went to the squad's pool as it should.
//
// Now the Director's hand is not refused: the heal goes into the squad's pool, up to what the minions still alive can
// hold, and one line says what the pool went from and to. An ability's healing still does nothing for minions.
//
// These run the board's own functions, lifted from the file, with the page around them stood in for.

const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
const piece = (name) => { const found = board.match(new RegExp('  (?:async )?function ' + name + '\\([\\s\\S]*?\\n  \\}')); assert.ok(found, name); return found[0]; };

const marker = { id: 'g1::goblin', monsterId: 'goblin', representativeId: 'g1', perMinionStamina: 5, maxPool: 40, initialMemberCount: 8 };
const goblin = (id, pool, more = {}) => ({ id, name: 'Goblin Spinecleaver', hp: { current: String(pool), max: '40' }, monster: { id: 'goblin', role: 'Minion Harrier', stamina: 5 }, squad: { ...marker }, ...more });
const ogre = (hp = 30) => ({ id: 'ogre', name: 'Ogre', hp: { current: String(hp), max: '60' }, monster: { id: 'ogre', role: 'Brute' } });
/** A squad of goblins (5 Stamina each, eight when it was formed) with `count` tokens on the map, and an ogre. */
const scene = (pool, count = 8, more = {}) => [ogre(), ...Array.from({ length: count }, (_, i) => goblin(`g${i + 1}`, pool, more[`g${i + 1}`] || {}))];

/** The Director's page with the Damage/Heal tool waiting for a token: `action` is what the tool is set to. */
function page({ tokens, action, inBattle = true, hideNumbers = false }) {
  const seen = { statuses: [], toasts: [], floats: [], chat: [], squadWrites: [], ordinary: [], deaths: [], timers: [] };
  const make = new Function('seen', 'tokens', 'action', 'inBattle', 'hideNumbers',
    'squadForPlacement', 'squadPool', 'damageSquad', 'healSquad', 'squadMinionsAlive', 'describeSquadHeal', `
    let pendingDamageHeal = action, lastSquadHit = null;
    const staminaHydrationSceneId = null, combatActive = inBattle, DEFAULT_HP_PLACEHOLDER = '?';
    const window = { UIKit: { toast: (text, kind) => seen.toasts.push({ text, kind }) }, setTimeout: (fn, ms) => { seen.timers.push(ms); return 1; } };
    const getActiveSceneId = () => 'scene';
    const getPlacementFromStore = (id) => tokens.find((item) => item.id === id) || null;
    const getPlacementsForActiveScene = () => tokens.slice();
    const closeHealOverflowPopup = () => {};
    const findRenderedPlacementAtPoint = (event) => event.on || null;
    const manualDamageSourceFor = () => '';
    const floatStaminaDelta = (id, amount, kind) => seen.floats.push({ id, amount, kind });
    const shouldHideEnemyHitPointValues = () => hideNumbers;
    const updateStatus = (text) => seen.statuses.push(text);
    const showConditionBanner = (text) => seen.toasts.push({ text, kind: 'banner' });
    const sendBoardChat = (message) => { seen.chat.push(message.message); return Promise.resolve(); };
    const fireSquadMinionDeaths = (squad, id, hit) => seen.deaths.push(hit.kills);
    const formatDamageTypeLabel = (type) => type, formatManualDamageAdjustment = () => '';
    // One change for the whole squad: every member token carries the pool.
    const writeSquadStateToMembers = (squad, pool) => {
      seen.squadWrites.push(pool);
      tokens.forEach((token) => { if (squad.memberIds.includes(token.id)) token.hp = { current: String(pool), max: String(squad.maxPool) }; });
    };
    // A token that is in no squad goes the ordinary way (not under test here): only noted.
    const updatePlacementById = (id) => { seen.ordinary.push(id); return null; };
    const ensurePlacementHitPoints = (hp) => hp, parseHitPointNumber = (value) => Number(value);
    const staminaFloorFor = () => 0, conditionsOfToken = () => [];
    // Damage put in by hand: weakness and immunity are worked out elsewhere; what is left goes the same road.
    const applyManualDamageToPlacement = async (id, amount) => applyDamageHealToPlacement(id, 'damage', amount);
    ${piece('tokenLabel')}
    ${piece('getMinionSquadForPlacement')}
    ${piece('readSquadCurrentPool')}
    ${piece('applyMinionSquadDamage')}
    ${piece('applyMinionSquadHealByHand')}
    ${piece('applyDamageHealToPlacement')}
    ${piece('scheduleDamageHealPromptAgain')}
    ${piece('handleDamageHealClick')}
    return {
      click: (id) => handleDamageHealClick({ preventDefault() {}, on: getPlacementFromStore(id) }),
      fromAnAbility: (id, mode, amount) => applyDamageHealToPlacement(id, mode, amount, { fireStaminaTriggers: false }),
    };`);
  return { seen, tokens, ...make(seen, tokens, action, inBattle, hideNumbers, squadForPlacement, squadPool, damageSquad, healSquad, squadMinionsAlive, describeSquadHeal) };
}
const heal = (amount) => ({ mode: 'heal', amount, damageType: '' });
const pools = (tokens) => [...new Set(tokens.filter((token) => token.squad).map((token) => token.hp.current))];

test('Heal 15, click a minion: its squad\'s pool is healed, every member shows it, and one line says from what to what', async () => {
  const director = page({ tokens: scene(20), action: heal(15) });
  await director.click('g3');
  assert.deepEqual(director.seen.squadWrites, [35]);
  assert.deepEqual(pools(director.tokens), ['35'], 'the whole squad carries the new pool');
  assert.equal(director.seen.statuses.at(-1),
    'Goblin Spinecleaver\'s squad recovers 15 Stamina: pool 20 to 35 of 40. 3 minions that had dropped are up again. (By the book, minions can\'t regain Stamina in a battle.)');
  assert.doesNotMatch(director.seen.statuses.join('\n'), /Unable to update hit points/, 'it is not refused');
  assert.deepEqual(director.seen.floats, [{ id: 'g3', amount: 15, kind: 'heal' }]);
  assert.deepEqual(director.seen.toasts, [], 'a heal that worked needs no notice besides its line');
  assert.equal(director.tokens.find((token) => token.id === 'ogre').hp.current, '30', 'nobody else is touched');
});

test('outside a fight the book has nothing to say, and the line is only the sum', async () => {
  const director = page({ tokens: scene(38), action: heal(15), inBattle: false });
  await director.click('g1');
  assert.equal(director.seen.statuses.at(-1), 'Goblin Spinecleaver\'s squad recovers 2 Stamina: pool 38 to 40 of 40, the most the 8 minions still alive can have (13 of the 15 not used).');
  assert.deepEqual(pools(director.tokens), ['40']);
});

test('already at full: nothing changes, and it is said in the status line and in a notice', async () => {
  const director = page({ tokens: scene(40), action: heal(15) });
  await director.click('g2');
  const told = 'Goblin Spinecleaver\'s squad is already at full: pool 40 of 40, the most the 8 minions still alive can have. Nothing healed.';
  assert.equal(director.seen.statuses.at(-1), told);
  assert.deepEqual(director.seen.toasts, [{ text: told, kind: 'info' }]);
  assert.deepEqual(director.seen.squadWrites, [], 'nothing is written');
  assert.deepEqual(director.seen.floats, []);
});

test('minions that have dropped and been taken off the map are not healed back', async () => {
  // Eight goblins took 22: the pool is 18, four are left standing, and the Director took the four dropped tokens off.
  const director = page({ tokens: scene(18, 4), action: heal(15) });
  await director.click('g1');
  assert.deepEqual(director.seen.squadWrites, [20]);
  assert.equal(director.seen.statuses.at(-1),
    'Goblin Spinecleaver\'s squad recovers 2 Stamina: pool 18 to 20 of 40, the most the 4 minions still alive can have (13 of the 15 not used). (By the book, minions can\'t regain Stamina in a battle.)');
  // Clicked again: full for the four that are left.
  await director.click('g2');
  assert.match(director.seen.statuses.at(-1), /is already at full: pool 20 of 40, the most the 4 minions still alive can have\. Nothing healed\./);
  assert.deepEqual(director.seen.squadWrites, [20]);
});

test('a token the Director has marked as a body does not count as alive, even clicked on itself', async () => {
  const director = page({ tokens: scene(10, 3, { g1: { dead: true }, g2: { dead: true }, g3: { dead: true } }), action: heal(15) });
  await director.click('g1');
  assert.equal(director.seen.statuses.at(-1), 'Goblin Spinecleaver\'s squad has no minions left alive (pool 10 of 40): nothing healed.');
  assert.equal(director.seen.toasts.length, 1);
  assert.deepEqual(director.seen.squadWrites, []);
});

test('where the squad\'s numbers are hidden from this page, the line gives none', async () => {
  const hidden = page({ tokens: scene(20), action: heal(15), hideNumbers: true });
  await hidden.click('g1');
  assert.equal(hidden.seen.statuses.at(-1), 'Goblin Spinecleaver\'s squad recovers 15 Stamina.');
  const full = page({ tokens: scene(40), action: heal(15), hideNumbers: true });
  await full.click('g1');
  assert.equal(full.seen.statuses.at(-1), 'Goblin Spinecleaver\'s squad has nothing more to heal.');
});

test('damage through the same tool still comes off the squad\'s pool and drops minions, as before', async () => {
  const director = page({ tokens: scene(40), action: { mode: 'damage', amount: 12, damageType: '' } });
  await director.click('g5');
  assert.deepEqual(director.seen.squadWrites, [28]);
  assert.deepEqual(pools(director.tokens), ['28']);
  assert.deepEqual(director.seen.deaths, [2]);
  assert.match(director.seen.chat[0], /Goblin Spinecleaver's squad takes 12: 2 minions drop \(6 of 8 left, squad Stamina 28\/40\)\./);
  assert.equal(director.seen.statuses.at(-1), 'Goblin Spinecleaver takes 12 damage (28/40 HP remaining).');
  assert.deepEqual(director.seen.floats, [{ id: 'g5', amount: 12, kind: 'damage' }]);
});

test('an ability\'s healing still does nothing for a minion squad (the book), and its damage still lands', () => {
  const director = page({ tokens: scene(20), action: heal(15) });
  assert.equal(director.fromAnAbility('g1', 'heal', 15), null);
  assert.equal(director.fromAnAbility('g1', 'temp', 5), null, 'nor temporary Stamina');
  assert.deepEqual(director.seen.squadWrites, []);
  assert.equal(director.fromAnAbility('g1', 'damage', 3).current, 17);
});

test('only the Damage/Heal tool says the heal is by hand', () => {
  const byHand = board.match(/applyDamageHealToPlacement\([^)]*byHand: true[^)]*\)/g) || [];
  assert.equal(byHand.length, 1);
  assert.match(piece('handleDamageHealClick'), /applyDamageHealToPlacement\(placement\.id, action\.mode, action\.amount, \{ byHand: true \}\)/);
});
