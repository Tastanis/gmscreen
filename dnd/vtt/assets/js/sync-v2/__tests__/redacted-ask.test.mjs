import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEntityStore } from '../entity-store.js';
import { createEventStream } from '../event-stream.js';

// Brandon, October 12, 2026: "Popup tests for others, liike for other people to roll a test. those arent working.
// does it have the code for it to make it happen already and it just didnt work?"
//
// The code was there and worked without live push. With live push on, every player's page (the one meant to roll
// included) was sent a blanked copy of the request over the channel all players share. The page took the blank as
// the whole of it and moved past the event, so when it next asked the server "what is new after N" the real
// request was no longer new. The Director waited on "0 of N accepted" for ever.
//
// The blank now says "ask", and a page that hears it asks the server for its own copy of what it has missed.

// The server's log: revision 1 is a test asked of the player "sharon".
const request = { id: 'req-1', sceneId: 's', initiatorId: 'gm', recipientId: 'sharon', status: 'pending', attribute: 'Might', targetIds: ['pc'] };
const real = { revision: 1, operationId: 'op-1', type: 'requestedTest.changed', actorId: 'gm', sceneId: 's', entityId: 'req-1', payload: { requestId: 'req-1', request, visibleTo: ['gm', 'sharon'] } };
const blank = (payload) => ({ revision: 1, operationId: 'op-1', type: 'sync.redacted', actorId: null, sceneId: null, entityId: null, entityRevision: null, payload });

// A player's page: what its own questions to the server are answered with (`mine`), and what it ends up holding.
function page(mine) {
  const store = createEntityStore({ revision: 0, state: {} }), asked = [], told = [];
  const recoveryClient = { recoverAfter: async (after) => { asked.push(after); return { mode: 'events', fromRevision: after, revision: 1, events: [mine].filter((e) => e.revision > after) }; } };
  const stream = createEventStream({ store, recoveryClient, changeRouter: { route: (changes) => { if (changes?.requestedTests) told.push('requestedTests'); } } });
  const held = () => Object.keys((store.getConfirmedSnapshot?.() ?? store.getSnapshot()).state.requestedTests ?? {});
  return { store, stream, asked, told, held };
}

test('a blank that says ask makes the page fetch its own copy: the player meant to roll gets the request', async () => {
  const sharon = page(real);
  const result = await sharon.stream.ingest(blank({ ask: true }), 'pusher');
  assert.equal(result.status, 'recovered');
  assert.deepEqual(sharon.asked, [0], 'it asked the server what is new after the revision it held, not after the blank');
  assert.deepEqual(sharon.held(), ['req-1'], 'and holds the request');
  assert.deepEqual(sharon.told, ['requestedTests'], 'so the roll window is told to open');
  assert.equal(sharon.store.getRevision(), 1);
});

test('a player it is not for asks too, is given a plain blank, and moves on', async () => {
  const cal = page(blank([]));
  await cal.stream.ingest(blank({ ask: true }), 'pusher');
  assert.deepEqual(cal.asked, [0]);
  assert.deepEqual(cal.held(), [], 'nothing of the request reaches him');
  assert.equal(cal.store.getRevision(), 1, 'and his page is not left waiting');
  assert.deepEqual(cal.told, []);
});

test('a plain blank (something hidden from every player) is taken as before, with no question asked', async () => {
  const cal = page(real);
  const result = await cal.stream.ingest(blank([]), 'pusher');
  assert.equal(result.status, 'applied');
  assert.deepEqual(cal.asked, [], 'no extra request to the server for the Director\'s hidden work');
  assert.deepEqual(cal.held(), []);
  assert.equal(cal.store.getRevision(), 1);
});

test('a failed read leaves the cursor available to recover a private test exactly once', async () => {
  const store = createEntityStore({ revision: 0, state: {} });
  let fail = true;
  const recoveryClient = { recoverAfter: async after => {
    if (fail) throw new Error('the server did not answer');
    return { mode: 'events', fromRevision: after, revision: 1, events: after ? [] : [real] };
  } };
  const errors = [];
  const stream = createEventStream({ store, recoveryClient, changeRouter: { route() {} }, onError: (error) => errors.push(error.message) });
  const result = await stream.ingest(blank({ ask: true }), 'pusher');
  assert.equal(result.status, 'pending');
  assert.equal(store.getRevision(), 0);
  assert.ok(errors.length >= 1, 'and the failure was reported');
  fail = false;
  await stream.recover();
  assert.deepEqual(store.getSnapshot().state.requestedTests['req-1'],request);
  await stream.recover();
  assert.equal(store.getRevision(),1);
});

