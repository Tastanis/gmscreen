import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describeUndoStep, undoChatLines, inUndoGroup, currentUndoTag, currentUndoCause } from '../../services/undo-client.js';
import { createAbilityAutomationHarness } from '../../../../../character_sheet/ability-automation/__tests__/support/automation-harness.mjs';

// Turn undo (Brandon, October 2026): Ctrl+Z takes back your own newest action of the running turn, Ctrl+Shift+Z all
// of your own (December 3, 2026; before that, anyone's); each undo says so in chat named for who did it; "Start <name>'s turn?" once a round when acting in the
// picking phase.

const board = (await readFile(new URL('../board-interactions.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
function section(start, end) {
  const first = board.indexOf(start);
  const last = board.indexOf(end, first + start.length);
  assert.ok(first >= 0 && last > first, start);
  return board.slice(first, last);
}
const names = { gob: 'Goblin 1', cal: 'Cal', zepha: 'Zepha' };
const nameOf = (id) => names[id] || '';

test('the words for an undone step', () => {
  assert.equal(describeUndoStep({ kind: 'placement', entityId: 'gob', before: { hp: { current: '10' } }, after: { hp: { current: '0' } } }, { nameOf }), '10 damage to Goblin 1');
  assert.equal(describeUndoStep({ kind: 'placement', entityId: 'cal', before: { hp: { current: '5' } }, after: { hp: { current: '12' } } }, { nameOf }), '7 healing on Cal');
  assert.equal(describeUndoStep({ kind: 'placement', entityId: 'zepha', before: { column: 1 }, after: { column: 4 } }, { nameOf, actorName: 'Zepha' }), 'move', 'a creature\'s own move reads just "move"');
  assert.equal(describeUndoStep({ kind: 'placement', entityId: 'gob', before: { column: 1 }, after: { column: 4 } }, { nameOf, actorName: 'Zepha' }), 'move of Goblin 1');
  assert.equal(describeUndoStep({ kind: 'placement', entityId: 'gob', before: { conditions: [] }, after: { conditions: [{ name: 'Prone' }] } }, { nameOf }), 'Prone on Goblin 1');
  assert.equal(describeUndoStep({ kind: 'malice', before: { malice: 5 }, after: { malice: 2 } }), '3 Malice spent');
  assert.equal(describeUndoStep({ kind: 'sheet', entityId: 'zepha', after: { counter: 'resource', delta: -2, name: 'Zepha' } }), '2 heroic resource spent by Zepha');
  assert.equal(describeUndoStep({ kind: 'placement', entityId: 'gob', hidden: true }), 'a change to a hidden creature');
});

test('chat lines: one per action named for who did it; one line for a whole turn', () => {
  const steps = [
    { kind: 'placement', entityId: 'gob', actorId: 'zepha', groupId: 'g1', label: 'Burst', before: { hp: { current: '10' } }, after: { hp: { current: '4' } } },
    { kind: 'placement', entityId: 'cal', actorId: 'zepha', groupId: 'g1', label: 'Burst', before: { conditions: [] }, after: { conditions: ['Dazed'] } },
  ];
  const actorNameOf = (id) => id.charAt(0).toUpperCase() + id.slice(1);
  assert.deepEqual(undoChatLines(steps, { nameOf, actorNameOf }), ['↶ Undid Burst: 6 damage to Goblin 1, Dazed on Cal — Zepha']);
  const move = { kind: 'placement', entityId: 'zepha', actorId: 'zepha', groupId: 'g2', before: { column: 1 }, after: { column: 3 } };
  assert.deepEqual(undoChatLines([move, ...steps], { nameOf, actorNameOf, whole: true, whose: 'Zepha' }), ['↶ Undid Zepha\'s turn: move (Zepha); Burst: 6 damage to Goblin 1, Dazed on Cal (Zepha)']);
});

test('one action is one group; commands carry it; an inner action belongs to the outer one', async () => {
  assert.deepEqual(currentUndoTag(), {});
  let inner = null;
  await inUndoGroup('Strike', async () => {
    const tag = currentUndoTag();
    assert.equal(tag.undoLabel, 'Strike');
    await inUndoGroup('Other', async () => { inner = currentUndoTag(); });
    assert.equal(inner.undoGroup, tag.undoGroup);
  });
  assert.deepEqual(currentUndoTag(), {}, 'cleared after');
  const runtime = (await readFile(new URL('../../sync-v2/token-movement-runtime.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  // The group is read when the change is made, not when its turn in the queue comes (December 2, 2026: what an
  // ability does is not waited for one change at a time, so a later change can be sent after the ability is over).
  const { createTokenMovementRuntime } = await import('../../sync-v2/token-movement-runtime.js');
  let ready, request, pending, expected;
  const bootstrap = new Promise(resolve => { ready = resolve; });
  const client = createTokenMovementRuntime({
    enabled: true, placementsEnabled: true, commandsEndpoint: '/command', eventsEndpoint: '/sync', snapshotEndpoint: '/snapshot',
    windowRef: {}, fetchImpl: async (url, options) => {
      if (url === '/snapshot') return bootstrap;
      request = JSON.parse(options.body);
      return { ok: true, status: 200, json: async () => ({ success: true, event: {
        type: 'placement.batchApplied', operationId: request.operationId, revision: 1, serverTime: 1, payload: { mutations: [] },
      } }) };
    },
  });
  await inUndoGroup('Second action', async () => {
    expected = currentUndoTag();
    pending = client.submitPlacementOps([{ type: 'placement.update', sceneId: 's', placementId: 'a', patch: { hp: { current: '15' } } }]);
  });
  ready({ status: 200, ok: true, json: async () => ({ success: true, snapshot: {
    revision: 0, state: { placements: { s: { a: { id: 'a', _entityRevision: 0 } } } },
  } }) });
  await pending;
  assert.equal(request.payload.undoGroup, expected.undoGroup);
  assert.equal(request.payload.undoLabel, 'Second action');
  client.stop();
  assert.match(runtime, /turnWhenMade\.set\(move, currentUndoTag\(\)\)/, 'freeze both the group and the turn when the move is requested');
  assert.match(runtime, /move\.undoRevision === undefined \? \(turnWhenMade\.get\(move\) \|\| currentUndoTag\(\)\) : \{\}/, 'the saved group wins over a later action');
});

test('an ability use is one group and asks the page first (start-turn hook)', async () => {
  const runner = (await readFile(new URL('../../../../../character_sheet/ability-automation/runner.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  const open = runner.slice(runner.indexOf('  async function open(options) {'), runner.indexOf('  async function openRun(options) {'));
  assert.ok(open.indexOf('vttBeforeAbilityRun') < open.indexOf('globalThis.vttUndoGroup = { id'), 'asked before the action starts');
  assert.match(open, /if \(globalThis\.vttUndoGroup\?\.id\) return openRun\(options\);/, 'inside another action: part of it');
  assert.match(open, /label: options\?\.action\?\.name/);
  assert.match(open, /finally \{\s*if \(globalThis\.vttUndoGroup\?\.id === id\) globalThis\.vttUndoGroup = null;/);
  assert.doesNotMatch(open, /Math\.random\(/, 'never uses up a die');
  // The harness still runs abilities as before.
  const harness = await createAbilityAutomationHarness({ targets: [{ id: 'gob', name: 'Goblin' }] });
  try {
    const result = await harness.runAutomation({ automation: { schema: 'ability-automation/v3', cards: [{ type: 'effect', effects: [{ kind: 'note', text: 'x' }] }] }, action: { id: 'a1', name: 'Burst' } });
    assert.ok(result.calls.postChat.length >= 1);
  } finally { harness.close(); }
});

test('keys: Ctrl+Z / Ctrl+Shift+Z during a turn go to the turn undo; without a turn Ctrl+Z stays the move undo', () => {
  const keys = section("  window.addEventListener('keydown', (event) => {\n    if (!(event.ctrlKey || event.metaKey) || event.altKey", '  // ---------- "Start <name>\'s turn?"');
  assert.match(keys, /if \(!turnIsRunning\(\)\) \{/);
  assert.match(keys, /event\.stopImmediatePropagation\(\);\s*performTurnUndo\(event\.shiftKey\);/);
  assert.match(keys, /target\.closest\('input, textarea, select/);
  assert.match(section('  async function performTurnUndo(whole, { fromStep = null, said = null } = {}) {', "  window.addEventListener('keydown'"), /confirmBoardAction\(`Undo everything you have done in /);
});

// Brandon, December 3, 2026: "a player is taking a turn, and while they're taking a turn, I move a bad guy or I add
// some hit points ... and the player hits undo, it will undo my move ... I guess if they undo their action, it should
// undo the triggered action. So maybe automations should be undoable by players, but non-automations should be
// skipped by players." Undo takes back your own newest action and what it set off; the server decides whose an
// action is (undo-journal.test.php). Here: a triggered action says which action it answers.
test('a triggered action carries the action it answers, from the ready trigger to its own changes', async () => {
  globalThis.vttUndoGroup = null;
  let hit = '';
  await inUndoGroup('Strike', async () => {
    hit = currentUndoTag().undoGroup;
    assert.equal(currentUndoCause(), hit, 'the action running on this page');
  });
  assert.equal(currentUndoCause(), '', 'a later unrelated click is independent');
  assert.equal(currentUndoCause({payload:{undoGroup:hit}}), hit, 'accepted delayed movement carries its exact cause');
  // The trigger's own action: its changes name the cause and say they are a triggered action's.
  globalThis.vttUndoGroup = { id: 'ug-answer', label: 'Retaliate', cause: hit, triggered: true };
  assert.deepEqual(currentUndoTag(), { undoGroup: 'ug-answer', undoLabel: 'Retaliate', undoCause: hit, undoTriggered: true });
  globalThis.vttUndoGroup = { id: 'ug-own', label: 'Strike', cause: 'ug-own' };
  assert.equal('undoCause' in currentUndoTag(), false, 'an action is never its own cause');
  globalThis.vttUndoGroup = null;

  const runner = (await readFile(new URL('../../../../../character_sheet/ability-automation/runner.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  const open = runner.slice(runner.indexOf('  async function open(options) {'), runner.indexOf('  async function openRun(options) {'));
  assert.match(open, /const cause = String\(trigger\?\.undoGroup \|\| trigger\?\.payload\?\.undoGroup \|\| ""\);/, 'a hero trigger has the whole snapshot, a monster trigger what happened');
  assert.match(open, /\.\.\.\(cause \? \{ cause \} : \{\}\), \.\.\.\(triggered \? \{ triggered: true \} : \{\}\)/);
  const ready = section('  function markTriggerReady(placementId, abilityId, sourceId = null, eventSnapshot = null) {', '    const state = boardApi.getState?.() ?? {};');
  assert.match(ready, /const cause = currentUndoCause\(eventSnapshot\);/);
  assert.match(ready, /undoGroup: cause,[\s\S]*payload: \{ \.\.\.eventSnapshot\.payload, undoGroup: cause \}/);
});

test('whose undo: all of your own actions in one line, a notice for someone whose action went with it', () => {
  const steps = [
    { kind: 'placement', entityId: 'gob', actorId: 'cal', groupId: 'g1', label: 'Strike', before: { hp: { current: '10', max: '10' } }, after: { hp: { current: '4', max: '10' } } },
  ];
  assert.deepEqual(undoChatLines(steps, { nameOf, whole: true, whose: 'Goblin 1', mine: 'Cal' }), ["↶ Undid all of Cal's actions this turn: Strike: 6 damage to Goblin 1 (cal)"]);
  const undo = section('  async function performTurnUndo(whole, { fromStep = null, said = null } = {}) {', "  window.addEventListener('keydown'");
  assert.match(undo, /mine: fromStep === null \? undoActorName\(getCurrentUserId\(\)\) : ''/, 'going back in the History is for everybody, and says so its own way');
  assert.match(undo, /step\.kind !== 'combat' && !isBookkeepingStep\(step\)/, 'turn bookkeeping left as it is says nothing');
  const notice = section('  function sayUndoNotice(event) {', '  function turnUndoEndpoint() {');
  assert.match(notice, /String\(notice\.by \|\| ''\)\.trim\(\)\.toLowerCase\(\) === me\) return;/, 'never to the one who undid');
  assert.match(notice, /Array\.isArray\(notice\.touched\[me\]\)/, 'only to the person whose action it was');
  assert.match(notice, /setTimeout\(\(\) => dismissConditionBanner\(id\), 9000\)/, 'it goes away by itself');
  assert.match(board, /try \{ sayUndoNotice\(context\?\.event\); \} catch/);
});

test('"Start <name>\'s turn?": combat on, nobody\'s turn, own creature, once a round', async () => {
  const asked = [];
  let started = null;
  const state = { combatActive: true, activeCombatantId: null, combatRound: 2, gm: false };
  const make = () => new Function('deps', `with (deps) { ${section('  const askedStartTurn = new Set();', '  if (typeof window !== \'undefined\') {\n    // The ability runner asks')}; return maybeAskStartTurn; }`)({
    get combatActive() { return state.combatActive; }, get activeCombatantId() { return state.activeCombatantId; }, get combatRound() { return state.combatRound; },
    getPlacementFromStore: (id) => ({ id, name: names[id] }), getRepresentativeIdFor: (id) => id,
    getCombatantTeam: (id) => (id === 'gob' ? 'enemy' : 'ally'), completedCombatants: new Set(['done']),
    isGmUser: () => state.gm, canCurrentUserMovePlacement: (p) => p.id === 'zepha', getCombatantLabel: (id) => names[id], tokenLabel: (p) => p.name,
    confirmBoardAction: async (message) => { asked.push(message); return true; },
    handleAutomationStartTurn: async (p) => { started = ['gm', p.placementId]; }, handlePlayerInitiatedTurn: async (id) => { started = ['player', id]; },
    lastCombatTrackerEntries: [{ id: 'zepha' }, { id: 'gob' }, { id: 'cal' }, { id: 'done' }],
    console, Set,
  });
  const ask = make();
  state.gm = true; await ask('stranger'); state.gm = false;   // even the Director, who may start anyone's turn
  assert.equal(asked.length, 0, 'a token that is not in this fight is not asked (the Map maker, October 25, 2026)');
  await ask('zepha');
  assert.deepEqual([asked, started], [["Start Zepha's turn?"], ['player', 'zepha']]);
  await ask('zepha');
  assert.equal(asked.length, 1, 'once a round');
  await ask('gob');
  assert.equal(asked.length, 1, 'a player is not asked about a monster');
  state.gm = true;
  await ask('gob');
  assert.deepEqual(started, ['gm', 'gob'], 'the Director is, for monsters');
  state.activeCombatantId = 'cal';
  await ask('cal');
  assert.equal(asked.length, 2, 'not while a turn runs');
  assert.match(board, /if \(!inTurn && \(source === 'drag' \|\| source === 'keyboard'\)\) \{[^]*?const id = moves\?\.\[0\]\?\.placementId[^]*?await maybeAskStartTurn\(id\);/);
  // Moved by someone else while the question was open: the drop is not sent from where the token stands now (it
  // would be another walk; the Map maker's Medpilis run got "blocked by a wall" from it, October 25, 2026).
  assert.match(board, /await maybeAskStartTurn\(id\);\s*if \(before !== null && at\(\) !== before\) \{[^]*?return false;/);
});

test('the floating damage number carries on through a redraw instead of playing twice', () => {
  assert.match(board, /span\.dataset\.floatStart = String\(performance\.now\(\)\);/);
  assert.match(board, /layer\.appendChild\(fragment\);\s*resumeFloatNumbers\(layer\);/);
  assert.match(section('  function resumeFloatNumbers(layer) {', '  function showStaminaFloatNow('), /span\.style\.animationDelay = `-\$\{Math\.round\(elapsed\)\}ms`/);
});

test('turn bookkeeping (a ready trigger it set off) is undone but named only when nothing else was', () => {
  const actorNameOf = (id) => id.charAt(0).toUpperCase() + id.slice(1);
  const move = { kind: 'placement', entityId: 'zepha', actorId: 'zepha', groupId: 'g', before: { column: 1 }, after: { column: 2 } };
  const ready = { kind: 'placement', entityId: 'cal', actorId: 'zepha', groupId: 'g', before: { hasReadyTrigger: false }, after: { hasReadyTrigger: true } };
  assert.deepEqual(undoChatLines([ready, move], { nameOf, actorNameOf }), ['↶ Undid move — Zepha']);
  assert.deepEqual(undoChatLines([ready], { nameOf, actorNameOf }), ["↶ Undid Cal's ready trigger — Zepha"]);
});
