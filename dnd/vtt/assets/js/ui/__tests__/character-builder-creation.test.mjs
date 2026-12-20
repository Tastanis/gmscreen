import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newDraft, evaluate, setPick, backgroundText } from '../../../../../character_sheet/builder/rules.mjs';
import { buildSheet, startingRewards } from '../../../../../character_sheet/builder/build-sheet.mjs';
import { mergeWithDefaults } from '../../../../../character_sheet/parts/sheet-model.js';
import { recordHtml } from '../../../../../character_sheet/parts/sheet-parts.js';
import { resolveHeroicResourceAmount } from '../heroic-resource-automation.js';
import { skillBonusFromSkills } from '../hiding.js';

const db = JSON.parse(readFileSync(new URL('../../../../../character_sheet/builder/rules.json', import.meta.url)));
const draftFor = (complication, overrides = {}) => ({
  ...newDraft(), name: 'Test hero', incident: 'The bridge fell.', deityName: 'Test patron',
  picks: { complication: [complication] }, ...overrides,
});
function complete(draft, random = () => 0) {
  for (let n = 0; n < 120; ++n) {
    const model = evaluate(db, draft);
    if (model.complete) return buildSheet(db, draft);
    const slot = model.slots.find((s) => !s.complete);
    assert.ok(slot, JSON.stringify(model.errors));
    const legal = slot.choices.filter((o) => !slot.selected.includes(o.id) && !o.warning && !o.unavailable &&
      (!slot.points || o.cost <= slot.count - slot.total) &&
      (!o.family || !slot.choices.some((c) => c.family === o.family && slot.selected.includes(c.id))));
    if (!legal.length && slot.replacePerk) {
      const perk = model.slots.find((s) => s.key === slot.replacePerk.key);
      const id = slot.key.replace(/-focus$/, '');
      assert.ok(setPick(draft, perk, id));
      const open = evaluate(db, draft).slots.find((s) => s.key === perk.key);
      const other = open.choices.find((c) => !c.warning && !open.selected.includes(c.id) &&
        !['perk-area-of-expertise', 'perk-specialist'].includes(c.id));
      assert.ok(setPick(draft, open, other.id));
      continue;
    }
    const choice = legal[Math.floor(random() * legal.length)];
    assert.ok(choice && setPick(draft, slot, choice.id), draft.name + ' · ' + slot.key);
  }
  assert.fail('Cannot complete ' + JSON.stringify(draft));
}

// Independent class baselines from the nine Heroes v1.01b class chapters. Use a seeded mix of choices so
// an unexpected interaction is repeatable in CI. The other builder tests enumerate abilities and domain/kit pairs.
test('seeded legal heroes at all 90 class/level combinations survive a native sheet round trip', () => {
  let state = 0x5a17;
  const next = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32);
  const classes = {
    censor: ['might presence', 21, 9, 12, 'Wrath'],
    conduit: ['intuition', 18, 6, 8, 'Piety'],
    elementalist: ['reason', 18, 6, 8, 'Essence'],
    fury: ['might agility', 21, 9, 10, 'Ferocity'],
    null: ['agility intuition', 21, 9, 8, 'Discipline'],
    shadow: ['agility', 18, 6, 8, 'Insight'],
    tactician: ['might reason', 21, 9, 10, 'Focus'],
    talent: ['reason presence', 18, 6, 8, 'Clarity'],
    troubadour: ['agility presence', 18, 6, 8, 'Drama'],
  };
  let build = 0;
  for (const [classId, [primary, start, growth, recoveries, resource]] of Object.entries(classes)) {
    for (let level = 1; level <= 10; ++level) {
      const name = classId + ' ' + level;
      const draft = draftFor(db.complications[(build++ * 37) % db.complications.length].id,
        { name, level, classId });
      const payload = complete(draft, next);
      const { hero, actions, features } = mergeWithDefaults(JSON.parse(JSON.stringify(payload)));
      const model = evaluate(db, draft);
      const active = new Set(model.grants.filter((f) => !f.replacedBy).map((f) => f.id));
      const bonus = (id, n) => active.has(id) ? n : 0;
      const echelon = 1 + Number(level >= 4) + Number(level >= 7) + Number(level === 10);
      assert.deepEqual(model.warnings, [], name);
      assert.equal(hero.name, name);
      assert.equal(hero.class.toLowerCase(), classId);
      assert.equal(hero.level, level);
      assert.equal(hero.resource.title, resource);
      for (const stat of primary.split(' ')) assert.equal(hero.stats[stat], echelon + 1, name);
      const stamina = start + (level - 1) * growth + Number(hero.kit.stamina || 0) +
        echelon * (bonus('dwarf-feature-2-5', 6) + bonus('comp-elemental-inside-b', 3) +
          bonus('null-1-7ab', 6) + bonus('elementalist-1-7aa', 3) + bonus('elementalist-1-7e-1', 6) +
          bonus('conduit-armor-stamina', 3) + bonus('conduit-steel-stamina', 6) +
          bonus('talent-battle-stamina', 3) + bonus('talent-density-stamina', 6)) +
        bonus('comp-infernalContractButLikeBad-bc', 3) + bonus('null-9-1a', 21) +
        bonus('elementalist-sub-1-2-1', level * 3);
      assert.equal(hero.vitals.staminaMax, stamina, name);
      assert.equal(hero.vitals.currentStamina, stamina, name);
      assert.equal(hero.vitals.recoveryValue, Math.floor(stamina / 3) + bonus('comp-wodewalker-b', echelon + 1), name);
      assert.equal(hero.vitals.recoveriesMax, recoveries + bonus('human-feature-2-5', 2) +
        bonus('elementalist-sub-3-8-1a', 2) + bonus('comp-punishment-curse-b', 1) -
        bonus('comp-primordial-sickness-d', 1), name);
      const turn = hero.resource.automation.rules.find((r) => r.event === 'turnStart');
      const fixed = ['censor', 'null', 'tactician', 'elementalist'].includes(classId);
      const amount = resolveHeroicResourceAmount(turn.effect.amount, { level }, () => 0).amount;
      assert.equal(amount, fixed ? 2 + Number(level >= 7) + Number(level === 10)
        : 1 + Number(level >= 7) + Number(classId === 'talent' && level === 10), name);
      for (const items of [features, Object.values(actions).flat()])
        assert.equal(new Set(items.map((o) => o.id)).size, items.length, name);
      assert.ok(features.every((f) => f.text && f.title), name);
      assert.deepEqual(buildSheet(db, JSON.parse(JSON.stringify(draft))), payload, name);
    }
  }
});

