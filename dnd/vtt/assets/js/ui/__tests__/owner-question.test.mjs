import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ownerQuestionRoute, newOwnerQuestion, ownerQuestionText, ownerQuestionWaitingText, withOwnerAnswer, readOwnerAnswer, showOwnerChoices, settleOwnerQuestion,
  OWNER_ANSWERS_KEEP, OWNER_ANSWER_MAX_AGE_MS, DIRECTOR_AFTER_MS, questionIsForThisPage, questionsKeptAtRoundStart,
  withAnsweredHeroPrompt, finishResourcePrompt, heroPromptWasAnswered, HERO_PROMPT_ANSWERS_KEEP, questionAfterPopup, dismissalEndsOffer,
} from '../owner-question.js';

test('owner choices are bounded labels with a single answer and a separate hand-back button', async () => {
  assert.equal(newOwnerQuestion({ question: 'Bad', choices: [''] }), null);
  const q = newOwnerQuestion({ question: 'Consequences?', tokenName: 'Hero', choices: ['Damage', 'Healing', 'Bane'] });
  let actions, closed = 0;
  const answer = showOwnerChoices(q, {
    show(message, spec) {
      assert.match(message, /Hero/);
      actions = spec.actions;
      return 'banner';
    },
    dismiss() { closed++; }, stillOpen: () => true,
  });
  assert.deepEqual(actions.map(a => a.label), ['Damage', 'Healing', 'Bane', 'Let the GM choose']);
  actions[2].onClick();
  actions[0].onClick();
  const saved = withOwnerAnswer({}, q.id, { by: 'Player', answer: true, choice: await answer });
  assert.deepEqual(readOwnerAnswer(JSON.parse(JSON.stringify(saved)), q.id), { answer: true, by: 'player', choice: 'option-2' });
  assert.equal(closed, 1);
});

test('taking the question back dismisses the player’s banner without picking any effect', async () => {
  const q = newOwnerQuestion({ question: 'Choose', choices: ['Damage', 'Bane'] });
  let actions, closed = 0;
  const choice = await showOwnerChoices(q, {
    show(_, spec) { actions = spec.actions; return 'banner'; },
    dismiss() { closed++; }, stillOpen: () => false,
  });
  assert.equal(choice, 'defer');
  actions[0].onClick();
  assert.equal(closed, 1);
});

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

// One rule for every question that is sent to somebody: a token's open questions, an area whose time is up, a
// trigger's offer. They had a 25-second constant each.
test('whose page shows a question that was sent to somebody', () => {
  const at = 100000;
  const ask = (over, now = at + 1000) => questionIsForThisPage({ askedUserId: 'sharon', askedAt: at, currentUserId: 'zepha', ...over }, { now });
  assert.equal(ask({ currentUserId: 'Sharon' }).show, true, 'the user it was sent to');
  assert.equal(ask({}).show, false, 'another player never');
  assert.deepEqual(ask({ currentUserId: 'gm', isDirector: true }), { show: false, takeover: false, waitMs: DIRECTOR_AFTER_MS - 1000 }, 'the Director waits');
  assert.deepEqual(ask({ currentUserId: 'gm', isDirector: true }, at + DIRECTOR_AFTER_MS), { show: true, takeover: true, waitMs: null }, 'then takes it');
  assert.equal(ask({ currentUserId: 'gm', isDirector: true, claimedBy: 'sharon' }, at + 10 * DIRECTOR_AFTER_MS).show, false, 'taken up by its player: left alone');
  assert.equal(ask({ currentUserId: 'sharon', claimedBy: 'sharon' }).show, true, 'shown again after a reload');
  assert.equal(ask({ currentUserId: 'sharon', claimedBy: 'gm' }).show, false, 'the Director took it: its player no longer');
  assert.equal(ask({ askedUserId: 'gm', currentUserId: 'gm', isDirector: true }).show, true, 'sent to the Director');
  assert.equal(ask({ askedUserId: '', currentUserId: 'gm', isDirector: true }).show, true, 'sent to nobody in particular: the Director');
  assert.equal(ask({ askedUserId: '', currentUserId: 'zepha' }).show, false);
  assert.equal(ask({ currentUserId: '' }).show, false);
});

test("at a turn's end or start the Director keeps what the Director ran", () => {
  assert.deepEqual(ownerQuestionRoute({ ownerUserId: 'sharon', currentUserId: 'gm', isDirector: true, directorKeeps: true }), { where: 'here' });
  assert.deepEqual(ownerQuestionRoute({ ownerUserId: 'sharon', currentUserId: 'zepha', directorKeeps: true }), { where: 'owner', userId: 'sharon' }, "a player ended another hero's turn: that hero's player");
  assert.deepEqual(ownerQuestionRoute({ ownerUserId: '', currentUserId: 'zepha', directorKeeps: true }), { where: 'director', userId: 'gm' }, "a monster's, from a player's page");
  assert.deepEqual(ownerQuestionRoute({ ownerUserId: 'zepha', currentUserId: 'zepha', directorKeeps: true }), { where: 'here' });
});

