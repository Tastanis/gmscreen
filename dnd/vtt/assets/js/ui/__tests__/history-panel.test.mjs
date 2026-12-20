// History (Brandon, December 2, 2026): "it will lay it out according to turns and rounds ... The previous round
// should auto collapse but be expandable. The current round should be expanded out, each turn before the current
// turn collapsed. The current turn is expanded out and every single undoable thing or track able action is listed
// there. We want to both minimize the amount of text and maximize the amount of information given. Showing the math
// and where things come from."
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rewindBoundary, layOutHistory, historyLines, countBack, joinHistory } from '../history-panel.js';
import { currentUndoTag, currentUndoTurn, noteUndo, takeUndoNotes, setUndoRoll, inUndoGroup } from '../../services/undo-client.js';

const names = { cal: 'Cal', gob: 'Goblin' };
const nameOf = (id) => names[id] || '';
const fight = (id, round, turnKey, combatantId, type, extra = {}) => ({ id, kind: 'combat', entityId: 'scene', round, turnKey, combatantId, actorId: 'GM', groupId: `op${id}`, label: '', note: '', roll: '', at: id, undone: false, before: {}, after: { type, round, combatantId: extra.who ?? combatantId, ...extra } });
const change = (id, round, turnKey, combatantId, entityId, before, after, extra = {}) => ({ id, kind: 'placement', entityId, round, turnKey, combatantId, actorId: 'cal', groupId: `g${id}`, label: '', note: '', roll: '', at: id, undone: false, before, after, ...extra });

const steps = [
  fight(1, 1, 'e|1|cal|10', 'cal', 'turn.start'),
  change(2, 1, 'e|1|cal|10', 'cal', 'gob', { hp: { current: '10', max: '10' } }, { hp: { current: '2', max: '10' } }, { groupId: 'ug-strike', label: 'Strike', roll: '2d10 4+7 +2 Might = 13 · Tier 2', note: '5 fire +3 weakness = 8' }),
  change(3, 1, 'e|1|cal|10', 'cal', 'gob', { conditions: [] }, { conditions: ['Prone'] }, { groupId: 'ug-strike', label: 'Strike' }),
  change(4, 1, 'e|1|cal|10', 'cal', 'cal', { mainActionUsedThisTurn: null }, { mainActionUsedThisTurn: true }, { groupId: 'ug-strike', label: 'Strike' }),
  change(5, 1, 'e|1|cal|10', 'cal', 'cal', { column: 1, row: 1 }, { column: 4, row: 2 }),
  fight(6, 1, 'e|1|cal|10', 'cal', 'turn.complete'),
  change(7, 1, 'e|1||', '', 'cal', { hp: { current: '30', max: '30' } }, { hp: { current: '28', max: '30' } }, { note: 'by hand: 2' }),
  fight(8, 1, 'e|1|gob|20', 'gob', 'turn.start'),
  { id: 9, kind: 'malice', entityId: 'scene', round: 1, turnKey: 'e|1|gob|20', combatantId: 'gob', actorId: 'GM', groupId: 'ug-bite', label: 'Bite', note: '', roll: '', at: 9, undone: false, before: { malice: 7 }, after: { malice: 4 } },
  change(10, 1, 'e|1|gob|20', 'gob', 'cal', { hp: { current: '28', max: '30' } }, { hp: { current: '20', max: '30' } }, { groupId: 'ug-bite', label: 'Bite' }),
  change(11, 1, 'e|1|gob|20', 'gob', 'gob', { hp: { current: '2', max: '10' } }, { hp: { current: '1', max: '10' } }, { undone: true }),
  fight(12, 1, 'e|1|gob|20', 'gob', 'turn.complete'),
  fight(13, 2, 'e|2||', '', 'round.advance', { who: null, maliceGain: 3, heroes: 1 }),
  fight(14, 2, 'e|2|cal|30', 'cal', 'turn.start'),
  { id: 15, kind: 'sheet', entityId: 'cal', round: 2, turnKey: 'e|2|cal|30', combatantId: 'cal', actorId: 'cal', groupId: 'ug-jab', label: 'Jab', note: '', roll: '', at: 15, undone: false, before: { counter: 'resource', name: 'Cal' }, after: { counter: 'resource', name: 'Cal', delta: -3 } },
  change(16, 2, 'e|2|cal|30', 'cal', 'gob', { hp: { current: '2', max: '10' } }, { hp: { current: '0', max: '10' } }, { groupId: 'ug-jab', label: 'Jab' }),
];
const now = { active: true, round: 2, combatant: 'cal', turnKey: 'e|2|cal|30' };

