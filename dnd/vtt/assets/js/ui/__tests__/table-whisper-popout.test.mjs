import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

// "The whisper pop-out in chat is stuck in the chat. It should pop out as its own box." (Brandon, November 10, 2026)
// The Table's chat is a frame; its whisper boxes now go on the Table page itself (table/chat.php + js/chat-panel.js).

const read = (path) => readFileSync(new URL(`../../../../../${path}`, import.meta.url), 'utf8');
const chatPanel = read('js/chat-panel.js');
const chatPage = read('table/chat.php');
const hostSource = chatPage.slice(chatPage.indexOf('function tableWhisperHost()'), chatPage.indexOf('window.initChatPanel(window.tableChatUser'));

const CHAT_MARKUP = `<style>.chat-whisper-popouts { position: fixed; } .chat-message { color: red; }</style>
  <aside id="chat-panel" class="chat-panel"><div id="chat-message-list"></div><div id="chat-whisper-targets"></div>
  <form id="chat-input-form"><textarea id="chat-input"></textarea><button id="chat-send-btn">Send</button></form></aside>
  <button id="chat-panel-toggle"></button>
  <div id="chat-whisper-popouts" class="chat-whisper-popouts"></div><div id="chat-whisper-alerts"></div>`;

function chatIn({ onTable, setup }) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><iframe></iframe></body></html>', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/dnd/table/index.php' });
  if (onTable) dom.window.Table = {};
  const frame = dom.window.document.querySelector('iframe').contentWindow;
  frame.document.body.innerHTML = CHAT_MARKUP;
  frame.chatParticipants = [{ id: 'gm', name: 'Director' }, { id: 'cal', name: 'Cal' }];
  frame.fetch = async () => ({ ok: true, json: async () => ({ success: true, data: [], messages: [] }) });
  frame.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  setup?.(frame);
  frame.eval(chatPanel);
  frame.eval(`${hostSource}; window.initChatPanel(true, 'gm', { whisperHost: tableWhisperHost });`);
  return { dom, frame };
}

test('a portrait share uploads one JPEG and uses the normal chat attachment and thumbnail URLs', async () => {
  const sent = [];
  let finish;
  const { dom, frame } = chatIn({ onTable: true, setup(w) {
    w.chatHandlerUrl = 'http://localhost/dnd/chat_handler.php';
    w.fetch = async (_, { body }) => {
      const ok = data => ({ ok: true, json: async () => ({ success: true, ...data }) });
      if (typeof body === 'string') return ok({ messages: [] });
      const record = Object.fromEntries(body.entries());
      sent.push(record);
      if (record.action === 'chat_upload') return ok({ url: 'chat_uploads/a.jpg', thumbnailUrl: 'chat_uploads/t.jpg' });
      return new Promise(resolve => {
        finish = () => resolve(ok({ message: { ...record, user: 'gm', id: 'sent', timestamp: new Date().toISOString() } }));
      });
    };
  } });
  try {
    const api = frame.dashboardChat;
    await assert.rejects(api.sendPortrait('data:text/plain;base64,/9j/AA=='), /valid follower portrait/);
    await assert.rejects(api.sendPortrait('data:image/jpeg;base64,/9j/' + 'A'.repeat(200000)), /valid follower portrait/);
    assert.equal(sent.length, 0);
    const work = api.sendPortrait('data:image/jpeg;base64,/9j/AA==');
    await new Promise(done => setImmediate(done));
    assert.deepEqual(sent.map(r => r.action), ['chat_upload', 'chat_send']);
    assert.equal(sent[0].file.type, 'image/jpeg');
    assert.equal(sent[0].file.size, 4);
    assert.doesNotMatch(JSON.stringify(sent[1]), /data:image/);
    const preview = api.getMessages().find(m => m.pending);
    assert.equal(preview.thumbnailUrl, 'http://localhost/dnd/chat_uploads/t.jpg');
    assert.equal(preview.imageUrl, 'http://localhost/dnd/chat_uploads/a.jpg');
    finish();
    await work;
    assert.equal(api.getMessages().length, 1);
  } finally { dom.window.close(); }
});

test('a stalled chat response body cannot strand later lines, and its retry uses the original id', async () => {
  const sent = [], timers = [];
  const { dom, frame } = chatIn({ onTable: true, setup(w) {
    const timeout = w.setTimeout.bind(w);
    w.setTimeout = (fn, ms, ...args) => ms === 5000 ? timers.push(fn) : timeout(fn, ms, ...args);
    w.fetch = async (_, { body }) => {
      if (typeof body === 'string') return { ok:true, json:async () => ({ success:true, messages:[] }) };
      const record = Object.fromEntries(body.entries());
      sent.push(record);
      if (sent.length === 1) return {ok:true, json:()=>new Promise(()=>{})};
      return {ok:true, json:async()=>({success:true,message:{...record,user:'gm',id:'saved-'+sent.length,timestamp:new Date().toISOString()}})};
    };
  } });
  try {
    const work = Promise.all(['one', 'two'].map(message=>frame.dashboardChat.sendMessage({message})));
    await new Promise(done=>setImmediate(done));
    assert.equal(sent.length,1);
    timers.shift()();
    assert.deepEqual(await work,[true,true]);
    assert.deepEqual(sent.map(s=>s.message),['one','one','two']);
    assert.equal(sent[0].clientMessageId,sent[1].clientMessageId);
    assert.notEqual(sent[1].clientMessageId,sent[2].clientMessageId);
    assert.equal(frame.dashboardChat.getMessages().filter(m=>m.error||m.pending).length,0);
  } finally { dom.window.close(); }
});