test('a new round keeps the questions that are still wanted', () => {
  const now = 1000000;
  const records = [
    { id: 'a', eventType: 'turnStart', createdAt: now - 1000 },
    { id: 'b', eventType: 'ownerQuestion', createdAt: now - 1000 },
    { id: 'c', eventType: 'saveEnds', createdAt: now - 2000 },
    { id: 'd', eventType: 'saveEnds', createdAt: now - OWNER_ANSWER_MAX_AGE_MS - 1 },
    { id: 'e', eventType: 'auraForcedMove', createdAt: now - 1000 },
  ];
  assert.deepEqual(questionsKeptAtRoundStart(records, { now }).map((record) => record.id), ['b', 'c']);
  assert.equal(questionsKeptAtRoundStart([records[0]], { now }), null);
  assert.equal(questionsKeptAtRoundStart(null, { now }), null);
});

// December 1, 2026: Sharon started her turn, pressed Yes on "Gain 1d3 Insight?", and the Insight stayed at 1. The open
// question had been taken off her token by another page while it was open, and that was read as "already answered".
test("a new round keeps the questions asked for that round", () => {
  const now = 1000000;
  const records = [
    { id: "old", eventType: "turnStart", round: 3, timing: { round: 3 }, createdAt: now - 1000 },
    { id: "new", eventType: "turnStart", round: 4, timing: { round: 4 }, createdAt: now - 500 },
    { id: "legacy", eventType: "turnStart", round: 4, createdAt: now - 500 },
    { id: "stale", eventType: "turnStart", timing: { round: 4 }, createdAt: now - OWNER_ANSWER_MAX_AGE_MS - 1 },
  ];
  assert.deepEqual(questionsKeptAtRoundStart(records, { now, round: 4 }).map((r) => r.id), ["new", "legacy"], "a turn already started in the new round keeps its question");
  assert.equal(questionsKeptAtRoundStart(records.slice(0, 1), { now, round: 4 }), null, "last round's gain is dropped");
  assert.equal(questionsKeptAtRoundStart(records, { now }), null, "without a round, as before");
});

test("an answered hero question is known by the answered list, not by the open question being gone", () => {
  const now = 2000000;
  assert.equal(heroPromptWasAnswered(undefined, "hrp_1"), false, "open question wiped, nothing answered: the Yes still counts");
  let answered = withAnsweredHeroPrompt(null, "hrp_1", { now });
  assert.equal(heroPromptWasAnswered(answered, "hrp_1"), true, "a second page with the same question does not give it again");
  assert.equal(heroPromptWasAnswered(answered, "hrp_2"), false);
  answered = withAnsweredHeroPrompt(answered, "hrp_1", { now: now + 1 });
  assert.equal(answered.length, 1, "answering twice keeps one entry");
  for (let i = 0; i < HERO_PROMPT_ANSWERS_KEEP + 5; i += 1) answered = withAnsweredHeroPrompt(answered, "x" + i, { now: now + 10 + i });
  assert.equal(answered.length, HERO_PROMPT_ANSWERS_KEEP, "the list stays short");
  assert.equal(heroPromptWasAnswered(withAnsweredHeroPrompt([{ id: "old", at: now - OWNER_ANSWER_MAX_AGE_MS - 1 }], "y", { now }), "old"), false, "old answers age out");
  assert.equal(heroPromptWasAnswered(withAnsweredHeroPrompt(null, "", { now }), ""), false, "no id, nothing");
});

// Brandon, December 1, 2026: "some things come to the gms screen after a while, but then they dissapear from the
// players screen. This means if a player is thinking, it goes away. That isnt right. I get the do you want to do this
// popup, which is fine, but it should stay on their screen and if they do it, mine goes away, also if i say no to doing
// it it needs to stay on theres. Only if i say yes does it pull the popup away from theres."
test("only a Yes closes a question for everybody; the Director's No leaves the player's where it is", () => {
  assert.deepEqual(questionAfterPopup({ offered: true, taken: true }), { remove: true, answered: true }, "the player said Yes: gone everywhere");
  assert.deepEqual(questionAfterPopup({ offered: true, taken: true, takeover: true }), { remove: true, answered: true }, "the Director said Yes for them: gone from the player's too");
  assert.deepEqual(questionAfterPopup({ offered: true, taken: false, takeover: true }), { remove: false, answered: false }, "the Director said no: it stays on the token for the player");
  assert.deepEqual(questionAfterPopup({ offered: true, taken: false }), { remove: true, answered: false }, "the player's own Cancel takes it off, and does not kill a second window's copy");
  assert.deepEqual(questionAfterPopup({ offered: false }), { remove: true, answered: true }, "a task done here (saves, placing a move) is done");
  assert.equal(dismissalEndsOffer({ takeover: true }), false, "the Director putting his copy of an offer away leaves the player's");
  assert.equal(dismissalEndsOffer({ takeover: false }), true, "the player's own dismissal ends the asking");
  assert.equal(dismissalEndsOffer(), true);
});