test('creation-time complication limits take precedence over career awards', () => {
  for (const [id, level, career, wealth, renown] of [
    ['comp-indebted', 1, 'Aristocrat', -5, 1],
    ['comp-strangeInheritance', 1, 'Politician', 1, 1],
    ['comp-betrothed', 1, 'Performer', 1, 0],
    ['comp-betrothed', 2, 'Gladiator', 1, 1],
    ['comp-betrothed', 3, 'Gladiator', 1, 2],
  ]) {
    const draft = draftFor(id, { level });
    draft.picks.career = [db.careers.find((c) => c.name === career).id];
    const { hero } = complete(draft);
    assert.equal(hero.wealth, wealth);
    assert.equal(hero.renown, renown);
    assert.ok(recordHtml({ hero }, null).includes('Renown</small><b>' + renown + '</b>'));
  }
});

test('the starting rewards shown on Review and earned from a career match the export', () => {
  for (const [career, points] of [['Artisan', 240], ['Warden', 120], ['Gladiator', 0]]) {
    const draft = draftFor('comp-betrothed');
    draft.picks.career = [db.careers.find((c) => c.name === career).id];
    const { hero, features } = complete(draft);
    assert.deepEqual(startingRewards(evaluate(db, draft)), { wealth: hero.wealth, renown: 0, projectPoints: points });
    if (points) assert.ok(features.some((f) => f.title === 'Project Points' && f.text.includes(String(points))));
  }
});

test('career and complication previews include the rules before making a choice', () => {
  for (const record of [...db.careers, ...db.complications]) {
    const text = backgroundText(record);
    assert.ok(text.length > record.description.trim().length, record.name);
    assert.doesNotMatch(text, /undefined|NaN|\[object Object\]/);
  }
  const agent = backgroundText(db.careers.find((c) => c.name === 'Agent'));
  for (const phrase of ['Sneak', 'Interpersonal', 'Intrigue', '2 languages', 'perk from Intrigue'])
    assert.ok(agent.includes(phrase));
  const rival = backgroundText(db.complications.find((c) => c.name === 'Rival'));
  assert.match(rival, /\+3/);
  assert.match(rival, /Bane/);
});

