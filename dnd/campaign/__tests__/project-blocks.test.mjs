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

async function setup(t, rows = [], api) {
  const dom = new JSDOM('<button id="dice-roller-btn"></button><section id="projectBlocks"></section>', {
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
  w.eval(script('../../dice-roller/dice-roller') + '\nwindow.Roller = DashboardDiceRoller;');
  const roller = new w.Roller('dice-roller-btn');
  const roll = roller.performRoll.bind(roller);
  roller.performRoll = () => { rolls.push(copy(roller.currentRollQueue)); return roll(); };
  roller.publishRollToChat = async (type, result, payload) => { sent.push(copy({ type, result, payload })); return true; };
  const state = { view: 'projects', who: 'sharon', me: 'cal', heroes: [actor, owner] };
  const blocks = w.ProjectBlocks(state, { api, flash() {}, changed() {} });
  blocks.mount();
  await tick();
  return { $, clicks, option, rolls, sent, writes, roller, state, blocks, w,
    open: () => blocks.roll(owner, project, roller),
    advance: async at => { clock = at; await w.PartyTime.refresh(); },
  };
}

test('Projects only selects roll dates and blocks for both players and GM', async t => {
  const { $, clicks, state, blocks, writes } = await setup(t);
  state.projectActor = actor.id;
  for (const isGM of [false, true]) {
    state.isGM = isGM;
    blocks.mount();
    assert.equal($('[data-advance], [data-step="1"]'), null);
    for (const step of [-4, 4]) {
      clicks('[data-step="' + step + '"]');
      await tick();
      clicks('[data-phase=block3]');
      assert.equal($('[aria-pressed=true][data-phase]').dataset.phase, 'block3');
      clicks('[data-now]');
      await tick();
      assert.equal($('[aria-pressed=true][data-phase]').dataset.phase, 'block1');
    }
  }
  assert.deepEqual(writes, []);
});

test('GM helping another hero keeps the selected contributor and shows their used slot', async t => {
  const { $, clicks, state, blocks, open } = await setup(t, [
    { ...morning, actor: actor.id, followerId: '', project: 'Bridge', status: 'pending' },
  ]);
  state.isGM = true;
  state.projectActor = actor.id;
  blocks.mount();
  assert.match($('.block-detail').textContent, /Cal rolled on Bridge · Awaiting DM/);
  clicks('[data-phase=block3]');
  clicks('[data-follower="' + actor.followers[1].id + '"]');
  blocks.mount();
  open();
  assert.match($('.roll-target').textContent, /Cal · Rune.*Evening/);
  assert.match($('.dice-project-name').textContent, /Sharon.*Compass/);
});

test('an independent project roll resolves fresh records and keeps the contributor, owner and follower slot', async t => {
  const { w, $, clicks, roller, sent, writes } = await setup(t);
  w.dashboardDiceRoller = roller;
  w.dashboardChat = {};
  w.document.body.insertAdjacentHTML('beforeend', '<div id="app"><div class="placeholder"></div></div>');
  const slot = { week: 3, day: 'sunday', block: 'block3', actor: actor.id, followerId: actor.followers[0].id };
  const query = new URLSearchParams({ view: 'roll', owner: owner.id, project: project.projectId, ...slot });
  w.history.replaceState(null, '', '?' + query);
  let changed = 0;
  await w.startProjectRollWindow(async () => ({ heroes: [actor, { ...owner, projects: [project] }] }), () => changed++);
  assert.match($('.roll-target').textContent, /Cal · Briar.*Evening/);
  assert.match($('.dice-project-name').textContent, /Sharon.*Compass/);
  clicks('.dice-project-roll-btn');
  await tick();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].payload.projectId, project.projectId);
  assert.equal(sent[0].payload.characterId, owner.id);
  for (const [key, value] of Object.entries(slot)) assert.equal(sent[0].payload.slot[key], value);
  assert.equal(changed, 1);
  assert.deepEqual(writes, []);
});

