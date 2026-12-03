import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { askedTestsForBleeding, withHandledTest, tokenOfHero, ASKED_TEST_FRESH_SECONDS } from '../ask-test-bleeding.js';
import { bleedingOffer } from '../bleeding-rules.js';

// Brandon, December 2, 2026: "Go ahead and while bleeding, a might or agility test that's sent will cause the bleeding
// effect." The test the Director asks heroes for is rolled on the server; the Director's map hands each Might or
// Agility roll to the bleeding rule once.

const read = (path) => readFileSync(new URL('../../../../../' + path, import.meta.url), 'utf8');

// The Director's list as dnd/includes/ask-test.php gives it (visibleTo): read 40 seconds after it was asked.
const rolled = (characteristic, rolledAt = 1030) => ({ status: 'rolled', rolledAt, characteristic, skill: '', dice: [4, 5], modifier: 2, total: 11, tier: 1 });
const asked = (id, rows, askedAt = 1000, age = 40) => ({ id, askedAt, age, characteristics: [], rows });

const BLEEDING_HERO = { name: 'Sharon', conditions: [{ name: 'Bleeding' }], hero: true, stamina: 30, level: 3, die: 4 };
// What the board hands the bleeding rule for one roll (chargeBleedingForAskedTests in board-interactions.js).
const done = (roll) => ({ actorId: 'token-1', actionName: '', actionKind: '', rolledWith: [roll.characteristic], test: true });

test('a Might test a bleeding hero rolled reaches the bleeding rule as a test, and costs Stamina', () => {
  const due = askedTestsForBleeding({ tests: [asked('test_a', { sharon: rolled('might') })] });
  assert.deepEqual(due, [{ key: 'test_a|sharon', heroId: 'sharon', characteristic: 'Might' }]);
  const what = done(due[0]);
  assert.equal(what.test, true);
  assert.deepEqual(what.rolledWith, ['Might']);
  const offer = bleedingOffer({ ...BLEEDING_HERO, done: what });
  assert.equal(offer.cause, 'Might test');
  assert.equal(offer.loss.amount, 7, '1d6 (4) + level 3');
  // A hero who is not bleeding is handed over all the same; the rule finds nothing to take.
  assert.equal(bleedingOffer({ ...BLEEDING_HERO, conditions: [], done: what }), null);
  // A dying hero bleeds with nothing on the token.
  assert.equal(bleedingOffer({ ...BLEEDING_HERO, conditions: [], stamina: -2, done: what }).reason, 'dying');
});

test('Agility costs too; Reason, Intuition, Presence and no characteristic cost nothing', () => {
  const tests = [asked('test_b', {
    cal: rolled('agility'), sharon: rolled('reason'), indigo: rolled('intuition'), zepha: rolled('presence'), player6: rolled(''),
  })];
  assert.deepEqual(askedTestsForBleeding({ tests }).map((roll) => [roll.heroId, roll.characteristic]), [['cal', 'Agility']]);
  // And were one of them handed to the rule anyway, it would take nothing.
  assert.equal(bleedingOffer({ ...BLEEDING_HERO, done: { rolledWith: ['Reason'], test: true } }), null);
  assert.equal(bleedingOffer({ ...BLEEDING_HERO, done: { rolledWith: [''], test: true } }), null);
});

test('a hero still waiting, or let off, is not a roll', () => {
  const tests = [asked('test_c', { cal: { status: 'waiting' }, sharon: { status: 'cancelled' } })];
  assert.deepEqual(askedTestsForBleeding({ tests }), []);
});

test('a roll is handed over once: the names kept are skipped, in this look and after a reload', () => {
  const tests = [asked('test_d', { cal: rolled('might'), sharon: rolled('agility') })];
  let handled = [];
  const first = askedTestsForBleeding({ tests, handled });
  assert.equal(first.length, 2);
  handled = withHandledTest(handled, first[0].key);
  assert.deepEqual(askedTestsForBleeding({ tests, handled }).map((roll) => roll.key), ['test_d|sharon']);
  handled = withHandledTest(handled, first[1].key);
  assert.deepEqual(askedTestsForBleeding({ tests, handled }), []);
  // The same list read again later (a reload: the names came back out of the browser as plain text).
  const later = [asked('test_d', tests[0].rows, 1000, 200)];
  assert.deepEqual(askedTestsForBleeding({ tests: later, handled: JSON.parse(JSON.stringify(handled)) }), []);
  // The same hero in another test is another roll.
  assert.equal(askedTestsForBleeding({ tests: [asked('test_e', { cal: rolled('might') })], handled }).length, 1);
});