test('the history is laid out by round, then turn, then action', () => {
  const rounds = layOutHistory(steps, now, { nameOf });
  assert.deepEqual(rounds.map((round) => [round.round, round.current]), [[1, false], [2, true]]);
  assert.deepEqual(rounds[0].turns.map((turn) => [turn.title, turn.current, turn.count]), [['Cal', false, 2], ['Between turns', false, 1], ['Goblin', false, 1]]);
  assert.deepEqual(rounds[1].turns.map((turn) => [turn.title, turn.current]), [['Between turns', false], ['Cal', true]]);
  assert.equal(rounds[1].sum, 'Malice +3 (1 heroes + round 2)', 'where the round\'s Malice came from');
});

test('an action is one line with its roll, and its changes under it with their sums', () => {
  const strike = layOutHistory(steps, now, { nameOf })[0].turns[0].actions.find((action) => action.title === 'Strike');
  assert.equal(strike.roll, '2d10 4+7 +2 Might = 13 · Tier 2');
  assert.deepEqual(strike.lines.map((line) => [line.text, line.sum || '', line.note || '']), [
    ['Goblin −8', '10→2', '5 fire +3 weakness = 8'],
    ['Goblin +Prone', '', ''],
  ], 'the action mark on Cal is not said: the action changed other things');
  assert.equal(strike.id, 2, 'going back to it starts from its first step');
});

test('a change with no ability behind it is its own one-line action', () => {
  const [cal, between, goblin] = layOutHistory(steps, now, { nameOf })[0].turns;
  const walk = cal.actions.find((action) => action.id === 5);
  assert.deepEqual([walk.title, walk.lines.length], ['Cal moved 3', 0]);
  assert.deepEqual([between.actions[0].title, between.actions[0].sum, between.actions[0].note], ['Cal −2', '30→28', 'by hand: 2']);
  const bite = goblin.actions.find((action) => action.title === 'Bite');
  assert.deepEqual(bite.lines.map((line) => `${line.text} ${line.sum || ''}`.trim()), ['Malice −3 7→4', 'Cal −8 28→20']);
});

test('a turn beginning and ending are marks, and a step already undone is not shown', () => {
  const goblin = layOutHistory(steps, now, { nameOf })[0].turns[2];
  assert.deepEqual(goblin.actions.map((action) => [action.title, action.mark]), [["Goblin's turn began", true], ['Bite', false], ["Goblin's turn ended", true]]);
  assert.equal(goblin.backTo, 8, 'going back to the turn starts from its beginning');
});

test('a creature whose Stamina the viewer is not shown has its change shown without the totals', () => {
  const lines = historyLines(steps[1], { nameOf, hideStamina: (id) => id === 'gob' });
  assert.deepEqual([lines[0].text, lines[0].sum], ['Goblin −8', '']);
});

test('the marks the board keeps for itself are not listed: an ability that left only marks is named, marks alone are left out', () => {
  const marks = [{ maneuverUsedThisTurn: null, usedAbilities: null }, { maneuverUsedThisTurn: true, usedAbilities: null }];
  const only = layOutHistory([
    change(1, 1, 'e|1|cal|10', 'cal', 'cal', ...marks, { label: 'Aid' }),
    change(2, 1, 'e|1|cal|10', 'cal', 'cal', { pendingHeroResourcePrompts: null, scopedFlags: null }, { pendingHeroResourcePrompts: null, scopedFlags: null }),
    change(3, 1, 'e|1||', '', 'gob', { abilityLog: null }, { abilityLog: null }),
  ], now, { nameOf });
  assert.deepEqual(only[0].turns.map((turn) => turn.actions.map((action) => [action.title, action.lines.length])), [[['Aid', 0]]]);
});

