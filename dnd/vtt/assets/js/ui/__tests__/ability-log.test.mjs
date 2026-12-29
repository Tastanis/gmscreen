import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abilityLogEntry, withAbilityLogEntry, abilityLogSince, describeAbilityLogEntry, createAbilityLogGuard, ABILITY_LOG_KEEP } from '../ability-log.js';

test('a recorded strike carries only a catalog pointer and printed cost for this encounter', () => {
  const strike = { keywords: ['Strike'], cost: '5 Essence', catalogId: 'elementalist-1', automation: { cards: [1,2] } };
  const entry = abilityLogEntry(strike, { encounterId: 'fight', round: 2 });
  assert.equal(entry.catalogId, strike.catalogId);
  assert.equal(entry.cost, '5 Essence');
  assert.equal(entry.encounterId, 'fight');
  assert.equal(entry.automation, undefined);
  assert.equal(abilityLogEntry({ ...strike, keywords: ['Area'] }, { encounterId: 'fight' }).cost, undefined);
});

// Brandon, November 25, 2026: "there was no memory of what ability had just been done". Each ability that goes off in a
// fight writes one short entry on its user's token, which every page reads.

const slam = (extra = {}) => abilityLogEntry({
  id: 'ug-1', name: 'Brutal Slam', actionId: 'a1', kind: 'main', keywords: ['Melee', 'Strike', 'Weapon'],
  targets: ['goblin', 'goblin', ''], roll: { total: 14, tier: 'tier2' }, damage: 8, damageTo: { goblin: 8, nobody: 0 }, moved: { goblin: 3 },
  spent: [{ resource: 'Ferocity', spent: 3 }, { resource: 'Ferocity', amount: 0 }], ...extra,
}, { round: 2, turn: 'frunk', now: 5000 });

test('an entry keeps what happened, tidied', () => {
  assert.deepEqual(slam(), {
    id: 'ug-1', name: 'Brutal Slam', actionId: 'a1', kind: 'main', keywords: ['melee', 'strike', 'weapon'],
    targets: ['goblin'], roll: { total: 14, tier: 'tier2' }, damage: 8, damageTo: { goblin: 8 }, moved: { goblin: 3 },
    spent: [{ resource: 'Ferocity', amount: 3 }], reaction: false, round: 2, turn: 'frunk', at: 5000,
  });
});

test('no roll, nothing dealt: still an entry', () => {
  const entry = abilityLogEntry({ name: 'Black Ash Teleport', kind: 'maneuver' }, { round: 1, turn: 'sharon', now: 9 });
  assert.equal(entry.roll, undefined);
  assert.equal(entry.damage, 0);
  assert.deepEqual(entry.targets, []);
  assert.match(entry.id, /^ab_/);
});

test('the token keeps the last few, newest last; the same use written twice is one entry', () => {
  let log = [];
  for (let i = 0; i < ABILITY_LOG_KEEP + 3; i++) log = withAbilityLogEntry(log, slam({ id: `ug-${i}` }));
  assert.equal(log.length, ABILITY_LOG_KEEP);
  assert.equal(log[log.length - 1].id, `ug-${ABILITY_LOG_KEEP + 2}`);
  assert.equal(withAbilityLogEntry(log, slam({ id: `ug-${ABILITY_LOG_KEEP + 2}`, damage: 9 })).length, ABILITY_LOG_KEEP);
});

test('what was used this round, or this turn', () => {
  const log = [slam({ id: 'a' }), abilityLogEntry({ id: 'b', name: 'Other' }, { round: 2, turn: 'goblin' }), abilityLogEntry({ id: 'c', name: 'Old' }, { round: 1, turn: 'frunk' })];
  assert.deepEqual(abilityLogSince(log, { round: 2 }).map((e) => e.id), ['b', 'a']);
  assert.deepEqual(abilityLogSince(log, { round: 2, turn: 'frunk' }).map((e) => e.id), ['a']);
});

test('one line for a person', () => {
  assert.equal(describeAbilityLogEntry(slam()), 'Brutal Slam (tier 2, 14): 8 damage to 1 creature; moved 1 creature 3 squares; 3 Ferocity spent.');
  assert.equal(describeAbilityLogEntry(abilityLogEntry({ name: 'Hide' })), 'Hide.');
});

// Brandon, November 26, 2026: "we will have to make sure it's not overloading the system". Each entry is one more
// board change, so it gives way when the host is slow.
test('a slow answer pauses the log for a while; then it is tried again', () => {
  let clock = 0;
  const guard = createAbilityLogGuard({ slowMs: 1500, pauseMs: 30000, now: () => clock });
  assert.equal(guard.allowed(), true);
  guard.took(400);
  assert.equal(guard.allowed(), true, 'a quick answer: carry on');
  guard.took(2600);
  assert.equal(guard.allowed(), false, 'a slow answer: the next entries are left out');
  clock = 29000;
  assert.equal(guard.allowed(), false);
  clock = 30001;
  assert.equal(guard.allowed(), true, 'tried again after the pause');
  assert.deepEqual(guard.stats(), { written: 2, skipped: 2, lastMs: 2600, slowest: 2600, pausedForMs: 0 });
});

test('a refused or lost write pauses it too', () => {
  let clock = 0;
  const guard = createAbilityLogGuard({ pauseMs: 1000, now: () => clock });
  guard.failed();
  assert.equal(guard.allowed(), false);
  clock = 1001;
  assert.equal(guard.allowed(), true);
});
