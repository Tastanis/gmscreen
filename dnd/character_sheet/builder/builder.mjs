import { CLASSES, STEPS, STATS, TIER_RANGES, newDraft, evaluate, setPick, abilityParts, backgroundText } from './rules.mjs';
import { buildSheet, startingRewards, vitals } from './build-sheet.mjs';

const $ = (selector) => document.querySelector(selector);
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const storageKey = 'draw-steel.builder.v1.' + document.body.dataset.account;
let db,
  draft = newDraft(),
  step = 'Identity',
  model,
  status = '',
  storageProblem = false;
const filters = new Map();
const compact = new Set();
const openRules = new Set();
const backgroundRules = new Map();
let statsOpen = false;
const instructions = {
  Identity: 'Name your hero and choose a class and level.',
  Ancestry: 'Choose an ancestry, then spend its trait points. Open a rule to read what a trait does.',
  Background: 'Choose the community and career that shaped your hero. A complication is optional.',
  Training: 'Choose skills and languages. Open House rules to see choices outside the usual list.',
  Review: 'Check your hero before saving a private copy or downloading the sheet.',
};
const classInstructions = {
  conduit:
    'Choose a deity and two of its domains. Choose which domain feature you learn first at each tier, then select your prayer, ward, and abilities.',
  censor:
    'Choose your order, deity, domain, and kit. Your order grants its own ability choices at levels 2, 6, and 9.',
  elementalist:
    'Choose your specialization and the features earned at each level. Shared spells are available to every Elementalist.',
  fury: 'Choose your primordial aspect and kit. At levels 2, 6, and 9, choose one ability from your aspect.',
  null: 'Choose your tradition, augmentation, and abilities. At levels 2, 6, and 9, choose one ability from your tradition.',
  shadow: 'Choose a college and a kit. At levels 2, 6, and 9, choose one of your college’s two abilities.',
  tactician:
    'Choose a tactical doctrine and two kits. Both kits grant their signatures. Choose which bonus to use when the kits overlap.',
  talent:
    'Choose a tradition, one augmentation, one ward, and two different signatures. At levels 2, 6, and 9, choose one ability from your tradition.',
  troubadour:
    'Choose a class act, a kit, and one Troubadour signature. Your act grants performances or features and its own ability choices at levels 2, 6, and 9.',
};
function store() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ draft, step }));
    storageProblem = false;
  } catch {
    storageProblem = true;
  }
}
function load() {
  try {
    const old = JSON.parse(localStorage.getItem(storageKey));
    if (old?.draft?.version === 1 && old.draft.picks && typeof old.draft.picks === 'object') {
      draft = { ...newDraft(), ...old.draft };
      if (typeof draft.name !== 'string') draft.name = '';
      if (!draft.complicationDetails || typeof draft.complicationDetails !== 'object')
        delete draft.complicationDetails;
      if (draft.preset === 'Pauper Neighborhood') {
        if (draft.cultureName === draft.preset) draft.cultureName = 'Laborer Neighborhood';
        draft.preset = 'Laborer Neighborhood';
      }
      step = STEPS.includes(old.step) ? old.step : 'Identity';
    }
  } catch {
    storageProblem = true;
  }
}
function clean() {
  const result = evaluate(db, draft),
    picks = {},
    exceptions = {};
  for (const slot of result.slots) {
    if (slot.selected.length) picks[slot.key] = slot.selected;
    else if (slot.pendingChoice) picks[slot.key] = [slot.pendingChoice];
    const accepted = slot.selected.filter((id) => slot.choices.find((o) => o.id === id)?.warning);
    if (accepted.length) exceptions[slot.key] = accepted;
    if (!slot.complete) compact.delete(slot.key);
  }
  for (const key of filters.keys())
    if (!result.slots.some((s) => s.key === key && s.choices.length > 14)) filters.delete(key);
  draft.picks = picks;
  draft.exceptions = exceptions;
  if (!picks['footsteps-future']) delete draft.footsteps;
  if (!picks['troubadour-masterwork']) {
    delete draft.masterworkKitId;
    delete draft.masterworkName;
  }
}
const stepBtn = (s, text = s, target = {}) =>
  `<button type="button" data-step="${esc(s)}"${target.key ? ' data-jump="' + esc(target.key) + '"' : ''}${target.field ? ' data-field="' + esc(target.field) + '"' : ''}>${esc(text)}</button>`;
