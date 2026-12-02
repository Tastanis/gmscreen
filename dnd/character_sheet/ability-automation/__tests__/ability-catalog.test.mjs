import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';
import { abilityIndex, kitIndex, kitAutomation, seedCatalog, CATALOG_FORMAT, BASIC_ABILITIES } from '../../builder/ability-catalog.mjs';

// Brandon, November 29, 2026: a backlog of every ability in the game with its recipe tied to it; a sheet only lists
// the abilities and the recipes come from the list in the background; kits reach the abilities they connect to, for
// that character only; custom abilities stay on the sheet.

const rules = JSON.parse(readFileSync(new URL('../../builder/rules.json', import.meta.url), 'utf8'));
const catalog = JSON.parse(readFileSync(new URL('../../builder/ability-catalog.json', import.meta.url), 'utf8'));

test('the rules hold every ability, each with an id of its own, whichever way its class lists it', () => {
  const index = abilityIndex(rules);
  assert.ok(index.length > 500, `${index.length} abilities`);
  assert.equal(new Set(index.map((entry) => entry.id)).size, index.length);
  for (const owner of ['censor', 'conduit', 'elementalist', 'fury', 'null', 'shadow', 'tactician', 'talent', 'troubadour']) {
    assert.ok(index.filter((entry) => entry.owner === owner).length >= 40, `${owner} has its abilities`);
  }
  assert.equal(index.filter((entry) => entry.owner.startsWith('kit:')).length, kitIndex(rules).length, 'one signature ability for each kit');
});

test('the shipped catalog names only abilities and kits of the rules, and every recipe in it reads clean', async () => {
  assert.equal(catalog.format, CATALOG_FORMAT);
  const ids = new Set(abilityIndex(rules).map((entry) => entry.id));
  const kits = new Set(kitIndex(rules).map((kit) => kit.id));
  const harness = await createAbilityAutomationHarness({});
  try {
    for (const [id, entry] of Object.entries(catalog.abilities)) {
      assert.ok(ids.has(id) || Object.hasOwn(BASIC_ABILITIES, id), `${id} is an ability of the rules (or one of the two free strikes every builder hero has)`);
      assert.deepEqual(harness.validateAutomation(entry.automation, { strict: false }).issues, [], `${id} (${entry.name})`);
    }
    for (const [id, entry] of Object.entries(catalog.kits)) {
      assert.ok(kits.has(id), `${id} is a kit of the rules`);
      assert.deepEqual(harness.validateAutomation(entry.automation, { strict: false }).issues, [], `${id} (${entry.name})`);
    }
  } finally { harness.close(); }
  assert.equal(Object.keys(catalog.kits).length, kitIndex(rules).length, 'every kit');
  assert.ok(Object.keys(catalog.abilities).length >= 20);
});

test('seeding places a recipe by its ability\'s name within its class, and says what is not an ability', () => {
  const recipe = { schema: 'ability-automation/v3', cards: [{ type: 'effect', target: 'self', effects: [{ kind: 'note', text: 'x' }] }] };
  const { catalog: seeded, unplaced } = seedCatalog(rules, { elementalist: { 'afflict a bountiful decay': recipe, 'Acolyte of Earth (trigger)': recipe } });
  assert.deepEqual(seeded.abilities['elementalist-ability-1'], { name: 'Afflict a Bountiful Decay', automation: recipe });
  assert.deepEqual(unplaced, ['elementalist: Acolyte of Earth (trigger)']);
});

test('a kit\'s rules come from its numbers: weapon damage for each tier and weapon distance, melee and ranged apart', () => {
  const cloak = rules.kits.find((kit) => kit.id === 'kit-cloak-and-dagger');
  assert.deepEqual(kitAutomation(cloak).modifiers.map((m) => [m.match, m.apply.damageBonusByTier, m.apply.rangeBonus]), [
    [{ keywordsAll: ['Melee', 'Weapon'], reach: 'melee' }, [1, 1, 1], undefined],
    [{ keywordsAll: ['Ranged', 'Weapon'], reach: 'ranged' }, [1, 1, 1], 5],
  ]);
  assert.equal(kitAutomation({ id: 'k', name: 'Nothing', meleeDamage: null, rangedDamage: null }).modifiers.length, 0);
});

