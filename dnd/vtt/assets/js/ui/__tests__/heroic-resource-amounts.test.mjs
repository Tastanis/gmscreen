import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { __testing } from '../character-summary-panel.js';

// Brandon, October 12, 2026: "specifically, the heroic resources making sure those are triggering correctly when
// players start their turns and stuff".
//
// Traced end to end. The rules themselves (start of fight, start of turn, first time each round) fire once, on
// one page, and that part held. What went wrong was the writing down:
//  - A gain was sent as "the number is now N, and was M" from the page's own copy of the sheet. Whenever that
//    copy was behind (the Director's page at the end of a fight; a player's page on the first turn, after the
//    start-of-fight set; a turn's gain while a zone's upkeep was taken) the server refused it and the gain or the
//    reset was lost, with only a line in the status bar.
//  - An ability's cost and its gains were "the number is now N" from the copy the ability was started with, and
//    erased whatever had been gained since.
//  - "First time this round" marks are kept per page, and only the Director's page cleared them, so in the next
//    fight a player's page thought round 1's gain had already been had.
//  - A gain that was another player's to accept was left on the hero's token, where a page already open never
//    looked.
// Now every gain, loss and cost is an amount the server adds to the number it holds (the server's half is
// api/v2/tests/sheet-counters.test.php), marks are cleared on every page, and an open page sees an offer arrive.

const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8');

async function posted(run) {
  const originalFetch = globalThis.fetch, originalChannel = globalThis.BroadcastChannel;
  const bodies = [];
  globalThis.fetch = async (endpoint, options = {}) => { bodies.push(options.body); return { ok: true, json: async () => ({ success: true, resource: 9 }) }; };
  globalThis.BroadcastChannel = class { postMessage() {} close() {} };
  // The change is not waited for by whoever makes it (December 2, 2026); it is waited for here, to see what was sent.
  try { const result = await run(); await __testing.sheetWritesSettled('sharon'); return { result, bodies }; } finally { globalThis.fetch = originalFetch; globalThis.BroadcastChannel = originalChannel; }
}

test('an ability\'s cost or gain is sent as the amount of the change, and the sheet\'s answer is taken', async () => {
  // The ability was started when Insight read 7 and now costs 5. Whatever the sheet really holds, 5 comes off it;
  // the server here answers 9, and that answer is what the ability's copy is given.
  const sheet = { hero: { resource: { title: 'Insight', value: 2 } } };
  const { result, bodies } = await posted(() => __testing.saveCharacterHeroicResource(sheet, { characterId: 'sharon', before: 7 }));
  assert.equal(result, true);
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].get('action'), 'sync-resource');
  assert.equal(bodies[0].get('delta'), '-5');
  assert.equal(bodies[0].has('value'), false, 'never "the number is now 2"');
  assert.equal(sheet.hero.resource.value, 9, 'the copy the ability holds is given where the sheet now stands');
  // A gain.
  const gain = await posted(() => __testing.saveCharacterHeroicResource({ hero: { resource: { value: 6 } } }, { characterId: 'sharon', before: 4 }));
  assert.equal(gain.bodies[0].get('delta'), '2');
  const panel = readFileSync(new URL('../character-summary-panel.js', import.meta.url), 'utf8');
  assert.equal(panel.match(/await saveCharacterHeroicResource\(sheet, \{ \.\.\.options, before: current \}\);/g)?.length, 4, 'the cost, the rider\'s spend, an amount agreed to elsewhere (a teleport\'s price) and the gain all say what the number was');
  assert.doesNotMatch(panel, /await saveCharacterHeroicResource\(sheet, options\);/);
});

