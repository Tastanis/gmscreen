// Checks a file of recipes written by ability id: { "<ability id>": { "name": "...", "automation": { ... } } }.
//   node dnd/character_sheet/builder/check-recipes.mjs <file.json> [<file.json> ...]
// Every id must be an ability of rules.json, every name must be that ability's, and every recipe must read clean
// (the same reading the sheet gives a pasted recipe). Exit code 1 when anything is wrong.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { abilityIndex } from './ability-catalog.mjs';
import { createAbilityAutomationHarness } from '../ability-automation/__tests__/support/automation-harness.mjs';

const rules = JSON.parse(readFileSync(new URL('rules.json', import.meta.url), 'utf8'));
const byId = new Map(abilityIndex(rules).map((entry) => [entry.id, entry]));
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node check-recipes.mjs <file.json> ...'); process.exit(2); }

const harness = await createAbilityAutomationHarness({});
let wrong = 0;
let total = 0;
try {
  for (const file of files) {
    let recipes;
    try { recipes = JSON.parse(readFileSync(resolve(file), 'utf8')); } catch (error) { console.log(`${file}: not JSON (${error.message})`); wrong += 1; continue; }
    for (const [id, entry] of Object.entries(recipes)) {
      total += 1;
      const known = byId.get(id);
      const said = [];
      if (!known) said.push('not an ability id of rules.json');
      else if (String(entry?.name || '').trim() !== known.name) said.push(`name should be "${known.name}"`);
      if (!entry?.automation || typeof entry.automation !== 'object') said.push('no automation');
      else {
        if (entry.automation.schema !== 'ability-automation/v3') said.push('schema must be "ability-automation/v3"');
        const read = harness.validateAutomation(entry.automation, { strict: false });
        said.push(...(read.issues || []));
        const cards = Array.isArray(entry.automation.cards) ? entry.automation.cards : [];
        const has = Array.isArray(entry.automation.modifiers) && entry.automation.modifiers.length || Array.isArray(entry.automation.passives) && entry.automation.passives.length;
        if (!cards.length && !has) said.push('no cards (and no modifiers or passives)');
      }
      if (said.length) { wrong += 1; console.log(`${id} (${entry?.name || '?'}):\n  - ${said.join('\n  - ')}`); }
    }
  }
} finally { harness.close(); }
console.log(`${total} recipes checked, ${wrong} with something wrong.`);
process.exit(wrong ? 1 : 0);
