import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { bleedingCause, bleedingReason, bleedingLoss, bleedingQuestion, bleedingChatLine, bleedingOffer, bleedingOncePerUse } from '../bleeding-rules.js';
import { ownerQuestionRoute, newOwnerQuestion } from '../owner-question.js';

// Brandon, December 1, 2026: "bleading has specific rules. a character who is bleading, whenever they do one of the
// thigns bleeding causes damage for, it should automatically deal the damage after an ask (deal bleeding damage with
// the number already rolled) so they just say yes and it deals the damage or no."

const bleeding = { name: 'Bleeding', duration: { type: 'save-ends' } };

test('what costs Stamina: a main action, a triggered action, a Might or Agility roll, and nothing else', () => {
  assert.equal(bleedingCause({ actionKind: 'main' }), 'main action');
  assert.equal(bleedingCause({ actionKind: 'triggered' }), 'triggered action');
  assert.equal(bleedingCause({ actionKind: 'triggered_action' }), 'triggered action', 'a monster\'s, as its stat block names it');
  assert.equal(bleedingCause({ actionKind: 'maneuver' }), '');
  assert.equal(bleedingCause({ actionKind: 'free' }), '', 'a free triggered action, a free maneuver, no action');
  assert.equal(bleedingCause({ actionKind: 'villain' }), '');
  assert.equal(bleedingCause({ actionKind: 'maneuver', rolledWith: ['Might'] }), 'Might roll');
  assert.equal(bleedingCause({ actionKind: 'maneuver', rolledWith: ['Reason', 'A'] }), 'Agility roll', 'M and A as recipes write them');
  assert.equal(bleedingCause({ actionKind: 'free', rolledWith: ['Presence'] }), '');
  assert.equal(bleedingCause({ rolledWith: ['Agility'], test: true }), 'Agility test');
  assert.equal(bleedingCause({ rolledWith: ['Intuition'], test: true }), '');
  assert.equal(bleedingCause({}), '');
});

test('one thing done is one loss: a main action with a Might roll in it has one cause', () => {
  assert.equal(bleedingCause({ actionKind: 'main', rolledWith: ['Might', 'Agility'] }), 'main action');
});

test('a roll that may use one of two characteristics counts by the one it was made with', () => {
  // The runner hands over the characteristic whose bonus was added (the higher of the two).
  assert.equal(bleedingCause({ actionKind: 'maneuver', rolledWith: ['Reason'] }), '', '"Might or Reason", made with Reason');
  assert.equal(bleedingCause({ actionKind: 'maneuver', rolledWith: ['M'] }), 'Might roll', '"Might or Reason", made with Might');
});

test('who is bleeding: the condition, or a hero who is dying; never a dead creature', () => {
  assert.equal(bleedingReason({ conditions: [bleeding], hero: true, stamina: 12 }), 'condition');
  assert.equal(bleedingReason({ conditions: [{ name: 'slowed' }], hero: true, stamina: 12 }), '');
  assert.equal(bleedingReason({ conditions: [], hero: true, stamina: 0 }), 'dying', 'a hero at 0 is dying, and bleeding');
  assert.equal(bleedingReason({ conditions: [], hero: true, stamina: -4 }), 'dying');
  assert.equal(bleedingReason({ conditions: [bleeding], hero: true, stamina: -4 }), 'condition', 'both: still one reason, one loss');
  assert.equal(bleedingReason({ conditions: [bleeding], hero: false, stamina: 9 }), 'condition');
  assert.equal(bleedingReason({ conditions: [bleeding], hero: false, stamina: 0 }), '', 'a monster at 0 is dead');
  assert.equal(bleedingReason({ conditions: [], hero: false, stamina: 0 }), '');
  assert.equal(bleedingReason({ conditions: [bleeding], hero: false, stamina: 9, dead: true }), '');
  assert.equal(bleedingReason({ conditions: [bleeding], hero: false, stamina: null }), 'condition', 'a minion: its Stamina is its squad\'s');
  assert.equal(bleedingReason({ conditions: bleeding, hero: false, stamina: 3 }), 'condition', 'one condition, not in a list');
});

