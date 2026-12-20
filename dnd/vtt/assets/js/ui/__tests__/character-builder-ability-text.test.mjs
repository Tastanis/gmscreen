import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import {
  CLASSES,
  abilityParts,
  abilityText,
  evaluate,
  newDraft,
  setPick,
} from '../../../../../character_sheet/builder/rules.mjs';
import { buildSheet } from '../../../../../character_sheet/builder/build-sheet.mjs';

// Brandon, December 1, 2026: "In the character builder, all abilities need to have the full ability text, not a
// summary." An ability's text is what rules.json holds for it: the flavour line, the keywords, the action type, the
// distance, the target, the trigger, every power roll with its three results, every paragraph (effect, strained,
// special) and every spend and persistent line. These tests read that text straight from rules.json and fail when
// any piece of it is missing from what a choice shows, from the review, from the written sheet, or from the saved
// sheet's page.

const builderUrl = new URL('../../../../../character_sheet/builder/', import.meta.url);
const db = JSON.parse(readFileSync(new URL('rules.json', builderUrl)));

/** Every ability of the rules by id, with the top-level list it sits under ("troubadour", "kits", "ancestries"...). */
const rulesAbilities = new Map();
for (const [owner, value] of Object.entries(db))
  (function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node.sections) && node.type && typeof node.id === 'string' && node.name)
      rulesAbilities.set(node.id, { ability: node, owner });
    Object.values(node).forEach(walk);
  })(value);
const abilitiesOf = (owner) => [...rulesAbilities.values()].filter((x) => x.owner === owner).map((x) => x.ability);

const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const lines = (s) =>
  String(s ?? '')
    .split('\n')
    .map(norm)
    .filter(Boolean);
const ACTION = {
  Main: 'Main action',
  Maneuver: 'Maneuver',
  Trigger: 'Triggered action',
  Move: 'Move action',
  NoAction: 'No action',
};
// A paragraph's own label in the rules: "Strained · ...", "Effect: ...", "**Special** ...".
function labelOf(text) {
  const m =
    /^([A-Z][A-Za-z ]{1,28}) · ([\s\S]+)$/.exec(text) ||
    /^(Effect|Special|Strained): ([\s\S]+)$/.exec(text) ||
    /^\*\*([A-Z][A-Za-z ]{1,28})\*\*:? ([\s\S]+)$/.exec(text);
  return m ? [m[1], m[2]] : ['', text];
}

/**
 * The text of an ability as rules.json has it, as a list of [what it is, the words]. `resource` is the class's
 * heroic resource, for an ability that does not name its own. `rolls: false` leaves the power rolls out (the sheet
 * keeps those as rolls, checked on their own).
 */
