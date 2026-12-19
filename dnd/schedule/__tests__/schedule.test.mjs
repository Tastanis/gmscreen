import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const script = readFileSync(new URL('../schedule.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const week = (n, text) => ({ success: true, week: n, schedules: { cal: { monday: { block1: text } } } });

async function open(t, initial = week(1, 'one')) {
  const dom = new JSDOM(`<button id="nextWeekBtn"></button><button id="prevWeekBtn"></button>
    <button id="saveStatus"></button><button id="useSaved" hidden></button><textarea class="schedule-input"
    data-character="cal" data-day="monday" data-block="block1"></textarea>`, {
    url: 'https://example.invalid/dnd/schedule/', runScripts: 'outside-only',
  });
  const w = dom.window, input = w.document.querySelector('textarea');
  t.after(() => w.close());
  const loads = [], saves = [];
  w.fetch = (endpoint, { body }) => {
    if (endpoint === 'update_current_week.php') return Promise.resolve({ json: async () => ({ success: true }) });
    const reply = Promise.withResolvers();
    (endpoint === 'get_schedule.php' ? loads : saves).push({
      body: Object.fromEntries(body),
      answer: async data => { reply.resolve({ json: async () => data }); await tick(); },
    });
    return reply.promise;
  };
  w.eval(script);
  await tick();
  await loads[0].answer(initial);
  const click = id => w.document.getElementById(id).click();
  const edit = text => { input.value = text; input.dispatchEvent(new w.Event('input')); };
  const blur = () => input.dispatchEvent(new w.Event('blur'));
  return { w, input, loads, saves, click, edit, blur };
}

test('the text box can switch weeks twice while an old save and load are still in flight', async t => {
  const { input, loads, saves, click, edit } = await open(t);
  edit('first edit');
  click('nextWeekBtn');
  click('nextWeekBtn');
  await loads[2].answer(week(3, 'three'));
  await loads[1].answer(week(2, 'two'));
  await saves[0].answer({ success: true });
  assert.equal(input.value, 'three');
  assert.equal(input.dataset.original, 'three');
  assert.deepEqual(saves.map(s => s.body), [{ action: 'save', character: 'cal', week: '1',
    day: 'monday', block: 'block1', value: 'first edit', original: 'one' }]);
});

test('editing back to the original while saving still writes the second value and checks for conflicts', async t => {
  const { w, input, saves, click, edit, blur } = await open(t);
  edit('intermediate');
  blur();
  edit('one');
  blur();
  assert.equal(saves.length, 1);
  await saves[0].answer({ success: true });
  assert.deepEqual([saves[1].body.original, saves[1].body.value], ['intermediate', 'one']);
  await saves[1].answer({ conflict: true, current: 'elsewhere' });
  w.confirm = () => false;
  click('saveStatus');
  assert.equal(saves.length, 2);
  assert.equal(input.value, 'one');
  w.confirm = () => true;
  click('saveStatus');
  assert.deepEqual([saves[2].body.original, saves[2].body.value], ['elsewhere', 'one']);
  await saves[2].answer({ success: true });
  assert.equal(w.document.getElementById('saveStatus').textContent, 'Saved');
});

test('opening, blurring, or cancelling the punctuation preview preserves literal text', async t => {
  const initial = week(1, 'A &amp; B');
  initial.suggestions = { cal: { monday: { block1: 'A & B' } } };
  const { w, input, saves, blur } = await open(t, initial);
  const preview = w.document.querySelector('.schedule-punctuation');
  w.confirm = () => false;
  preview.click();
  blur();
  assert.equal(input.value, 'A &amp; B');
  assert.equal(saves.length, 0);
  w.confirm = () => true;
  preview.click();
  blur();
  assert.deepEqual(saves.map(s => s.body.value), ['A & B']);
  await saves[0].answer({ success: true });
});

test('a player can keep a concurrent edit and close without writing over it', async t => {
  const { w, input, saves, click, edit, blur } = await open(t);
  edit('draft');
  blur();
  await saves[0].answer({ conflict: true, current: 'saved elsewhere' });
  assert.equal(w.scheduleCanLeave(), false);
  assert.equal(w.document.getElementById('useSaved').hidden, false);
  w.confirm = () => false;
  click('useSaved');
  assert.equal(input.value, 'draft');
  w.confirm = () => true;
  click('useSaved');
  assert.equal(input.value, 'saved elsewhere');
  assert.equal(input.dataset.original, input.value);
  assert.equal(w.scheduleCanLeave(), true);
  assert.equal(w.document.getElementById('useSaved').hidden, true);
  assert.equal(saves.length, 1);
});
