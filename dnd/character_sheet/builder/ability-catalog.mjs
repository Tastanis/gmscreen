// The ability catalog (Brandon, November 29, 2026: "instead of attaching the JSON to the character sheet, we attach
// it to the ability list in the background, and they just have the abilities listed on their character sheet").
//
// Every ability and kit in the game already has an entry, with an id of its own, in rules.json (what the sheet
// builder offers). The catalog hangs a recipe (ability-automation/v3) on those ids:
//
//   ability-catalog.json   { abilities: { "<ability id>": { name, automation } }, kits: { "<kit id>": { name, automation } } }
//
// A sheet's ability then only says which one it is ("catalogId"), and the server fills its recipe in when the sheet is
// read (AbilityCatalog.php). A recipe changed here changes for every hero who has that ability. An ability made up on
// a sheet has no catalogId and keeps its own recipe, as before; so does a monster's.
//
// This file: the pure parts (what is an ability in the rules, a kit's recipe from its numbers, seeding the catalog
// from recipes written by name). Run it to write the file:   node dnd/character_sheet/builder/ability-catalog.mjs

export const CATALOG_FORMAT = 'ability-catalog/v1';
const CLASSES = ['censor', 'conduit', 'elementalist', 'fury', 'null', 'shadow', 'tactician', 'talent', 'troubadour'];
const wordsOf = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Every ability the rules hold, wherever it sits (a class's list, inside a feature's choice, a kit's signature, an
 * ancestry...): [{ id, name, owner }], owner being the class key, "kit:<kit id>" or the top-level list it came from.
 */
export function abilityIndex(rules) {
  const found = new Map();
  const walk = (node, owner) => {
    if (Array.isArray(node)) { node.forEach((item) => walk(item, owner)); return; }
    if (!node || typeof node !== 'object') return;
    // Six of the classes list their abilities without "kind": an ability is also anything with a type and sections.
    const isAbility = node.kind === 'Ability' || (node.kind === undefined && node.type && typeof node.type === 'object' && Array.isArray(node.sections));
    if (isAbility && typeof node.id === 'string' && node.id && typeof node.name === 'string' && !found.has(node.id)) {
      found.set(node.id, { id: node.id, name: node.name, owner });
    }
    Object.values(node).forEach((value) => walk(value, owner));
  };
  for (const [key, value] of Object.entries(rules || {})) {
    if (key === 'kits') (Array.isArray(value) ? value : []).forEach((kit) => walk(kit, 'kit:' + kit.id));
    else walk(value, key);
  }
  return [...found.values()];
}

/** The kits of the rules: [{ id, name }]. */
export function kitIndex(rules) {
  return (Array.isArray(rules?.kits) ? rules.kits : []).filter((kit) => kit?.id && kit?.name).map((kit) => ({ id: kit.id, name: kit.name }));
}

/**
 * A kit's recipe from its numbers: its weapon damage (a number for each tier) and its weapon distance, for the
 * abilities of the hero who has it that carry the Weapon keyword, melee and ranged apart. Stamina, speed, stability
 * and Disengage are numbers on the sheet itself and are not repeated here. The kit's own signature ability already
 * includes its damage: its recipe marks that damage "raw", which these bonuses leave alone.
 */
export function kitAutomation(kit) {
  const modifiers = [];
  for (const [reach, word] of [['melee', 'Melee'], ['ranged', 'Ranged']]) {
    const damage = Array.isArray(kit?.[reach + 'Damage']) && kit[reach + 'Damage'].some((n) => Number(n)) ? [0, 1, 2].map((i) => Math.trunc(Number(kit[reach + 'Damage'][i]) || 0)) : null;
    const distance = Math.trunc(Number(kit?.[reach + 'Distance']) || 0);
    if (!damage && !distance) continue;
    const said = [damage ? `+${damage.join('/+')} damage` : '', distance ? `+${distance} distance` : ''].filter(Boolean).join(', ');
    modifiers.push({
      label: `${kit.name}: ${word.toLowerCase()} weapon ${said}`,
      match: { keywordsAll: [word, 'Weapon'], reach },
      apply: { ...(damage ? { damageBonusByTier: damage } : {}), ...(distance ? { rangeBonus: distance } : {}), note: `${kit.name} kit.` },
    });
  }
  return { schema: 'ability-automation/v3', version: 3, cards: [], modifiers, passives: [] };
}

/**
 * The catalog seeded from recipes written by ability name: `named` is { "<ability name>": automation } for one class
 * (the Elementalist library). A name that is not one of that class's abilities is left out and listed in `unplaced`
 * (a feature's own rule, an aura's switch: things that are not abilities).
 */