function writtenText(a, resource, { rolls = true } = {}) {
  const out = [];
  const add = (what, text) => {
    for (const line of lines(text)) out.push([what, line]);
  };
  add('flavour', a.description);
  let lastWasPlainText = false;
  (a.sections || []).forEach((s, i) => {
    const plain = lastWasPlainText;
    lastWasPlainText = false;
    if (s.kind === 'PowerRoll') {
      if (!rolls) return;
      add('power roll ' + i, 'Power Roll + ' + s.characteristic.join(' or ') + ':');
      if (s.name) add('power roll name ' + i, s.name);
      add('≤11 of roll ' + i, '≤11: ' + s.tier1);
      add('12–16 of roll ' + i, '12–16: ' + s.tier2);
      add('17+ of roll ' + i, '17+: ' + s.tier3);
    } else if (s.kind === 'AbilitySectionSpend') {
      const amount = s.value ?? 1;
      const label =
        s.name === 'Persist' ? 'Persistent ' + amount : 'Spend ' + amount + (s.repeatable ? '+' : '') + ' ' + resource;
      const [first, ...rest] = lines(s.effect);
      add('spend ' + i, label + ': ' + first);
      for (const line of rest) add('spend ' + i, line);
    } else {
      for (const raw of s.args) {
        // Force Orbs: the reach of an orb is filled in from the hero's ranged distance.
        const [before, after] = raw.trim().split('{distance}');
        const [label, text] = labelOf(before);
        const [first, ...rest] = lines(text);
        // Rules text with no label of its own is the ability's effect.
        add('paragraph ' + i, (label || (plain ? '' : 'Effect')) + (label || !plain ? ': ' : '') + first);
        for (const line of rest) add('paragraph ' + i, line);
        if (after !== undefined) add('paragraph ' + i, after);
        lastWasPlainText = !label;
      }
    }
  });
  return out;
}
/** The header of an ability as rules.json has it: keywords, action type, cost, distance, target, trigger. */
function writtenHeader(a, resource) {
  const out = [];
  for (const k of a.keywords || []) out.push(['keyword', k]);
  const free = a.type.free || a.type.args?.[1]?.free;
  out.push(['action type', (free ? 'Free ' + ACTION[a.type.kind].toLowerCase() : ACTION[a.type.kind]) || '']);
  for (const q of a.type.qualifiers || []) out.push(['action type note', q]);
  if (a.cost === 'signature') out.push(['cost', 'Signature']);
  if (typeof a.cost === 'number') out.push(['cost', a.cost + ' ' + resource]);
  for (const d of a.distance || [])
    for (const word of [d.type, d.value, d.value2, d.within, d.count, ...(d.args || [])])
      if (word !== undefined && word !== '') out.push(['distance', String(word)]);
  if (a.distance?.length) out.push(['distance', 'Distance: ']);
  if (a.target) out.push(['target', 'Target: ' + a.target]);
  if (a.type.kind === 'Trigger') out.push(['trigger', 'Trigger: ' + a.type.args[0]]);
  return out;
}
function assertHasAll(shown, pieces, where) {
  const text = norm(shown).toLowerCase();
  for (const [what, words] of pieces)
    assert.ok(text.includes(norm(words).toLowerCase()), where + ' is missing its ' + what + ': ' + words);
}

/** Finish a hero, taking `prefer`'s choice where it names one and the first allowed choice otherwise. */
function finish(classId, level, prefer = () => false) {
  const draft = { ...newDraft(), name: 'Text hero', classId, level };
  for (let i = 0; i < 400; i++) {
    const model = evaluate(db, draft);
    if (model.complete) return { draft, model };
    const slot = model.slots.find((s) => !s.complete);
    assert.ok(slot, JSON.stringify(model.errors));
    const choices = slot.choices.filter(
      (c) =>
        !c.warning &&
        !slot.selected.includes(c.id) &&
        (!c.family || !slot.choices.some((x) => x.family === c.family && slot.selected.includes(x.id))),
    );
    const candidate =
      choices.find((c) => prefer(slot, c)) || choices.find((c) => !slot.points || c.cost <= slot.count - slot.total);
    assert.ok(candidate, slot.source + ' · ' + slot.title);
    assert.ok(setPick(draft, slot, candidate.id), slot.key + ' ' + candidate.name);
  }
  assert.fail('No finished hero');
}
// A class with no subclasses (the Conduit) is built once.
const subclassesOf = (classId) => db[classId].subclasses?.map((s) => s.name) ?? [''];
const resourceOf = (classId) => CLASSES[classId].resource;

test('the plain text of every ability in the rules has every piece of it', () => {
  assert.ok(rulesAbilities.size > 500, 'the rules hold every ability of the game');
  for (const { ability, owner } of rulesAbilities.values()) {
    const resource = ability.resource || (CLASSES[owner]?.resource ?? 'Essence');
    const text = abilityText(ability, { resource });
    assertHasAll(text, [...writtenHeader(ability, resource), ...writtenText(ability, resource)], ability.name);
    // The parts the choice screen draws are the same text, section for section and in the rulebook's order.
    const parts = abilityParts(ability, { resource });
    const rollsFirst = ability.sections.map((s) => s.kind === 'PowerRoll');
    assert.ok(parts.body.length >= ability.sections.length, ability.name + ' lost a section');
    assert.deepEqual(
      parts.body.filter((p) => p.tiers).map((p) => p.tiers),
      ability.sections.filter((s) => s.kind === 'PowerRoll').map((s) => [s.tier1, s.tier2, s.tier3]),
      ability.name + ': the three results of each power roll, as written',
    );
    assert.equal(Boolean(parts.body[0]?.tiers), Boolean(rollsFirst[0]), ability.name + ' keeps its order');
  }
});