test("a single answer on the latest token preserves other prompts and does not grant twice", () => {
  const token = { pendingHeroResourcePrompts: [{id:'first'}, {id:'second'}] };
  const cancelled = finishResourcePrompt(token, 'first', false);
  assert.deepEqual(cancelled, { pendingHeroResourcePrompts: [{id:'second'}] });
  const won = finishResourcePrompt({ ...token, ...cancelled }, 'first', true);
  assert.ok(heroPromptWasAnswered(won.answeredHeroResourcePrompts, 'first'));
  assert.equal(finishResourcePrompt({ ...token, ...cancelled, ...won }, 'first', true), null);
  const answer = finishResourcePrompt(token, 'first', true);
  assert.deepEqual(answer.pendingHeroResourcePrompts, [{id:'second'}]);
  assert.equal(finishResourcePrompt({ ...token, ...answer }, 'first', true), null);
});

test("the board: the Director's copy of a waiting question is not claimed, a Cancel is not an answer, and a Yes closes the others", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../board-interactions.js", import.meta.url), "utf8");
  assert.ok(src.includes("if (!claimedBy && !turn.takeover) claimPendingHeroResourcePromptRecord(placement.id, record.id, currentUserId);"), "the Director showing a player's question does not put his name on it");
  assert.ok(src.includes("runPendingHeroResourcePrompt(placement.id, record, { takeover: turn.takeover })"));
  assert.ok(src.includes("const after = questionAfterPopup({ offered: outcome.offered, taken: outcome.taken, takeover });"));
  assert.ok(src.includes("if (after.remove && !outcome.attempted) removePendingHeroResourcePromptRecord(placementId, record.id, { answered: after.answered, sceneId: outcome.sceneId });"));
  assert.ok(src.includes("if (kept && !outcome.attempted) removePendingHeroResourcePromptRecord(placement.id, kept.id, { answered: false, sceneId: outcome.sceneId });"));
  assert.ok(src.includes("target => finishResourcePrompt(target, record.id, true)"));
  assert.ok(src.includes("if (outcome?.take && !await outcome.take()) return;"), "a Yes is confirmed before the gain is saved");
  assert.ok(src.includes("}, isCurrent, { closeWhen: answeredElsewhere });"), "an open popup is put away when its question was answered Yes elsewhere");
  assert.ok(src.includes("if (dismissalEndsOffer({ takeover })) keepReadyTriggerWithoutAsking(placementId, abilityId, offerKey(snapshot));"), "a trigger's offer: the Director's dismissal leaves the player's");
  assert.ok(src.includes("promptHeroTriggerPopup(placement.id, abilityId, snapshot, profileId, { takeover: turn.takeover })"));
});

test("the board reads answers from the list and says when one is dropped", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../board-interactions.js", import.meta.url), "utf8");
  assert.equal(src.split("() => heroResourcePromptNotYetAnswered(").length - 1, 2, "both hero resource askers use the answered list");
  assert.ok(src.includes("target => finishResourcePrompt(target, recordId, answered)"));
  assert.ok(!src.includes("if (answeredElsewhere()) return;"), "a dropped Yes is never silent");
  assert.ok(src.includes("questionsKeptAtRoundStart(placement.pendingHeroResourcePrompts, { now: nowMs, round })"), "round start knows the new round");
  assert.ok(src.includes("...(questionsChanged.has(id) ? { pendingHeroResourcePrompts:"), "round start writes only the lists it changed");
  assert.ok(!src.includes("RecordStands("), "nothing decides answered-or-not from a question being gone from the token");
  assert.equal(src.split("ownerQuestionStillOpen(placementId, record, question)").length - 1, 3, "defined once, and an owner's answer and a free strike sent to the owner read the answered list");
  assert.ok(src.includes('target => settleOwnerQuestion(target, question.id, record.id, reply)'));
  assert.ok(src.includes('target => settleOwnerQuestion(target, question.id, record.id)'));
});

test('owner answers and GM takeovers settle once against the latest claim, preserving other questions', () => {
  const other = {id:'other'};
  const claimed = {pendingHeroResourcePrompts:[other,{id:'record',claimedBy:'p'}]};
  const reply = {answer:true,choice:'option-1',by:'p'};
  for (const [first,second] of [[reply,null],[null,reply]]) {
    const patch=settleOwnerQuestion(claimed,'question','record',first);
    assert.deepEqual(patch.pendingHeroResourcePrompts,[other]);
    assert.deepEqual(readOwnerAnswer(patch.questionAnswers,'question'),first);
    assert.equal(settleOwnerQuestion({...claimed,...patch},'question','record',second),null);
    for(const key of ['question','record']) assert.ok(heroPromptWasAnswered(patch.answeredHeroResourcePrompts,key));
  }
  const noLongerListed=settleOwnerQuestion({},'question','record');
  assert.equal(settleOwnerQuestion(noLongerListed,'question','record',reply),null);
});