test('"can\'t be made bleeding even while dying": a dying hero under such an effect is not asked', () => {
  const shield = { name: 'hiddenEffect', hidden: true, label: 'Kinetic Shield', rider: { conditionImmunity: ['bleeding'] } };
  assert.equal(bleedingReason({ conditions: [shield], hero: true, stamina: -2 }), '');
  assert.equal(bleedingReason({ conditions: [shield, bleeding], hero: true, stamina: 5 }), 'condition', 'the condition on the token is the table\'s word');
});

test('the loss is the d6 as rolled plus the level', () => {
  assert.deepEqual(bleedingLoss({ die: 2, level: 3 }), { amount: 5, die: 2, level: 3 });
  assert.deepEqual(bleedingLoss({ die: 6, level: '1' }), { amount: 7, die: 6, level: 1 });
  assert.deepEqual(bleedingLoss({ die: 9, level: 2 }), { amount: 8, die: 6, level: 2 }, 'a d6 is 1 to 6');
  assert.deepEqual(bleedingLoss({ die: 4 }), { amount: 4, die: 4, level: 0 }, 'no level to read: the die alone');
});

test('the question has the number in it, and the chat line says what happened', () => {
  const loss = bleedingLoss({ die: 2, level: 3 });
  assert.equal(bleedingQuestion({ name: 'Sharon', loss }), 'Sharon is bleeding: lose 5 Stamina (1d6 + level 3: rolled 2)?');
  assert.equal(bleedingQuestion({ name: 'Sharon', loss, reason: 'dying' }), 'Sharon is bleeding (dying): lose 5 Stamina (1d6 + level 3: rolled 2)?');
  assert.equal(bleedingQuestion({ name: 'Goblin', loss: bleedingLoss({ die: 4 }) }), 'Goblin is bleeding: lose 4 Stamina (1d6: rolled 4, level not known)?');
  assert.equal(
    bleedingChatLine({ name: 'Sharon', loss, cause: 'main action', actionName: 'Demon Door', before: 12, after: 7 }),
    'Sharon is bleeding: loses 5 Stamina after Demon Door (main action) (1d6 + level 3: rolled 2). Stamina 12 -> 7.',
  );
  assert.equal(bleedingChatLine({ name: 'Goblin', loss, cause: 'Might test' }), 'Goblin is bleeding: loses 5 Stamina after its Might test (1d6 + level 3: rolled 2).');
  assert.doesNotMatch(bleedingChatLine({ name: 'Sharon', loss, cause: 'main action', actionName: 'Demon Door', before: 12, after: 7 }), /\n/, 'one line');
});

test('the whole decision for one thing done', () => {
  const done = { actorId: 'sharon', actionName: 'Demon Door', actionKind: 'main', rolledWith: ['Agility'] };
  const offer = bleedingOffer({ done, name: 'Sharon', conditions: [bleeding], hero: true, stamina: 12, level: 3, die: 2 });
  assert.equal(offer.cause, 'main action');
  assert.equal(offer.loss.amount, 5);
  assert.equal(offer.question, 'Sharon is bleeding: lose 5 Stamina (1d6 + level 3: rolled 2)?');
  assert.equal(bleedingOffer({ done, name: 'Sharon', conditions: [], hero: true, stamina: 12, level: 3, die: 2 }), null, 'not bleeding');
  assert.equal(bleedingOffer({ done: { ...done, actionKind: 'maneuver', rolledWith: ['Reason'] }, conditions: [bleeding], hero: true, stamina: 12 }), null, 'nothing bleeding takes Stamina for');
});

test('once for one use of an ability, however much was used inside it', () => {
  const asked = bleedingOncePerUse();
  assert.equal(asked.first('sharon', 'ug-1'), true);
  assert.equal(asked.first('sharon', 'ug-1'), false, 'a strike inside the ability, then the ability itself');
  assert.equal(asked.first('cal', 'ug-1'), true, 'another creature in the same use is asked for itself');
  assert.equal(asked.first('sharon', 'ug-2'), true, 'her next ability');
  assert.equal(asked.first('sharon', ''), true, 'with no use to name, each is its own');
  assert.equal(asked.first('sharon', ''), true);
  assert.equal(asked.first('', 'ug-3'), false, 'nobody to ask');
});

