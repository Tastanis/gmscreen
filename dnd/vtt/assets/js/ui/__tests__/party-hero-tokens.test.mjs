import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createRecoveryClient} from '../../sync-v2/recovery-client.js';
import {mountPartyHeroTokens} from '../party-hero-tokens.mjs';

function board(write, confirm = async () => true) {
  const {window} = new JSDOM('<div hidden><button disabled></button><button disabled></button><span role="status"></span></div>');
  const root = window.document.querySelector('div');
  const buttons = root.querySelectorAll('button');
  let channel;
  window.BroadcastChannel = class extends window.EventTarget {
    constructor(name) { super(); assert.equal(name, 'vtt-hero-token-sync'); channel = this; }
    sent = [];
    postMessage(message) { this.sent.push(message); }
    sheet(pair) { this.dispatchEvent(new window.MessageEvent('message', { data: {type:'hero-token-sync',heroTokens:pair} })); }
  };
  const updates = [];
  window.addEventListener('vtt:party-tokens', event => updates.push(event.detail));
  const pool = mountPartyHeroTokens(root, { character: 'Player6', view: window, write, confirm });
  return {pool, window, buttons, updates, root, channel};
}
const answer = (heroTokens, alreadySet = false) => ({ok:true, json:async () => ({ success:true, heroTokens, alreadySet })});

test('an idle map sync also updates the party pool once, without another request or a broadcast loop', async t => {
  const {pool, window, updates, root, buttons, channel} = board();
  t.after(() => window.close());
  let reads = 0;
  const client = createRecoveryClient({endpoint:'/sync',beginPartyRead:pool.beginRead,fetchImpl:async url => {
    assert.equal(url, '/sync?after=9');
    reads++;
    return {ok:true, json:async () => ({ success:true,recovery:{mode:'events',events:[]},heroTokens:[false,true] })};
  }});
  assert.equal(buttons[0].disabled, true);
  await client.recoverAfter(9);
  await client.recoverAfter(9);
  assert.equal(reads,2);
  assert.equal(root.hidden,false);
  assert.match(buttons[0].title,/Spend/);
  assert.match(buttons[1].title,/Restore/);
  assert.deepEqual(updates,[[false,true]]);
  assert.equal(channel.sent.length,0);
  const delayed = pool.beginRead();
  channel.sheet([true,true]);
  delayed([false,true]);
  assert.deepEqual(pool.getTokens(),[true,true]);
  pool.beginRead()(null);
  assert.ok(buttons[0].disabled && buttons[1].disabled);
});

test('confirm spend and restore, send one index, paint only acknowledged state and ignore a late read', async t => {
  const writes = [], prompts = [];
  const {window, pool, buttons, channel} = board(async (url, options) => {
    assert.equal(url,'/dnd/character_sheet/handler.php');
    assert.equal(options.method,'POST');
    writes.push(Object.fromEntries(options.body));
    return answer([options.body.get('tokenState') === '1', true]);
  }, async (button, spent) => { prompts.push(spent); return prompts.length !== 1; });
  t.after(() => window.close());
  pool.receive([false,true]);
  await pool.change(0, buttons[0]);
  assert.equal(writes.length,0);
  const late = pool.beginRead();
  await pool.change(0, buttons[0]);
  late([false,true]);
  assert.deepEqual(pool.getTokens(),[true,true]);
  assert.deepEqual(writes[0],{action:'sync-hero-tokens',source:'vtt',character:'player6',tokenIndex:'0',tokenState:'1'});
  await pool.change(0, buttons[0]);
  assert.deepEqual(prompts,[false,false,true]);
  assert.equal(writes[1].tokenState,'0');
  assert.deepEqual(channel.sent.map(m => m.heroTokens),[[true,true],[false,true]]);
});

test('another player can spend during confirmation and failed requests never invent a spend', async t => {
  let writes = 0, approve;
  const {window, pool, root, buttons, channel} = board(async () => {
    writes++;
    throw new Error('offline');
  }, () => new Promise(resolve => { approve = resolve; }));
  t.after(() => window.close());
  pool.receive([false,false]);
  const pending = pool.change(0, buttons[0]);
  channel.sheet([true,false]);
  approve(true);
  await pending;
  assert.equal(writes,0);
  assert.match(root.textContent,/already changed/);
  const offline = pool.change(1, buttons[1]);
  approve(true);
  await offline;
  assert.equal(writes,1);
  assert.deepEqual(pool.getTokens(),[true,false]);
  assert.equal(channel.sent.length,0);
  assert.match(root.textContent,/unconfirmed/);
  assert.equal(buttons[1].disabled,false);
});
