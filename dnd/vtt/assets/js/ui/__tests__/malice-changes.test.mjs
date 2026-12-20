import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMaliceChanges } from '../malice-changes.mjs';

// Brandon, October 12, 2026: "Malace sometimes pops back or doenst work right. make sure it comes and goes
// correctly. and doesnt pop back." The server's side is malice-changes.test.php.

// A server that applies amounts to its own stored number and counts its changes, answering when told to.
function server(malice = 10) {
  let sequence = 1; const asked = [], waiting = [];
  const apply = (amount) => { malice = Math.max(0, malice + amount); sequence += 1; return { malice, sequence }; };
  return {
    asked, apply, get stored() { return { malice, sequence }; },
    submit: (amount) => new Promise((resolve, reject) => { asked.push(amount); waiting.push({ amount, resolve, reject }); }),
    answer() { const next = waiting.shift(); next.resolve(apply(next.amount)); return tick(); },
    refuse() { const next = waiting.shift(); next.reject(new Error('rejected')); return tick(); },
  };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('a change is sent as an amount, and an older stored number heard meanwhile does not put the pips back', async () => {
  const site = server(10), shown = [];
  const changes = createMaliceChanges({ submit: site.submit, show: (value) => shown.push(value) });
  changes.send(-3); await tick();
  assert.deepEqual(site.asked, [-3], 'three taken, not "set to seven"');
  // Combat news handled before our change arrives: it still says 10.
  assert.equal(changes.heard(10, site.stored.sequence), null, 'while ours is unanswered the page is not told to show the old number');
  assert.deepEqual(shown, []);
  await site.answer();
  assert.deepEqual(shown, [7], 'answered: the stored number, which has ours in it');
  assert.equal(changes.busy, false);
  assert.equal(changes.heard(7, site.stored.sequence), 7, 'with nothing on its way a stored number is shown as it is heard');
});

test('changes go one at a time, and what waits behind is sent as one amount', async () => {
  const site = server(10), shown = [];
  const changes = createMaliceChanges({ submit: site.submit, show: (value) => shown.push(value) });
  changes.send(-3); changes.send(2); changes.send(-1); await tick();
  assert.deepEqual(site.asked, [-3], 'only the first is on its way');
  await site.answer();
  assert.deepEqual(site.asked, [-3, 1], 'then the rest, summed');
  assert.deepEqual(shown, [], 'nothing is shown until the last is answered');
  await site.answer();
  assert.deepEqual(shown, [8]);
  changes.send(0); changes.send('x'); await tick();
  assert.deepEqual(site.asked, [-3, 1], 'no change, nothing sent');
});

test('what another Director page did in between is kept, in whatever order the news arrives', async () => {
  const site = server(10), shown = [];
  const changes = createMaliceChanges({ submit: site.submit, show: (value) => shown.push(value) });
  changes.send(-3); await tick();
  // The other page adds 5 and its news reaches us before our own answer does; the server took ours first.
  const ours = site.apply(-3), theirs = site.apply(5);
  assert.equal(changes.heard(theirs.malice, theirs.sequence), null);
  assert.equal(changes.heard(ours.malice, ours.sequence), null, 'an older number arriving late is not taken for the newest');
  // Our answer comes last and carries the older of the two.
  const flight = createMaliceChanges({ submit: () => Promise.resolve(ours), show: (value) => shown.push(value) });
  flight.send(-3); flight.heard(theirs.malice, theirs.sequence); await tick();
  assert.deepEqual(shown, [12], 'the newest stored number is shown: ours and theirs both in it');
});

test('a change that is not taken puts the pips back to what is stored and drops what waited behind it', async () => {
  const site = server(10), shown = [], failures = [];
  const changes = createMaliceChanges({ submit: site.submit, show: (value) => shown.push(value), failed: (error) => failures.push(error.message) });
  assert.equal(changes.heard(10, 1), 10);
  changes.send(-3); changes.send(-2); await tick();
  await site.refuse();
  assert.deepEqual(failures, ['rejected']);
  assert.deepEqual(site.asked, [-3], 'the one waiting behind is not sent after a refusal');
  assert.deepEqual(shown, [10], 'the stored number is shown again');
  changes.reset();
  assert.equal(changes.busy, false);
});

test('independent actions remain reversible even while waiting behind another payment', async () => {
  const site = server(), tags = [];
  const changes = createMaliceChanges({ submit: (amount, context) => { tags.push(context?.tag?.undoGroup); return site.submit(amount); } });
  changes.send(-1);
  changes.send(-2, {tag:{undoGroup:'one'}});
  changes.send(-3, {tag:{undoGroup:'two'}});
  changes.send(3, {tag:{undoGroup:'two'}});
  let complete = false;
  const waiting = changes.settled().then(ok => { assert.equal(ok, true); complete = true; });
  await tick();
  for (let i = 0; i < 4; i++) { assert.equal(complete, false); await site.answer(); }
  await waiting;
  assert.deepEqual(tags, [undefined, 'one', 'two', 'two']);
  assert.deepEqual(site.asked, [-1,-2,-3,3]);
  assert.equal(site.stored.malice, 7);
});

test('old encounter acknowledgements cannot overwrite a new scene or finish a pending undo', async () => {
  const site = server(), shown = [];
  const changes = createMaliceChanges({submit:site.submit, show: value => shown.push(value)});
  changes.send(-2); await tick();
  const settled = changes.settled();
  changes.reset();
  changes.heard(2, 1);
  await site.answer();
  assert.equal(await settled, false);
  assert.deepEqual(shown, []);
  assert.equal(changes.heard(2, 1), 2);
});

test('the board sends Malice as amounts, alone, and clears the pips when combat ends', () => {
  const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');
  assert.match(board, /submitCombatCommand\('combat\.patch', sceneId, \{ patch: \{ maliceDelta: amount \}, expectedEncounterId: encounterId \}, tag\)/, 'an amount with its original action');
  assert.match(board, /maliceChanges\.send\(change, \{ sceneId: getActiveSceneId\(\), encounterId: combatEncounterId, tag: currentUndoTag\(\) \}\);/, 'capture the scene and action when the cost is paid');
  assert.match(board, /const settled = maliceChanges\.heard\(normalized\.malice, Number\(normalized\.sequence\) \|\| 0\);\s*if \(settled !== null\) maliceCount = settled;/, 'incoming combat state does not overwrite a change still on its way');
  assert.match(board, /if \(!combatActive\) \{\s*maliceCount = 0;\s*maliceChanges\.reset\(\);/, 'combat over: nothing waits');
  assert.match(board, /if \(!combatActive\) \{\s*\/\/ Out of combat there is no Malice: the pips go, not only the box round them\.\s*malicePips\.innerHTML = '';/, 'and the pips are cleared (the tester: stored 0, both Director pages still showing 5)');
  assert.match(board, /submitCanonicalCombatIntent\('round\.advance', \{ expectedRound: combatRound \}\)/, 'End Round says which round it ends');
  // The press goes on once the earlier save has ended, whoever began it. It was dropped when that save was one of the
  // fight's own fields (it clears itself a moment later than the waiting press looks): End Turn straight after a heal
  // did nothing (ten rounds played by script, December 3, 2026).
  assert.match(board, /const earlier = pendingCombatStateSave\.promise;\s*return Promise\.resolve\(earlier\)\.catch\(\(\) => \{\}\)\.then\(\(\) => \{\s*if \(pendingCombatStateSave\?\.promise === earlier\) pendingCombatStateSave = null;\s*return submitCanonicalCombatIntent\(type, details\);\s*\}\);/, 'a combat change asked for while another is being saved waits its turn, and is never dropped');
});