test('a poll can finish a stuck POST and the oldest confirmed message is trimmed by server time', async () => {
  let first;
  const { dom, frame } = chatIn({ onTable:true, setup(w) {
    w.fetch = async (_, {body}) => {
      if (typeof body === 'string') return {ok:true,json:async()=>({success:true,messages:[]})};
      first=body.get('clientMessageId');
      return new Promise(()=>{});
    };
  } });
  try {
    const api=frame.dashboardChat;
    const sent=api.sendMessage({message:'tail'});
    await new Promise(done=>setImmediate(done));
    const line=i=>({user:'gm',message:'line '+i,id:'line-'+i,timestamp:new Date(1690000000000+i).toISOString()});
    api.updateFromServer({...line(100),message:'tail',clientMessageId:first});
    assert.equal(await sent,true);
    for(let i=99;i>=0;i--) api.updateFromServer(line(i));
    const rows=api.getMessages();
    assert.equal(rows.length,100);
    assert.equal(rows[0].id,'line-1');
    assert.equal(rows.at(-1).id,'line-100');
    assert.equal(rows.filter(m=>m.pending||m.error).length,0);
  } finally { dom.window.close(); }
});

test('a hidden chat slows polling and checks immediately on return, even during a pending read', async () => {
  const intervals = [], replies = [];
  const { dom, frame } = chatIn({ onTable: true, setup(w) {
    w.chatHandlerUrl = 'http://localhost/dnd/chat_handler.php';
    w.setInterval = (callback, delay) => intervals.push(delay);
    w.fetch = async () => new Promise(resolve => replies.push(body => resolve({ ok: true, json: async () => body })));
  } });
  const visible = value => {
    Object.defineProperty(frame.document, 'hidden', { configurable: true, value: !value });
    frame.document.dispatchEvent(new frame.Event('visibilitychange'));
  };
  try {
    visible(false);
    assert.ok(intervals.at(-1) > intervals[0]);
    visible(true);
    assert.equal(intervals.at(-1), intervals[0]);
    assert.equal(replies.length, 1, 'the first request is still pending');
    const time = '2026-12-19T00:00:00.100Z';
    replies[0]({ success: true, oldest: time, latest: time, messages: [
      { id: 'a', user: 'gm', timestamp: time, type: 'text', message: 'hello' },
    ] });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(replies.length, 2);
    assert.equal(frame.dashboardChat.historyCursor()[0].id, 'a');
    replies[1]({ success: true, oldest: null, latest: null, messages: [] });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(frame.dashboardChat.historyCursor().length, 0, 'clearing chat elsewhere removes stale messages');
  } finally { dom.window.close(); }
});

test('on the Table a whisper box opens on the Table page, not inside the chat window', () => {
  const { dom, frame } = chatIn({ onTable: true });
  const button = [...frame.document.querySelectorAll('.chat-whisper-btn')].find((b) => /cal/i.test(b.textContent));
  assert.ok(button, 'a whisper button for Cal');
  button.click();
  const table = dom.window.document;
  const box = table.querySelector('#table-whisper-popouts .chat-whisper-popout');
  assert.ok(box, 'the box is on the Table');
  assert.ok(box.classList.contains('chat-whisper-popout--open'));
  assert.equal(frame.document.querySelector('.chat-whisper-popout'), null, 'nothing left inside the chat');
  const css = table.getElementById('table-whisper-popouts-css').textContent;
  assert.match(css, /\.chat-whisper-popouts/, 'its look comes along');
  assert.doesNotMatch(css, /chat-message \{/, 'and nothing else of the chat page');
  frame.dispatchEvent(new frame.Event('pagehide'));
  assert.equal(table.querySelector('.chat-whisper-popout'), null, 'the box goes when the chat page goes');
  dom.window.close();
});

test('chat on its own page (popped out, no Table) keeps its whisper boxes', () => {
  const { dom, frame } = chatIn({ onTable: false });
  frame.document.querySelector('.chat-whisper-btn').click();
  assert.ok(frame.document.querySelector('#chat-whisper-popouts .chat-whisper-popout'));
  assert.equal(dom.window.document.getElementById('table-whisper-popouts'), null);
  dom.window.close();
});