// ---------- the board: one question, the right page, Stamina that can't be stopped ----------

const board = await readFile(new URL('../board-interactions.js', import.meta.url), 'utf8');
function section(start, end) {
  const first = board.indexOf(start);
  const last = board.indexOf(end, first + start.length);
  assert.ok(first >= 0 && last > first, start);
  return board.slice(first, last);
}

function boardWith({ tokens, me = 'sharon', director = false, answers = [], ownerAnswers = [], levels = { sharon: 3 }, squads = [] } = {}) {
  const store = new Map(tokens.map((token) => [token.id, JSON.parse(JSON.stringify(token))]));
  const log = { confirms: [], sent: [], damage: [], chat: [], filed: [] };
  const deps = {
    bleedingOffer, bleedingChatLine, bleedingOncePerUse, ownerQuestionRoute, newOwnerQuestion,
    Math: { floor: Math.floor, random: () => 0.2 },   // the d6 comes up 2
    getPlacementFromStore: (id) => store.get(id) || null,
    isPlayerCharacterPlacement: (token) => Boolean(token?.owner),
    ensurePlacementHitPoints: (hp) => ({ current: hp?.current ?? '', max: hp?.max ?? '' }),
    parseHitPointNumber: (value) => (value === '' || value == null || !Number.isFinite(Number(value)) ? null : Math.trunc(Number(value))),
    getMinionSquadForPlacement: (id) => (squads.includes(id) ? { id: 'squad' } : null),
    conditionsOfToken: (token) => token?.conditions || [],
    tokenLabel: (token) => token?.name || '',
    getAutomationSheetForPlacement: async (id) => ({ hero: { level: levels[id] } }),
    getLinkedProfileUserIdForPlacement: (id) => store.get(id)?.owner || '',
    getCurrentUserId: () => me,
    isGmUser: () => director,
    askOwnerOnTheirPage: async (token, question, route) => {
      log.sent.push({ tokenId: token.id, question: question.question, title: question.title, route });
      const answer = ownerAnswers.shift();
      return answer === undefined ? { routed: false, reason: 'asker' } : { routed: true, answer, by: route.userId };
    },
    confirmBoardAction: async (message, options) => { log.confirms.push({ message, ...options }); return answers.length ? answers.shift() : true; },
    noteUndo: () => {},   // the sum kept for the History window (December 2, 2026)
    applyDamageHealToPlacement: (id, mode, amount, options) => {
      log.damage.push({ id, mode, amount, options });
      const token = store.get(id);
      const previous = Number(token.hp.current);
      token.hp.current = String(previous - amount);
      return { previous, current: previous - amount };
    },
    inCausingUndoGroup: async (groupId, label, fn) => { log.filed.push(groupId); return fn(); },
    announceToChat: (message) => log.chat.push(message),
    console,
  };
  const code = `${section('  const bleedingAsked = bleedingOncePerUse();', '  // A hit on a protected creature')}; return { offerBleedingLoss };`;
  return { ...new Function('deps', `with (deps) { ${code} }`)(deps), log, store };
}

const sharon = { id: 'sharon', name: 'Sharon', owner: 'sharon', hp: { current: '12', max: '30' }, conditions: [bleeding] };
const goblin = { id: 'goblin', name: 'Goblin', hp: { current: '9', max: '15' }, conditions: [bleeding], monster: { level: 1 } };