// Brandon, December 2, 2026: "the calculations were taking so long. I want these calculations for abilities and
// damage and stuff to be basically instant."
test('a change by an amount is not waited for: it is true at once, sent in order, and read back only after it has arrived', async () => {
  const originalFetch = globalThis.fetch, originalChannel = globalThis.BroadcastChannel, originalDocument = globalThis.document;
  const sent = [], answers = [], told = [], started = Array.from({ length: 3 }, () => Promise.withResolvers());
  globalThis.fetch = (endpoint, options = {}) => new Promise((resolve) => {
    started[sent.length]?.resolve({ endpoint, options });
    sent.push(options.body?.get?.('delta') ?? 'read');
    answers.push(resolve);
  });
  globalThis.BroadcastChannel = class { postMessage() {} close() {} };
  globalThis.document = { dispatchEvent: (event) => told.push(event.detail?.change) };
  globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
  try {
    const sheet = { hero: { name: 'Sharon', resource: { title: 'Insight', value: 4 } } };
    assert.equal(await __testing.saveCharacterHeroicResource(sheet, { characterId: 'sharon', before: 7 }), true, 'true before the server has answered');
    sheet.hero.resource.value = 6;
    assert.equal(await __testing.saveCharacterHeroicResource(sheet, { characterId: 'sharon', before: 4 }), true);
    await started[0].promise;
    assert.deepEqual(sent, ['-3'], 'the second waits for the first');
    let settled = false;
    const writes = __testing.sheetWritesSettled('sharon').then(() => { settled = true; });
    answers[0]({ ok: true, json: async () => ({ success: true, resource: 4 }) });
    const second = await started[1].promise;
    assert.deepEqual(sent, ['-3', '2']);
    assert.equal(sheet.hero.resource.value, 6, 'an earlier answer does not put the copy back behind a later change');
    assert.equal(settled, false, 'a read of the sheet still waits');
    // The server does not take the second: it is put back on the copy, and the ability is not stopped for it.
    answers[1]({ ok: false, status: 500, json: async () => ({ success: false, error: 'no' }) });
    const check = await started[2].promise;
    const id = second.options.body.get('operationId');
    assert.ok(id);
    assert.equal(check.options.method, 'GET');
    assert.equal(new URL(check.endpoint).searchParams.get('operationId'), id);
    assert.equal(settled, false, 'the current total waits for the receipt check');
    answers[2]({ ok: true, json: async () => ({ success: true, recorded: false, operationId: id }) });
    await writes;
    assert.deepEqual(sent, ['-3', '2', 'read'], 'an ambiguous error never repeats the gain');
    assert.equal(settled, true);
    assert.equal(sheet.hero.resource.value, 4);
    assert.deepEqual(told, ['resource', 'resource'], 'whatever shows the sheet reads it again after each answer');
  } finally { globalThis.fetch = originalFetch; globalThis.BroadcastChannel = originalChannel; globalThis.document = originalDocument; }
});

test('a rule\'s gain or loss is an amount; only "set to" is a set; nothing is refused for a copy that was behind', () => {
  assert.match(board, /rule\.effect\.kind === 'set' \? \{ value: change\.next \} : \{ delta: rule\.effect\.kind === 'lose' \? -amount : amount \}, sheet, opening\);/);
  assert.doesNotMatch(board, /expectedValue/, 'the write no longer says what the page thought the number was');
  assert.match(board, /\? \{ delta: String\(Math\.trunc\(Number\(write\.delta\)\)\) \}\s*: \{ value: String\(Math\.trunc\(Number\(write\?\.value\) \|\| 0\)\) \}\),/);
  assert.match(board, /sheetForCache\.hero\.resource\.value = saved\.resource;/, 'the copy kept on the page is given the sheet\'s answer');
  // The refund of a cancelled requested test gives back what was spent, as an amount.
  assert.match(board, /await syncHeroResourceValueForProfile\(profileId, \{ delta: spent \}, sheet\);/);
});

test('"already this fight" marks are cleared on every page, not only the Director\'s', () => {
  assert.match(board, /const clearsOwnMarks = transition\?\.type === 'combat\.start'\s*\|\| \(transition\?\.type === 'combat\.end' && !isGmUser\(\)\);\s*if \(clearsOwnMarks\) resetAutomationScopedFlags\('all'\);/);
  assert.match(board, /\} else if \(boundary === 'transition' && transition\?\.type === 'combat\.end'\) \{\s*resetAutomationScopedFlags\('all'\);/, 'a second Director\'s page too');
  // The page that runs the end of the fight still clears after its end-of-fight rules.
  assert.match(board, /fireTimingBoundary\('combatEnd', \{ round: previousRound \}\);[\s\S]{0,260}resetAutomationScopedFlags\('all'\);/);
});

test('a gain offered to another player is seen by a page that is already open', () => {
  assert.match(board, /if \(activeMutations\.some\(\(mutation\) => mutation\?\.kind === 'upsert'\s*&& \(mutation\.changedFields\?\.includes\('pendingHeroResourcePrompts'\) \|\| mutation\.changedFields\?\.includes\('\*'\)\)\)\) \{\s*processPendingHeroResourcePrompts\(boardApi\.getState\?\.\(\) \?\? \{\}\);/);
  // One offer is shown once on a page however often its token changes.
  assert.match(board, /if \(handledHeroResourcePromptIds\.has\(record\.id\)\) continue;\s*handledHeroResourcePromptIds\.add\(record\.id\);/);
});