test('a spread of abilities read as the rulebook prints them', () => {
  const text = (id, resource) => abilityText(rulesAbilities.get(id).ability, { resource }).split('\n');
  // A power roll and nothing else, with a cost.
  assert.deepEqual(text('troubadour-dramatic-reversal'), [
    'Give the audience a surprise.',
    'Area, Magic · Main action · 5 Drama',
    'Distance: 3 Burst',
    'Target: Self and each ally in the area',
    'Power Roll + Presence:',
    '≤11: The target can shift 1 square and make a free strike.',
    '12–16: The target can shift up to 2 squares and make a free strike that gains an edge.',
    '17+: The target can shift up to 3 squares and make a free strike that gains an edge, then can spend a Recovery.',
  ]);
  // A power roll, an effect after it, and a spend that can be made more than once.
  assert.deepEqual(text('troubadour-artful-flourish').slice(1), [
    'Melee, Strike, Weapon · Main action · Signature',
    'Distance: Melee 1',
    'Target: Two creatures or objects',
    'Power Roll + Agility:',
    '≤11: 2 damage',
    '12–16: 5 damage',
    '17+: 7 damage',
    'Effect: You can shift up to 3 squares.',
    'Spend 2+ Drama: You can target one additional creature or object for every 2 drama spent.',
  ]);
  // A triggered action with a spend.
  assert.deepEqual(text('elementalist-sub-1-1-3', 'Essence').slice(1), [
    'Earth, Magic, Ranged · Triggered action',
    'Distance: Ranged 10',
    'Target: Self or one ally',
    'Trigger: The target takes damage.',
    'Effect: The damage is halved.',
    'Spend 1 Essence: If the damage has any potency effects associated with it, reduce the potency by 1 for the target.',
  ]);
  // An Elementalist ability with a persistent cost.
  assert.deepEqual(text('elementalist-ability-9', 'Essence').slice(-2), [
    '17+: 6 psychic damage',
    'Persistent 1: At the start of your turn, you can use a maneuver to use this ability again without spending essence.',
  ]);
  // An effect before the roll, the roll, and a strained line after it.
  const orbs = text('talent-force-orbs');
  assert.match(orbs[4], /^Effect: You create three size 1T orbs .* within 5 squares as a ranged strike/);
  assert.equal(orbs[5], 'Power Roll + Reason:');
  assert.equal(orbs[9], 'Strained: You create five orbs, and you are weakened while you have any orbs active.');
  // A performance: no action, an aura.
  assert.deepEqual(text('troubadour-blocking').slice(1, 4), [
    'Area, Magic, Performance · No action',
    'Distance: 2 Aura',
    'Target: Each creature in the area',
  ]);
  // Two spends on one ability, and a second labelled paragraph.
  assert.ok(text('talent-minor-telekinesis').includes('Spend 3 Clarity: You can vertical slide the target.'));
  assert.ok(text('tactician-battle-plan').some((line) => line.startsWith('Mark Benefit: Until the end of')));
  // A kit's signature ability, and what the rules add to an action type.
  assert.ok(text('kit-dual-wielder-signature').some((line) => line.startsWith('Effect: If you use this ability')));
  assert.ok(text('elementalist-1-4', 'Essence')[1].endsWith('Main action (can be used as a ranged free strike)'));
});

