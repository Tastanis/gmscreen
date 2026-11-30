import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { syncHideToggle, dropHiddenCondition, skillBonusFromSkills, autoTestRoll, hasHiddenCondition } from '../hiding.js';
import { getPowerRollSuggestions, collectSenses } from '../power-roll-suggestions.js';
import { newOwnerQuestion, withOwnerAnswer, readOwnerAnswer } from '../owner-question.js';
import { buildRequestedTestUnits } from '../requested-test-coordinator.js';

// Brandon, November 29, 2026: "Hidden will be from the opposing side. They will disappear using the hide from toggle
// we already have. Turning that off will also remove the hidden condition." "For the GM it rolls them all at once if
// there are multiple creatures." "certain types of senses could literally be hide doesn't work on it. Or it doesn't
// get the bane or edge or whatever."

test('a monster that becomes hidden goes off the players\' screens; a hero stays on them', () => {
  const goblin = { id: 'g', conditions: [{ name: 'Hidden' }] };
  assert.equal(syncHideToggle(goblin, { gained: true }), true);
  assert.equal(goblin.hidden, true);
  const hero = { id: 'h', conditions: [{ name: 'hidden' }] };
  assert.equal(syncHideToggle(hero, { gained: true, isHero: true }), false);
  assert.equal(hero.hidden, undefined);
});

test('the condition ending brings the monster back; another condition ending does not', () => {
  const found = { id: 'g', hidden: true, conditions: [{ name: 'slowed' }] };
  assert.equal(syncHideToggle(found, { lost: true }), true);
  assert.equal(found.hidden, false);
  const kept = { id: 'g', hidden: true, conditions: [{ name: 'hidden' }] };
  assert.equal(syncHideToggle(kept, { lost: false }), false);
  assert.equal(kept.hidden, true);
});

test('the toggle turned off by hand ends the hidden condition and leaves the others', () => {
  const goblin = { id: 'g', hidden: false, conditions: [{ name: 'hidden' }, { name: 'slowed' }], condition: { name: 'hidden' } };
  assert.equal(dropHiddenCondition(goblin), true);
  assert.deepEqual(goblin.conditions, [{ name: 'slowed' }]);
  assert.deepEqual(goblin.condition, { name: 'slowed' });
  const only = { id: 'g', conditions: [{ name: 'hidden' }] };
  dropHiddenCondition(only);
  assert.equal(hasHiddenCondition(only), false);
  assert.equal('conditions' in only, false);
  assert.equal(dropHiddenCondition({ id: 'x', conditions: [{ name: 'prone' }] }), false);
});