test('incompatible complications wait for correction after an ancestry or class change', () => {
  for (const [ancestry, picks] of [
    ['high-elf', { 'high-elf-feature-2': ['high-elf-feature-2-5'] }],
    ['time-raider', { 'time-raider-feature-2': ['time-raider-feature-2-6'] }],
    ['revenant', { 'revenant-feature-1': ['ancestry-high-elf'], 'revenant-feature-4': ['former-high-elf-feature-2-5'] }],
  ]) {
    const draft = draftFor('comp-gnollMauled');
    Object.assign(draft.picks, { ancestry: ['ancestry-' + ancestry], ...picks });
    const model = evaluate(db, draft);
    const denied = model.slots.find((s) => s.key === 'complication');
    assert.equal(denied.pendingChoice, 'comp-gnollMauled', ancestry);
    assert.equal(denied.revisit.step, 'Ancestry');
    assert.equal(setPick(draft, denied, 'comp-gnollMauled', true), false);
    assert.ok(!model.complication && !model.grants.some((g) => g.id.startsWith('comp-gnoll')));
    draft.picks.ancestry = ['ancestry-polder'];
    assert.equal(evaluate(db, draft).complication.name, 'Gnoll-Mauled');
  }
  const draft = draftFor('none', { classId: 'fury' });
  draft.picks.subclass = ['fury-stormwight'];
  complete(draft);
  draft.picks.complication = ['comp-slightCaseOfLycanthropy'];
  const model = evaluate(db, draft);
  assert.equal(model.errors.length, 1);
  assert.match(model.errors[0].message, /Stormwight/);
  assert.throws(() => buildSheet(db, draft), /Complete/);
  const slot = model.slots.find((s) => s.key === 'complication');
  assert.equal(slot.revisit.key, 'subclass');
  draft.picks.subclass = ['fury-reaver'];
  assert.equal(complete(draft).hero.complication, 'Slight Case of Lycanthropy');
});

test('open languages are recorded separately, obey their source and can be chosen later', () => {
  const draft = draftFor('comp-ivoryTower');
  draft.picks.career = ['career-agent'];
  draft.picks['career-agent-feature-4'] = ['defer-language-1', 'defer-language-2'];
  draft.picks['comp-ivoryTower-lang'] = ['defer-language-1'];
  const sheet = complete(draft);
  assert.ok(sheet.features.some((f) => f.id === 'builder-career-agent-feature-4-open' &&
    f.title.includes('2 languages open')));
  assert.ok(sheet.features.some((f) => f.id === 'builder-comp-ivoryTower-lang-open' && f.text.includes('Dead')));
  assert.ok(!sheet.sidebar.lists.languages.some((name) => name.includes('defer')));
  assert.deepEqual(evaluate(db, draft).warnings, []);
  const slot = evaluate(db, draft).slots.find((s) => s.key === 'comp-ivoryTower-lang');
  const language = slot.choices.find((o) => !o.warning && !o.deferred);
  assert.equal(db.languages.find((o) => o.name === language.id).type, 'Dead');
  assert.ok(setPick(draft, slot, language.id));
  const updated = buildSheet(db, draft);
  assert.ok(updated.sidebar.lists.languages.includes(language.id));
  assert.ok(!updated.features.some((f) => f.id === 'builder-comp-ivoryTower-lang-open'));
  const shipwreck = draftFor('comp-shipwrecked');
  shipwreck.picks['culture-language'] = ['defer-language-1'];
  complete(shipwreck);
  assert.ok(!evaluate(db, shipwreck).slots.find((s) => s.key === 'comp-shipwrecked-d').choices
    .some((o) => o.id.startsWith('defer-')));
});

test('supplemental treasure in an old draft waits for confirmation before granting a house rule', () => {
  const draft = draftFor('comp-betrothed');
  const key = 'comp-betrothed-b';
  const item = 'Snakerattle Bangle';
  draft.picks[key] = [item];
  const model = evaluate(db, draft);
  const slot = model.slots.find((s) => s.key === key);
  assert.equal(slot.pendingChoice, item);
  assert.ok(!slot.complete && !model.grants.some((f) => f.name === item));
  assert.equal(setPick(draft, slot, item), false);
  assert.equal(setPick(draft, slot, item, true), true);
  const { features } = complete(draft);
  assert.ok(features.some((f) => f.title === item));
  assert.ok(features.some((f) => f.id === 'builder-exceptions' && f.text.includes(item)));
});

test('Raised by Beasts suppresses all culture grants even when a draft already had a culture', () => {
  const draft = draftFor('none', { cultureName: 'College Conclave' });
  complete(draft);
  draft.picks.complication = ['comp-raisedByBeasts'];
  draft.complicationDetails = { 'comp-raisedByBeasts': 'Wolf' };
  const { hero, sidebar, features } = complete(draft);
  assert.ok(!Object.values(hero.culture).some(Boolean));
  assert.ok(sidebar.lists.languages.includes('Caelian'));
  assert.ok(sidebar.skills['Handle Animals']);
  assert.ok(features.some((f) => f.text === 'Wolf'));
  assert.ok(!features.some((f) => f.id === 'builder-culture-edge'));
  assert.ok(!evaluate(db, draft).slots.some((s) => ['environment', 'organization', 'upbringing', 'culture-language'].includes(s.key)));
  draft.picks.complication = ['none'];
  assert.ok(complete(draft).features.some((f) => f.id === 'builder-culture-edge'));
});