function navigation() {
  const pending = model.errors.length;
  const tabs = STEPS.map((s) => {
    const count = model.errors.filter((e) => e.step === s).length;
    const state = s === 'Review' ? '' : count ? count + ' unfinished' : 'Complete';
    return `<button type="button" data-step="${s}" ${step === s ? 'aria-current="step"' : ''}
      ${state ? 'title="' + s + ' · ' + state + '" data-progress="' + (count || '✓') + '"' : ''}>${s}</button>`;
  }).join('');
  const next = pending ? 'Next choice' : step !== 'Review' ? 'Review hero' : 'Ready';
  $('#steps').innerHTML = `<div class="step-tabs">${tabs}</div>
    <button type="button" data-next-choice ${!pending && step === 'Review' ? 'disabled' : ''}>${next}${pending ? '<small>' + pending + ' left</small>' : ''}</button>`;
}
function classPicker() {
  return `<label>Class<select name="hero-class">${Object.entries(CLASSES)
    .map(
      ([id, c]) => `<option value="${id}" ${id === model.classId ? 'selected' : ''}>${esc(c.name)}</option>`,
    )
    .join('')}</select></label>`;
}
function identity() {
  return `<fieldset class="identity"><legend>Hero</legend><label>Name<input name="hero-name" maxlength="90" autocomplete="off" value="${esc(draft.name)}"></label>
  ${classPicker()}<label>Level<select name="hero-level">${Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}" ${draft.level === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label></fieldset>`;
}
function cultures() {
  if (model.complication?.noCulture)
    return '<p class="guidance">Raised by Beasts replaces your culture. You keep Caelian and learn Handle Animals.</p>';
  return `<fieldset class="culture"><legend>Culture</legend><label>Use a published culture<select name="culture-preset"><option value="">Build your own</option>${db.cultures.map((c) => `<option ${draft.preset === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
  <label>Culture name <small>(optional)</small><input name="culture-name" maxlength="100" value="${esc(draft.cultureName)}"></label></fieldset>`;
}
// An ability drawn the way the rulebook prints it, and all of it: the flavour line, keywords and action type (with
// the cost), distance and target, the trigger, every power roll with its three results, and every paragraph under
// its label (Effect, Strained, Special, Spend, Persistent). Brandon, December 1, 2026: "In the character builder,
// all abilities need to have the full ability text, not a summary." So it is on the choice itself, not behind a
// "Rule" to open, and nothing is shortened.
function abilityHtml(a, from = '') {
  const p = abilityParts(a, { resource: a.resource || model?.heroClass?.resource });
  const labelled = (label, text) => (label ? '<b>' + esc(label) + ':</b> ' : '') + esc(text);
  const reach = [
    ['Distance', p.distance],
    ['Target', p.target],
  ].filter(([, text]) => text);
  return (
    '<div class="ability-text">' +
    (from ? '<p class="source">' + esc(from) + '</p>' : '') +
    (p.flavour ? '<p class="flavour">' + esc(p.flavour) + '</p>' : '') +
    '<p class="keys"><span>' +
    esc(p.keywords.join(', ')) +
    '</span><span>' +
    esc([p.action, p.cost].filter(Boolean).join(' · ')) +
    '</span></p>' +
    (reach.length
      ? '<p class="reach">' +
        reach.map(([label, text]) => '<span>' + labelled(label, text) + '</span>').join('') +
        '</p>'
      : '') +
    (p.trigger ? '<p>' + labelled('Trigger', p.trigger) + '</p>' : '') +
    p.body
      .map((part) =>
        part.tiers
          ? '<p class="roll"><b>' +
            esc(part.label) +
            ':</b></p><dl class="tiers">' +
            part.tiers.map((t, i) => '<dt>' + TIER_RANGES[i] + '</dt><dd>' + esc(t) + '</dd>').join('') +
            '</dl>'
          : '<p>' + labelled(part.label, part.text) + '</p>',
      )
      .join('') +
    '</div>'
  );
}
function card(o, slot) {
  const on = slot.selected.includes(o.id),
    full =
      slot.count !== 1 &&
      !on &&
      (slot.total + (slot.points ? o.cost : 1) > slot.count ||
        (o.family && slot.choices.some((v) => v.family === o.family && slot.selected.includes(v.id))));
  const meta = [
    o.summary,
    o.unavailable ? 'Unavailable' : '',
    slot.points ? o.cost + ' pt' : '',
    o.warning ? 'House rule' : '',
    on ? 'Selected' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const hidden = !on && compact.has(slot.key);
  const description = backgroundRules.get(o.id) || o.description;
  // A choice that is an ability shows the ability's whole text, open. Any other rule stays behind "Rule".
  const rule = o.ability
    ? abilityHtml(o.ability, o.from) + (o.warning ? `<p class="hint">${esc(o.warning)}</p>` : '')
    : description || o.warning
      ? `<details ${openRules.has(slot.key + '/' + o.id) ? 'open' : ''}><summary aria-label="Rule for ${esc(o.name)}">Rule</summary><p>${esc([description, o.warning].filter(Boolean).join('\n'))}</p></details>`
      : '';
  return `<div class="choice${on ? ' marked' : ''}${o.warning ? ' soft' : ''}" data-term="${esc(o.name.toLowerCase())}" ${hidden ? 'hidden' : ''}>
    <button type="button" data-option="${esc(o.id)}" aria-pressed="${on}" ${full || o.unavailable ? 'disabled' : ''}>${esc(o.name)}${meta ? '<small>' + esc(meta) + '</small>' : ''}</button>
    ${o.unavailable ? '<p class="hint">' + esc(o.unavailable) + '</p>' : ''}
    ${rule}</div>`;
}
function field(slot) {
  const masterwork =
    slot.key === 'troubadour-masterwork' && slot.selected.length
      ? '<label>Name your masterwork<input name="masterwork-name" value="' +
        esc(draft.masterworkName || '') +
        '" placeholder="' +
        esc(model.actions.find((a) => a.id === slot.selected[0])?.name) +
        '"></label>'
      : '';
  const desc =
    !slot.help && slot.description && slot.description !== slot.title ? `<p class="hint">${esc(slot.description)}</p>` : '';
  const abilities = slot.choices.some((o) => o.ability);
  const normal = [
    ...slot.choices.filter((o) => o.deferred),
    ...slot.choices.filter((o) => !o.deferred && (!o.warning || slot.selected.includes(o.id))),
  ];
  const other = slot.choices.filter((o) => o.warning && !slot.selected.includes(o.id));
  const folded = compact.has(slot.key);
  const optional = slot.minimum === 0 ? ' · optional' : slot.minimum < slot.count ? ' · choose ' + slot.minimum + '–' + slot.count : '';
  const detail = slot.key === 'complication' && model.complication?.detailLabel
    ? `<label>${esc(model.complication.detailLabel)} <small>(or decide with your Director later)</small><input name="complication-detail" maxlength="100" value="${esc(draft.complicationDetails?.[model.complication.id])}"></label>` : '';
  const changeLabel = slot.key === 'complication' && !model.complication ? 'Browse complications' : 'Change';
  const edit = slot.complete && !abilities && slot.choices.length > 5
    && slot.selected.length
    ? `<button type="button" class="edit-pool" data-expand aria-expanded="${!folded}">${folded ? changeLabel : 'Show selected'}</button>` : '';
  const search = slot.choices.length > 14 && !folded
    ? `<label class="search"><input type="search" placeholder="Filter ${esc(slot.title.toLowerCase())}…" aria-label="Filter ${esc(slot.title.toLowerCase())}" value="${esc(filters.get(slot.key) || '')}"></label><p class="matches hint" role="status"></p>` : '';
  const help = slot.help ? `<div class="guidance"><p>${esc(slot.help)}</p>
    ${[slot.revisit, slot.replacePerk].filter(Boolean).map((link) => stepBtn(link.step, link.label, link)).join(' ')}</div>` :
    !slot.choices.length ? '<p>Complete the earlier choices to unlock this selection.</p>' : '';
  const extra = other.length && !folded
    ? `<details class="house-pool" ${slot.pendingChoice || openRules.has(slot.key + '/house') ? 'open' : ''}><summary>House rules · ${other.length} other choices</summary>
      <div class="choices">${other.map((o) => card(o, slot)).join('')}</div></details>` : '';
  return `<fieldset tabindex="-1" data-slot="${esc(slot.key)}" class="${slot.complete ? 'complete' : 'pending'}">
    <legend>${esc(slot.title)}<small>${slot.total}/${slot.count}${slot.points ? ' pts' : ''}${optional}</small></legend>
    ${edit}${slot.source ? '<p class="source">' + esc(slot.source) + '</p>' : ''}${folded ? '' : desc}${help}${search}
    <div class="choices${abilities ? ' with-abilities' : ''}">${normal.map((o) => card(o, slot)).join('')}</div>
    ${extra}${masterwork}${detail}</fieldset>`;
}
function filterChoices(input) {
  const group = input.closest('[data-slot]');
  const query = input.value.trim().toLowerCase();
  filters.set(group.dataset.slot, input.value);
  let count = 0, pinned = 0;
  for (const card of group.querySelectorAll('.choice')) {
    const match = card.dataset.term.includes(query);
    card.hidden = !match && !card.classList.contains('marked');
    if (match) count++;
    else if (!card.hidden) pinned++;
  }
  const extra = group.querySelector('.house-pool');
  if (extra) {
    extra.hidden = !extra.querySelector('.choice:not([hidden])');
    extra.open = query ? !extra.hidden : openRules.has(group.dataset.slot + '/house');
  }
  group.querySelector('.matches').textContent = query
    ? (count ? count + (count === 1 ? ' match.' : ' matches.') : 'No matches. Clear the filter to see all choices.') +
      (pinned ? ' Selected choices stay visible.' : '') : '';
}
function review() {
  const boxes = [];
  if (model.errors.length)
    boxes.push(
      `<section class="review-box"><h3>Still to choose</h3><ul class="todo">${model.errors.map((e) => {
        const source = e.key && model.slots.find((s) => s.key === e.key)?.source;
        return '<li>' + stepBtn(e.step, (source || e.step) + ' · ' + e.message, e) + '</li>';
      }).join('')}</ul></section>`,
    );
  if (model.warnings.length)
    boxes.push(
      `<section class="review-box"><h3>Accepted house rules</h3><ul>${model.warnings.map((w) => '<li>' + esc(w.message) + '</li>').join('')}</ul></section>`,
    );
  const { wealth, renown, projectPoints } = startingRewards(model);
  const overview = [
    ['Class', [model.heroClass.name, model.classTrack, 'Level ' + model.level]],
    ['Ancestry', [model.ancestry?.name, model.former && 'Formerly ' + model.former.name]],
    ['Culture', model.complication?.noCulture ? [] : [draft.cultureName, ...Object.values(model.culture)]],
    ['Career', [model.career?.name, model.incident?.id === 'original' ? draft.incident : model.incident?.name]],
    ['Complication', [model.complication?.name]],
    ['Starting rewards', ['Wealth ' + wealth, 'Renown ' + renown, projectPoints && projectPoints + ' project points']],
  ].map(([label, values]) => {
    const text = values.filter(Boolean).join(' · ');
    return text ? '<dt>' + label + '</dt><dd>' + esc(text) + '</dd>' : '';
  }).join('');
  boxes.push(`<section class="review-box"><h3>${esc(draft.name.trim() || 'Unnamed hero')}</h3>
    <dl class="overview">${overview}</dl></section>`);
  for (const [name, items] of [
    ['Skills', [...model.skills.keys()].map((name) => model.skillBonuses.has(name) ? name + ' (+3)' : name)],
    ['Languages', [...model.languages, ...model.grants.filter((g) => g.kind === 'OpenLanguage').map((g) => g.name)]],
  ]) {
    boxes.push(
      `<section class="review-box"><h3>${esc(name)}</h3><p>${esc(items.filter(Boolean).join(' · ') || '—')}</p></section>`,
    );
  }
  if (model.deity)
    boxes.push(
      '<section class="review-box"><h3>' +
        (model.classId === 'censor' ? 'Order, faith, and kit' : 'Deity and domains') +
        '</h3><p>' +
        [model.subclass?.name, model.deity.name, ...model.domains.map((d) => d.name), model.kit?.name]
          .filter(Boolean)
          .map(esc)
          .join(' · ') +
        '</p></section>',
    );
  const kitHeading = {
    fury: 'Aspect and kit',
    shadow: 'College and kit',
    tactician: 'Doctrine and Field Arsenal',
    troubadour: 'Class act and kit',
  }[model.classId];
  if (kitHeading)
    boxes.push(
      '<section class="review-box"><h3>' +
        kitHeading +
        '</h3><p>' +
        [model.classTrack, model.kit?.name].filter(Boolean).map(esc).join(' · ') +
        '</p></section>',
    );
  // Each ability opens to the same whole text its choice showed.
  for (const [title, entries] of [
    ['Abilities', model.actions.map((a) => [a.name, abilityHtml(a)])],
    ['Features', model.grants.map((f) => [f.name, '<p>' + esc(f.description) + '</p>'])],
  ]) {
    const details = entries
      .map(([name, rule]) => '<details><summary>' + esc(name) + '</summary>' + rule + '</details>')
      .join('');
    boxes.push('<section class="review-box details-list"><h3>' + title + '</h3>' + details + '</section>');
  }
  return (
    `<div class="review-actions"><button class="primary" type="button" data-save-character ${model.complete ? '' : 'disabled'}>Save to My Characters</button>
    <button type="button" data-download ${model.complete ? '' : 'disabled'}>Download hero JSON</button></div>
    <p class="status" role="status">${esc(status)}</p>` + boxes.join('') +
    `<button type="button" data-new>Start another hero</button>`
  );
}
function summary() {
  const v = vitals(model);
  $('#summary').innerHTML =
    `<button type="button" data-stats aria-expanded="${statsOpen}" aria-controls="stats"><span>${esc(draft.name.trim() || 'Unnamed hero')}</span>${statsOpen ? 'Hide stats ▴' : 'Hero stats ▾'}</button>
    <div id="stats"><div class="eyebrow">Hero</div><h3>${esc(draft.name.trim() || 'Unnamed hero')}</h3><p>${esc([model.ancestry?.name, model.classTrack, model.heroClass.name].filter(Boolean).join(' '))} · Level ${esc(draft.level)}</p>
    <dl>${[...STATS.map((k) => [k, model.stats[k]]), ['Stamina', v.staminaMax], ['Recoveries', v.recoveriesMax], ['Recovery value', v.recoveryValue], ['Speed', v.speed], ['Stability', v.stability], ['Disengage', v.disengage]].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <p class="hint">${model.complete ? 'Ready to save' : model.errors.length + ' unfinished ' + (model.errors.length === 1 ? 'choice' : 'choices')}</p></div>
    <p class="hint storage${storageProblem ? ' problem' : ''}">${storageProblem ? 'Browser storage is unavailable. Keep this window open.' : 'Draft saved in this browser.'}</p>`;
}
function draw() {
  model = evaluate(db, draft);
  navigation();
  const fields = model.slots
    .filter((s) => s.step === step)
    .map(
      (s) =>
        field(s) +
        (s.key.startsWith('incident-') && model.incident?.id === 'original'
          ? `<label>Your inciting incident<textarea name="incident">${esc(draft.incident)}</textarea></label>`
          : '') +
        (['censor-1-2', 'conduit-deity'].includes(s.key) && model.deity?.id === 'custom'
          ? `<label>Custom deity name<input name="deity-name" maxlength="100" value="${esc(draft.deityName)}"></label>`
          : ''),
    )
    .join('');
  const n = STEPS.indexOf(step);
  $('#main').innerHTML =
    `<div class="step-heading"><h2>${step}</h2>${step === 'Class' ? classPicker() : ''}</div><p>${step === 'Class' ? classInstructions[model.classId] : instructions[step]}</p>${step === 'Identity' ? identity() : step === 'Background' ? cultures() : ''}${fields}${step === 'Review' ? review() : ''}
    <div class="controls">${n ? stepBtn(STEPS[n - 1], 'Back') : ''}${n < STEPS.length - 1 ? stepBtn(STEPS[n + 1], 'Next · ' + STEPS[n + 1]) : ''}</div>`;
  for (const input of document.querySelectorAll('input[type="search"]')) if (input.value) filterChoices(input);
  summary();
}
function slotRoot(key) {
  return [...document.querySelectorAll('[data-slot]')].find((x) => x.dataset.slot === key);
}
function focusChoice(target) {
  const dest = target.key ? slotRoot(target.key) : target.field ? $('[name="' + target.field + '"]') : null;
  if (!dest) return;
  dest.focus({ preventScroll: true });
  dest.scrollIntoView?.({ block: 'start' });
}
function compactCompleted(s, except) {
  for (const slot of model.slots) {
    if (slot.step !== s || slot.key === except || !slot.complete ||
      slot.minimum !== slot.count || slot.choices.length <= 5 || slot.choices.some((o) => o.ability)) continue;
    compact.add(slot.key);
    filters.delete(slot.key);
  }
}
function jump(s, target = {}) {
  if (step !== s) compactCompleted(s, target.key);
  compact.delete(target.key);
  filters.delete(target.key);
  step = s;
  status = '';
  store();
  draw();
  window.scrollTo(0, 0);
  $('#main h2').setAttribute('tabindex', '-1');
  $('#main h2').focus({ preventScroll: true });
  focusChoice(target);
}
function nextChoice() {
  const order = [...STEPS.slice(STEPS.indexOf(step)), ...STEPS.slice(0, STEPS.indexOf(step))];
  for (const s of order) {
    const todo = model.errors.find((e) => e.step === s);
    if (todo) return jump(s, todo);
  }
  jump('Review');
}
async function confirmException(text) {
  const d = $('#house');
  $('#house-text').textContent = text + ' This exception will appear on your hero’s review.';
  d.returnValue = 'cancel';
  const result = new Promise((resolve) =>
    d.addEventListener('close', () => resolve(d.returnValue === 'accept'), { once: true }),
  );
  d.showModal();
  return result;
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !db) return;
  if (b.hasAttribute('data-next-choice')) return nextChoice();
  if (b.hasAttribute('data-stats')) {
    statsOpen = !statsOpen;
    b.setAttribute('aria-expanded', String(statsOpen));
    b.lastChild.textContent = statsOpen ? 'Hide stats ▴' : 'Hero stats ▾';
    return;
  }
  if (b.hasAttribute('data-expand')) {
    const { slot } = b.closest('[data-slot]').dataset;
    if (compact.has(slot)) compact.delete(slot);
    else compact.add(slot);
    filters.delete(slot);
    const offset = b.getBoundingClientRect().top;
    draw();
    const button = slotRoot(slot).querySelector('[data-expand]');
    button.focus({ preventScroll: true });
    window.scrollBy(0, button.getBoundingClientRect().top - offset);
    return;
  }
  if (b.dataset.step) {
    jump(b.dataset.step, { key: b.dataset.jump, field: b.dataset.field });
    return;
  }
  if (b.hasAttribute('data-new')) {
    if (
      window.confirm(
        'Start a new hero and replace this browser draft? Download this hero first to keep a copy.',
      )
    ) {
      draft = newDraft();
      filters.clear();
      openRules.clear();
      compact.clear();
      statsOpen = false;
      jump('Identity');
    }
    return;
  }
  if (b.hasAttribute('data-save-character')) {
    if (!model.complete || b.disabled) return;
    b.disabled = true;
    try {
      const response = await fetch('save.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Character-Token': document.body.dataset.libraryToken },
        body: JSON.stringify(buildSheet(db, draft)),
      });
      const result = await response.json();
      if (!response.ok || !result.id) throw Error(result.error || 'Could not save your hero.');
      window.location.assign('library.php?id=' + encodeURIComponent(result.id));
    } catch (error) {
      status = error.message || 'Could not save your hero. Try again.';
      b.disabled = false;
      if (b.isConnected) $('.status').textContent = status;
    }
    return;
  }
  if (b.hasAttribute('data-download')) {
    if (!model.complete) return;
    const a = document.createElement('a'),
      sheet = buildSheet(db, draft);
    const url = URL.createObjectURL(new Blob([JSON.stringify(sheet, null, 2)], { type: 'application/json' }));
    a.href = url;
    a.download = (draft.name.trim().replace(/[^\p{L}\p{N}_-]+/gu, '-') || model.classId) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status = 'Your hero file is ready.';
    $('.status').textContent = status;
    return;
  }
  if (!b.hasAttribute('data-option')) return;
  const key = b.closest('[data-slot]').dataset.slot,
    slot = model.slots.find((s) => s.key === key),
    id = b.dataset.option;
  const choice = slot.choices.find((o) => o.id === id);
  const needs = !slot.selected.includes(id) && choice.warning;
  if (needs && !(await confirmException(choice.name + ' · ' + choice.warning))) return;
  if (!setPick(draft, slot, id, Boolean(needs))) return;
  if (key === 'complication' && !draft.picks[key].length) draft.picks[key] = ['none'];
  if (needs) openRules.delete(key + '/house');
  if (['environment', 'organization', 'upbringing'].includes(key) && draft.preset) {
    if (draft.cultureName === draft.preset) draft.cultureName = '';
    draft.preset = '';
  }
  const offset = b.getBoundingClientRect().top;
  compact.delete(key);
  clean();
  status = '';
  store();
  draw();
  const root = slotRoot(key);
  const next = [...(root?.querySelectorAll('[data-option]') || [])].find((x) => x.dataset.option === id);
  if (next?.getClientRects().length) {
    next.focus({ preventScroll: true });
    window.scrollBy(0, next.getBoundingClientRect().top - offset);
  } else if (root) focusChoice({ key });
});
document.addEventListener('toggle', (e) => {
  const details = e.target;
  const field = details.closest('[data-slot]');
  if (!details.isConnected || !field) return;
  const id = details.closest('.choice')?.querySelector('[data-option]')?.dataset.option;
  if (!id && field.querySelector('input[type="search"]')?.value) return;
  const key = field.dataset.slot + '/' + (id || 'house');
  if (details.open) openRules.add(key);
  else openRules.delete(key);
}, true);
document.addEventListener('input', (e) => {
  const f = e.target;
  if (f.type === 'search') return filterChoices(f);
  if (f.name === 'complication-detail' && model.complication?.detailLabel) {
    (draft.complicationDetails ??= {})[model.complication.id] = f.value;
    store();
    summary();
    return;
  }
  const property = {
    'hero-name': 'name',
    'masterwork-name': 'masterworkName',
    'culture-name': 'cultureName',
    'deity-name': 'deityName',
    incident: 'incident',
  }[f.name];
  if (property) {
    draft[property] = f.value;
    model = evaluate(db, draft);
    store();
    navigation();
    summary();
  }
});
document.addEventListener('change', (e) => {
  if (e.target.name === 'hero-level') draft.level = Number(e.target.value);
  else if (e.target.name === 'hero-class') {
    draft.classId = e.target.value;
    openRules.clear();
  } else if (e.target.name === 'culture-preset') {
    const previous = db.cultures.find((c) => c.name === draft.preset);
    const culture = db.cultures.find((c) => c.name === e.target.value);
    if (previous?.language && previous.language === draft.picks['culture-language']?.[0])
      delete draft.picks['culture-language'];
    draft.preset = culture?.name || '';
    draft.cultureName = draft.preset;
    if (culture) {
      for (const k of ['environment', 'organization', 'upbringing']) {
        draft.picks[k] = [culture[k]];
        compact.delete(k);
      }
      if (culture.language) draft.picks['culture-language'] = [culture.language];
    }
  } else return;
  filters.clear();
  clean();
  store();
  draw();
  $('[name="' + e.target.name + '"]').focus({ preventScroll: true });
});
try {
  const response = await fetch('rules.json?v=' + encodeURIComponent(document.body.dataset.build), {
    credentials: 'same-origin',
  });
  if (!response.ok) throw Error('Rules unavailable');
  db = await response.json();
  for (const record of [...db.careers, ...db.complications]) backgroundRules.set(record.id, backgroundText(record));
  load();
  clean();
  store();
  model = evaluate(db, draft);
  compactCompleted(step);
  draw();
} catch (err) {
  $('#main').textContent = 'The rulebook could not open. Reload the builder to try again.';
  console.error(err);
}
