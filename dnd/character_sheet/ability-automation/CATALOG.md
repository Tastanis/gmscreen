# The ability catalog

Brandon, November 29, 2026: "instead of attaching the JSON to the character sheet, we attach it to the ability list in
the background, and they just have the abilities listed on their character sheet."

A recipe (ability-automation/v3) belongs to an ability of the game, not to a hero. A sheet's ability says which one it
is and the recipe is filled in when the sheet is read.

## Where things are

| What | Where |
|---|---|
| Every ability and kit of the game, each with an id | `builder/rules.json` (what the sheet builder offers; 548 abilities, 21 kits) |
| Recipes shipped with the code, by those ids | `builder/ability-catalog.json`, written by `node dnd/character_sheet/builder/ability-catalog.mjs` |
| Recipes moved off sheets on the site, or changed there | `data/ability_catalog.json`, beside the sheets. These win over the shipped ones |
| The reading, the keeping and the transfer | `AbilityCatalog.php` |

## On a sheet

- **An ability of the game**: `"catalogId": "<its id in rules.json>"` and no `automation`. `handler.php` fills the
  recipe in on `summary`, `load` and `respite` (marked `_fromCatalog`), so the map and the sheet page see an ordinary
  ability. On `save-fields` what was filled in is taken off again.
- **An ability made up on the sheet**: no `catalogId`; its `automation` is its own, as before.
- **One hero's own version of a catalog ability**: `catalogId` and its own `automation`. The sheet's wins for that hero.
  This is what editing a catalog ability's recipe on a sheet makes.
- **The kit**: `"catalog": { "kit": "<kit id>" }` on the sheet. When the sheet is read it gets a feature
  `catalog-kit:<id>` carrying the kit's rules: its weapon damage for each tier (`damageBonusByTier`) and weapon
  distance, melee and ranged apart. The ability runner applies a feature's rules to that hero's matching abilities when
  they are used, so nothing is written into the abilities themselves. A kit's own signature ability already includes
  its damage: its recipe marks that damage `"raw": true`.
- **Monsters** are not sheets. Their abilities stay on the monster.

## The transfer

`POST handler.php  action=catalog-transfer` (the Director only). Without `apply=1` nothing is written and the answer
says what would be done; with it the sheets are backed up, then written. `linkKits=1` also points each sheet at its kit.

An ability is known by its name: first among the abilities of the hero's own class, then, when exactly one ability in
the game has that name, that one. For each ability found:

| The catalog has | What happens |
|---|---|
| no recipe for it | the sheet's recipe moves to the catalog (the site's part) |
| the same recipe | the sheet's copy is dropped |
| a different recipe | the sheet keeps its own, for that hero, and it is reported |

One not found is the hero's own invention and is left exactly as it is. Done twice, the second time changes nothing.

A kit is only named in the report unless `linkKits` is asked for: a sheet written by hand usually has its kit's numbers
in its recipes already, and linking would add them twice.

## Saying which ability an entry is

Where a sheet's entry is not called what the book calls it, the transfer is told (`links`, as JSON):

```json
{ "cal": { "Morelia Punish and Defend": "censor-ability-7", "Judgment - New Target": "censor-1-4#new-target" } }
```

Hero id, then the entry's name as the sheet has it (or its id on the sheet), then the ability's id in `rules.json`.
`#part` after the id is for a sheet that splits one ability into several entries (Judgment and its triggers): each part
has a recipe of its own in the catalog. `"custom"` as the id keeps an entry the hero's own whatever it is called. The
links for the six heroes of November 2026 are in `ai-reference/characters/catalog-links.json`, with what was left on
the sheets and why.

## Still to build

- A way to save a recipe to the catalog from the sheet page (today an edit there makes that hero's own version).
- Recipes for the abilities that have none (21 of 548 are shipped; the transfer adds what the six heroes had).
- Features (a class feature's own rule) are not catalog entries yet, only abilities and kits.
- The catalog is read as JSON on every sheet read. If it grows large, keep it compiled as the board's design parts are.
