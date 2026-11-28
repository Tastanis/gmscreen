import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createAbilityAutomationHarness } from './support/automation-harness.mjs';

// A sheet saves its JSON as the schema wrote it, and the schema reads it again each time the ability is used. What the
// schema writes it must be able to read back. It could not for an area's difficult terrain: it reads
// "difficultTerrain" and writes "terrainCost", and reading "terrainCost" back it put the field aside as unknown, so a
// saved area lost its difficult terrain (found on the board with Zepha's O Flower Aid, O Earth Defend, November 26, 2026).

const uploads = new URL('../../../ai-reference/characters/uploads/', import.meta.url);
const copy = (value) => JSON.parse(JSON.stringify(value));
// Cards get a fresh id each time they are read without one: ids are not compared.
const withoutIds = (value) => JSON.parse(JSON.stringify(value, (key, item) => (key === 'id' && typeof item === 'string' ? undefined : item)));

function everyRecipe() {
  const recipes = [];
  for (const file of readdirSync(uploads)) {
    if (!file.endsWith('.json') || file.includes('.manifest.')) continue;
    const data = JSON.parse(readFileSync(new URL(file, uploads), 'utf8'));
    if (data.automation?.schema === 'ability-automation/v3') recipes.push([file, data.automation]);
  }
  const universal = JSON.parse(readFileSync(new URL('../universal-actions.json', import.meta.url), 'utf8'));
  const list = Array.isArray(universal) ? universal : universal.actions || Object.values(universal);
  list.forEach((action, index) => { if (action?.automation?.cards) recipes.push([`universal: ${action.name || index}`, action.automation]); });
  return recipes;
}

test('an area keeps its difficult terrain when its saved JSON is read again', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const normalize = harness.window.AbilityAutomationSchema.normalizeAutomation;
    const area = (extra) => ({ schema: 'ability-automation/v3', cards: [
      { type: 'target', name: 'area', mode: 'area', predicate: 'enemy', distance: { form: 'cube', value: 3, within: 10 } },
      { type: 'persistent', target: 'area', triggers: ['onEnter'], effects: [{ kind: 'damage', amount: 2 }], ...extra }] });
    const once = normalize(area({ difficultTerrain: true }));
    assert.equal(once.cards[1].terrainCost, 2);
    const twice = normalize(copy(once));
    assert.equal(twice.cards[1].terrainCost, 2, 'read back from what was saved');
    assert.equal(twice.cards[1]._extra, undefined);
    assert.equal(normalize(copy(normalize(area({ difficultTerrain: 3 })))).cards[1].terrainCost, 3);
    assert.equal(normalize(area({})).cards[1].terrainCost, undefined);
  } finally { harness.close(); }
});

test('every recipe reads back as it was written', async () => {
  const harness = await createAbilityAutomationHarness({});
  try {
    const normalize = harness.window.AbilityAutomationSchema.normalizeAutomation;
    const recipes = everyRecipe();
    assert.ok(recipes.length > 40, `found ${recipes.length} recipes`);
    for (const [name, automation] of recipes) {
      const once = normalize(copy(automation));
      const twice = normalize(copy(once));
      assert.deepEqual(withoutIds(twice), withoutIds(once), name);
    }
  } finally { harness.close(); }
});