test('a broken heirloom and a dormant artifact are chosen at creation and preserve existing item IDs', () => {
  for (const [comp, key, text] of [
    ['comp-shatteredLegacy', 'comp-shatteredLegacy-b1', /broken/],
    ['comp-artifactBonded', 'comp-artifactBonded-ba', /appears/],
    ['comp-cursedWeapon', 'comp-cursedWeapon-b', /leveled weapon/],
  ]) {
    const draft = draftFor(comp);
    const item = evaluate(db, draft).slots.find((s) => s.key === key);
    assert.ok(item && !item.complete);
    const { features } = complete(draft);
    const grant = features.find((o) => o.id === 'builder-' + key);
    assert.equal(grant.title, draft.picks[key][0]);
    assert.match(grant.text, text);
  }
});

test('Rival adds one to a trained skill, and Promising Apprentice can use an existing craft', () => {
  const rival = draftFor('comp-rival');
  const { sidebar } = complete(rival);
  const [name] = rival.picks['comp-rival-b'];
  assert.equal(skillBonusFromSkills(sidebar.skills, name), 3);
  assert.equal(Object.values(sidebar.skills).filter((s) => s.bonus).length, 1);
  const apprentice = draftFor('comp-promisingApprentice');
  apprentice.picks.career = ['career-artisan'];
  complete(apprentice);
  const other = evaluate(db, apprentice).slots.find((s) => s.key === 'comp-promisingApprentice-b').choices
    .find((o) => o.id !== apprentice.picks['comp-promisingApprentice-skill'][0]);
  apprentice.picks['comp-promisingApprentice-b'] = [other.id];
  assert.ok(buildSheet(db, apprentice).features.some((f) => f.title.includes(other.id) && f.text.includes('edge')));
});

test('Shared Spirit records separate skill sets and Loner does not grant permanent training', () => {
  const draft = draftFor('comp-sharedSpirit');
  const { sidebar, features } = complete(draft);
  for (const [key, active] of [['comp-sharedSpirit-own', true], ['comp-sharedSpirit-skills', false]]) {
    assert.equal(draft.picks[key].length, 3);
    for (const name of draft.picks[key]) {
      assert.equal(Boolean(sidebar.skills[name]), active);
      assert.ok(features.some((f) => f.id === 'builder-' + key && f.title.includes(name)));
    }
  }
  const loner = draftFor('comp-loner');
  const initial = complete(loner);
  const slot = evaluate(db, loner).slots.find((s) => s.key === 'comp-loner-b');
  assert.equal(slot.minimum, 0);
  const skill = slot.choices[0].id;
  assert.ok(!initial.sidebar.skills[skill]);
  setPick(loner, slot, skill);
  assert.ok(buildSheet(db, loner).sidebar.skills[skill]);
});

test('Dragon Dreams records two points with a Victories requirement and Lost in Time records a damage type', () => {
  const dream = draftFor('comp-dragonDreams');
  dream.picks['comp-dragonDreams-b'] = ['dragon-knight-feature-2-10'];
  const { features, actions } = complete(dream);
  assert.ok(features.some((f) => f.title.includes('Dragon Breath') && f.text.includes('5 Victories')));
  assert.ok(!Object.values(actions).flat().some((a) => a.name === 'Dragon Breath'));
  const lost = draftFor('comp-lostInTime');
  lost.picks['comp-lostInTime-b'] = ['Sonic'];
  assert.ok(complete(lost).features.some((f) => f.title.includes('Sonic') && f.text.includes('signature')));
});

test('Following in the Footsteps changes only the named costs, including on later advancement', () => {
  const draft = draftFor('comp-followingInTheFootsteps');
  complete(draft);
  const start = evaluate(db, draft);
  const future = start.slots.find((s) => s.key === 'footsteps-future');
  const [target] = future.selected;
  const [known] = draft.picks['footsteps-known'];
  assert.ok(!start.actions.some((a) => a.id === target));
  const old = db.elementalist.abilities.find((a) => a.id === known);
  assert.equal(start.actions.find((a) => a.id === known).cost, old.cost + 1);
  draft.level = 2;
  const second = evaluate(db, draft).slots.find((s) => s.key !== future.key && s.choices.some((o) => o.id === target));
  draft.picks[second.key] = [target];
  const sheet = complete(draft);
  const cards = Object.values(sheet.actions).flat();
  assert.equal(cards.find((a) => a.id === target).cost, '3 Essence');
  draft.picks.complication = ['none'];
  const plain = complete(draft);
  assert.equal(Object.values(plain.actions).flat().find((a) => a.id === target).cost, '5 Essence');
});
