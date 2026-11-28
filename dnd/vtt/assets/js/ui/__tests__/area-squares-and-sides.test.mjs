// Two things the Elementalist's areas needed (November 26, 2026):
//  - "fire damage equal to your Reason score for each square of the area they start their turn in or enter" (Wall of Fire)
//  - "the ground beneath the area is difficult terrain for enemies" (Unquiet Ground, O Flower Aid): it slowed everyone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { countPersistentZoneSquares } from '../persistent-zone-geometry.js';
import { abilityTerrainZones, zoneCostFor, sideOf } from '../terrain-zones.mjs';

import { createAbilityAutomationHarness } from '../../../../../character_sheet/ability-automation/__tests__/support/automation-harness.mjs';
const read = (relative) => readFileSync(new URL(relative, import.meta.url), 'utf8');

test('a creature is counted in each square of the area it stands in, and in one at least', () => {
  const wall = { levelId: 'level-0', squares: [{ column: 4, row: 4 }, { column: 5, row: 4 }, { column: 6, row: 4 }, { column: 6, row: 5 }] };
  const at = (column, row, size = 1) => ({ column, row, width: size, height: size, levelId: 'level-0' });
  assert.equal(countPersistentZoneSquares(wall, at(5, 4)), 1, 'a size 1 creature in the wall: one square');
  assert.equal(countPersistentZoneSquares(wall, at(5, 4, 2)), 3, 'a size 2 creature over a corner of it: three');
  assert.equal(countPersistentZoneSquares(wall, at(9, 9)), 1, 'it passed through and ended outside: it entered one');
  const cube = { levelId: 'level-0', template: { column: 2, row: 2, width: 3, height: 3 } };
  assert.equal(countPersistentZoneSquares(cube, at(3, 3, 2)), 4);
  assert.equal(countPersistentZoneSquares(cube, at(4, 4, 2)), 1, 'only its corner square is in the cube');
});

test('the board multiplies a per-square damage by those squares, and only that', () => {
  const board = read('../board-interactions.js');
  assert.match(board, /squaresFor: \(target\) => countPersistentZoneSquares\(zone, getPlacementFromStore\(target\.id\) \|\| target\),/);
  assert.match(board, /squares: effect\.perSquare && typeof squaresFor === 'function' \? squaresFor\(target\) : 1,/);
  assert.match(board, /const squares = effect\.perSquare \? Math\.max\(1, Math\.trunc\(Number\(markContext\.squares\) \|\| 1\)\) : 1;\s*return Math\.max\(0, \(baseAmount \+ diceAmount \+ \(attrBonus \* multiplier\) \+ markBonus\) \* squares\);/);
});

const zepha = (terrainFor) => ({ id: 'zepha', team: 'ally', persistentZones: [{ id: 'z1', abilityName: 'Unquiet Ground', terrainCost: 2, ...(terrainFor ? { terrainFor } : {}), template: { column: 4, row: 4, width: 2, height: 2 } }] });

test('difficult terrain for enemies slows the other side only', () => {
  const [forEnemies] = abilityTerrainZones([zepha('enemies')]);
  assert.deepEqual(forEnemies.onlyFor, { side: 'enemies', team: 'ally' });
  assert.equal(zoneCostFor(forEnemies, null, { id: 'guard', team: 'enemy' }), 2, 'an enemy of whoever made it pays');
  assert.equal(zoneCostFor(forEnemies, null, { id: 'sharon', team: 'ally' }), 1, 'an ally walks it as plain ground');
  assert.equal(zoneCostFor(forEnemies, null, { id: 'zepha', team: 'ally' }), 1, 'and so does whoever made it');
  assert.equal(zoneCostFor(forEnemies, null, null), 2, 'with nobody to judge, it costs');
  // A monster's own area "difficult for enemies" slows the heroes.
  const [monsters] = abilityTerrainZones([{ ...zepha('enemies'), team: 'enemy' }]);
  assert.equal(zoneCostFor(monsters, null, { team: 'ally' }), 2);
  assert.equal(zoneCostFor(monsters, null, { team: 'enemy' }), 1);
  const [forAllies] = abilityTerrainZones([zepha('allies')]);
  assert.equal(zoneCostFor(forAllies, null, { team: 'ally' }), 2);
  assert.equal(zoneCostFor(forAllies, null, { team: 'enemy' }), 1);
  // Unsaid: everyone, as before. And a mover that ignores difficult terrain still does.
  const [everyone] = abilityTerrainZones([zepha()]);
  assert.equal(everyone.onlyFor, undefined);
  assert.equal(zoneCostFor(everyone, null, { team: 'ally' }), 2);
  assert.equal(zoneCostFor(forEnemies, { all: true, tags: new Set() }, { team: 'enemy' }), 1);
  assert.equal(sideOf({ team: 'enemy' }), 'enemy');
  assert.equal(sideOf({}), 'ally');
});

test('the recipe carries both, and both survive being saved and read again', async () => {
  const harness = await createAbilityAutomationHarness({});
  const validate = (automation) => harness.validateAutomation(automation, { strict: false });
  const automation = { schema: 'ability-automation/v3', keywords: ['Area', 'Fire', 'Magic'], cards: [
    { type: 'target', name: 'wall', mode: 'area', shape: 'wall', length: 10, distance: { form: 'wall', value: 10, within: 10 }, predicate: 'enemy' },
    { type: 'persistent', cost: 1, resource: 'Essence', triggers: ['enter', 'occupantTurnStart'], difficultTerrain: true, terrainFor: 'enemies',
      effects: [{ kind: 'damage', amount: 0, attribute: 'Reason', damageType: 'fire', perSquare: true }] }] };
  const once = validate(automation);
  const block = once.normalized.cards[1];
  assert.equal(block.effects[0].perSquare, true);
  assert.deepEqual([block.terrainCost, block.terrainFor], [2, 'enemies']);
  const twice = validate(once.normalized).normalized.cards[1];
  assert.equal(twice.effects[0].perSquare, true);
  assert.deepEqual([twice.terrainCost, twice.terrainFor], [2, 'enemies']);
  // "for enemies" means nothing without the difficult terrain it is about.
  const plain = validate({ ...automation, cards: [automation.cards[0], { type: 'persistent', terrainFor: 'enemies', effects: [] }] }).normalized.cards[1];
  harness.close();
  assert.equal(plain.terrainFor, undefined);
  assert.match(read('../../../../../character_sheet/ability-automation/runner.js'), /\.\.\.\(block\.terrainFor \? \{ terrainFor: block\.terrainFor \} : \{\}\),/);
  assert.match(read('../board-interactions.js'), /payload\.terrainFor === 'enemies' \|\| payload\.terrainFor === 'allies' \? \{ terrainFor: payload\.terrainFor \} : \{\}/);
  assert.match(read('../terrain-zones-overlay.js'), /zoneCostFor\(zone, waiver, actor\)/);
});
