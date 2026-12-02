import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  newForcedMoveRecord, isForcedMoveRecord, forcedMoveRecordFresh, amendForcedMoveRecord, describeAmendedForcedMove, unplacedForcedMoveAddition,
} from '../forced-move-record.js';

// Brandon, December 1, 2026: "explosive assistance was used by zepha but the popup came up for pipa. and when zepha
// tried to use it himself a second time it didnt offer the move."
//
// What the board did: Zepha's page added his squares to Pippa's push, then wrote a question on Pippa's token ("Zepha's
// Explosive Assistance adds to your push of ... Place 3 more / Leave it there"), because the one who had made the
// move was to place them. Pippa had asked for nothing. Zepha's second click added his Reason a second time and sent
// Pippa the question again; his own page never offered the move.
//
// Now: whoever used the ability places the squares, on the page they used it from, with the sum shown while they do.
// Clicking it again while the squares are still unplaced offers the same squares, not a second addition.
//
// These run the board's own functions, lifted from the file, with the page around them stood in for.

const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
const piece = (name) => { const found = board.match(new RegExp('  (?:async )?function ' + name + '\\([\\s\\S]*?\\n  \\}')); assert.ok(found, name); return found[0]; };

const token = (id, name, column, row, more = {}) => ({ id, name, column, row, width: 1, height: 1, levelId: 'level-0', ...more });

/**
 * A page: who is looking at it, the tokens, and the fight as it stands. `pick` is what the player does with the
 * picker when it opens: a number of squares to move the creature along the row, 'skip', or 'leave' (it stays open).
 */
function page({ tokens, me = 'zepha', gm = false, round = 2, turn = 'pippa', pick = 'skip' }) {
  const seen = { banners: [], dismissed: [], pickers: [], routed: [], asked: [], statuses: [], fired: [], intervals: [] };
  const make = new Function('seen', 'tokens', 'me', 'gm', 'round', 'turn', 'pick',
    'newForcedMoveRecord', 'isForcedMoveRecord', 'forcedMoveRecordFresh', 'amendForcedMoveRecord', 'describeAmendedForcedMove', 'unplacedForcedMoveAddition', `
    let pendingAutomationMove = null;
    const combatActive = true, combatRound = round, activeCombatantId = turn;
    const window = { setInterval: (fn) => { seen.intervals.push(fn); return seen.intervals.length; }, clearInterval: () => {} };
    const console = { warn: () => {} };
    const getPlacementFromStore = (id) => tokens.find((item) => item.id === id) || null;
    const getPlacementsForActiveScene = () => tokens.slice();
    const updatePlacementById = (id, change) => { const found = getPlacementFromStore(id); if (!found) return null; change(found); return { updated: true }; };
    const awaitSuccessfulPlacementSave = async () => true;
    const normalizeProfileId = (value) => String(value || '').toLowerCase() || null;
    const getCurrentUserId = () => me;
    const isGmUser = () => gm;
    const updateStatus = (text) => seen.statuses.push(text);
    const triggerFire = (eventType, payload) => seen.fired.push({ eventType, payload });
    let banners = 0;
    const showConditionBanner = (message, options = {}) => { banners += 1; seen.banners.push({ id: banners, message, description: options.description || '', tone: options.tone }); return banners; };
    const dismissConditionBanner = (id) => seen.dismissed.push(id);
    const confirmBoardAction = async (message) => { seen.asked.push(message); return true; };
    // The old road: a question written on the mover's token for the mover's page. Nothing may take it now.
    const routeHeroicResourcePromptToOwner = (record) => { seen.routed.push(record); return true; };
    const getAutomationProfileIdForPlacement = (id) => id;
    const getLinkedProfileUserIdForPlacement = (id) => id;
    const startAutomationMoveSelection = (request) => {
      seen.pickers.push(request);
      pendingAutomationMove = { ...request, targetSnapshot: { id: request.targetPlacement.id } };
      if (pick === 'leave') return;
      pendingAutomationMove = null;
      if (pick === 'skip') { request.resolve({ skipped: true, reason: 'user-skip' }); return; }
      const moved = Math.min(Number(pick), request.effectiveDistance);
      const target = getPlacementFromStore(request.targetPlacement.id);
      target.column += moved;
      target.lastForcedMove = request.forcedRecord;
      request.resolve({ skipped: false, name: target.name, movedDistance: moved, collision: null });
    };
    ${piece('tokenLabel')}
    ${piece('getAutomationMoveVerbLabel')}
    ${piece('getAutomationMoveBaseVerb')}
    ${piece('placeAmendedForcedMove')}
    ${piece('resumeAmendedForcedMove')}
    ${piece('handleAutomationAmendForcedMoveRequest')}
    return {
      amend: (payload) => new Promise((resolve) => { handleAutomationAmendForcedMoveRequest({ detail: { payload, resolve } }); }),
      placeFromOldQuestion: (details) => placeAmendedForcedMove(details),
    };`);
  return { seen, tokens, ...make(seen, tokens, me, gm, round, turn, pick, newForcedMoveRecord, isForcedMoveRecord, forcedMoveRecordFresh, amendForcedMoveRecord, describeAmendedForcedMove, unplacedForcedMoveAddition) };
}

