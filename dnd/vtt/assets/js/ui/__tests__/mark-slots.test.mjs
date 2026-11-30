import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWhoseMatcher } from '../automation-trigger-predicate.js';

// Brandon, November 30, 2026 ("fix those 5 things"): a Tactician marks several creatures, and its marks do not
// share a slot with a Censor's judgment.

test('"a creature marked by you" is a mark of any kind the caster put there', () => {
  const tokens = {
    goblin: { id: 'goblin', marks: { mark: { sourceId: 'tactician' }, judgment: { sourceId: 'censor' } } },
    orc: { id: 'orc', marks: { mark: { sourceId: 'tactician' } } },
    ogre: { id: 'ogre', marks: {} },
  };
  const matcher = (casterId) => createWhoseMatcher({ casterId, casterTeam: 'ally', getPlacementFromStore: (id) => tokens[id] || null, getTeamForPlacementId: () => 'enemy' });
  assert.equal(matcher('tactician')('markSource', 'goblin'), true);
  assert.equal(matcher('tactician')('markSource', 'orc'), true, 'the second creature it marked');
  assert.equal(matcher('censor')('markSource', 'goblin'), true, 'the Censor\'s judgment sits beside the Tactician\'s mark');
  assert.equal(matcher('censor')('markSource', 'orc'), false);
  assert.equal(matcher('tactician')('markSource', 'ogre'), false);
});

test('the board keeps earlier marks when a recipe says so, and ends all of a source\'s marks together', () => {
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /const previousTarget = payload\.exclusivePerSource === false \|\| payload\.transfer === false \? null : getJudgedTargetForSource\(sourceId, markType\);/);
  assert.match(board, /const everyTarget = !targetId && sourceId/);
  const tactician = JSON.parse(readFileSync(new URL('../../../../../character_sheet/builder/recipes/tactician.json', import.meta.url), 'utf8'));
  const types = new Set();
  const walk = (value) => { if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === 'object') { if (value.kind === 'applyMark') types.add(value.markType); Object.values(value).forEach(walk); } };
  walk(tactician);
  assert.deepEqual([...types], ['mark'], 'the Tactician\'s marks have a slot of their own');
});