test('an old roll is never handed over, even by a browser that kept nothing', () => {
  const fresh = asked('test_f', { cal: rolled('might', 1000) }, 1000, ASKED_TEST_FRESH_SECONDS);
  const old = asked('test_g', { cal: rolled('might', 1000) }, 1000, ASKED_TEST_FRESH_SECONDS + 1);
  const unreadable = asked('test_h', { cal: { ...rolled('might'), rolledAt: undefined } });
  assert.deepEqual(askedTestsForBleeding({ tests: [fresh, old, unreadable] }).map((roll) => roll.key), ['test_f|cal']);
});

test('the names kept: each once, the newest last, no more than asked for', () => {
  assert.deepEqual(withHandledTest(['a', 'b', 'a'], 'a'), ['b', 'a']);
  assert.deepEqual(withHandledTest(['a', 'b', 'c'], 'd', 2), ['c', 'd']);
  assert.deepEqual(withHandledTest('not a list', 'x'), ['x']);
  assert.deepEqual(withHandledTest([1, null, 'a', ''], ''), ['a']);
});

test('the hero\'s token on the map: their primary one of several, none when they have no token here', () => {
  const profileOf = (placement) => placement.profile || '';
  const placements = [
    { id: 't1', profile: 'cal' }, { id: 't2', profile: 'sharon' }, { id: 't3', profile: 'sharon', primaryPc: true }, { id: 't4' },
  ];
  assert.equal(tokenOfHero(placements, 'cal', profileOf).id, 't1');
  assert.equal(tokenOfHero(placements, 'Sharon', profileOf).id, 't3');
  assert.equal(tokenOfHero(placements, 'zepha', profileOf), null);
  assert.equal(tokenOfHero(placements, '', profileOf), null, 'a token with no hero is nobody\'s');
});

// js/ask-test.js is a plain script. It is run here with a stand-in page: the site answers with the list, and the
// page must say so to the board, on the Director's page only.
async function runAskTest({ isGM, tests }) {
  const events = [];
  const fakeWindow = { addEventListener() {}, setTimeout() {}, setInterval() {}, localStorage: { getItem: () => '[]', setItem() {} } };
  const fakeDocument = {
    visibilityState: 'hidden', hasFocus: () => false, addEventListener() {},
    dispatchEvent(event) { events.push(event); },
  };
  class FakeEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } }
  const fakeFetch = async () => ({ json: async () => ({ success: true, stamp: '1-1', tests }) });
  new Function('window', 'document', 'fetch', 'CustomEvent', 'BroadcastChannel', read('js/ask-test.js'))(fakeWindow, fakeDocument, fakeFetch, FakeEvent, undefined);
  fakeWindow.AskTest.start({ isGM, currentUser: isGM ? 'GM' : 'sharon', endpoint: 'x', participants: [] });
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  return { events, AskTest: fakeWindow.AskTest };
}

test('the Director\'s page tells the board the tests; a player\'s page does not', async () => {
  const tests = [asked('test_i', { sharon: rolled('might') })];
  const director = await runAskTest({ isGM: true, tests });
  assert.equal(director.events.length, 1);
  assert.equal(director.events[0].type, 'dnd:ask-test-tests');
  assert.deepEqual(askedTestsForBleeding({ tests: director.events[0].detail.tests }).map((roll) => roll.key), ['test_i|sharon']);
  assert.deepEqual(director.AskTest.directorTests(), tests, 'and holds them for a board that starts listening later');
  const player = await runAskTest({ isGM: false, tests });
  assert.deepEqual(player.events, []);
  assert.deepEqual(player.AskTest.directorTests(), []);
});

test('the board listens on the Director\'s page, remembers before it asks, and adds no request of its own', () => {
  const board = read('vtt/assets/js/ui/board-interactions.js');
  assert.match(board, /document\.addEventListener\('dnd:ask-test-tests', \(event\) => chargeBleedingForAskedTests\(event\?\.detail\?\.tests\)\);/);
  const start = board.indexOf('function chargeBleedingForAskedTests(');
  const body = board.slice(start, board.indexOf('// A hit on a protected creature', start));
  assert.match(body, /if \(!isGmUser\(\) \|\|/);
  assert.ok(body.indexOf('localStorage.setItem') > 0 && body.indexOf('localStorage.setItem') < body.indexOf('offerBleedingLoss('), 'the roll is written down before the question goes out');
  assert.match(body, /offerBleedingLoss\(\{ actorId: token\.id, actionName: '', actionKind: '', rolledWith: \[roll\.characteristic\], test: true \}\)/);
  assert.doesNotMatch(body, /fetch\(|setInterval/);
});