test('a bleeding hero finishes a main action with a Might roll: one question, Yes takes the Stamina, one chat line', async () => {
  const { offerBleedingLoss, log } = boardWith({ tokens: [sharon] });
  globalThis.vttUndoGroup = { id: 'ug-main' };
  try {
    const done = { actorId: 'sharon', actionName: 'Demon Door', actionKind: 'main', rolledWith: ['Might'] };
    assert.deepEqual(await offerBleedingLoss(done), { asked: true, lost: 5 });
    // The same use heard of again (a strike made inside it, an ability used inside it): not asked a second time.
    assert.deepEqual(await offerBleedingLoss({ ...done, actionName: 'Free Strike' }), { asked: false });
  } finally { globalThis.vttUndoGroup = null; }
  assert.deepEqual(log.confirms, [{ message: 'Sharon is bleeding: lose 5 Stamina (1d6 + level 3: rolled 2)?', title: 'Bleeding', confirmText: 'Yes', cancelText: 'No' }]);
  assert.equal(log.sent.length, 0, 'her own page: nobody else is asked');
  // Not damage with a type or a source, and the "can't drop below" floor is told to stand aside.
  assert.deepEqual(log.damage, [{ id: 'sharon', mode: 'damage', amount: 5, options: { ignoreFloor: true } }]);
  assert.deepEqual(log.filed, ['ug-main'], 'filed with the ability that caused it: one Ctrl+Z takes both back');
  assert.deepEqual(log.chat, ['Sharon is bleeding: loses 5 Stamina after Demon Door (main action) (1d6 + level 3: rolled 2). Stamina 12 -> 7.']);
});

test('No does nothing, and says nothing', async () => {
  const { offerBleedingLoss, log } = boardWith({ tokens: [sharon], answers: [false] });
  assert.deepEqual(await offerBleedingLoss({ actorId: 'sharon', actionName: 'Demon Door', actionKind: 'main' }), { asked: true, lost: 0 });
  assert.equal(log.confirms.length, 1);
  assert.deepEqual(log.damage, []);
  assert.deepEqual(log.chat, []);
});

test('nothing is asked of a creature that is not bleeding, or for something bleeding does not charge', async () => {
  const well = { ...sharon, conditions: [] };
  const { offerBleedingLoss, log } = boardWith({ tokens: [well, { ...sharon, id: 'cal', name: 'Cal', owner: 'cal' }], me: 'cal' });
  await offerBleedingLoss({ actorId: 'sharon', actionName: 'Demon Door', actionKind: 'main', rolledWith: ['Might'] });
  await offerBleedingLoss({ actorId: 'cal', actionName: 'Judgment', actionKind: 'maneuver', rolledWith: ['Presence'] });
  await offerBleedingLoss({ actorId: 'cal', actionName: 'A free triggered action', actionKind: 'free' });
  await offerBleedingLoss({ actorId: 'nobody', actionKind: 'main' });
  assert.deepEqual(log.confirms, []);
  assert.deepEqual(log.sent, []);
});

// Brandon, December 2, 2026: "A bleeding monster should be automatic."
test('a monster is not asked: the Stamina comes off by itself, with its level from its stat block', async () => {
  const { offerBleedingLoss, log } = boardWith({ tokens: [goblin], me: 'gm', director: true });
  assert.deepEqual(await offerBleedingLoss({ actorId: 'goblin', actionName: 'Spear Charge', actionKind: 'main' }), { asked: true, lost: 3 });
  assert.deepEqual(log.confirms, []);
  assert.deepEqual(log.sent, []);
  assert.deepEqual(log.damage, [{ id: 'goblin', mode: 'damage', amount: 3, options: { ignoreFloor: true } }]);
  assert.equal(log.chat[0], 'Goblin is bleeding: loses 3 Stamina after Spear Charge (main action) (1d6 + level 1: rolled 2). Stamina 9 -> 6.');

  // From a player's page (a test a hero's ability asked the goblin for): the same, and nobody is asked.
  const player = boardWith({ tokens: [goblin], me: 'sharon', ownerAnswers: [true] });
  await player.offerBleedingLoss({ actorId: 'goblin', actionName: 'Fear the Dark', rolledWith: ['Might'], test: true });
  assert.deepEqual(player.log.sent, []);
  assert.equal(player.log.confirms.length, 0);
  assert.equal(player.log.chat[0], 'Goblin is bleeding: loses 3 Stamina after Fear the Dark (Might test) (1d6 + level 1: rolled 2). Stamina 9 -> 6.');
});