test('every ability offered as a choice carries its whole text, for every class and subclass', () => {
  const kits = new Map(db.kits.map((k) => [k.id, k]));
  const offered = new Set();
  for (const classId of Object.keys(CLASSES))
    for (const subclass of subclassesOf(classId)) {
      const { model } = finish(classId, 10, (slot, c) => slot.key === 'subclass' && c.name === subclass);
      const resource = resourceOf(classId);
      for (const slot of model.slots)
        for (const o of slot.choices) {
          const where = CLASSES[classId].name + ' · ' + slot.title + ' · ' + o.name;
          if (rulesAbilities.has(o.id)) {
            // It is drawn as the ability's own card (builder.mjs), from the ability itself.
            assert.ok(o.ability, where + ' is an ability and is offered with its text');
            assert.equal(o.ability.id, o.id);
            // Its button is named for the ability alone (pages-start presses it by that name); the domain an
            // ability comes with is said above its text.
            assert.equal(o.summary, undefined, where);
            if (slot.key.includes('domain-ability')) assert.ok(o.from && o.description.startsWith(o.from), where);
            offered.add(o.id);
          }
          // A kit's rule holds its signature ability, whole (a kit offered again only for one of its bonuses has no rule).
          const shown = o.ability || (o.description ? kits.get(o.id)?.ability : null);
          if (!shown) continue;
          const own = shown.resource || resource;
          assertHasAll(o.description, [...writtenHeader(shown, own), ...writtenText(shown, own)], where);
          if (o.ability) {
            assert.deepEqual(abilityParts(shown, { resource: own }).body.length >= shown.sections.length, true, where);
            // What the rules hold for it and what is offered are the same ability, section for section (a
            // stormwight's damage type and a second kit's damage are worked in, never taken out).
            assert.equal(shown.sections.length, rulesAbilities.get(o.id).ability.sections.length, where);
          }
        }
    }
  // Every ability on a class's own list is offered somewhere by level 10, for the two classes checked in full.
  for (const classId of ['troubadour', 'elementalist'])
    for (const a of db[classId].abilities) assert.ok(offered.has(a.id), a.name + ' is offered');
});

const DAMAGE_TYPES = ['acid', 'cold', 'corruption', 'fire', 'holy', 'lightning', 'poison', 'psychic', 'sonic'];
const decode = (html) =>
  String(html || '')
    .replace(/<br\s*\/?>/g, '\n')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
// One result of a power roll on the sheet: the damage as numbers (the characteristic and the kit worked in), its
// type, and everything after it word for word; a result with no plain damage is kept whole.
function assertTierKept(written, tier, where) {
  const mask = (s) => norm(s).replace(/\d+/g, '#');
  if (!tier.damage) return assert.equal(mask(tier.notes), mask(written), where);
  const m = /^(.*?)\bdamage\b[;,.:]?\s*(.*)$/s.exec(written);
  assert.ok(m, where + ' has damage on the sheet and in the rules');
  assert.match(tier.damage, /^(\d+d\d+ \+ )?\d+$/, where);
  const type = /([A-Za-z]+)\s*$/.exec(m[1])?.[1] || '';
  assert.equal(tier.damageType, DAMAGE_TYPES.includes(type.toLowerCase()) ? type : '', where + ' damage type');
  assert.equal(norm(tier.notes), norm(m[2]), where + ' after the damage');
}
// One written ability against the ability the hero has (`a`: the rules' ability as the hero's choices leave it).
function assertSheetAbility(x, a, resource, where) {
  const own = a.resource || resource;
  assert.equal(x.catalogId, a.id, where + ' still says which ability of the game it is');
  assert.equal(typeof x.description, 'string');
  assert.ok(!x.description.includes('\n'), where + ': the description is HTML, its lines parted by <br>');
  assert.deepEqual(x.tags, a.keywords || [], where + ' keywords');
  assert.equal(x.target, a.target || '', where + ' target');
  assert.equal(Boolean(x.range), Boolean(a.distance?.length), where + ' distance');
  for (const d of a.distance || []) if (d.type) assert.ok(x.range.toLowerCase().includes(d.type.toLowerCase()), where + ' distance ' + d.type);
  if (a.type.kind === 'Trigger') assert.equal(x.trigger, a.type.args[0], where + ' trigger');
  assert.equal(x.cost, typeof a.cost === 'number' ? a.cost + ' ' + own : '', where + ' cost');
  assert.ok(x.actionLabel, where + ' action type');
  // Every paragraph that is not a power roll, each on a line of its own under the rulebook's label.
  const described = decode(x.description).split('\n').map(norm);
  for (const [what, words] of writtenText(a, own, { rolls: false }))
    assert.ok(
      described.some((line) => line.includes(norm(words))),
      where + ' is missing its ' + what + ' on the sheet: ' + words,
    );
  // Every power roll, in the structure the play sheet reads, with all three results.
  const rolls = a.sections.filter((s) => s.kind === 'PowerRoll');
  rolls.forEach((s, i) => {
    const tests = x.tests.filter((t) => t.id.startsWith(x.id + '-roll-' + i));
    assert.ok(tests.length >= 1, where + ' power roll ' + i);
    for (const t of tests) {
      for (const c of s.characteristic) assert.ok(t.label.includes(c), where + ' rolls ' + c);
      if (s.name) assert.ok(t.label.includes(s.name), where + ' roll name');
      assert.deepEqual(Object.keys(t.tiers), ['low', 'mid', 'high']);
      assertTierKept(s.tier1, t.tiers.low, where + ' ≤11');
      assertTierKept(s.tier2, t.tiers.mid, where + ' 12–16');
      assertTierKept(s.tier3, t.tiers.high, where + ' 17+');
    }
  });
  assert.equal(x.tests.length >= rolls.length, true, where + ' keeps every power roll');
}
/**
 * Heroes of one class and subclass at level 10, built again and again, each time choosing abilities no earlier hero
 * had, until no build adds a new one. Calls `each(sheet, model, draft)` for every hero; returns the ability ids seen.
 */