test('the board uses them where conditions are put on and taken off, and at the toggle', () => {
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  assert.equal((board.match(/syncHideToggle\(target, /g) || []).length, 3, 'put on, taken off by itself, taken off by its place in the list');
  assert.match(board, /if \(!hidden\) dropHiddenCondition\(target\);/);
  assert.match(board, /payload\.to === 'director'\s*\? \(isGmUser\(\) \? \{ where: 'here' \} : \{ where: 'director', userId: DIRECTOR_USER_ID \}\)/);
});

test('a skill a hero has adds 2, and what is written beside it', () => {
  const skills = { Hide: 'Trained', Sneak: { level: 'Trained', bonus: '+1' }, Search: 'Untrained' };
  assert.equal(skillBonusFromSkills(skills, 'Hide'), 2);
  assert.equal(skillBonusFromSkills(skills, 'sneak'), 3);
  assert.equal(skillBonusFromSkills(skills, 'Search'), 0);
  assert.equal(skillBonusFromSkills(null, 'Hide'), 0);
});

test('a roll made without a window: two d10 and the bonus; a double edge is +4 on an opposed roll', () => {
  const sixes = () => 0.55; // each die a 6
  assert.deepEqual(autoTestRoll({ bonus: 2, random: sixes }), { dice: [6, 6], total: 14, tier: 'tier2', bonus: 2, edge: 0, bane: 0 });
  assert.equal(autoTestRoll({ bonus: 2, edge: 2, random: sixes }).total, 18);
  assert.equal(autoTestRoll({ bonus: 0, bane: 1, random: sixes }).total, 10);
  for (let i = 0; i < 200; i += 1) {
    const roll = autoTestRoll({});
    assert.ok(roll.dice.every((die) => die >= 1 && die <= 10));
  }
});

test('each side of an opposed test rolls its own characteristic and skill; a monster is marked to roll without a window', async () => {
  const profiles = {
    zepha: { name: 'Zepha', stats: { intuition: 1, agility: 3 }, skills: { Search: 'Trained' } },
    goblin: { name: 'Goblin', stats: { intuition: 0, agility: 2 }, skills: null },
  };
  const units = await buildRequestedTestUnits({ attribute: 'Agility', skill: 'Hide', autoRollUnowned: true, rollMode: 'individual', targets: [
    { id: 'zepha', name: 'Zepha', attribute: 'Intuition', skill: 'Search', label: 'Search test' }, { id: 'goblin', name: 'Goblin', attribute: 'Agility', skill: 'Hide' }] },
  async (id) => profiles[id], (id) => (id === 'zepha' ? 'player1' : ''));
  assert.deepEqual(units.map((u) => [u.representative.target.id, u.representative.attribute, u.representative.skill, u.representative.skillBonus, u.representative.bonus, u.representative.recipientId]), [
    ['zepha', 'Intuition', 'Search', 2, 1, 'player1'], ['goblin', 'Agility', 'Hide', 0, 2, '__gm__']]);
  const coordinator = readFileSync(new URL('../requested-test-coordinator.js', import.meta.url), 'utf8');
  assert.match(coordinator, /spec\.autoRollUnowned === true && unit\.representative\.recipientId === '__gm__' \? \{ auto: true \}/);
  assert.match(coordinator, /if \(test\.auto === true\) \{/);
});

test('a question can have a second yes, and the answer says which was pressed', () => {
  const question = newOwnerQuestion({ question: 'Is Zepha hidden?', yesLabel: 'Hidden', altLabel: 'Hidden, with a test', noLabel: 'Not hidden' });
  assert.equal(question.altLabel, 'Hidden, with a test');
  assert.equal('altLabel' in newOwnerQuestion({ question: 'Spend a Recovery?' }), false);
  const answers = withOwnerAnswer({}, question.id, { answer: true, choice: 'alt', by: 'gm' });
  assert.deepEqual(readOwnerAnswer(answers, question.id), { answer: true, by: 'gm', choice: 'alt' });
  assert.deepEqual(readOwnerAnswer(withOwnerAnswer({}, 'q', { answer: true, by: 'gm' }), 'q'), { answer: true, by: 'gm' });
});

const at = (id, column, extra = {}) => ({ id, name: id, column, row: 0, width: 1, height: 1, ...extra });
const strike = { keywords: ['Melee', 'Strike', 'Weapon'], rollEvent: 'powerRoll', actionKind: 'main', dealsDamage: true };
const suggest = (actor, target, extra = {}) => getPowerRollSuggestions({ actor, targets: [target], placements: [actor, target], getTeam: (id) => (id === actor.id ? 'a' : 'b'), context: { ...strike, targetIds: [target.id] }, ...extra });
const has = (list, id) => list.some((s) => s.id === id && s.active !== false);

test('senses are read from a monster\'s traits and a hero\'s features', () => {
  const monster = { traits: [{ name: 'Tremorsense', automation: { passives: [{ kind: 'senses', ignores: ['hidden', 'concealed'] }] } }] };
  assert.deepEqual(collectSenses(monster, null).sort(), ['concealed', 'hidden']);
  assert.deepEqual(collectSenses(null, { features: [{ title: 'Truesight', automation: { passives: [{ kind: 'senses', ignores: 'invisible' }] } }] }), ['invisible']);
  assert.deepEqual(collectSenses(null, null), []);
});

test('hidden gives its edge, but not against a creature whose senses hiding does nothing to', () => {
  const rogue = at('rogue', 0, { conditions: [{ name: 'hidden' }] });
  const guard = at('guard', 1);
  assert.equal(has(suggest(rogue, guard), 'edge-hidden'), true);
  assert.equal(has(suggest(rogue, guard, { sensesFor: (p) => (p.id === 'guard' ? ['hidden'] : []) }), 'edge-hidden'), false);
});

test('a strike into a concealing area takes the bane; senses that see through it take none', () => {
  const archer = at('archer', 0);
  const inFog = at('fogged', 1);
  const zoneTagsFor = (p) => (p.id === 'fogged' ? ['concealment'] : []);
  assert.equal(has(suggest(archer, inFog), 'bane-concealed-fogged'), false);
  const baned = suggest(archer, inFog, { zoneTagsFor });
  assert.equal(has(baned, 'bane-concealed-fogged'), true);
  assert.equal(baned.find((s) => s.id === 'bane-concealed-fogged').reason, 'Standing in an area that conceals');
  assert.equal(has(suggest(archer, inFog, { zoneTagsFor, sensesFor: (p) => (p.id === 'archer' ? ['concealed'] : []) }), 'bane-concealed-fogged'), false);
  const unseen = at('ghost', 1, { conditions: [{ name: 'invisible' }] });
  assert.equal(has(suggest(archer, unseen), 'bane-concealed-ghost'), true);
  assert.equal(has(suggest(archer, unseen, { sensesFor: () => ['invisible'] }), 'bane-concealed-ghost'), false);
});