test('a hero\'s question goes to that hero\'s player; taken back by the asker, it is asked here instead', async () => {
  const done = { actorId: 'sharon', actionName: 'Demon Door', actionKind: 'main' };
  const sentOn = boardWith({ tokens: [sharon], me: 'gm', director: true, ownerAnswers: [false] });
  assert.deepEqual(await sentOn.offerBleedingLoss(done), { asked: true, lost: 0 });
  assert.deepEqual(sentOn.log.sent, [{ tokenId: 'sharon', question: 'Sharon is bleeding: lose 5 Stamina (1d6 + level 3: rolled 2)?', title: 'Demon Door', route: { where: 'owner', userId: 'sharon' } }]);
  assert.equal(sentOn.log.confirms.length, 0, 'answered on her page: not asked here too');
  assert.deepEqual(sentOn.log.damage, []);

  const takenBack = boardWith({ tokens: [sharon], me: 'gm', director: true });   // "Answer it myself"
  assert.deepEqual(await takenBack.offerBleedingLoss(done), { asked: true, lost: 5 });
  assert.equal(takenBack.log.sent.length, 1);
  assert.equal(takenBack.log.confirms.length, 1, 'the same question, with the same number, here');
  assert.equal(takenBack.log.confirms[0].message, takenBack.log.sent[0].question);
});

test('a dying hero bleeds without the condition, and once with it; a monster at 0 and a dead one are not asked', async () => {
  const dying = { ...sharon, hp: { current: '-3', max: '30' }, conditions: [] };
  const a = boardWith({ tokens: [dying] });
  await a.offerBleedingLoss({ actorId: 'sharon', actionName: 'Demon Door', actionKind: 'main' });
  assert.deepEqual(a.log.confirms.map((asked) => asked.message), ['Sharon is bleeding (dying): lose 5 Stamina (1d6 + level 3: rolled 2)?']);
  assert.equal(a.log.chat[0], 'Sharon is bleeding: loses 5 Stamina after Demon Door (main action) (1d6 + level 3: rolled 2). Stamina -3 -> -8.');

  const both = boardWith({ tokens: [{ ...dying, conditions: [bleeding] }] });
  await both.offerBleedingLoss({ actorId: 'sharon', actionName: 'Demon Door', actionKind: 'main' });
  assert.equal(both.log.confirms.length, 1, 'dying and carrying the condition: one loss, not two');
  assert.equal(both.log.damage.length, 1);

  const gone = boardWith({ tokens: [{ ...goblin, hp: { current: '0', max: '15' } }, { ...goblin, id: 'ghoul', dead: true }], me: 'gm', director: true });
  await gone.offerBleedingLoss({ actorId: 'goblin', actionKind: 'main' });
  await gone.offerBleedingLoss({ actorId: 'ghoul', actionKind: 'main' });
  assert.deepEqual(gone.log.confirms, []);
});

test('a test is its own roll each time, even inside one use of somebody\'s ability', async () => {
  const { offerBleedingLoss, log } = boardWith({ tokens: [goblin], me: 'gm', director: true });
  globalThis.vttUndoGroup = { id: 'ug-tests' };
  try {
    await offerBleedingLoss({ actorId: 'goblin', actionName: 'Agility test', rolledWith: ['Agility'], test: true });
    await offerBleedingLoss({ actorId: 'goblin', actionName: 'Agility test', rolledWith: ['Agility'], test: true });
    await offerBleedingLoss({ actorId: 'goblin', actionName: 'Reason test', rolledWith: ['Reason'], test: true });
  } finally { globalThis.vttUndoGroup = null; }
  assert.equal(log.damage.length, 2, 'two Agility tests: two losses; a Reason test: none');
  assert.deepEqual(log.confirms, [], 'a monster: nobody is asked');
});

test('the board hears "actionResolved" from the runner, the monster tray, a requested test and its own free strike', async () => {
  assert.match(board, /if \(eventType === 'actionResolved'\) \{\s*offerBleedingLoss\(/);
  assert.match(section('  async function handleAutomationFreeStrikeRequest(', '  async function handleAutomationForceMoveRequest('), /offerBleedingLoss\(\{ actorId: byId, actionName: 'Free Strike', actionKind: 'main' \}\)/);
  const tray = await readFile(new URL('../monster-ability-tray.js', import.meta.url), 'utf8');
  assert.match(tray, /eventType: 'actionResolved'[^\n]*byHand: true/);
  const tests = await readFile(new URL('../requested-test-coordinator.js', import.meta.url), 'utf8');
  assert.match(tests, /eventType: 'actionResolved'[^\n]*test: true/);
});