function everyAbilityOnASheet(classId, subclass, each) {
  const written = new Set();
  for (let round = 0; round < 40; round++) {
    const before = written.size;
    const { draft, model } = finish(classId, 10, (slot, c) =>
      slot.key === 'subclass' ? c.name === subclass : Boolean(c.ability) && !written.has(c.id),
    );
    const sheet = buildSheet(db, draft);
    for (const x of Object.values(sheet.actions).flat()) if (x.catalogId) written.add(x.catalogId);
    each(sheet, model, draft);
    if (written.size === before) break;
  }
  return written;
}

test('the written sheet has the whole text of every ability, for every ability of two classes', () => {
  for (const classId of ['troubadour', 'elementalist']) {
    const resource = resourceOf(classId);
    const written = new Set();
    for (const subclass of subclassesOf(classId)) {
      const seen = everyAbilityOnASheet(classId, subclass, (sheet, model) => {
        for (const x of Object.values(sheet.actions).flat()) {
          const a = model.actions.find((v) => v.id === x.catalogId);
          if (!a) {
            assert.match(x.id, /^basic-strike-/, x.name + ' is an ability of the hero');
            continue;
          }
          const inRules = rulesAbilities.get(a.id)?.ability;
          if (inRules) assert.equal(a.sections.length, inRules.sections.length, a.name + ' keeps every section');
          assertSheetAbility(x, a, resource, CLASSES[classId].name + ' · ' + x.name);
        }
      });
      for (const id of seen) written.add(id);
    }
    // Every ability the rules list under the class reached a sheet and was checked there.
    for (const a of abilitiesOf(classId)) assert.ok(written.has(a.id), a.name + ' was written to a sheet');
  }
});

test('the written sheet has the whole text of the abilities of every other class too', () => {
  for (const classId of Object.keys(CLASSES).filter((id) => id !== 'troubadour' && id !== 'elementalist'))
    for (const subclass of subclassesOf(classId)) {
      const { draft, model } = finish(classId, 10, (slot, c) => slot.key === 'subclass' && c.name === subclass);
      const sheet = buildSheet(db, draft);
      let checked = 0;
      for (const x of Object.values(sheet.actions).flat()) {
        const a = model.actions.find((v) => v.id === x.catalogId);
        if (!a) continue;
        assertSheetAbility(x, a, resourceOf(classId), CLASSES[classId].name + ' · ' + x.name);
        checked++;
      }
      assert.ok(checked >= 10, CLASSES[classId].name + ' ' + subclass + ' has its abilities on the sheet');
    }
});