// The two free strikes every hero the builder makes has (build-sheet.mjs gives them these ids). They are not
// abilities of rules.json, so nobody wrote them a recipe: found when the first builder-made hero was put on the map
// (Brandon, November 30, 2026: "All its abilities should work right"). The kit's damage and distance are added by
// the kit's own modifiers, as for any weapon ability.
function freeStrikeAutomation(melee) {
  const tier = (amount) => ({ effects: [{ kind: 'damage', amount, attribute: ['Might', 'Agility'], damageType: 'untyped' }] });
  const [low, mid, high] = melee ? [2, 5, 7] : [2, 4, 6];
  return {
    schema: 'ability-automation/v3', version: 3,
    keywords: melee ? ['Charge', 'Melee', 'Strike', 'Weapon'] : ['Ranged', 'Strike', 'Weapon'],
    cards: [
      { type: 'target', name: 'target', mode: 'token', predicate: 'creatureOrObject', count: 1, distance: melee ? { form: 'melee', value: 1 } : { form: 'ranged', value: 5 } },
      { type: 'powerRoll', attribute: ['Might', 'Agility'], target: 'target', tiers: { tier1: tier(low), tier2: tier(mid), tier3: tier(high) } },
    ],
  };
}
export const BASIC_ABILITIES = {
  'basic-strike-melee': { name: 'Melee Weapon Free Strike', automation: freeStrikeAutomation(true) },
  'basic-strike-ranged': { name: 'Ranged Weapon Free Strike', automation: freeStrikeAutomation(false) },
};

export function seedCatalog(rules, namedByClass = {}, previous = null) {
  const index = abilityIndex(rules);
  const abilities = { ...(previous?.abilities || {}), ...BASIC_ABILITIES };
  const unplaced = [];
  for (const [owner, named] of Object.entries(namedByClass)) {
    const mine = new Map(index.filter((entry) => entry.owner === owner).map((entry) => [wordsOf(entry.name), entry]));
    for (const [name, automation] of Object.entries(named || {})) {
      const entry = mine.get(wordsOf(name));
      if (!entry) { unplaced.push(`${owner}: ${name}`); continue; }
      abilities[entry.id] = { name: entry.name, automation };
    }
  }
  const kits = {};
  for (const kit of Array.isArray(rules?.kits) ? rules.kits : []) {
    const automation = kitAutomation(kit);
    if (kit?.id && automation.modifiers.length) kits[kit.id] = { name: kit.name, automation };
  }
  const sorted = (object) => Object.fromEntries(Object.keys(object).sort().map((key) => [key, object[key]]));
  return {
    catalog: {
      format: CATALOG_FORMAT,
      about: 'Recipes (ability-automation/v3) for the abilities and kits of rules.json, by their ids. A sheet\'s ability points here with "catalogId"; AbilityCatalog.php fills the recipe in when the sheet is read. Written by ability-catalog.mjs; recipes moved off sheets on the site are kept beside the sheets (data/ability_catalog.json) and win over these.',
      abilities: sorted(abilities),
      kits: sorted(kits),
    },
    unplaced,
  };
}

export { CLASSES, wordsOf };

// node dnd/character_sheet/builder/ability-catalog.mjs  : writes ability-catalog.json beside rules.json.
if (typeof process !== 'undefined' && process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const { readFileSync, writeFileSync, existsSync } = await import('node:fs');
  const here = new URL('.', import.meta.url);
  const rules = JSON.parse(readFileSync(new URL('rules.json', here), 'utf8'));
  const out = new URL('ability-catalog.json', here);
  const previous = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null;
  const library = JSON.parse(readFileSync(new URL('../../ai-reference/vtt-json/elementalist-levels-1-5.json', here), 'utf8'));
  const { catalog, unplaced } = seedCatalog(rules, { elementalist: library }, previous);
  // The recipes written by ability id, one file for each class (recipes/*.json: { "<id>": { name, automation } }).
  // A file whose name begins with "_" holds recipes that came off heroes' own sheets and were played with: read
  // last, they win over one written from the book for the same ability.
  const { readdirSync } = await import('node:fs');
  const folder = new URL('recipes/', here);
  const known = new Map(abilityIndex(rules).map((entry) => [entry.id, entry]));
  const files = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.json')).sort((a, b) => (a.startsWith('_') ? 1 : 0) - (b.startsWith('_') ? 1 : 0) || a.localeCompare(b)) : [];
  for (const name of files) {
    for (const [id, entry] of Object.entries(JSON.parse(readFileSync(new URL(name, folder), 'utf8')))) {
      const ability = known.get(id);
      if (!ability || !entry?.automation) { unplaced.push(`${name}: ${id}`); continue; }
      catalog.abilities[id] = { name: ability.name, automation: entry.automation };
    }
  }
  catalog.abilities = Object.fromEntries(Object.keys(catalog.abilities).sort().map((key) => [key, catalog.abilities[key]]));
  writeFileSync(out, JSON.stringify(catalog, null, 2) + '\n');
  console.log(`abilities with a recipe: ${Object.keys(catalog.abilities).length} of ${abilityIndex(rules).length}; kits: ${Object.keys(catalog.kits).length} of ${kitIndex(rules).length}`);
  if (unplaced.length) console.log('not abilities in the rules (left out): ' + unplaced.join('; '));
}