test('a poll started earlier cannot consume a later private notice', async () => {
  const store = createEntityStore({ revision: 0, state: {} });
  let release;
  const stale = new Promise(resolve => { release = resolve; });
  let reads = 0;
  const stream = createEventStream({ store, recoveryClient:{recoverAfter: async after => {
    assert.equal(after, 0);
    if (++reads === 1) return stale;
    return {mode:'events',fromRevision:0,revision:1,events:[real]};
  }} });
  const poll = stream.recover();
  const ask = stream.ingest(blank({ask:true}), 'pusher');
  release({mode:'events',fromRevision:0,revision:0,events:[]});
  await Promise.all([poll,ask]);
  assert.deepEqual(store.getSnapshot().state.requestedTests['req-1'],request);
  assert.equal(reads,2);
});

test('overlapping polls prune delivered events and never advance on a truncated interval', async () => {
  const store = createEntityStore({revision:0,state:{}});
  let answer;
  const stream = createEventStream({store,recoveryClient:{recoverAfter:()=>answer}});
  for(let n=1;n<=400;n++){
    const event={...blank([]),revision:n,operationId:'e'+n};
    let release;
    answer=new Promise(resolve=>{release=resolve;});
    const poll=stream.recover();
    await stream.ingest(event);
    release({mode:'events',fromRevision:n-1,revision:n,events:[event]});
    await poll;
  }
  assert.equal(store.getRevision(),400);
  assert.deepEqual(stream.getBufferedRevisions(),[]);
  answer={mode:'events',fromRevision:400,revision:402,events:[{...blank([]),revision:401}]};
  await assert.rejects(stream.recover(),/ended before/);
  assert.equal(store.getRevision(),400);
  assert.deepEqual(stream.getBufferedRevisions(),[]);
  await stream.ingest({...blank([]),revision:401,operationId:'verified'});
  assert.deepEqual(stream.getBufferedRevisions(),[]);
});

test('a canceled test never opens during recovery, even when a later event arrives first', async () => {
  const store = createEntityStore({ revision: 0, state: {} });
  const canceled = { ...real, revision: 2, operationId: 'cancel-2',
    payload: { ...real.payload, request: { ...request, status: 'canceled' } } };
  const shown = [];
  let reads = 0;
  const stream = createEventStream({ store, recoveryClient: { async recoverAfter() {
    if (++reads === 1) throw Error('Offline');
    return { mode: 'events', fromRevision: 0, revision: 2, events: [real, canceled] };
  } }, changeRouter: { route(changes) {
    if (changes?.requestedTests) shown.push(store.getSnapshot().state.requestedTests['req-1'].status);
  } } });
  await stream.ingest(blank({ ask: true }), 'pusher');
  await stream.ingest({ ...blank([]), revision: 3, operationId: 'next' }, 'pusher');
  assert.deepEqual(shown, ['canceled']);
  assert.equal(store.getRevision(), 3);
});

test('a large interval or overflowing gap requests a new viewer snapshot and stays bounded', async () => {
  const store = createEntityStore({ revision: 0, state: {} });
  let reads = 0;
  const stream = createEventStream({ store, maxBufferedEvents: 2,
    loadSnapshot: async () => ({ revision: ++reads * 6, state: {} }),
    recoveryClient: { recoverAfter: async fromRevision => ({
      mode: 'events', fromRevision, revision: fromRevision + 4,
      events: Array.from({ length: 4 }, (_, i) => ({ ...blank([]), revision: fromRevision + i + 1 })),
    }) } });
  await stream.recover();
  assert.equal(store.getRevision(), 6);
  await Promise.all([9, 10, 11].map(revision => stream.ingest({ ...blank([]), revision })));
  assert.equal(store.getRevision(), 12);
  assert.equal(reads, 2);
  assert.deepEqual(stream.getBufferedRevisions(), []);
});

test('the server marks the shared channel\'s blank, and only that one', () => {
  const common = readFileSync(new URL('../../../../api/v2/_common.php', import.meta.url), 'utf8');
  assert.match(common, /if \(\$userId === ''\) \{\s*return \[\.\.\.vttSyncV2RedactedEvent\(\$event\), 'payload' => \['ask' => true\]\];\s*\}\s*if \(!in_array\(\$userId, \$visibleTo, true\)\) \{\s*return vttSyncV2RedactedEvent\(\$event\);/, 'no user (the shared channel): a blank that says ask. A named user it is not for: a plain blank');
});