test('a hero built yesterday: Dramatic Reversal and Hypnotic Overtones are whole on the sheet', () => {
  const wanted = ['Dramatic Reversal', 'Hypnotic Overtones', 'Artful Flourish'];
  const { draft } = finish('troubadour', 3, (slot, c) => wanted.includes(c.name));
  const sheet = buildSheet(db, draft);
  const reversal = sheet.actions.mains.find((a) => a.name === 'Dramatic Reversal');
  assert.equal(reversal.catalogId, 'troubadour-dramatic-reversal');
  assert.equal(reversal.description, 'Give the audience a surprise.');
  assert.deepEqual(reversal.tags, ['Area', 'Magic']);
  assert.equal(reversal.range, '3 Burst');
  assert.equal(reversal.target, 'Self and each ally in the area');
  assert.equal(reversal.cost, '5 Drama');
  assert.equal(reversal.tests[0].label, 'Power Roll · Presence');
  assert.deepEqual(
    ['low', 'mid', 'high'].map((k) => reversal.tests[0].tiers[k].notes),
    [
      'The target can shift 1 square and make a free strike.',
      'The target can shift up to 2 squares and make a free strike that gains an edge.',
      'The target can shift up to 3 squares and make a free strike that gains an edge, then can spend a Recovery.',
    ],
  );
  const overtones = sheet.actions.mains.find((a) => a.name === 'Hypnotic Overtones');
  assert.equal(
    overtones.description,
    'You produce an entrancing note that twists the senses in a spectacular fashion.<br>' +
      'Spend 2+ Drama: The size of the burst increases by 1 for every 2 drama spent.',
  );
  assert.deepEqual(
    ['low', 'mid', 'high'].map((k) => overtones.tests[0].tiers[k].notes),
    [
      'Slide 1; I &lt; [weak], dazed (save ends)',
      'Slide 1; I &lt; [average], dazed (save ends)',
      'Slide 2; I &lt; [strong], dazed (save ends)',
    ].map(decode),
  );
  const flourish = sheet.actions.mains.find((a) => a.name === 'Artful Flourish');
  assert.equal(
    flourish.description,
    'And they said practicing fencing was a waste!<br>Effect: You can shift up to 3 squares.<br>' +
      'Spend 2+ Drama: You can target one additional creature or object for every 2 drama spent.',
  );
});

// The pages themselves. Each import of builder.mjs or saved-sheet.mjs is its own page with its own document.
async function openPage(t, html, url) {
  const dom = new JSDOM(html, { url });
  const globals = { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
  t.after(() => dom.window.close());
  dom.window.scrollTo = () => {};
  dom.window.scrollBy = () => {};
  return dom;
}

// Each power roll is drawn under its own heading, its three results as three rows, word for word.
function assertRollsDrawn(root, a, where) {
  const rolls = a.sections.filter((s) => s.kind === 'PowerRoll');
  assert.deepEqual(
    [...root.querySelectorAll('.roll')].map((p) => p.textContent),
    rolls.map((s) => (s.name ? s.name + ' · ' : '') + 'Power Roll + ' + s.characteristic.join(' or ') + ':'),
    where,
  );
  assert.deepEqual(
    [...root.querySelectorAll('.tiers')].map((dl) => [...dl.children].map((cell) => cell.textContent)),
    rolls.map((s) => ['≤11', s.tier1, '12–16', s.tier2, '17+', s.tier3]),
    where,
  );
}

test('the choice screen and the review show each ability whole, open, for every ability of two classes', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => db }));
  const shown = new Set();
  let page = 0;
  for (const classId of ['troubadour', 'elementalist']) {
    const resource = resourceOf(classId);
    for (const subclass of subclassesOf(classId)) {
      // A finished level 10 hero, so every choice of the class is on the Class step.
      const { draft, model } = finish(classId, 10, (slot, c) => slot.key === 'subclass' && c.name === subclass);
      const dom = await openPage(
        t,
        '<body data-account="text"><nav id="steps"></nav><main id="main"></main><aside id="summary"></aside></body>',
        'http://localhost/dnd/character_sheet/builder/',
      );
      const { document, localStorage } = dom.window;
      localStorage.setItem('draw-steel.builder.v1.text', JSON.stringify({ draft, step: 'Class' }));
      await import(new URL('builder.mjs?page=' + ++page, builderUrl));
      const slots = model.slots.filter((s) => s.step === 'Class');
      let cards = 0;
      for (const slot of slots) {
        const field = [...document.querySelectorAll('#main [data-slot]')].find((f) => f.dataset.slot === slot.key);
        assert.ok(field, slot.title + ' is on the Class step');
        for (const o of slot.choices.filter((c) => c.ability)) {
          const where = CLASSES[classId].name + ' · ' + slot.title + ' · ' + o.name;
          const choice = [...field.querySelectorAll('.choice')].find(
            (c) => c.querySelector('[data-option]').dataset.option === o.id,
          );
          const text = choice.querySelector('.ability-text');
          assert.ok(text, where + ' shows its text');
          assert.equal(text.closest('details'), null, where + ': the text is open, not behind "Rule"');
          assert.equal(choice.querySelector('details'), null, where + ' has nothing more to open');
          const own = o.ability.resource || resource;
          assertHasAll(
            text.textContent,
            [...writtenHeader(o.ability, own), ...writtenText(o.ability, own, { rolls: false })],
            where + ' on the choice screen',
          );
          assertRollsDrawn(text, o.ability, where + ' on the choice screen');
          shown.add(o.id);
          cards++;
        }
      }
      assert.ok(cards >= 20, CLASSES[classId].name + ' ' + subclass + ' offers its abilities with their text');
      // A choice that is not an ability keeps its rule to open.
      assert.ok(document.querySelector('#main [data-slot="subclass"] details summary'));

      document.querySelector('#steps [data-step="Review"]').click();
      const review = [...document.querySelectorAll('#main .review-box')].find(
        (box) => box.querySelector('h3')?.textContent === 'Abilities',
      );
      const listed = [...review.querySelectorAll('details')];
      assert.equal(listed.length, model.actions.length);
      model.actions.forEach((a, i) => {
        const own = a.resource || resource;
        assert.equal(listed[i].querySelector('summary').textContent, a.name);
        assertHasAll(
          listed[i].querySelector('.ability-text').textContent,
          [...writtenHeader(a, own), ...writtenText(a, own, { rolls: false })],
          a.name + ' in the review',
        );
        assertRollsDrawn(listed[i], a, a.name + ' in the review');
        shown.add(a.id);
      });
    }
    for (const a of abilitiesOf(classId)) assert.ok(shown.has(a.id), a.name + ' was shown with its whole text');
  }
});