test('moving to a second screen transfers the draft but rechecks the selected follower’s slot', async t => {
  const rows = [];
  const { w, $, roller, clicks, open, option, sent } = await setup(t, rows);
  open();
  clicks('.block-roll [data-followers]');
  option('[name=contributor]', actor.followers[0].id);
  option('[name=skill]', 'Nature');
  roller.addToQueue('+1');
  roller.toggleAdvantage();
  roller.projectManualInput.value = '11';
  const draft = copy(roller.calendarRoll.draft());
  roller.close();
  rows.push({ ...morning, block: 'block3', actor: actor.id, followerId: draft.followerId, id: 'm1', project: 'Bridge' });

  w.name = 'table-project-roll-test';
  w.opener = { TableApps: { takeRollDraft: () => draft } };
  w.dashboardDiceRoller = roller;
  w.dashboardChat = {};
  const query = new URLSearchParams({ ...morning, actor: actor.id, owner: owner.id, project: project.projectId });
  w.history.replaceState(null, '', '?' + query);
  await w.startProjectRollWindow(async () => ({ heroes: [actor, { ...owner, projects: [project] }] }));
  assert.equal($('[name=contributor]').value, actor.followers[0].id);
  assert.equal($('[name=skill]').value, 'Nature');
  assert.deepEqual(copy(roller.currentRollQueue), ['2d10', '+3', '+1']);
  assert.equal(roller.advantageEnabled, true);
  assert.equal(roller.projectManualInput.value, '11');
  assert.match($('.roll-warning').textContent, /Briar.*Bridge.*Evening/);
  assert.equal($('.dice-project-roll-btn').disabled, true);
  assert.deepEqual(sent, []);
});

test('a detached roll cannot silently substitute a project, another player’s roster or a missing follower', async t => {
  const { w, $, roller, sent } = await setup(t);
  w.dashboardDiceRoller = roller;
  w.dashboardChat = {};
  const query = new URLSearchParams({ ...morning, actor: actor.id, owner: owner.id, project: project.projectId,
    followerId: actor.followers[0].id });
  w.history.replaceState(null, '', '?' + query);
  const open = (hero, card) => w.startProjectRollWindow(async () => ({ heroes: [hero, { ...owner, projects: [card] }] }));
  await assert.rejects(open(actor, { ...project, projectId: 'other' }), /no longer available/);
  await assert.rejects(open({ id: actor.id }, project), /no longer available/);
  await assert.rejects(open({ ...actor, followers: [] }, project), /follower is no longer available/);
  await assert.rejects(open(actor, { ...project, complete: true }), /no longer available/);
  assert.equal($('.block-roll'), null);
  assert.deepEqual(sent, []);
});

test('a pinned roll retains contributor, recipient and morning after the live block moves', async t => {
  const { $, clicks, rolls, open, sent, advance, writes } = await setup(t);
  open();
  await advance({ ...morning, block: 'block2', revision: 2 });
  assert.match($('.clock-note').textContent, /Afternoon/);
  assert.match($('.roll-target').textContent, /Sunday · Morning/);
  assert.equal($('dialog.block-roll'), null);
  clicks('.dice-view--project-ready .dice-btn--power');
  clicks('.dice-view--project-ready .dice-row--quick-secondary button:last-child');
  clicks('.dice-project-roll-btn');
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
  assert.match($('[data-phase=block3]').textContent, /2\/3 rolled/);
  assert.ok($('[data-phase=block3] .roll-badge'));
  assert.equal($('[data-phase=block1] .roll-badge'), null);
  assert.equal($('[data-follower][aria-pressed=true]').dataset.follower, actor.followers[0].id);
  clicks('[data-follower=""]');
  open();
  assert.equal($('.dice-project-roll-btn').disabled, true);
  clicks('.block-roll [data-followers]');
  option('[name=contributor]', actor.followers[0].id);
  option('[name=skill]', 'Nature');
  assert.equal($('.dice-project-roll-btn').disabled, false);
  clicks('.dice-project-roll-btn');
  await tick();
  assert.deepEqual(rolls, [['2d10', '+3']]);
  assert.equal(sent[0].payload.slot.followerId, actor.followers[0].id);
  clicks('[data-phase=block4]');
  open();
  assert.equal($('.roll-picker').hidden, true);
  assert.equal($('.dice-project-roll-btn').disabled, false);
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
  clicks('.dice-view--project-ready .dice-btn--power');
  clicks('.dice-project-roll-btn');
  await tick();
  assert.match($('.dice-project-roll-btn').textContent, /Retry/);
  clicks('.dice-project-roll-btn');
  await tick();
  assert.equal($('.dice-project-roll-btn').disabled, true);
  clicks('[name=extra]');
  clicks('.dice-project-roll-btn');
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
  assert.ok($('[data-phase=block1] .roll-badge'));
  assert.match($('.block-detail').textContent, /Compass/);
});