/** Pippa has pushed the goblin 3; its Stability 2 took 2, and it moved 1 (from column 10 to 11). `byUser`: whose page made the push. */
function afterThePush({ byUser = 'player6', by = 'pippa', byName = 'Pippa', stability = 2, movedTo = 11 } = {}) {
  const record = newForcedMoveRecord({ verb: 'push', requested: 3, stability, from: { column: 10, row: 10, levelId: 'level-0' }, by, byName, byUser, ability: 'Kinetic Shove', round: 2, turn: 'pippa' });
  return [
    token('zepha', 'Zepha', 4, 10),
    token('pippa', 'Pippa', 9, 10),
    token('ogre', 'Ogre', 9, 11),
    token('goblin', 'Goblin', movedTo, 10, { lastForcedMove: record }),
  ];
}
const useIt = (bonus = 3) => ({ targetId: 'goblin', bonus, sourcePlacement: { id: 'zepha', name: 'Zepha' }, abilityName: 'Explosive Assistance' });
const again = () => ({ resume: true, sourcePlacement: { id: 'zepha', name: 'Zepha' }, abilityName: 'Explosive Assistance' });

test('Zepha uses it on Pippa\'s push: the squares are placed on Zepha\'s page, with the sum shown, and Pippa is asked nothing', async () => {
  const zepha = page({ tokens: afterThePush(), me: 'zepha', pick: 3 });
  const answer = await zepha.amend(useIt(3));
  assert.equal(answer.applied, true);
  assert.equal(answer.placedBy, 'here');
  assert.equal(answer.placed.movedDistance, 3);
  assert.equal(answer.sentence, 'Push 3 + 3 = 6, Stability 2: moves 4; 1 moved, 3 squares to place.');
  assert.deepEqual(zepha.seen.routed, [], 'nothing is written on Pippa\'s token for her page');
  assert.deepEqual(zepha.seen.asked, [], 'and nothing is asked first: the picker opens at once');
  assert.equal(zepha.seen.pickers.length, 1);
  const picker = zepha.seen.pickers[0];
  assert.equal(picker.effectiveDistance, 3, 'Stability came off the whole move once: 6 less 2, 1 already moved');
  assert.equal(picker.verb, 'push');
  assert.equal(picker.sourcePlacement.id, 'pippa', 'in the push\'s own direction: away from Pippa, who made it');
  assert.equal(picker.targetPlacement.id, 'goblin');
  assert.deepEqual(zepha.seen.banners.map((banner) => banner.message), ['Explosive Assistance: Push 3 + 3 = 6, Stability 2: moves 4; 1 moved, 3 squares to place.']);
  assert.match(zepha.seen.banners[0].description, /Goblin: Pippa's push\. Pick where it ends, or click Skip\./);
  assert.deepEqual(zepha.seen.dismissed, [1], 'the sum goes away with the picker');
  assert.equal(zepha.tokens.find((item) => item.id === 'goblin').column, 14);
  assert.deepEqual(zepha.tokens.find((item) => item.id === 'goblin').lastForcedMove.bonuses, [{ amount: 3, by: 'zepha', byName: 'Zepha', ability: 'Explosive Assistance' }]);
  assert.equal(zepha.seen.fired[0].eventType, 'forcedMovement', 'the extra squares are not a new forced move for anybody to add to');
});

test('the push was a monster\'s, or made on the Director\'s page: still placed by whoever used the ability, on their page', async () => {
  const monsterPush = page({ tokens: afterThePush({ byUser: 'gm', by: 'ogre', byName: 'Ogre' }), me: 'zepha', pick: 3 });
  const answer = await monsterPush.amend(useIt(3));
  assert.equal(answer.placedBy, 'here');
  assert.equal(monsterPush.seen.pickers.length, 1);
  assert.equal(monsterPush.seen.pickers[0].sourcePlacement.id, 'ogre');
  assert.deepEqual(monsterPush.seen.routed, []);
  const directorRan = page({ tokens: afterThePush({ byUser: 'gm' }), me: 'zepha', pick: 3 });
  assert.equal((await directorRan.amend(useIt(3))).placedBy, 'here');
  assert.deepEqual(directorRan.seen.routed, []);
});

test('Zepha\'s player is away and the Director uses it for him: the Director places them', async () => {
  const director = page({ tokens: afterThePush(), me: 'gm', gm: true, pick: 3 });
  const answer = await director.amend(useIt(3));
  assert.equal(answer.placedBy, 'here');
  assert.equal(director.seen.pickers.length, 1);
  assert.deepEqual(director.seen.routed, []);
});

test('Stability takes all of it: said, and no picker', async () => {
  const zepha = page({ tokens: afterThePush({ stability: 9, movedTo: 10 }), me: 'zepha', pick: 3 });
  const answer = await zepha.amend(useIt(3));
  assert.equal(answer.placedBy, 'nobody');
  assert.equal(answer.remaining, 0);
  assert.equal(zepha.seen.pickers.length, 0);
  assert.deepEqual(zepha.seen.banners, []);
});

test('the picker was skipped, and he clicks the ability again: the same squares, the same sum, nothing added twice', async () => {
  const tokens = afterThePush();
  const first = page({ tokens, me: 'zepha', pick: 'skip' });
  const skipped = await first.amend(useIt(3));
  assert.equal(skipped.placed.skipped, true);
  assert.equal(tokens.find((item) => item.id === 'goblin').column, 11);

  const second = page({ tokens, me: 'zepha', pick: 3 });
  const answer = await second.amend(again());
  assert.equal(answer.resumed, true);
  assert.equal(answer.placedBy, 'here');
  assert.equal(answer.bonus, 3);
  assert.equal(answer.sentence, 'Push 3 + 3 = 6, Stability 2: moves 4; 1 moved, 3 squares to place.');
  assert.equal(second.seen.pickers[0].effectiveDistance, 3);
  assert.equal(tokens.find((item) => item.id === 'goblin').lastForcedMove.bonuses.length, 1, 'his Reason is in the move once');
  assert.equal(tokens.find((item) => item.id === 'goblin').column, 14);
  assert.deepEqual(second.seen.routed, []);

  // All placed: a third click has nothing to bring back, and is an ordinary use.
  const third = page({ tokens, me: 'zepha', pick: 3 });
  assert.deepEqual(await third.amend(again()), { applied: false, resumed: false, reason: 'nothing-unplaced' });
  assert.equal(third.seen.pickers.length, 0);
});

test('clicked again while its picker is still open: the picker is left as it is, and the status line says what to do', async () => {
  const tokens = afterThePush();
  const zepha = page({ tokens, me: 'zepha', pick: 'leave' });
  zepha.amend(useIt(3));                                   // (still waiting on the picker)
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(zepha.seen.pickers.length, 1);
  const answer = await zepha.amend(again());
  assert.equal(answer.resumed, true);
  assert.equal(answer.placedBy, 'open');
  assert.equal(zepha.seen.pickers.length, 1, 'no second picker over the first');
  assert.match(zepha.seen.statuses.at(-1), /Explosive Assistance: Push 3 \+ 3 = 6, Stability 2: moves 4; 1 moved, 3 squares to place\. Choose a destination for Goblin, or click Skip\./);
});

test('nothing is brought back for another creature\'s ability, or once the turn has moved on', async () => {
  const tokens = afterThePush();
  await page({ tokens, me: 'zepha', pick: 'skip' }).amend(useIt(3));
  const cal = page({ tokens: [...tokens, token('cal', 'Cal', 3, 3)], me: 'cal', pick: 3 });
  assert.equal((await cal.amend({ resume: true, sourcePlacement: { id: 'cal' }, abilityName: 'Explosive Assistance' })).resumed, false);
  const later = page({ tokens, me: 'zepha', turn: 'goblin', pick: 3 });
  assert.equal((await later.amend(again())).resumed, false, 'the move was in an earlier turn: the ability is then used afresh, and says so');
  assert.equal(later.seen.pickers.length, 0);
  // And the ability used afresh on a move from an earlier turn is told why there is nothing to add to.
  assert.deepEqual(await later.amend(useIt(3)), { applied: false, reason: 'earlier-turn', name: 'Goblin', bonus: 3 });
});

test('a question an unreloaded page left on a token is still asked before its picker opens', async () => {
  const tokens = afterThePush();
  await page({ tokens, me: 'zepha', pick: 'skip' }).amend(useIt(3));
  const pippa = page({ tokens, me: 'player6', pick: 3 });
  const goblin = tokens.find((item) => item.id === 'goblin');
  const result = await pippa.placeFromOldQuestion({ targetId: 'goblin', targetName: 'Goblin', recordId: goblin.lastForcedMove.id, abilityName: 'Explosive Assistance', byName: 'Zepha' });
  assert.equal(pippa.seen.asked.length, 1);
  assert.match(pippa.seen.asked[0], /Zepha's Explosive Assistance adds to your push of Goblin\./);
  assert.equal(result.movedDistance, 3);
});

test('the board no longer sends the squares to the page of whoever made the move', () => {
  const handler = piece('handleAutomationAmendForcedMoveRequest');
  assert.doesNotMatch(handler, /routeHeroicResourcePromptToOwner|placedBy: 'mover'/);
  assert.doesNotMatch(board, /eventType: 'forcedMoveAmend'/, 'no page writes that question any more');
});
