import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const script = name => readFileSync(new URL(name + '.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const copy = value => JSON.parse(JSON.stringify(value));
const morning = { week: 3, day: 'sunday', block: 'block1', revision: 1 };
const actor = { id: 'cal', name: 'Cal', followers: [
  { id: 'a'.repeat(24), name: 'Briar', Reason: 1, skills: 'Nature, Alchemy' },
  { id: 'b'.repeat(24), name: 'Rune', Reason: 2, skills: '' },
] };
const owner = { id: 'sharon', name: 'Sharon' };
const project = { index: 1, project_name: 'Compass', projectId: 'compass' };

async function setup(t, rows = []) {
  const dom = new JSDOM('<section id="projectBlocks"></section>', {
    url: 'https://example.invalid/dnd/campaign/', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const w = dom.window;
  t.after(() => w.close());
  await tick();
  let clock = morning;
  const $ = css => w.document.querySelector(css);
  const clicks = css => $(css).click();
  const option = (css, value) => {
    const input = $(css);
    input.value = value;
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
    input.dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; this.onclose?.(); };
  w.CAMPAIGN_CONFIG = { party: {
    days: ['monday', 'tuesday', 'thursday', 'friday', 'saturday', 'sunday'],
    labels: { block1: 'Morning', block2: 'Afternoon', block3: 'Evening', block4: 'Night' },
    user: actor.id, snapshot: { clock, sequence: 0 },
  } };
  const writes = [], rolls = [], sent = [];
  w.fetch = async (url, options) => {
    if (url.includes('party.php') && options.method !== 'GET') writes.push(options.body);
    const week = Number(options.body?.get('week'));
    return { ok: true, status: 200, json: async () => url.includes('party.php')
      ? { success: true, snapshot: { clock, sequence: 0 } }
      : { success: true, week, rolls: rows.filter(r => r.week === week) } };
  };
  for (const name of ['../../table/party', '../campaign-views', '../followers', '../block-roll', '../project-blocks']) {
    w.eval(script(name));
  }
  const roller = {
    performRollOnQueue(queue) { rolls.push(copy(queue)); return { total: 12 }; },
    async publishRollToChat(type, result, payload) { sent.push(copy({ type, result, payload })); return true; },
  };
  const state = { view: 'projects', who: 'sharon', me: 'cal', heroes: [actor, owner] };
  const blocks = w.ProjectBlocks(state, { flash() {}, changed() {} });
  blocks.mount();
  await tick();
  return { $, clicks, option, rolls, sent, writes, roller, state, blocks, w,
    open: () => blocks.roll(owner, project, roller),
    advance: async at => { clock = at; await w.PartyTime.refresh(); },
  };
}

test('a pinned roll retains contributor, recipient and morning after the live block moves', async t => {
  const { $, clicks, rolls, open, sent, advance, writes } = await setup(t);
  open();
  await advance({ ...morning, block: 'block2', revision: 2 });
  assert.match($('.clock-note').textContent, /Afternoon/);
  assert.match($('.roll-target').textContent, /Sunday · Morning/);
  clicks('[name=kind][value=school]');
  clicks('button[type=submit]');
  await tick();
  assert.deepEqual(rolls, [['2d10', '+2']]);
  const { payload } = sent[0];
  assert.equal(payload.slot.actor, 'cal');
  assert.equal(payload.slot.block, 'block1');
  assert.equal(payload.characterId, 'sharon');
  assert.equal(payload.projectId, 'compass');
  assert.equal($('[aria-pressed=true][data-phase]').dataset.phase, 'block2');
  clicks('[data-step="4"]');
  await tick();
  assert.match($('.block-date').textContent, /Week 4 · Monday/);
  clicks('[data-now]');
  await tick();
  assert.match($('.block-date').textContent, /Week 3 · Sunday/);
  assert.deepEqual(writes, []);
});

test('each evening follower is separate from the hero, and can be selected from the roll dialog', async t => {
  const { $, clicks, option, open, rolls, sent } = await setup(t, [
    { ...morning, block: 'block3', actor: 'cal', followerId: '', id: 'm1', project: 'Compass', status: 'accepted' },
    { ...morning, block: 'block3', actor: 'cal', followerId: actor.followers[1].id, id: 'm2', project: 'Bridge', status: 'pending' },
  ]);
  clicks('[data-phase=block3]');
  assert.match($('[data-phase=block3]').textContent, /1\/2 followers left/);
  open();
  assert.equal($('button[type=submit]').disabled, true);
  assert.equal($('output').textContent, '1d10 +4');
  option('[name=contributor]', actor.followers[0].id);
  option('[name=skill]', 'Nature');
  assert.equal($('button[type=submit]').disabled, false);
  clicks('button[type=submit]');
  await tick();
  assert.deepEqual(rolls, [['2d10', '+3']]);
  assert.equal(sent[0].payload.slot.followerId, actor.followers[0].id);
  clicks('[data-phase=block4]');
  open();
  assert.equal($('[name=contributor]'), null);
  assert.equal($('button[type=submit]').disabled, false);
});

test('a lost reply and a simultaneous roll warning retain one set of dice and one request ID', async t => {
  const { $, clicks, open, rolls, roller } = await setup(t);
  const attempts = [];
  roller.publishRollToChat = async (type, result, payload, hooks) => {
    attempts.push(copy(payload));
    if (attempts.length === 2) hooks.onError('Already rolled', { error: 'Already rolled', duplicate: 'newest' });
    return attempts.length === 3;
  };
  open();
  clicks('button[type=submit]');
  await tick();
  assert.match($('button[type=submit]').textContent, /Retry/);
  clicks('button[type=submit]');
  await tick();
  assert.equal($('button[type=submit]').disabled, true);
  clicks('[name=extra]');
  clicks('button[type=submit]');
  await tick();
  assert.equal(rolls.length, 1);
  assert.equal(attempts.length, 3);
  assert.equal(attempts[0].slot.requestId, attempts[2].slot.requestId);
  assert.equal(attempts[2].extraAfter, 'newest');
  assert.equal($('.block-roll'), null);
});

test('failed and still-sending chat messages do not appear as saved project rolls', async t => {
  const { w } = await setup(t);
  const message = { type: 'project_roll', payload: {
    characterId: owner.id, projectId: project.projectId, projectName: project.project_name, status: 'pending', total: 13,
  } };
  const pending = w.CampaignViews.pendingRolls([{ ...message, pending: true }, { ...message, error: true }],
    [{ ...owner, projects: [project] }]);
  assert.deepEqual(copy(pending), {});
});

test('quick week changes do not lose the markings from the week returned to', async t => {
  const { $, clicks, w } = await setup(t, [
    { ...morning, actor: 'cal', followerId: '', id: 'm1', project: 'Compass', status: 'accepted' },
  ]);
  const { promise, resolve } = Promise.withResolvers();
  const original = w.fetch;
  w.fetch = (url, opts) => opts.body?.get('week') === '4' ? promise : original(url, opts);
  clicks('[data-step="4"]');
  clicks('[data-step="-4"]');
  await tick();
  resolve({ ok: true, json: async () => ({ success: true, week: 4, rolls: [] }) });
  await tick();
  assert.match($('[data-phase=block1]').textContent, /Rolled/);
  assert.match($('.block-detail').textContent, /Compass/);
});