test('GM Afternoon roller offers a follower without changing the party clock or consuming Afternoon', async t => {
  const { $, clicks, option, state, open, rolls, sent, writes } = await setup(t);
  state.isGM = true;
  state.who = 'cal';
  clicks('[data-phase=block2]');
  open();
  clicks('.block-roll [data-followers]');
  option('[name=contributor]', actor.followers[0].id);
  option('[name=skill]', 'Alchemy');
  clicks('.dice-project-roll-btn');
  await tick();
  assert.deepEqual(rolls, [['2d10', '+3']]);
  assert.equal(sent[0].payload.slot.followerId, actor.followers[0].id);
  assert.equal(sent[0].payload.slot.block, 'block3');
  assert.equal(sent[0].payload.characterId, owner.id);
  assert.equal($('[data-phase=block2]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(writes, []);
  open();
  option('#dice-project-manual-input', '17');
  clicks('.dice-project-roll-btn');
  await tick();
  assert.equal(sent[1].payload.slot.block, 'block2');
  assert.equal(sent[1].payload.slot.followerId, '');
  assert.equal(sent[1].result.total, 17);
});

test('the old day counter keeps grouped rolls outside calendar marks', async t => {
  const { clicks, open, rolls, sent } = await setup(t);
  open();
  clicks('.dice-view--project-ready .dice-day-counter__btn--up');
  clicks('.dice-project-type-dialog__option');
  clicks('.dice-project-roll-btn');
  await tick();
  assert.deepEqual(rolls, [['5d10', '+6']]);
  assert.equal('slot' in sent[0].payload, false);
});

test('Add follower saves to the contributing hero and queues the new follower in the open roller', async t => {
  const calls = [];
  const api = async params => {
    calls.push(params);
    return { followers: [], renown: 3, follower: actor.followers[0] };
  };
  const { $, clicks, open, state, roller, w } = await setup(t, [], api);
  state.heroes = [{ ...actor, followers: [] }, owner];
  const fetch = w.fetch;
  w.fetch = (url, opts) => url.includes('rules.json')
    ? { ok: true, json: async () => ({ ancestries: [], skills: [], languages: [] }) } : fetch(url, opts);
  open();
  assert.match($('.block-roll [data-followers]').textContent, /Add follower/);
  clicks('.block-roll [data-followers]');
  await tick();
  $('.followers input').value = 'Briar';
  clicks('.followers .f-actions .f-primary');
  await tick();
  assert.equal(calls[1].character, actor.id);
  assert.equal($('[name=contributor]').value, actor.followers[0].id);
  assert.deepEqual(copy(roller.currentRollQueue), ['2d10', '+1']);
});

test('a follower already used this Evening still needs an override from another block', async t => {
  const { $, clicks, option, open, sent } = await setup(t, [
    { ...morning, block: 'block3', actor: 'cal', followerId: actor.followers[0].id, id: 'm1', project: 'Bridge', status: 'pending' },
  ]);
  open();
  clicks('.block-roll [data-followers]');
  option('[name=contributor]', actor.followers[0].id);
  assert.equal($('.dice-project-roll-btn').disabled, true);
  assert.match($('.roll-warning').textContent, /Bridge.*Evening/);
  clicks('[name=extra]');
  clicks('.dice-project-roll-btn');
  await tick();
  assert.equal(sent[0].payload.extraAfter, 'm1');
});
