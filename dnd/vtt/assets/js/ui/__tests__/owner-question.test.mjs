import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ownerQuestionRoute, newOwnerQuestion, ownerQuestionText, ownerQuestionWaitingText, withOwnerAnswer, readOwnerAnswer,
  OWNER_ANSWERS_KEEP, OWNER_ANSWER_MAX_AGE_MS,
} from '../owner-question.js';

// Brandon, November 25, 2026: questions "often get attributed to the wrong player instead of to who they should".
// A question about a token goes to the player who owns that token.

test('whose page asks', () => {
  assert.deepEqual(ownerQuestionRoute({ ownerUserId: 'Sharon', currentUserId: 'sharon' }), { where: 'here' }, 'her own token: asked here');
  assert.deepEqual(ownerQuestionRoute({ ownerUserId: 'sharon', currentUserId: 'zepha' }), { where: 'owner', userId: 'sharon' });
  assert.deepEqual(ownerQuestionRoute({ ownerUserId: 'sharon', currentUserId: 'gm', isDirector: true }), { where: 'owner', userId: 'sharon' }, 'the Director is not asked about a player\'s hero');
  assert.deepEqual(ownerQuestionRoute({ ownerUserId: '', currentUserId: 'gm', isDirector: true }), { where: 'here' }, 'a monster is the Director\'s');
  assert.deepEqual(ownerQuestionRoute({ ownerUserId: '', currentUserId: 'zepha' }), { where: 'director', userId: 'gm' }, 'a monster, asked from a player\'s page');
});

test('the question as it is written on the token', () => {
  const q = newOwnerQuestion({ question: ' Spend a Recovery? ', title: 'Healing Grace', askedBy: 'cal-token', askedByName: 'Cal', tokenId: 'sharon-token', tokenName: 'Sharon' }, { now: 1000 });
  assert.match(q.id, /^oq_/);
  assert.deepEqual({ ...q, id: '' }, {
    id: '', question: 'Spend a Recovery?', yesLabel: 'Yes', noLabel: 'No', title: 'Healing Grace',
    askedBy: 'cal-token', askedByName: 'Cal', tokenId: 'sharon-token', tokenName: 'Sharon', at: 1000,
  });
  assert.equal(newOwnerQuestion({ question: '  ' }), null, 'nothing to ask');
});

test('what each side reads', () => {
  const q = newOwnerQuestion({ question: 'Spend a Recovery?', title: 'Healing Grace', askedByName: 'Cal', tokenName: 'Sharon' });
  assert.equal(ownerQuestionText(q), 'Cal - Healing Grace. Sharon: Spend a Recovery?');
  assert.equal(ownerQuestionText({ ...q, question: 'Does Sharon spend a Recovery?' }), 'Cal - Healing Grace. Does Sharon spend a Recovery?', 'not named twice');
  assert.equal(ownerQuestionWaitingText(q, { where: 'owner', userId: 'sharon' }), "Waiting for Sharon's player: Spend a Recovery?");
  assert.equal(ownerQuestionWaitingText(q, { where: 'director', userId: 'gm' }), 'Waiting for the Director: Spend a Recovery?');
});

test('an answer is read only once it is there', () => {
  assert.equal(readOwnerAnswer(null, 'q1'), null);
  assert.equal(readOwnerAnswer({ q1: { at: 5 } }, 'q1'), null, 'no yes or no yet');
  const answers = withOwnerAnswer({}, 'q1', { answer: false, by: 'Sharon' }, { now: 10 });
  assert.deepEqual(readOwnerAnswer(answers, 'q1'), { answer: false, by: 'sharon' });
  assert.equal(readOwnerAnswer(answers, 'q2'), null);
});

test('old answers go as new ones are written', () => {
  let answers = {};
  for (let i = 0; i < OWNER_ANSWERS_KEEP + 4; i++) answers = withOwnerAnswer(answers, `q${i}`, { answer: true }, { now: 1000 + i });
  assert.equal(Object.keys(answers).length, OWNER_ANSWERS_KEEP);
  assert.ok(answers[`q${OWNER_ANSWERS_KEEP + 3}`], 'the newest is kept');
  assert.equal(answers.q0, undefined);
  const later = withOwnerAnswer(answers, 'fresh', { answer: true }, { now: 2000 + OWNER_ANSWER_MAX_AGE_MS });
  assert.deepEqual(Object.keys(later), ['fresh'], 'anything older than a few minutes is dropped');
});
