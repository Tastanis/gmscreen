import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const script = readFileSync(new URL('../../table/party.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const clock = (revision, block = 'block1') => ({ revision, week: 2, day: 'thursday', block });
const result = (sequence, time, windows = []) => ({
  ok: true, status: 200, json: async () => ({ success: true, snapshot: { clock: time, sequence, windows } }),
});
async function setup(t, isGM = false) {
  const dom = new JSDOM('', { url: 'https://example.invalid/dnd/table/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, calls = [];
  t.after(() => w.close());
  await tick(); // let the initial pageshow finish
  const user = isGM ? 'GM' : 'alice';
  w.TABLE_CONFIG = {
    currentUser: user, isGM,
    party: { user, targets: ['map', 'Schedule', 'sheet'], snapshot: { clock: clock(2), sequence: 4 },
      days: ['monday', 'tuesday', 'thursday', 'friday', 'saturday', 'sunday'],
      labels: { block1: 'Morning', block2: 'Afternoon', block3: 'Evening', block4: 'Night' } },
  };
  w.fetch = (url, options) => {
    const { promise, resolve, reject } = Promise.withResolvers();
    calls.push({ url, options, resolve, reject });
    return promise;
  };
  w.eval(script);
  return { time: w.PartyTime, calls, w };
}

test('browsing project slots crosses weeks, skips Wednesday and never writes or advances party time', async t => {
  const { time, calls } = await setup(t);
  const start = { week: 1, day: 'monday', block: 'block1' };
  const date = at => JSON.parse(JSON.stringify(at));
  assert.equal(time.shift(start, -1), null);
  assert.equal(time.shift(start, 8).day, 'thursday');
  assert.deepEqual(date(time.shift(start, 23)), { week: 1, day: 'sunday', block: 'block4' });
  assert.deepEqual(date(time.shift(start, 24)), { ...start, week: 2 });
  assert.deepEqual(date(time.shift(time.shift(start, 24), -4)), { ...start, day: 'sunday' });
  assert.equal(time.selection('?week=1&day=wednesday&block=block2'), null);
  assert.deepEqual(date(time.selection('?week=1&day=monday&block=block1')), start);
  assert.equal(time.clock.revision, 2);
  assert.equal(calls.length, 0);
});

test('player consumes named windows once from the page cursor, even across failed reads and duplicates', async t => {
  const { time, calls } = await setup(t);
  const opened = [];
  time.start(name => opened.push(name));
  time.start();
  time.refresh();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/dnd/table/party.php?since=4');
  assert.equal(calls[0].options.headers['X-Table-User'], 'alice');
  calls[0].reject(new Error('offline'));
  await tick();
  assert.match(time.status, /Reconnecting/);
  assert.equal(time.clock.revision, 2);
  const retry = time.refresh();
  assert.equal(calls[1].url, calls[0].url);
  const events = ['map', 'sheet', 'Players', 'Schedule', 'Schedule'].map((target, i) => ({ target, sequence: 4 + i }));
  calls[1].resolve(result(8, clock(3, 'block3'), events));
  await retry;
  assert.deepEqual(opened, ['sheet', 'Schedule', 'Schedule']);
  assert.equal(time.status, '');
  assert.equal(time.describe(time.clock), 'Week 2 · Thursday · Evening (half block)');
  const again = time.refresh();
  assert.ok(calls[2].url.endsWith('since=8'));
  calls[2].resolve(result(8, clock(3, 'block3'), events));
  await again;
  assert.equal(opened.length, 3);
});

test('a delayed poll cannot rewind a GM advance, and pending clicks only write once', async t => {
  const { time, calls } = await setup(t, true);
  const opened = [];
  time.start(name => opened.push(name));
  assert.equal(calls[0].url, '/dnd/table/party.php');
  const post = time.change({ action: 'next' });
  await assert.rejects(time.change({ action: 'next' }), /finish/);
  assert.equal(calls.length, 2);
  assert.deepEqual(JSON.parse(calls[1].options.body), { action: 'next', revision: 2 });
  calls[1].resolve(result(4, clock(3, 'block2')));
  await post;
  calls[0].resolve(result(4, clock(2)));
  await tick();
  assert.equal(time.clock.block, 'block2');
  const share = time.open('sheet');
  assert.deepEqual(JSON.parse(calls[2].options.body), { action: 'open', target: 'sheet' });
  calls[2].resolve(result(5, clock(3, 'block2'), [{ sequence: 5, target: 'sheet' }]));
  await share;
  assert.deepEqual(opened, []);
});

test('a conflict publishes the new clock, a lost response is checked without replaying the action', async t => {
  const { time, calls } = await setup(t, true);
  time.start();
  calls[0].resolve(result(4, clock(2)));
  await tick();
  const conflict = time.change({ action: 'set', revision: 1, day: 'tuesday', block: 'block4', week: 3 });
  assert.equal(JSON.parse(calls[1].options.body).revision, 1);
  calls[1].resolve({ ok: false, status: 409, json: async () => ({
    success: false, error: 'Time changed', snapshot: { clock: clock(3, 'block2'), sequence: 4, windows: [] },
  }) });
  await assert.rejects(conflict, /Time changed/);
  assert.equal(time.clock.revision, 3);
  const pending = time.change({ action: 'next' });
  calls[2].reject(new Error('lost response'));
  await assert.rejects(pending, /confirm/);
  assert.equal(calls[3].options.method, 'GET');
  calls[3].resolve(result(4, clock(4, 'block3')));
  await tick();
  assert.equal(time.clock.revision, 4);
  assert.equal(calls.length, 4);
});