test('a saved sheet shows each ability whole: nothing is cut to four lines behind "More"', async (t) => {
  const { draft, model } = finish('troubadour', 10, (slot, c) => slot.key === 'subclass' && c.name === 'Virtuoso');
  const sheet = buildSheet(db, draft);
  const dom = await openPage(
    t,
    '<body><section id="saved-sheet" class="sp"></section><script type="application/json" id="snapshot">' +
      JSON.stringify(sheet).replaceAll('<', '\\u003c') +
      '</script></body>',
    'http://localhost/dnd/character_sheet/builder/library.php?id=1',
  );
  const { document } = dom.window;
  await import(new URL('saved-sheet.mjs?page=1', builderUrl));
  [...document.querySelectorAll('[data-sheet-tab]')].find((b) => b.dataset.sheetTab === 'abilities').click();
  const cards = [...document.querySelectorAll('#saved-sheet .sp-ab')];
  const written = Object.values(sheet.actions).flat();
  assert.equal(cards.length, written.length);
  let long = 0;
  for (const card of cards) {
    const x = written.find((v) => v.id === card.dataset.id);
    const a = model.actions.find((v) => v.id === x.catalogId);
    assert.equal(card.querySelector('[data-sheet-more]'), null, x.name + ' has no "More" to press');
    if (card.classList.contains('long')) {
      long++;
      assert.ok(card.classList.contains('open'), x.name + ' is open');
    }
    if (!a) continue;
    const own = a.resource || 'Drama';
    // The card joins the lines of a paragraph, so each line of the rules is looked for by itself.
    const text = card.textContent;
    assertHasAll(text, writtenText(a, own, { rolls: false }), x.name + ' on the saved sheet');
    assertHasAll(
      text,
      [
        ...(a.keywords || []).map((k) => ['keyword', k]),
        ['distance', x.range],
        ['target', a.target],
        ['trigger', a.type.kind === 'Trigger' ? 'Trigger: ' + a.type.args[0] : ''],
        ...x.tests.flatMap((test) => Object.values(test.tiers).map((tier) => ['roll result', tier.notes])),
      ],
      x.name + ' on the saved sheet',
    );
    assert.equal(card.querySelectorAll('.sp-tr').length, x.tests.length * 3, x.name + ' shows three results a roll');
  }
  assert.ok(long >= 1, 'the hero has long abilities, and they are open');
});