test('going back says how much it undoes', () => {
  const rounds = layOutHistory(steps, now, { nameOf });
  assert.deepEqual(countBack(rounds, 8), { actions: 2, turns: 3 }, 'the Bite and the Jab; the goblin\'s turn, the round beginning, Cal\'s second turn');
  assert.deepEqual(countBack(rounds, 15), { actions: 1, turns: 1 }, 'the Jab alone, from its first step');
});

test('a save carries the sum behind it and the roll of its action', async () => {
  assert.deepEqual(currentUndoTag(), {});
  await inUndoGroup('Strike', async () => {
    setUndoRoll('2d10 4+7 = 11 · Tier 1');
    assert.deepEqual({ ...currentUndoTag(), undoGroup: 'x' }, { undoGroup: 'x', undoLabel: 'Strike', undoRoll: '2d10 4+7 = 11 · Tier 1' });
  });
  // The sum is said before the change and taken by that token's Stamina save, once (a save is queued a moment
  // after the change is made: found in the sandbox, where a note set around the call never reached the save).
  noteUndo('gob', '5 fire +3 weakness = 8');
  noteUndo('cal', '');
  assert.deepEqual(takeUndoNotes(['cal', 'gob', 'other']), { gob: '5 fire +3 weakness = 8' });
  assert.deepEqual(takeUndoNotes(['gob']), {}, 'given once');
  const runtime = readFileSync(new URL('../../sync-v2/token-movement-runtime.js', import.meta.url), 'utf8');
  assert.match(runtime, /takeUndoNotes\(\(Array\.isArray\(ops\) \? ops : \[\]\)\.filter\(\(op\) => op\?\.patch && \('hp' in op\.patch \|\| 'tempStamina' in op\.patch\)\)/);
});

test('the window asks the server only when open, and the Table has the button', () => {
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../history-panel.js', import.meta.url), 'utf8');
  const embed = readFileSync(new URL('../../../../../table/vtt-embed.js', import.meta.url), 'utf8');
  // No feed of its own: read on opening and when the board changes while open (host-load rule: no new polling).
  assert.doesNotMatch(panel, /setInterval/);
  assert.match(panel, /function changed\(\) \{\s+if \(!node\) return;\s+if \(later\) clearTimeout\(later\);\s+later = setTimeout\(\(\) => \{ later = null; refresh\(\); \}, 3000\);\s+if \(timer\) return;/, 'read shortly after a change, and once more when things are still');
  assert.match(board, /boardApi\.subscribe\?\.\(\(\) => historyPanel\.changed\(\)\);/);
  assert.match(board, /action: fromStep !== null \? 'back' : whole \? 'turn' : 'step'/);
  assert.match(embed, /\{ id: 'history', t: 'History'/);
  assert.match(embed, /if \(id === 'history'\) \{ window\.vttHistory\?\.toggle\?\.\(\);/);
});

test('a rewind includes entire earlier actions crossed by late saves', () => {
  const events = ['first', 'second', 'first', 'third', 'second', 'fourth'].map((groupId, index) => ({ id: index + 1, groupId }));
  assert.equal(rewindBoundary(events, 6), 6);
  assert.equal(rewindBoundary(events, 4), 1);
  events[2].undone = true;
  assert.equal(rewindBoundary(events, 4), 2);
});

// Stress test, December 3, 2026 (ten rounds, fourteen in the fight): an open History window read its whole list again,
// some 140 KB, about four times a turn. It now asks only for what is newer than it holds.
test('an open History window is sent only what is new, and reads the whole list if the two do not add up', () => {
  const held = [{ id: 4, undone: false }, { id: 5, undone: false }, { id: 6, undone: false }];
  // Two new steps; step 4 was cleared away with its round; step 6 has been undone.
  const joined = joinHistory(held, { stamp: '8:4:1', oldest: 5, undone: [6], steps: [{ id: 7, undone: false }, { id: 8, undone: false }] });
  assert.deepEqual(joined, [{ id: 5, undone: false }, { id: 6, undone: true }, { id: 7, undone: false }, { id: 8, undone: false }]);
  assert.equal(joined[0], held[1], 'a step that has not changed is the same object');
  // A step undone here that the server has standing again is standing.
  assert.deepEqual(joinHistory([{ id: 5, undone: true }], { stamp: '5:1:0', oldest: 5, undone: [], steps: [] }), [{ id: 5, undone: false }]);
  // A step sent twice is listed once.
  assert.deepEqual(joinHistory([{ id: 5, undone: false }], { stamp: '5:1:0', oldest: 5, undone: [], steps: [{ id: 5, undone: false }] }), [{ id: 5, undone: false }]);
  // Not the server's count (a step this page never had): the whole list is to be read.
  assert.equal(joinHistory([{ id: 5, undone: false }], { stamp: '9:4:0', oldest: 5, undone: [], steps: [{ id: 9, undone: false }] }), null);
  const panel = readFileSync(new URL('../history-panel.js', import.meta.url), 'utf8');
  assert.match(panel, /result = joined \? \{ \.\.\.result, steps: joined \} : await load\('', 0\);/);
  const store = readFileSync(new URL('../../../../lib/SyncV2Store.php', import.meta.url), 'utf8');
  assert.match(store, /\$from \? \$this->undoJournal\(\)->after\(\$sceneId, \$from\) : \$this->undoJournal\(\)->history\(\$sceneId\)/);
  // A player's list depends on what is hidden from them now, so a player is always sent their whole list.
  assert.match(readFileSync(new URL('../../../../api/v2/undo.php', import.meta.url), 'utf8'), /if \(!\$isGm\) unset\(\$request\['from'\]\);/);
});

// Stress test, December 3, 2026: a heal and a condition made just before End Turn were listed under "Between turns"
// (a change is shown at once and saved behind, so the End Turn reached the server first).
test('a change says whose turn it was made in, and is listed in that turn before the turn ending', () => {
  assert.deepEqual(currentUndoTurn(), {}, 'no board, no turn');
  globalThis.vttUndoTurn = () => ({ round: 3, combatantId: 'gob' });
  try {
    assert.deepEqual(currentUndoTurn(), { undoTurn: { round: 3, combatantId: 'gob' } });
    assert.deepEqual(currentUndoTag(), { undoTurn: { round: 3, combatantId: 'gob' } }, 'it goes with every change, in an ability or not');
    globalThis.vttUndoTurn = () => null;
    assert.deepEqual(currentUndoTurn(), {}, 'between turns: nothing');
    globalThis.vttUndoTurn = () => { throw new Error('no'); };
    assert.deepEqual(currentUndoTurn(), {});
  } finally { delete globalThis.vttUndoTurn; }
  const turn = { round: 3, combatantId: 'gob', turnKey: 'e|3|gob|1' };
  const rounds = layOutHistory([
    { id: 1, kind: 'combat', ...turn, before: {}, after: { type: 'turn.start', combatantId: 'gob' } },
    { id: 2, kind: 'combat', ...turn, before: {}, after: { type: 'turn.complete', combatantId: 'gob' } },
    // Saved after the turn ended, filed in it by the server.
    { id: 3, kind: 'placement', entityId: 'cal', ...turn, before: { hp: { current: '10', max: '30' } }, after: { hp: { current: '6', max: '30' } } },
  ], { round: 3, turnKey: '' }, { nameOf: (id) => names[id] || id });
  assert.equal(rounds[0].turns.length, 1, 'one block for the turn, none between turns');
  assert.deepEqual(rounds[0].turns[0].actions.map((action) => action.id), [1, 3, 2], 'the turn ending is said last');
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /globalThis\.vttUndoTurn = \(\) => \(combatActive && activeCombatantId\s+\? \{ round: combatRound, combatantId: getRepresentativeIdFor\(activeCombatantId\) \|\| activeCombatantId \} : null\);/);
  const runtime = readFileSync(new URL('../../sync-v2/token-movement-runtime.js', import.meta.url), 'utf8');
  assert.match(runtime, /if \(move && typeof move === 'object' && !turnWhenMade\.has\(move\)\) turnWhenMade\.set\(move, currentUndoTag\(\)\);/, 'movement captures the turn and action together');
  // End Turn is not made to wait for saves (speed first): the server files a late change in the turn it names.
  assert.doesNotMatch(runtime, /TURN_CHANGES/);
  assert.match(readFileSync(new URL('../../../../lib/SyncV2Store.php', import.meta.url), 'utf8'), /turnJustEnded\(\$sceneId, \$moment\['encounter'\], \$round, \$combatant, \$now - UndoJournal::LATE_MS\) \?\? \$moment/);
});

// Brandon, December 3, 2026: "did you test groups of like minions and stuff like that to make sure they all pop back
// correctly when you go back in the history?" A dropped minion the Director took off the map did not come back: taking
// a token off, or putting one on, was not a step at all.
test('a token taken off or put on the map is a step, and a squad hit is said once', () => {
  const turn = { round: 1, combatantId: 'cal', turnKey: 'e|1|cal|1' };
  const pool = (id, stepId, note = '') => ({ id: stepId, kind: 'placement', entityId: id, groupId: 'blast', label: '', ...turn, note,
    before: { hp: { current: '14', max: '56' } }, after: { hp: { current: '7', max: '56' } } });
  const rounds = layOutHistory([
    pool('m1', 1), pool('m2', 2, '7 fire'), pool('m3', 3),
    { id: 4, kind: 'token', entityId: 'm1', groupId: 'off', ...turn, before: { name: 'Rootgnawer' }, after: { name: 'Rootgnawer', change: 'removed' } },
    { id: 5, kind: 'token', entityId: 'imp', groupId: 'on', ...turn, before: { name: 'Imp' }, after: { name: 'Imp', change: 'added' } },
  ], { round: 1 }, { nameOf: (id) => ({ m2: 'Rootgnawer', m3: 'Rootgnawer', imp: 'Imp' }[id] || '') });
  const actions = rounds[0].turns[0].actions;
  // m1 is off the board and has no name there: the step that took it off kept it, so the hit still names it.
  assert.deepEqual(actions.map((action) => [action.title, action.sum || '', action.note || '']), [
    ['Rootgnawer ×3 −7', '14→7', '7 fire'], ['Rootgnawer taken off the map', '', ''], ['Imp put on the map', '', '']]);
  assert.deepEqual(historyLines({ kind: 'token', entityId: 'x', before: {}, after: { change: 'removed' } }).map((line) => line.text), ['A token taken off the map']);
  const store = readFileSync(new URL('../../../../lib/SyncV2Store.php', import.meta.url), 'utf8');
  assert.match(store, /\['name' => \(string\) \(\$current\['name'\] \?\? ''\), 'change' => 'removed', 'hidden' => \$this->placementIsHidden\(\$current\)\], 'token'\];/, 'kept whole when taken off');
  assert.match(store, /\$actions\[\] = \['kind' => 'add', 'sceneId' => \$sceneId, 'placementId' => \(string\) \$id, 'placement' => \$working\[\$id\]\];/, 'and put back by going back');
  // A player's list has nothing of a token that was hidden when it came or went.
  assert.match(readFileSync(new URL('../../../../api/v2/undo.php', import.meta.url), 'utf8'), /if \(\$step\['kind'\] === 'token'\) return empty\(\$step\['unseen'\]\);/);
});
