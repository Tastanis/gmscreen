import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Brandon, December 2, 2026, of the wait for the server each time a hero gained a surge: "so we need that wait to make
// sure it doesn't apply twice or is there a more intelligent way to do that", then "Can you make the surge change".
// What keeps a gain from being given twice is its receipt, not the wait. So once this page knows a hero's count, a
// gain is answered at once with the count worked out here, and sent in the background.

const board = readFileSync(new URL('../board-interactions.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const from = board.indexOf('  const knownSurges = new Map(), surgeGainsOnTheirWay = new Map();');
const to = board.indexOf('  async function handleAutomationHealRequest(');
assert.ok(from > 0 && to > from, 'the surge section is where it was');

function boardWith({ cached = null } = {}) {
  const log = { sent: [], chat: [], told: [], undo: [] };
  const answers = [];
  const listeners = {};
  const deps = {
    document: { addEventListener: (type, fn) => { listeners[type] = fn; }, dispatchEvent: (event) => { log.told.push(event.detail.change); listeners[event.type]?.(event); } },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    window: { vttSheetWriteInOrder: (id, send) => send() },
    globalThis: { vttUndo: { recordSheet: (change) => log.undo.push(change.delta) } },
    sheetTurnContext: () => 'captured-action',
    getActiveSceneId: () => 'scene',
    routes: {},
    console: { warn() {} },
    getPlacementFromStore: (id) => (id === 'sharon-token' ? { id, name: 'Sharon' } : null),
    sheetIdForPlacement: () => 'sharon',
    isHeroSheetId: () => true,
    tokenLabel: (token) => token.name,
    characterSummaryCache: new Map(cached === null ? [] : [['sharon', { hero: { surges: cached } }]]),
    announceToChat: (line) => log.chat.push(line),
    confirmCharacterWrite: (endpoint, action, fields, options) => new Promise((resolve, reject) => { log.sent.push({ action, delta: fields.delta, turnContext: options?.turnContext }); answers.push({ resolve, reject }); }),
  };
  const handle = new Function('deps', `with (deps) { ${board.slice(from, to)}; return handleAutomationSurgeGainRequest; }`)(deps);
  const gain = (amount, confirmSceneId) => new Promise((resolve, reject) => { handle({ detail: { payload: { placementId: 'sharon-token', amount, confirmSceneId }, resolve, reject } }); });
  return { gain, log, answers, deps };
}
const soon = () => new Promise((resolve) => setTimeout(resolve, 5));

test('a zone waits for the actual sheet receipt even with a cached count, and rechecks the scene before sending', async () => {
  const { gain, log, answers, deps } = boardWith({ cached: 2 });
  let result = null;
  const completion = gain(1, 'scene').then(value => { result = value; });
  await soon();
  assert.equal(result, null);
  assert.equal(log.sent[0].turnContext, 'captured-action');
  answers[0].resolve({ surges: 5 });
  await completion;
  assert.equal(result.current, 5);
  deps.getActiveSceneId = () => 'other';
  await assert.rejects(gain(1, 'scene'), /Scene or recipient/);
  assert.equal(log.sent.length, 1);
});

test('the first gain on a page that does not know the count is waited for, as before', async () => {
  const { gain, log, answers } = boardWith();
  let answered = null;
  gain(1).then((result) => { answered = result; });
  await soon();
  assert.equal(answered, null, 'nothing is made up: the count is not known yet');
  answers[0].resolve({ surges: 3, name: 'Sharon' });
  await soon();
  assert.deepEqual(answered, { applied: 1, current: 3, name: 'Sharon' });
  assert.deepEqual(log.sent, [{ action: 'sync-surges', delta: '1', turnContext: undefined }]);
});

test('with the count known, a gain is answered at once and sent behind; the server\'s count is taken when it comes', async () => {
  const { gain, log, answers } = boardWith({ cached: 2 });
  assert.deepEqual(await gain(1), { applied: 1, current: 3, name: 'Sharon' });
  assert.deepEqual(await gain(2), { applied: 2, current: 5, name: 'Sharon' }, 'a second before the first is answered counts from the first');
  assert.deepEqual(log.sent.map((sent) => sent.delta), ['1', '2']);
  assert.ok(log.sent.every((sent) => sent.turnContext === 'captured-action'), 'both gains retain the originating action');
  assert.deepEqual(log.undo, [], 'predicted gains never make a second history request');
  assert.deepEqual(log.told, [], 'nothing reads the sheet again until the server has it');
  answers[0].resolve({ surges: 3 });
  answers[1].resolve({ surges: 6 });   // someone else gave her one meanwhile
  await soon();
  assert.deepEqual(log.told, ['surges', 'surges']);
  assert.deepEqual(log.chat, []);
});

test('a gain the server does not take is said in chat, and the next one is waited for again', async () => {
  const { gain, log, answers } = boardWith({ cached: 0 });
  assert.equal((await gain(1)).current, 1);
  answers[0].reject(new Error('no'));
  await soon();
  assert.deepEqual(log.chat, ['Sharon: +1 surge could not be saved. Put it right on the sheet by hand.']);
  assert.deepEqual(log.undo, [], 'a rejection cannot create a spurious refund');
  let answered = null;
  gain(1).then((result) => { answered = result; });
  await soon();
  assert.equal(answered, null, 'the count is no longer trusted');
});