test('a hero with a kit: its damage is added to that hero\'s weapon abilities, by tier, and to nobody else\'s', async () => {
  const strike = { schema: 'ability-automation/v3', keywords: ['Melee', 'Strike', 'Weapon'], cards: [
    { type: 'target', name: 'target', mode: 'token', predicate: 'enemy', count: 1, distance: { form: 'melee', value: 1 } },
    { type: 'powerRoll', attribute: 'Might', target: 'target', tiers: {
      tier1: { effects: [{ kind: 'damage', amount: 3 }] }, tier2: { effects: [{ kind: 'damage', amount: 5 }] }, tier3: { effects: [{ kind: 'damage', amount: 8 }] } } }] };
  const spell = { ...strike, keywords: ['Magic', 'Ranged', 'Strike'] };
  // As AbilityCatalog.php hands the kit to a sheet: a feature carrying the kit's rules.
  const kit = { id: 'catalog-kit:kit-x', title: 'Kit: Test', automation: kitAutomation({ id: 'kit-x', name: 'Test', meleeDamage: [1, 2, 4], rangedDamage: null, meleeDistance: 0, rangedDistance: 0 }) };
  const run = async (automation, tags, features, tier) => {
    const harness = await createAbilityAutomationHarness({});
    try {
      const result = await harness.runAutomation({ automation, action: { id: 'a', name: 'Strike', tags }, hero: { name: 'Hero', stats: { might: 0 } }, heroName: 'Hero',
        sourcePlacement: { id: 'hero', name: 'Hero' }, attributes: { Might: 0 }, features, targetSelections: [{ id: 'goblin', name: 'goblin', placement: { id: 'goblin', name: 'goblin' } }], powerRollTiers: [tier],
        contextOverrides: { getPlacementDistance: () => 1 } });
      return result.calls.applyDamage.map((call) => call.amount);
    } finally { harness.close(); }
  };
  assert.deepEqual(await run(strike, ['Melee', 'Strike', 'Weapon'], [kit], 'tier1'), [4], '3 and the kit\'s 1');
  assert.deepEqual(await run(strike, ['Melee', 'Strike', 'Weapon'], [kit], 'tier3'), [12], '8 and the kit\'s 4');
  assert.deepEqual(await run(strike, ['Melee', 'Strike', 'Weapon'], [], 'tier3'), [8], 'a hero without the kit');
  assert.deepEqual(await run(spell, ['Magic', 'Ranged', 'Strike'], [kit], 'tier3'), [8], 'not a weapon ability: the kit says nothing');
});

test('the builder writes the pointer, and the server fills it in and takes it off again', () => {
  const builder = readFileSync(new URL('../../builder/build-sheet.mjs', import.meta.url), 'utf8');
  assert.match(builder, /catalogId: String\(a\.id\)\.replace\(\/-free-strike\$\/, ''\),/);
  assert.match(builder, /if \(r\.kit\?\.id\) sheet\.catalog = \{ kit: r\.kit\.id \};/);
  const handler = readFileSync(new URL('../../handler.php', import.meta.url), 'utf8');
  assert.equal((handler.match(/AbilityCatalog::resolveSheet\(/g) || []).length, 3, 'summary, load and respite hand out the filled-in sheet');
  assert.match(handler, /\$appliedSheet = SheetChanges::apply\(\$existingSheet, \$changes\);\s+\$changedSheet = AbilityCatalog::stripResolved\(\$appliedSheet, AbilityCatalog::forSheet\(\$dataDir, \$appliedSheet\)\);/);
  assert.match(handler, /if \(\$action === 'catalog-transfer'\) \{\s+if \(!\$is_gm\)/);
});

// Brandon, November 29, 2026: "things like the universal actions all still connect to like the players kits and that
// looks at the players abilities and stuff." A universal action is run like any ability of that hero: the kit's rules
// reach it when it has the keywords the kit speaks of, and its roll uses that hero's own characteristics.
test("a universal action is that hero's like any other: the kit reaches it, and the roll is the hero's", async () => {
  const universal = JSON.parse(readFileSync(new URL('../universal-actions.json', import.meta.url), 'utf8')).actions;
  const knockback = universal.find((action) => action.name === 'Knockback');
  assert.deepEqual(knockback.keywords, ['Melee', 'Weapon']);
  const reachKit = { id: 'catalog-kit:kit-x', title: 'Kit: Reach', automation: kitAutomation({ id: 'kit-x', name: 'Reach', meleeDamage: [2, 2, 2], meleeDistance: 1 }) };
  const run = async (features) => {
    const harness = await createAbilityAutomationHarness({});
    try {
      const result = await harness.runAutomation({ automation: knockback.automation, action: { id: knockback.id, name: 'Knockback', tags: knockback.keywords }, hero: { name: 'Hero', stats: { might: 2, agility: 0 } },
        heroName: 'Hero', sourcePlacement: { id: 'hero', name: 'Hero' }, attributes: { Might: 2 }, features,
        targetSelections: [{ id: 'goblin', name: 'goblin', placement: { id: 'goblin', name: 'goblin' } }], powerRollTiers: ['tier2'] });
      return result.calls.selectTarget[0].distance.value;
    } finally { harness.close(); }
  };
  const plain = await run([]);
  assert.equal(await run([reachKit]), plain + 1, "the kit's melee weapon distance reaches Knockback");
  const { heroUniversalActions } = await import('../../../vtt/assets/js/ui/universal-actions.js');
  const mine = heroUniversalActions({ actions: universal }, 'maneuvers', { hero: { stats: { might: 3, agility: 1 } } }).find((action) => action.name === 'Knockback');
  assert.equal(mine.tests[0].rollMod, '3', "the roll shown is this hero's highest of the characteristics it may use");
});
