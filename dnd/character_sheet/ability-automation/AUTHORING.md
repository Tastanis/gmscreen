# Ability Automation — Authoring Format

## Choosing the right shared action

Use the v3 cards below for new abilities. These effects run through the same board callbacks for heroes and monsters. The hero builder saves its own draft. A catalog update does not require rewriting any player sheet. Keep a custom card's own automation if it differs from the shared recipe.

| When the book says | How to write it |
| --- | --- |
| Use the same dice against several targets | Set `targetTiers: true` on the power roll and name the target group. Edges and banes belong to each row. An empty group gets no effects. Put effects paid or taken once per roll in `oncePerRoll`. |
| Choose a benefit from the character’s subclass | Use a choice with `fromHero: "classTrack"` and option IDs matching the track in lower case. Include an explicit decline option where appropriate. A branch with `condition: {"kind":"heroLevel","min":3}` can gate higher-level benefits. An unknown value prompts for that use. |
| A test can be made or assisted | Use `abilityTest` with `choose: true`. On the helper’s test, add `assist` with the three outcome modifiers. Name the beneficiary with a target card. The helper picks their own characteristic and skill and the characteristic being helped. The recipient can leave the modifier unselected to keep it for a later matching test. |
| Move, then make a strike | Give the move and attack one `moveThenStrike` effect. For Charge set `distance: "speed"`, `keyword: "Charge"`, `straightLine: true` and `avoidDifficultTerrain: true`. Once movement finishes, canceling the strike leaves a same-turn retry. An ability chosen for the strike still has its own resource cost. |
| A creature chooses its own consequence | Use an effect of kind `choose` with `perTarget: true`, `ask: "target"` and two to eight labeled options. The player receives the labels. The GM can take over. The original page resolves the chosen cards. Keep the labels short and omit secrets. |
| A trigger depends on earlier selections | Give the setup card a stable `id` and use `armAfter` on the trigger. For attack responses set `trackStrike: true`. Match the intended recipient with `whose` and restrict the attacker with the separate `source` filter. Set `usesTriggeredAction` explicitly for popup triggers. |
| A later reaction changes a hit | Use `answerStrike` with `mode` set to `redirect`, `half` or `bane`. A redirect may use `replacement: "target"` after a swap. The original attack continues. A late answer uses recorded damage and can ask the table to redo the strike. Other consequences, spent resources and map edits need review. |
| An ability catches a falling ally | Match `fall` with an ally filter, range and `excludeSelf`. Use `catchFall`. Damage correction covers the falling creature and the catcher if landed on. The GM decides prone and terrain. |
| A rule calls for the GM’s judgment | Track its duration and give the GM a prompt or a `note`. For example, Moonfall never infers a view of the moon from the map. Darkness and unusual vision leave hidden information in the GM’s control. |

### Example of an assist

This is a complete automation. The shared universal action in `universal-actions.json` wraps this sequence in a choice so it can also make a regular test.

```json
{
  "schema": "ability-automation/v3",
  "cards": [
    {"type":"target","name":"recipient","mode":"token","predicate":"creature","count":1},
    {"type":"effect","target":"recipient","effects":[
      {"kind":"abilityTest","choose":true,"label":"Assist a Test",
       "assist":{"tier1":"bane","tier2":"edge","tier3":"doubleEdge"}}
    ]}
  ]
}
```

See [the field registry](REGISTRY.md#shared-resolution-and-board-effects) for movement, linked areas, auras, resistances, summons, recorded strikes, split resources and reaction filters. Item cards run their own automation directly.

This document is the format specification for **ability automation JSON**, paste-ready for the character-sheet automation button. An LLM reading **only this file** plus an ability's book text should be able to produce correct JSON.

The runtime is lenient: unknown fields are preserved but ignored, missing fields default. Warnings are surfaced in the inspector. JSON parse errors block the save. Do not author `_extra`; it is reserved normalization metadata. Existing malformed `_extra._extra...` chains are flattened automatically the next time an ability is loaded and saved, without discarding distinct unknown fields.

---

**Two flavors of automation:**

- **Ability automation** — `cards[]` describes what happens when the ability fires. Attached to an ability.
- **Feature automation** — `modifiers[]` describes how the feature changes other abilities. `passives[]` describes always-on board-state traits such as Stand Firm. Attached to a feature or passive monster ability. See [Feature modifiers](#feature-modifiers) and [Passive automation](#passive-automation) at the bottom.

---

## Universal actions

The map reads shared actions from `universal-actions.json` and adds them to each eligible creature's tray at runtime.
Each entry includes `id`, `name`, `type`, `for`, `keywords`, `range`, `target` and `effect`. Optional `roll` and
`automation` fields work the same way as on a character's own ability. Actions that spend a Recovery are for heroes
only. `show: false` keeps the movement references and Use Consumable out of the tray. Trigger the consumable from
its item card. The tray keeps a custom ability with its own recipe and replaces a plain duplicate with the shared
entry. The saved sheet and stat block stay unchanged.

Deploy the adjacent `.htaccess` with `monster-library.json` so Apache keeps the GM recipes private. The PHP loader
reads them from disk. Only `universal-actions.json` needs to be fetched by the player's browser.

## Values, targets, rolls and maintained casts

A recipe uses these fields on ordinary v3 cards. The ten Elementalist examples can be copied individually into a test ability’s automation editor. [Example recipes](../../ai-reference/vtt-json/elementalist-shared-hooks.json)

- **Read a value at use time.** Use `{"source":"attribute","name":"Reason"}` or `{"source":"abilityRange","name":"Hurl Element"}` wherever a target card accepts `distance.value`, `distance.within` or `count.value`. A teleport effect’s `distance` and a trigger filter’s `withinSquares` accept the same references. Other sources are `victories`, `rollTotal`, `rollTier` (1–3) and `triggerAmount`. Integer `multiply`, `add`, `min` and `max` adjust the source. A missing value prompts for a ruling for this use.
- **Describe eligibility and origin.** On a target card, `"eligible":[{"relation":"enemy"},{"kind":"object"}]` accepts either an enemy or an object. Conditions in the same object must all match. An unknown fact prompts for a one-use ruling. An explicit token pick outside the rule offers an override. A teleport can specify `"rangeOrigin":"self"` or a named target or area, plus `"previewTargets":{"within":1,"predicate":"enemy"}`. Follow it with a target card using `"near":{"teleport":"landing","within":1}` to resolve from the actual landing. Skipping the teleport leaves the splash group empty.
- **Roll once against several targets.** Add `"targetTiers":true` to a power roll. The roller sees each target’s board suggestions, can adjust each row, then applies all rows together. Each target receives the effects for its accepted tier. Keep target-specific effects in `tiers`. Place caster effects that happen once in `oncePerRoll.tier1`, `tier2` and/or `tier3`, keyed to the shared roll’s tier before per-target adjustments. When the rules explicitly call for a fresh roll for each target, use `"rollMode":"individual"`. Use `"allowCritical":false` for a roll that cannot grant a critical hit. While a target’s row is applied, the roll’s target group holds that target alone, so an effect inside `spend`, `ifPrompt`, `ifStrained`, `ifKeyword`, `ifScopedFlag`, `ifRoll`, `ifDistance` or `ifMark` lands on that target once. A `spend` in the tiers is one question for the roll: it is asked and charged once (the same resource, amount and wording in each tier counts as the same question), and every row then applies its own tier’s effects for it. An `ifPrompt` is asked for each target by name. With no target picked, or a count that comes to 0, the roll window still opens and chat says that no targets were picked. A trigger filter on `tier`, `minTotal` or `maxTotal` judges the watcher’s own row when it is one of the targets, or the rows of the targets named by `targetWhose`, and the shared roll otherwise.
- **Maintain a particular cast.** Give the automation a top-level `"maintenance":{"cost":1,"mode":"targets","action":"free"}`. Each use has its own identity, target markings and linked zones. At the turn-start resource gain, the player chooses which casts to keep and which to use again. Excess upkeep offers an override and a net gain of zero. The action for a reuse can be `free`, `maneuver` or `main`. Choose `extend` to keep an area, `repeat` to run the opening cards again, or `targets` to roll against the marked targets of the selected casts together. Choose `steps` with a list of opening card IDs in `steps` or a dedicated sequence in `cards` to run a different upkeep effect using the original named groups and areas.

A cast can also specify `maintenance.breakOnTurnDamage` as a number or action-value reference. It records the threshold at cast time. Reaching it with cumulative damage in one turn asks the player whether to end the affected casts. Omit the field for a cast that continues through damage.

## Top-level shape

```json
{
  "schema": "ability-automation/v3",
  "usageLimit": { "scope": "round", "key": "hesitation-is-weakness", "target": "self" },
  "keywords": ["Melee", "Strike", "Weapon"],
  "passives": [],
  "cards": [
    { "type": "target",     "...": "..." },
    { "type": "powerRoll",  "...": "..." },
    { "type": "requestedTest", "...": "..." },
    { "type": "effect",     "...": "..." },
    { "type": "trigger",    "...": "..." },
    { "type": "persistent", "...": "..." },
    { "type": "branch",     "...": "..." },
    { "type": "choice",     "...": "..." }
  ]
}
```

- `schema` — must be `"ability-automation/v3"`.
- `keywords` — optional array of strings describing the ability. Used by `ifKeyword` predicates and feature-modifier matching. Standard set (case-insensitive): `Melee, Ranged, Strike, Weapon, Magic, Psionic, Area, Charge, Persistent, Resistance, Routine, Free, FreeStrike, FreeTriggered`. Custom strings allowed.
- `passives` — optional array for always-on feature/passive behavior. Currently supports Stand Firm.
- `cards` — ordered list of blocks. The runtime executes them top-to-bottom.

The `name` and `description` of the ability live on the character sheet — do **not** copy them into the JSON.

---

### Tests rolled by another creature

Use `requestedTest` when selected creatures make a Might, Agility, Reason, Intuition, or Presence test and the accepted tier controls later effects. The VTT sends the standard roll window to the linked token owner; an unowned or offline token routes to an online GM, then falls back to the ability user.

```json
{
  "type": "requestedTest",
  "target": "affected",
  "attribute": "Presence",
  "rollMode": "individual",
  "label": "Presence test",
  "prompt": "Resist the infernal command.",
  "bonus": 0,
  "edge": 0,
  "bane": 0,
  "tiers": {
    "tier1": { "effects": [{ "kind": "damage", "amount": 8, "damageType": "fire" }] },
    "tier2": { "effects": [{ "kind": "damage", "amount": 4, "damageType": "fire" }] },
    "tier3": { "effects": [] }
  }
}
```

`rollMode` values:

- `individual`: one roll for every target.
- `singleHighest`: one roll using the highest named attribute in the group; that tier applies to all targets.
- `groupByAttribute`: one roll for targets with the same attribute bonus and owner. Different owners remain separate so one player is never silently made to roll for another.

Put `requestedTest` before any card that changes board or character state. The ability pauses while waiting. Closing a requested roll cancels the whole batch; the tracked action cost, malice cost, and triggered-action use are refunded. The waiting user can cancel or choose **Make myself**, which recalls every outstanding roll while continuing to use each selected token's stats.

## Importing a new ability

For **Import JSON**, put `name`, `actionLabel`, and the other visible fields at the top level alongside `automation`. Use `title` for a feature. The importer also reads the combined wrapper below, including inside lists. Bare automation has no card name and belongs in an existing card’s automation editor.

Before delivering a new ability, run the complete JSON through `parseImport` in `character_sheet/parts/sheet-model.js` with the automation schema loaded. Check the group, visible fields, normalized effects and warnings. See `ai-reference/characters/uploads/sharon-grimoire.json` for a free triggered action.

## Combined paste format (fields + automation)

The automation popup accepts either the bare automation shape above, or a wrapper that fills the visible ability-card fields and saves automation in one paste:

```json
{
  "fields": {
    "name": "Driving Assault",
    "actionLabel": "Main Action",
    "keywords": "Melee, Strike, Weapon",
    "range": "Melee 1",
    "target": "One creature or object",
    "cost": "1 Wrath",
    "description": "You strike the target and drive them backward.",
    "testLabel": "Power Roll + Might",
    "testRollMod": "Might",
    "tier1Damage": "3 + M",
    "tier1Notes": "push 1",
    "tier2Damage": "6 + M",
    "tier2Notes": "push 2",
    "tier3Damage": "9 + M",
    "tier3Notes": "push 4"
  },
  "automation": {
    "schema": "ability-automation/v3",
    "keywords": ["Melee", "Strike", "Weapon"],
    "cards": [
      {
        "type": "target",
        "name": "primary",
        "mode": "token",
        "predicate": "creatureOrObject",
        "count": { "value": 1, "mode": "exact" },
        "distance": { "form": "melee", "value": 1 }
      },
      {
        "type": "powerRoll",
        "attribute": "Might",
        "target": "primary",
        "tiers": {
          "tier1": { "effects": [ { "kind": "damage", "amount": 3, "attribute": "M" }, { "kind": "forcedMovement", "verb": "push", "distance": 1 } ] },
          "tier2": { "effects": [ { "kind": "damage", "amount": 6, "attribute": "M" }, { "kind": "forcedMovement", "verb": "push", "distance": 2 } ] },
          "tier3": { "effects": [ { "kind": "damage", "amount": 9, "attribute": "M" }, { "kind": "forcedMovement", "verb": "push", "distance": 4 } ] }
        }
      }
    ]
  }
}
```

### `fields.*` keys

Use only these keys in `fields`. Omit unknown or not-applicable fields.

| Key | Description | Example |
|---|---|---|
| `name` | Ability name. | `"Driving Assault"` |
| `useWhen` | Short reminder for when to use the ability. | `"Use when an enemy is adjacent."` |
| `actionLabel` | Displayed action type label. | `"Main Action"` |
| `keywords` | Comma-separated ability keywords. | `"Melee, Strike, Weapon"` |
| `range` | Range or distance line shown on the card. | `"Melee 1"` |
| `target` | Target line shown on the card. | `"One enemy"` |
| `trigger` | Trigger line for triggered actions. | `"The target takes damage."` |
| `cost` | Resource or heroic resource cost. | `"1 Wrath"` |
| `description` | Main rules/effect text. | `"You deal holy damage to the target."` |
| `testLabel` | Label for the first power test. | `"Power Roll + Might"` |
| `testRollMod` | Roll modifier for the first power test. | `"Might"` |
| `testBeforeEffect` | Effects text before the first power test. | `"Shift 1 before the strike."` |
| `testAdditionalEffect` | Effects text after the first power test. | `"You can shift 1 after the strike."` |
| `tier1Damage` | First test tier 1 damage field. | `"3 + M"` |
| `tier1DamageType` | First test tier 1 damage type. | `"holy"` |
| `tier1Notes` | First test tier 1 other info. | `"push 1"` |
| `tier1Attribute` | First test tier 1 attribute-check attribute. | `"Agility"` |
| `tier1Threshold` | First test tier 1 attribute-check threshold. | `"11"` |
| `tier1AttributeEffect` | First test tier 1 attribute-check effect. | `"prone"` |
| `tier2Damage` | First test tier 2 damage field. | `"6 + M"` |
| `tier2DamageType` | First test tier 2 damage type. | `"holy"` |
| `tier2Notes` | First test tier 2 other info. | `"push 2"` |
| `tier2Attribute` | First test tier 2 attribute-check attribute. | `"Agility"` |
| `tier2Threshold` | First test tier 2 attribute-check threshold. | `"14"` |
| `tier2AttributeEffect` | First test tier 2 attribute-check effect. | `"prone"` |
| `tier3Damage` | First test tier 3 damage field. | `"9 + M"` |
| `tier3DamageType` | First test tier 3 damage type. | `"holy"` |
| `tier3Notes` | First test tier 3 other info. | `"push 4"` |
| `tier3Attribute` | First test tier 3 attribute-check attribute. | `"Agility"` |
| `tier3Threshold` | First test tier 3 attribute-check threshold. | `"17"` |
| `tier3AttributeEffect` | First test tier 3 attribute-check effect. | `"prone and can't stand"` |

Aliases accepted by the paste UI: `title` -> `name`; `whenToUse` -> `useWhen`; `actionType`/`type` -> `actionLabel`; `tags` -> `keywords`; `distance` -> `range`; `targets` -> `target`; `effect`/`effects`/`notes`/`rulesText` -> `description`; `rollMod` -> `testRollMod`; `beforeEffect` -> `testBeforeEffect`; `additionalEffect`/`afterEffect` -> `testAdditionalEffect`; `tier1Effect`/`tier2Effect`/`tier3Effect` -> the matching tier notes.

### Prompt template for LLMs

Output exactly one JSON object with two top-level keys: `fields` and `automation`.
Use only keys from the `fields.*` table in AUTHORING.md for `fields`.
For `automation`, follow the existing REGISTRY.md schema exactly.
Never wrap the output in markdown code fences.
If a field is unknown or N/A, omit the key; do not write `null` or `""`.
Preserve the ability's rules text in `fields.description` when useful, but put only automatable behavior in `automation`.
**Account for every clause in the book text.** `fields` is what renders on the visible card and `automation` is what the VTT runs — fill BOTH. For each tier, set its `tierNDamage`, `tierNDamageType`, and `tierNNotes` (every rider after the damage — push/pull/slide, conditions, potency lines), and use `testBeforeEffect` / `testAdditionalEffect` for before/after-roll lines. A rider that exists only in `automation` will be missing from the displayed card; a rider only in `fields` will not execute. Before finishing, re-read the book text and confirm no clause was dropped from either side.
Here is the ability text:

[PASTE ABILITY RULES TEXT HERE]

### Backward compatibility

Bare automation JSON still works. If the pasted object does not have both top-level keys `fields` and `automation`, the paste UI treats the whole object as the automation JSON.

---

## Block types

### `target`

Asks the player to pick a token (or place an area template) on the VTT board.

```json
{
  "type": "target",
  "name": "primary",
  "mode": "token",
  "predicate": "enemy",
  "count": { "value": 1, "mode": "exact" },
  "optional": false,
  "promptTitle": "Pick Enemy to Damage",
  "promptText": "Choose one enemy to damage.",
  "distance": { "form": "melee", "value": 1 }
}
```

| Field | Values | Notes |
|---|---|---|
| `name` | string | Optional. Used by later blocks to reference this group (e.g. `"target": "primary"`). Defaults to `"primary"`. |
| `mode` | `"token"` \| `"area"` | Required. Token = pick tokens. Area = place template. |
| `predicate` | `"creature"`, `"enemy"`, `"ally"`, `"object"`, `"creatureOrObject"`, `"self"`, `"selfOrAlly"`, `"selfAndAlly"` | Who's a legal target. |
| `count` | `{ value, mode }` | Token mode only. `"exact"` requires the first pick, then permits **Done** before a multi-target maximum is filled. `"upTo"` also permits **Done** before the first pick. |
| `optional` | bool | If true, runtime shows a "Skip" button. The automation continues with an empty target group. |
| `excludeGroups` | string array | Token mode only. Prevents selecting targets already in the named groups. Use for split-role target picks that must be different. |
| `near` | `{ "group": "primary", "within": 1 }` | Token mode only. Splash: "each enemy adjacent to the target". Every creature that fits `predicate` within `within` squares of anyone in `group` is pre-picked and pulses on the board; the user clicks a token to take it out or add one, then Done. Nobody fits: no picker, a chat line. `includeSelf: true` lets the user of the ability count. `{ "teleport": true, "within": 1 }` instead of `group`: the creatures next to the square this ability's last `teleport` LEFT or the square it LANDED in (Burning Ash: "teleport away from or into a space adjacent to an enemy"; Brandon, November 10, 2026). No teleport made (skipped): nobody. `max` (default: no limit): at most that many; if more fit, none is pre-picked and the user picks (a click past the limit swaps out the first pick). Burning Ash uses `max: 1` ("that enemy"; Brandon, November 11, 2026). `confirm: false`: when there is nothing to choose (no more fit than `max`), they are the targets with no confirm step; the effect that follows shows on the board and in chat. More fit than `max`: the user still picks. Use it when the rule gives no choice ("that enemy takes..."). |
| `oncePer` | `{ "scope": "turn", "key": "burning-ash", "per": "user" }` | Token mode only. "The first time on a turn...": already used this `scope` (`turn` default, `round`, `encounter`): no pick, a chat line. Picking anyone uses it; picking nobody does not. `key` (default: the block's `name`) is shared by every ability that uses the same key. `per: "target"` instead: once for each creature, and one already hit is left out. |
| `promptTitle` | string | Optional custom title for the target picker popup. |
| `promptText` | string | Optional custom instructions for the target picker popup and board status. |
| `rangeOrigin` | string | Optional name of an earlier token or area target block. Starts this block's advisory range box at that selected token/location instead of the caster. Omit it or use `"self"` for the caster. A multi-token group uses its first selected token. |
| `distance` | `{ form, value, secondary?, within? }` | See distance forms below. |
| `selectionGuide` | `{ range, form? }` | Optional reusable advisory range overlay. It never rejects a click. Normally omit it and let `distance` generate the same guide automatically. |

If `promptTitle` / `promptText` are omitted and the next effect card uses this target group for damage, the runner supplies a generic damage prompt such as `"Pick Enemy to Damage"` and `"Choose one enemy to damage."` This only changes the UI wording; damage amount, attribute scaling, dice, and damage type still come from the later `damage` effect.

When a token target card has custom or inferred prompt text in the VTT, the board picker shows a single compact prompt near the map selection area. Optional target cards put `Skip` in that picker; `Cancel` stops the automation. Keep `promptText` short and action-oriented, since it is meant as quick reference text.

Target range is intentionally a guide, not a legality check. `distance` is canonical and automatically draws the same range/reach box used by movement tools. Legacy numeric `range` and explicit `selectionGuide.range` are normalized into that guide. The player or GM can still select outside it for unusual rules, elevations, or table rulings.

For a follow-up pick measured from something selected earlier, reference the
earlier block by name:

```json
[
  {
    "type": "target",
    "name": "firstTarget",
    "mode": "token",
    "predicate": "enemy",
    "count": { "value": 1, "mode": "exact" },
    "distance": { "form": "ranged", "value": 10 }
  },
  {
    "type": "target",
    "name": "nearFirstTarget",
    "mode": "token",
    "predicate": "creature",
    "count": { "value": 3, "mode": "upTo" },
    "rangeOrigin": "firstTarget",
    "distance": { "form": "ranged", "value": 3 }
  }
]
```

If the referenced block placed an area, the guide begins at that chosen map
location rather than at a creature caught in the area. An unavailable
`rangeOrigin` safely falls back to the caster.

All multi-target token blocks show the board prompt. After the first pick, the
next prompt includes **Done**, so an ability listing two targets can resolve
against one. Use `"mode": "upTo"` when choosing zero targets is also legal.

For self-only resolution effects after a trigger, an `effect` card can use `"target": "self"` directly. The runner resolves that to the source token; do not add a separate target card that asks the player to pick themselves unless the ability genuinely needs a manual pick.

For `mode: "area"` add:

| Field | Values |
|---|---|
| `shape` | `"cube"` \| `"rectangle"` \| `"burst"` \| `"aura"` \| `"line"` \| `"wall"` |
| `size` | int — primary dimension in squares |
| `width`, `height` | ints — for `rectangle` |
| `length` | int — for `line`, `wall` |
| `structure` | bool — **`shape: "wall"` only.** When `true`, the placed wall becomes a real, permanent wall template (textured, selectable, lives in scene state) instead of vanishing after placement. Use for terrain-creating abilities (e.g. Motivate Earth). Omit/`false` for walls that exist only as a damaging persistent zone (e.g. Wall of Fire), which use a `persistent` block for their visuals. |
| `wallColor` | string — **`shape: "wall"` only.** Material/color variant of the wall texture: `"stone"`/`"gray"`, `"dirt"`/`"brown"`/`"green"`, `"metal"`/`"purple"`, `"ice"`/`"blue"`/`"cyan"`, `"fire"`/`"red"`. Omit to use the default. |

A `structure: true` wall does **not** need a `persistent` block — the wall template itself persists on the board until manually deleted with the normal template tool. A wall that should apply ongoing effects to creatures (damage zone) still needs a `persistent` block and should leave `structure` unset.

**Distance forms:**

| `form` | Use for | Example |
|---|---|---|
| `"self"` | Caster only | `{ "form": "self" }` |
| `"melee"` | Reach in squares | `{ "form": "melee", "value": 1 }` |
| `"ranged"` | Distance in squares | `{ "form": "ranged", "value": 5 }` |
| `"meleeOrRanged"` | Either | `{ "form": "meleeOrRanged", "value": 1, "secondary": 5 }` |
| `"burst"` | Self-radius | `{ "form": "burst", "value": 3 }` |
| `"aura"` | Self-aura | `{ "form": "aura", "value": 3 }` |
| `"cube"` | Cube placed within range | `{ "form": "cube", "value": 2, "within": 5 }` |
| `"line"` | Line | `{ "form": "line", "value": 10, "secondary": 2, "within": 5 }` |
| `"wall"` | Wall | `{ "form": "wall", "value": 4, "within": 10 }` |

### `powerRoll`

Rolls 2d10 + attribute, picks a tier, applies that tier's effects to the target group.

```json
{
  "type": "powerRoll",
  "attribute": "Might",
  "bonus": 0,
  "target": "primary",
  "tiers": {
    "tier1": { "effects": [ { "kind": "damage", "amount": 3, "attribute": "M" }, { "kind": "forcedMovement", "verb": "push", "distance": 1 } ] },
    "tier2": { "effects": [ { "kind": "damage", "amount": 6, "attribute": "M" }, { "kind": "forcedMovement", "verb": "push", "distance": 2 } ] },
    "tier3": { "effects": [ { "kind": "damage", "amount": 9, "attribute": "M" }, { "kind": "forcedMovement", "verb": "push", "distance": 4 } ] }
  }
}
```

| Field | Values |
|---|---|
| `attribute` | `"Might"`, `"Agility"`, `"Reason"`, `"Intuition"`, `"Presence"`, or `"Strongest"` (highest of all 5). Also accepts an array like `["M", "A"]` meaning "highest of these specific attributes" — used for free strikes (highest of M or A only). |
| `bonus` | int (added to the roll). |
| `flatBonus` | int — **monster-friendly literal roll bonus**. When set, the runner uses this *instead of* resolving `attribute` via the actor's stats. PC authoring should leave this unset; monster authoring should set this and treat `attribute` as informational. Example: `"flatBonus": 6`. |
| `target` | string — name of a target block. Defaults to most recent target group. |
| `tiers.tier1` / `tier2` / `tier3` | each `{ effects: [...] }`. Tier1 = `≤11`, tier2 = `12-16`, tier3 = `17+`. |
| `whenWinded` | optional sub-object with override values applied when the actor is winded (HP ≤ floor(maxHP/2)). Supported keys: `bonus`, `flatBonus`, `attribute`, `target`, `tiers`. Shallow-merged over the base block. Universal — both PCs and monsters can use it. |

Each `effects[]` entry is an [Effect](#effects) — `damage`, `condition`, `forcedMovement`, `potency`, etc.

**Winded example** (monster gains an edge while winded — modeled as +2 flat bonus):

```json
{
  "type": "powerRoll",
  "flatBonus": 4,
  "attribute": "Might",
  "tiers": { "tier1": { "effects": [{ "kind": "damage", "amount": 3 }] } },
  "whenWinded": { "flatBonus": 6 }
}
```

### `effect`

A non-roll effect block. Apply to target group.

```json
{
  "type": "effect",
  "target": "primary",
  "effects": [ { "kind": "heal", "recoveries": 1 } ]
}
```

Place these before or after the power roll for "effects that apply regardless of tier" (book "Effect:" line).

Supports an optional `whenWinded` sub-object (same as `powerRoll`). On `effect` blocks, allowed override keys are `effects` and `target`. The override `effects` array fully replaces the base when actor is winded.

### `trigger`

A reactive ability listener. Carries a free-text `condition` label plus an optional structured `match` config.

For PC triggered actions, this is **always-on** once the character token is present in the active VTT scene. The player should not click the ability to start listening, and opening the character summary is not required. The VTT auto-registers structured trigger blocks from abilities in the character sheet's Triggers list. When the matching event later fires, the caster's token lights up with the blue `!` overlay and the player resolves the ability manually (same flow as built-in opportunity attacks). Without `match`, the trigger cannot be passively detected and falls back to a chat reminder when clicked.

```json
{
  "type": "trigger",
  "condition": "The target takes damage.",
  "match": {
    "event": "damage",
    "filter": { "whose": "target", "minAmount": 1 }
  },
  "effects": [ { "kind": "damage", "amount": 3, "damageType": "psychic" } ]
}
```

**Recognized events** (use the lowercase name in `match.event`):

| event | When it fires | Useful filter fields |
|---|---|---|
| `damage` | A token takes damage from an automated ability | `whose`, `minAmount`, `maxAmount`, `damageType` (single or array), `includesSurge` |
| `staminaChange` | A token's stamina changed via automation (damage or heal) | `whose`, `direction` (`down`/`up`/`either`) |
| `turnStart` | A token becomes the active combatant | `whose` |
| `turnEnd` | The active combatant's turn ends | `whose` |
| `roundStart` | A new combat round begins, including round 1 when combat starts | `whose` is usually omitted/`any` |
| `roundEnd` | The GM ends the current combat round | `whose` is usually omitted/`any` |
| `combatStart` | Combat starts | `whose` is usually omitted/`any` |
| `combatEnd` | Combat ends | `whose` is usually omitted/`any` |
| `move` | A token moves via normal player movement | `whose`, `leavesAdjacency`, `entersAdjacency`, `minDistance`, `maxDistance` |
| `damageDealt` | Automated damage dealt by the caster | same as `damage`; predicates resolve `whose` from `sourceId`; power-roll surge damage includes `includesSurge`, `surgeSpent`, and `surgeDamage` |
| `forcedMovement` | A token is force moved by automation | `whose`, `targetWhose`, `minDistance`, `maxDistance`, `verb` |
| `forcedMovementDealt` | A token force moves another token by automation | same as `forcedMovement`; predicates resolve `whose` from `sourceId` |
| `powerRoll` | An automated power roll is accepted | `whose`, `targetWhose`, `actionKind`, `keywordsAny`, `costIncludes`, `attribute`, `tier`, `minTotal`, `maxTotal` |
| `abilityTest` | An automated ability-test roll is accepted | same as `powerRoll` |
| `abilityRoll` | Either an automated power roll or ability-test roll is accepted | same as `powerRoll`; payload includes `rollEvent` |
| `rollMade` | The dice of an ability roll or a test are rolled and **not accepted yet**: the moment to react to somebody's roll (see "Reacting to a roll before it is accepted") | same as `powerRoll`; `tier` and `rollTotal` are the roll as it stands; payload includes `rollEvent` |
| `potency` | An automated potency check is about to resolve | `whose`, `targetWhose`, `attribute`, `level`, `minTargets`, `maxTargets` |
| `staminaZero` | Automated damage drops a token from above 0 stamina to 0 or lower | same as `staminaChange` |
| `actionUsed` | A normal ability automation starts | `whose`, `actionKind`, `keywordsAny`, `costIncludes` |
| `markApplied` | Automation applies/transfers a mark | `whose`, `markType`, `source` |
| `targeted` | A creature is picked as a target of an ability (before any roll; once per target). For "when targeted" interrupts: the "!" and the READY line say who targeted it with what; apply the new target / bane / reroll by hand. | `whose` (the creature targeted: `self` = "targets me"), `keywordsAny`, `actionKind`, `costIncludes`, `lineOfEffectTo` |
| `conditionGained` / `conditionEnded` | A condition comes onto / leaves a creature (abilities, the token menu, ends of turns, saves). | `whose` (the creature), `conditionName` (one or a list; the text of an "other" condition and a buff's label count) |
| `saveFailed` / `saveSucceeded` | A save-ends roll fails (once the prompt moves on, so +1 can still turn it) / succeeds. | `whose`, `conditionName` |
| `entersSpace` | A creature moves onto this token's squares (`within: 0`, default) or within N squares of it (`within: 1` = next to it), by any movement: walks, shifts, pushes, teleports. Traps, pressure plates, hazards. | `whose` (the creature moving), `within` |

**`whose` values** — resolved relative to the **caster** (the character who has the triggered ability) and the target group named by the trigger's `target` field (or the most recent target group if `target` is omitted):

| whose | Matches |
|---|---|
| `self` | The caster's own placement |
| `target` | A placement in the named target group |
| `judgedTarget` | The caster's current `judgment` target |
| `markSource` | A token marked by the caster |
| `ally` | Same combat team as the caster |
| `enemy` | Opposing combat team |
| `any` *(default)* | No filter |

**Target-of-event filter** - for events that include affected target IDs (`damage`, `damageDealt`, `forcedMovement`, `forcedMovementDealt`, `powerRoll`, `abilityTest`, `abilityRoll`), add `targetWhose` to require the event's affected token(s) to match a `whose` value. Example: `"filter": { "whose": "ally", "targetWhose": "target" }` means "an ally does the event to the watched target."

**Dynamic trigger targets** - when a ready trigger resolves, effect `target` can be `eventActor`/`triggerActor`, `eventSource`/`triggerSource`, or `eventTarget`/`triggerTarget`. These resolve from the captured event payload and let delayed reactions send damage, healing, conditions, or notes back to the creature that caused or received the trigger.

For `trigger.effects`, the default resolution target is `eventActor`. Add `effectTarget` to the trigger block to change that default, or put `target` on individual nested effects.

**Distance band (any event)** — gate the trigger on the square-distance between the caster and the other token in the event (the damage source, the moving token, the marked token, etc.). Distance is measured in squares (Chebyshev / diagonals count as 1), the same as everywhere else on the board.

| filter field | Meaning |
|---|---|
| `withinSquares` | Only fire when the other token is **N squares or closer**. `1` = adjacent. |
| `includeResisted` | `true`: a push, pull or slide that Stability took all of (`resisted: true`, moved 0) also counts ("even if you resist"). Without it such a push does not set the trigger off. |
| `endableConditionIn` | `{ "aura": "Null Field", "includeSelf": true, "whose": "ally" }`: only when the caster, or a creature on its side in that aura, has an effect a save ends or that ends at the end of the turn (Reorder). |
| `resourceMin` | Only while the caster has **N or more** of their heroic resource, counting the most they had this turn (the Null's Discipline Mastery: "benefits ... last until the end of your turn"). |
| `insideAura` | `true` or an ability name (`"Null Field"`): only when the creature in the event stands inside that aura of the caster's, at its size now. |
| `minSquares` | Only fire when the other token is **N squares or farther**. |

Both are optional and may be combined to form a band (e.g. `"minSquares": 2, "withinSquares": 5`). If either token has no placement on the board the distance check is skipped (does not block the trigger). Example — "when an enemy within 5 squares takes damage":

```json
"match": { "event": "damage", "filter": { "whose": "enemy", "minAmount": 1, "withinSquares": 5 } }
```

**Caster-state gates (any event)** — two boolean filter fields for "another hero…" style reactions:

| filter field | Meaning |
|---|---|
| `excludeSelf` | Never arm off an event the caster themself caused. Needed with `whose: "ally"`, which is a pure team check and **includes the caster**. |
| `casterHasNotActed` | Only arm while the caster has **not** yet taken (and is not currently taking) their turn this combat round. |

Example — Hesitation Is Weakness ("another hero ends their turn; take your turn after them"):

```json
"match": { "event": "turnEnd", "filter": { "whose": "ally", "excludeSelf": true, "casterHasNotActed": true } }
```

Additionally, a top-level `usageLimit` on the automation now suppresses **arming**: once the round/encounter-scoped flag is consumed, the ready `!` stops appearing until the scope resets (previously the limit was only enforced after the player clicked the ready trigger).

**Trigger lifetimes (`expires`)** - add this to a structured trigger when the listener should stop after a turn, round, or combat boundary. The boundary is counted after the trigger is registered.

```json
{
  "type": "trigger",
  "condition": "Each time the target willingly moves before the end of your next turn.",
  "match": { "event": "move", "filter": { "whose": "target", "minDistance": 1 } },
  "expires": { "event": "turnEnd", "whose": "self", "count": 1, "skipCurrent": true },
  "effects": [
    { "kind": "damage", "amountFrom": { "source": "triggeringForcedMovement" }, "damageType": "psychic" }
  ]
}
```

| `expires` field | Values | Notes |
|---|---|---|
| `event` | `turnStart`, `turnEnd`, `roundStart`, `roundEnd`, `combatStart`, `combatEnd` | Required. |
| `whose` | `self`, `target`, `ally`, `enemy`, `any` | Optional, defaults to `any`. Use `self` for "your turn", `target` for "the target's turn". |
| `count` | positive integer | Optional, defaults to `1`. Use `2` for "after the second matching boundary". |
| `skipCurrent` | boolean | Optional. Use `true` when an ability cast during the caster's current turn should ignore that current turn's matching boundary. |

Triggers stay registered until their `expires` boundary is reached, combat ends, the caster leaves the scene, or the authored trigger is replaced by recasting the same ability. The blue `!` ready overlay still has its own stale-prompt cleanup after phase changes; that cleanup clears the prompt, not the underlying listener.

Triggered abilities use an always-listening/resolve flow when the first card is a structured `trigger` with `match`:

1. In the VTT, structured trigger actions in the character's Triggers list are registered automatically for PC tokens in the active scene. Do not write rules text that asks the player to "arm", "activate", "set", or "start watching" normal triggered actions.
2. When the matching event later fires, the caster's token lights up with the blue `!` overlay. Clicking the ready trigger resolves the same automation with the captured event payload; the runner skips the `trigger` card and continues through the later cards.

Put trigger-resolution effects such as `halveTriggeringDamage`, teleport, optional `spend` riders, and reminders in an `effect` card after the `trigger` card. Do not rely on `trigger.effects` for effects that should run when the player clicks the ready trigger; the trigger card describes the passive listener.

For passive no-choice effects, add `"autoResolve": true` to the trigger block and put the effects directly on that same trigger block. The VTT runs those trigger `effects` immediately instead of showing a ready `!`. This is intended for simple public banners and similar automatic effects, not for reactions that require a player choice.

`autoResolve` uses the board's ongoing-effect dispatcher, not the full interactive runner. Supported kinds are `damage`, flat `heal`, `temporaryStamina`, `surgeGain`, `condition`, `floatingText`, `note`, `other`, and `ifMark` branches containing those kinds. It does not support forced movement, teleport, potency, resource spends/recoveries, or `amountFrom` (other than the squares of the move that set it off). Each effect goes to its own `target` (`self`, `target`, `eventActor`, `eventSource`, `eventTarget`), else to the trigger block's `effectTarget`; otherwise resolve manually. The schema warns when an auto-resolved trigger contains an unsupported effect.

Clicking a structured trigger ability directly with no captured trigger payload registers only the trigger listener and then stops. Treat this as a fallback/debug path, not the default gameplay flow.

Triggered abilities do not auto-resolve unless the trigger block has `"autoResolve": true`. The player or GM clicks the ready trigger and resolves normal triggered abilities manually with the captured event payload.

Resolving a non-free triggered action consumes the character's triggered action for the round (`triggeredActionReady = false`), which prevents other non-free triggered actions from becoming ready until the next round reset. Free triggered actions do not consume that round-limited trigger.

#### How a trigger resolves (`resolve`)

| `resolve` | What happens when the trigger matches |
|---|---|
| `click` | The "!" lights on the token; use the ability from the abilities list. The default for most triggers. |
| `popup` | The Director gets a popup at once ("War Dog: Loyalty Collar. Use it now?"). Use it runs the ability with its usual pickers; Skip lets it go. The default for a creature's own death (`match.event: "staminaZero"`, `whose: "self"`). |
| `auto` | Same as `autoResolve: true`: the trigger's own `effects` run by themselves. |

A `popup` trigger doesn't use, or wait on, the creature's triggered action. Add `"usesTriggeredAction": true` if it should.

Minions in a squad: each minion that drops counts as dying, so its "when it dies" triggers fire. The minion that was hit drops first, then the nearest ones.

### `persistent`

A zone that lingers across rounds, ticks at the owner's turn boundary, and applies effects to creatures inside it. Requires a **preceding area `target` block** so the zone has a footprint — without it, falls back to a chat-only reminder.

```json
{
  "type": "persistent",
  "cost": 1,
  "resource": "Wrath",
  "tickAt": "startOfTurn",
  "effects": [ { "kind": "damage", "amount": 3, "damageType": "fire" } ]
}
```

| Field | Values |
|---|---|
| `cost` | int — heroic resource spent per tick. 0 = no upkeep. |
| `resource` | string — the resource name (must match the caster's bar title, e.g. "Wrath"). Empty = use caster's resource without name check. |
| `tickAt` | `"startOfTurn"` \| `"endOfTurn"` \| `"never"` — which boundary of the OWNER's turn hits everyone currently inside. Use `"never"` for "no owner tick — only the per-creature `triggers` fire." |
| `expiresAt` | `"startOfTurn"` \| `"endOfTurn"` \| `"never"` - optional owner turn boundary that automatically ends the zone. Defaults to `"never"`. |
| `triggers` | array — extra per-creature triggers. See below. |
| `effects` | array — tick / trigger effects. `damage` and `condition` are auto-applied; other kinds skipped. |
| `target` | optional string — name of an earlier target block to reuse as the zone footprint. Default = most recent area placed. |
| `label` | optional string — shown on the zone instead of the ability's name ("Burning ground"). |
| `difficultTerrain` | `true` (each square costs 2 movement) or a number (that cost). Movement, the reach outline and "ignores difficult terrain" all follow it. |
| `tag` | optional terrain word ("fire", "web") that `ifZone` checks can see. |
| `expires` | how long it lasts: `"endOfRound"`, `"endOfEncounter"`, `"startOfTurn"` / `"endOfTurn"` (the owner's), or a lifetime `{ "event": "roundEnd", "count": 2 }` like an aura's (`turnStart`, `turnEnd`, `roundStart`, `roundEnd`, `combatEnd`; `whose`, `count`). `expiresAt` takes the same words. |
| `askBeforeEnd` | default `true`: when its time is up the Director gets a popup (Remove / Keep). `false`: it goes at once. |

**`triggers` values** (combine freely with each other AND `tickAt`):

| value | When it fires | Targets |
|---|---|---|
| `"onEnter"` | A creature enters the zone footprint, the first time per combat round. | Just the mover. |
| `"onOccupantTurnStart"` | A creature inside the zone starts their own turn. | Just that creature. |
| `"onOccupantTurnEnd"` | A creature inside the zone ends their own turn. | Just that creature. |

**Behavior**:
- At the owner's `tickAt`, the runtime deducts `cost` from the owner's resource (or auto-ends the zone if unaffordable), then applies tick effects to every creature inside the zone footprint.
- `onEnter` deduplicates per round — round-start clears the "already entered" set. Creatures already standing in the zone when it's cast are pre-seeded as "already entered" so they don't take entry damage from the cast itself. Normal movement, forced movement, teleport, and swap all check zone entry.
- `onOccupantTurnStart` fires once at each occupant's own turn start.
- Zone is visible on the board as a pulsing orange dashed outline with an "End" button; it shows its `label`, "difficult" and, once its time is up, "time up".
- When its time is up (its `expires` / `expiresAt`, or the encounter ends) the Director is asked once for everything that ran out together: Remove or Keep. Keep leaves it as it was. `askBeforeEnd: false` removes it without asking. Zones on other scenes go at the end of the encounter as before.
- Zones are saved on the caster's token, so a reload keeps them.

**Example — Incinerate's column of fire** ("Each enemy who enters the area for the first time in a combat round or starts their turn there takes 2 fire damage"):

```json
{
  "type": "persistent",
  "cost": 0,
  "tickAt": "never",
  "expiresAt": "startOfTurn",
  "triggers": ["onEnter", "onOccupantTurnStart"],
  "effects": [ { "kind": "damage", "amount": 2, "damageType": "fire" } ]
}
```

**Example — a monster's burning ground** ("the area is difficult terrain until the end of the encounter; a creature that enters it or starts its turn there takes 3 fire damage"):

```json
{ "type": "persistent", "tickAt": "never", "label": "Burning ground", "difficultTerrain": true, "tag": "fire",
  "expires": "endOfEncounter", "triggers": ["onEnter", "onOccupantTurnStart"],
  "effects": [ { "kind": "damage", "amount": 3, "damageType": "fire" } ] }
```

**Resolve `"run"`** (traps, objects): `"resolve": "run"` runs the whole ability on the Director's page as soon as it is set off (power rolls and pickers included, no question), with a chat line naming what set it off. `"auto"` runs only the block's own simple effects.

Zone triggers: `"onEnter"` (a creature enters), `"onOccupantTurnStart"` (a creature starts its turn inside), `"onOccupantTurnEnd"` (a creature ends its turn inside). Auras have the same two as `occupantTurnStart` and `occupantTurnEnd`.

### `branch`

Chooses one nested card sequence or another before continuing with the rest of the top-level cards. Use this when the condition changes targeting, roll structure, later effects, or any other full card sequence.

```json
{
  "type": "branch",
  "condition": { "kind": "strained" },
  "then": [
    { "type": "target", "name": "area", "mode": "area", "shape": "cube", "size": 5, "predicate": "enemy", "distance": { "form": "cube", "value": 5, "within": 10 } }
  ],
  "else": [
    { "type": "target", "name": "area", "mode": "area", "shape": "cube", "size": 3, "predicate": "enemy", "distance": { "form": "cube", "value": 3, "within": 10 } }
  ]
}
```

| Field | Values | Notes |
|---|---|---|
| `condition` | object or string | The predicate to evaluate. A string such as `"strained"` is shorthand for `{ "kind": "strained" }`. `{ "kind": "resource", "min": 4 }` passes when the hero has 4 or more of their heroic resource, counting the most they had this turn (Discipline Mastery). |
| `then` | card array | Cards to run when the condition matches. |
| `else` | card array | Cards to run when the condition does not match. Optional. |
| `note` | string | Optional chat note when either branch runs. |

Supported `condition.kind` values:

| kind | Fields | Meaning |
|---|---|---|
| `strained` | none | True when the caster's heroic resource value is below 0. |
| `winded` | none | True when the actor is at or below half Stamina/HP. |
| `keyword` | `all`, `any`, `none` string arrays | Uses the ability's keywords, same as `ifKeyword`. |
| `prompt` | `question`, `yesLabel`, `noLabel`, optional `target` | Asks the player/GM which branch to run. |
| `mark` | `predicate`, `markType`, optional `target` | Uses the same mark predicates as `ifMark`. |
| `scopedFlag` | `scope`, `key`, `source`, `target`, `mode` | Uses the same round/turn/encounter flags as `ifScopedFlag`. |
| `distance` | `from`, `to`, optional `fromGroup`/`toGroup`, `min`, `max` | True when the square distance between the two endpoints falls in the `[min, max]` band. False (takes `else`) when either token has no placement. See below. |
| `target` | the `ifTarget` fields | True when a checked target (or the user, with `who: "self"`) passes: a condition, size, stability, Stamina state or kind. See `ifTarget`. |
| `roll` | the `ifRoll` fields | True when the accepted power roll had an edge/bane, was a critical, or landed a tier. See `ifRoll`. |
| `counter` | the `ifCounter` fields | True when the counter is in the `min`/`max` band (the user's, or with `who: "target"` any target's). See `ifCounter`. |

**`distance` condition** — measures the square (Chebyshev) distance between two tokens. Each endpoint (`from`, `to`) is one of: `self` (the caster), `source`/`eventSource` (the trigger payload's source token), `eventTarget` (the trigger payload's target token), `target` (the current target group), or any named target-group string. `from` defaults to `self`, `to` defaults to `target`. `min`/`max` are square counts (`max: 1` = adjacent). Example — "if the triggering attacker is within 3 squares, retaliate; otherwise just brace":

```json
{
  "type": "branch",
  "condition": { "kind": "distance", "from": "self", "to": "source", "max": 3 },
  "then": [ { "type": "effect", "effects": [ { "kind": "note", "text": "Counterattack!" } ] } ],
  "else": [ { "type": "effect", "effects": [ { "kind": "note", "text": "Too far — brace instead." } ] } ]
}
```

Branch cards can contain any normal card type, including another `branch`. Later top-level cards can reference target groups created inside either branch, so give both branches the same `name` when they are alternatives for one target group.

---

### `choice`

Asks the player/GM to choose one option. If the choice card appears before any non-choice card, the runner asks it before firing `actionUsed` triggers and before matching feature modifiers. This lets one printed ability narrow its execution keywords for the current use.

```json
{
  "type": "choice",
  "name": "attackMode",
  "prompt": "Choose attack mode.",
  "options": [
    {
      "id": "melee",
      "label": "Melee 1",
      "keywords": ["Melee", "Strike", "Weapon"],
      "cards": [
        { "type": "target", "name": "target", "mode": "token", "predicate": "enemy", "count": { "value": 1, "mode": "exact" }, "distance": { "form": "melee", "value": 1 } }
      ]
    },
    {
      "id": "ranged",
      "label": "Ranged 5",
      "keywords": ["Ranged", "Strike", "Weapon"],
      "cards": [
        { "type": "target", "name": "target", "mode": "token", "predicate": "enemy", "count": { "value": 1, "mode": "exact" }, "distance": { "form": "ranged", "value": 5 } }
      ]
    }
  ]
}
```

| Field | Values | Notes |
|---|---|---|
| `name` | string | Stores the selected option for this execution. |
| `prompt` | string | Text shown in the choice popup. |
| `options[].id` | string | Stable option id. |
| `options[].label` | string | Button label. |
| `options[].keywords` | string array | Replaces the ability keywords for this execution. |
| `options[].cards` | card array | Cards to run when the option is selected. |

---

## Effects

Each effect is one of the kinds below. They're used inside `powerRoll.tiers.tierN.effects`, `effect.effects`, `trigger.effects`, `persistent.effects`, and as the `onFail` of a `potency` rider or the `effects` of a `spend` rider.

Any effect can include `target` to route that effect to a named target group instead of the parent `powerRoll` or `effect` block's target. `target` can also be an array of group names to merge distinct target groups. Use this for split-target abilities: one roll can damage both targets, then apply different riders to each target.

### `damage`

```json
{ "kind": "damage", "amount": 5, "attribute": "M", "damageType": "fire" }
{ "kind": "damage", "amount": 5, "attribute": "M", "damageTypeOptions": ["acid", "cold", "fire"] }
{ "kind": "damage", "amount": 0, "amountDice": "1d6", "damageType": "fire" }
{ "kind": "damage", "amount": 0, "attribute": "P", "multiplier": 2, "damageType": "holy" }
{ "kind": "damage", "damageType": "psychic", "amountFrom": { "source": "triggeringDamage", "fraction": 0.5 } }
```

| Field | Values |
|---|---|
| `amount` | int (flat amount) |
| `amountDice` | optional dice string like `"1d6"` or `"2d8"`. Added to `amount` at runtime. |
| `attribute` | optional. Single string `"M"`/`"A"`/`"R"`/`"I"`/`"P"`/`"Strongest"`, OR an array like `["M", "A"]` meaning "highest of these specific attributes" (used for free strikes — highest of Might or Agility only) |
| `multiplier` | optional int (default 1) — multiplies the **attribute** bonus only (not flat `amount`/`amountDice`). `2` = "damage equal to twice your Presence score" → `{ "attribute": "P", "multiplier": 2 }`. Total = `amount` + (attribute bonus × `multiplier`) + dice + trigger. Ignored when no `attribute` is set. Mirrors `forcedMovement`. |
| `damageType` | `"untyped"`, `"acid"`, `"cold"`, `"corruption"`, `"fire"`, `"holy"`, `"lightning"`, `"poison"`, `"psychic"`, `"sonic"` |
| `damageTypeOptions` | optional array containing **two or more** values from the `damageType` registry. Use when the resolver chooses the type as the effect resolves. Case and duplicates normalize; blank/unsupported entries are removed with a warning. Do not combine with `damageType`. |
| `markBonusDice` | optional dice string like `"1d6"`. Rolls and adds only when `markPredicate` matches. |
| `markPredicate` | optional mark predicate for `markBonusDice`. Defaults to `"targetJudgedBySelf"`. |
| `amountFrom` | optional. Scales the **captured trigger value** and adds it on top of `amount` + `attribute` + `amountDice`. See [Scaling off the trigger (`amountFrom`)](#scaling-off-the-trigger-amountfrom). |
| `raw` | optional bool. When `true`, this damage **ignores feature modifiers** — no `damageBonus` is added and no `damageType` override is applied to it. Use for self-inflicted strained backlash and other flat damage that should not ride the same buffs as the ability's attack. |

`"Strongest"` means highest of all 5 characteristics. Use an array like `["M", "A"]` when the rule is "highest of these specific attributes only" — most often this is the free-strike rule (highest of M or A but never R/I/P).

For a fixed type, continue using scalar `damageType`; it resolves without a
popup. For a genuine choice, use `damageTypeOptions`. The VTT prompts once for
that damage effect and uses the selected type for every target of the effect,
including immunity/weakness matching, triggers, chat, and result summaries.
Cancellation aborts that effect without silently choosing the first option.
An empty/malformed list warns and falls back only to an explicitly authored
scalar `damageType` (otherwise `untyped`); a one-item list warns and
canonicalizes to scalar `damageType`.

#### Scaling off the trigger (`amountFrom`)

`amountFrom` is supported on `damage`, `heal`, and `temporaryStamina`. It reads the number that fired a triggered action and contributes it as **one more addend** in the effect's amount — so `amount`, `attribute`, `amountDice`, and `amountFrom` all stack. This is how reactive abilities reflect, refund, or convert the triggering hit ("the enemy takes half the triggering damage", "reflect all damage + M", "heal yourself for the damage you took").

```json
{ "kind": "damage", "target": "source", "damageType": "psychic",
  "amountFrom": { "source": "triggeringDamage", "fraction": 0.5, "rounding": "down" } }
```

| Field | Values |
|---|---|
| `source` | `"triggeringDamage"` (reads the triggering damage amount), `"triggeringForcedMovement"` (reads `distance` / `movedDistance` from normal movement and forced movement), or `"damageDealt"` (the damage this ability has dealt so far, after each target's immunity and weakness: "heals equal to the damage dealt"). Defaults to `"triggeringDamage"`. |
| `fraction` | optional positive number multiplied into the captured value. `0.5` = half. Default `1`. |
| `multiplier` | optional positive number, also multiplied in. Stacks with `fraction` (e.g. both default to 1). Default `1`. |
| `rounding` | `"down"` (default — Draw Steel rounds halves down) or `"up"`. Applied after scaling. |

Notes:
- The captured value only exists when the ability is resolved from a ready trigger (a `trigger` card fired it). On a normal, non-reactive use `amountFrom` contributes `0`. `damageDealt` is the exception: it works on any use, and counts every damage effect run so far in this ability, on every target.
- Lifesteal: put the heal after the damage, on `self`: `{ "kind": "heal", "target": "self", "amountFrom": { "source": "damageDealt" } }`. Half: add `"fraction": 0.5`.
- The tier/inspector preview shows `+ half triggering damage` etc., but cannot show the final number — the runtime only knows the captured amount when the trigger actually resolves.
- `halveTriggeringDamage` is still the right tool for "**you** take half" (it refunds stamina on the placement that was hit). Use `amountFrom` when the half (or any formula) becomes a **new** damage/heal on a chosen target.

#### Ignoring damage immunity

Add `ignoreImmunity` to a `damage` effect when the rules bypass some or all matching immunity:

```json
{ "kind": "damage", "amount": 10, "damageType": "fire", "ignoreImmunity": true }
{ "kind": "damage", "amount": 10, "damageType": "fire", "ignoreImmunity": 3 }
```

`true` (or `"all"`) ignores all matching damage immunity. A non-negative integer ignores up to that many immunity points. Weakness still applies, and the damage keeps its authored type for triggers, ongoing condition riders, persistent zones, auras, and chat. Do not change the damage to untyped just to bypass immunity.

### `heal`

```json
{ "kind": "heal", "recoveries": 1 }
{ "kind": "heal", "recoveries": 1, "recoverySource": "self" }
{ "kind": "heal", "amount": 5 }
{ "kind": "heal", "target": "self", "attribute": "M", "amountFrom": { "source": "triggeringDamage" } }
```

`recoveries` spends N recoveries to heal `N × recoveryValue`. By default it spends the healed target's recoveries. Add `"recoverySource": "self"` when the caster spends their own recoveries and another target receives the healing, such as "you spend a Recovery and one ally heals by your recovery value." Accepted self aliases are `"self"`, `"source"`, and `"caster"`; omitted or `"target"` means the healed target pays. In the VTT, PC recovery counters are decremented automatically before the heal is applied. If the recovery source sheet or recovery value can't be read, the runtime posts a chat reminder so the GM can apply manually.

`attribute` adds the caster's attribute bonus to the flat heal, and `amountFrom` adds a scaled trigger value (see [Scaling off the trigger](#scaling-off-the-trigger-amountfrom)) — so `heal yourself for the damage you took + M` is `{ "attribute": "M", "amountFrom": { "source": "triggeringDamage" } }`. Both stack with `amount` and `recoveries`.

### `temporaryStamina`

```json
{ "kind": "temporaryStamina", "amount": 5 }
```

Applies via the same heal path but allows the new total to exceed max stamina (the overage displays as "temp").

### `condition`

```json
{ "kind": "condition", "name": "slowed", "duration": "saveEnds" }
{ "kind": "condition", "name": "other", "duration": "endOfTurn", "text": "can't draw cards" }
{
  "kind": "condition",
  "name": "hiddenEffect",
  "label": "Bane on next strike",
  "duration": "saveEnds",
  "rider": {
    "type": "rollModifier",
    "modifier": "bane",
    "appliesTo": { "rollEvent": "powerRoll", "keywordsAny": ["Strike"] },
    "consume": "nextMatchingRoll"
  }
}
```

| Field | Values |
|---|---|
| `name` | `"bleeding"`, `"dazed"`, `"dying"`, `"frightened"`, `"grabbed"`, `"hidden"`, `"invisible"`, `"concealed"`, `"hiddenEffect"`, `"prone"`, `"restrained"`, `"slowed"`, `"taunted"`, `"unconscious"`, `"weakened"`, `"damageWeakness"`, `"damageImmunity"`, `"other"` |
| `text` | required when `name === "other"` — describes the homebrew condition |
| `duration` | `"instantaneous"`, `"endOfTurn"`, `"saveEnds"`, `"endOfEncounter"`, `"untilDying"` |
| `amount` | int — required for `"damageWeakness"` / `"damageImmunity"`. How much extra damage is taken (weakness) / soaked (immunity). `"all"` on immunity: none of that damage is taken. |
| `stacks` | `true` on `"damageWeakness"` / `"damageImmunity"`: adds to the highest one instead of competing with it. |
| `damageType` | string — optional for `"damageWeakness"` / `"damageImmunity"`. Restricts to one type. Omit / `"untyped"` = applies to all types. |

| Hidden effect field | Values |
|---|---|
| `label` | string; required for `"hiddenEffect"` if you want a useful sidebar label. |
| `rider.type` | `"rollModifier"` for a hidden edge/bane/double-edge/double-bane rider. Other rider types are stored/displayed only if code support is added later. |
| `rider.modifier` | `"edge"`, `"bane"`, `"doubleEdge"`, or `"doubleBane"` |
| `rider.appliesTo.rollEvent` | optional `"powerRoll"`, `"abilityTest"`, or `"abilityRoll"` |
| `rider.appliesTo.keywordsAny` / `keywordsAll` | optional keyword filters matched against the ability's keywords/range text. |
| `rider.appliesTo.actionKind` | optional action-kind filter such as `"main"`, `"maneuver"`, or `"triggered"`. |
| `rider.consume` | `"manual"` or `"nextMatchingRoll"`. Use `"nextMatchingRoll"` for effects like "the target has a bane on their next attack." |

Ordinary conditions can instead use persistent `riders`:

```json
{
  "kind": "condition",
  "name": "grabbed",
  "duration": "saveEnds",
  "riders": [{
    "id": "crushing-grab",
    "when": "turnStart",
    "target": "bearer",
    "effects": [{ "kind": "damage", "amount": 5, "damageType": "fire" }]
  }]
}
```

`when` is currently `turnStart` or `turnEnd`; `target` is `bearer` (default) or `source`. Supported rider effects are deliberately bounded to `damage`, `heal`, `temporaryStamina`, `surgeGain`, `condition`, `floatingText`, `note`, and `other`. Damage/healing amounts can be flat or dice-based, but riders cannot open interactive damage-type choices or resolve attributes, recoveries, or captured trigger values. The rider repeats at each matching boundary only while that exact condition instance remains present. The runtime persists an instance ID and last-handled turn boundary before applying the rider, preventing reload/replay duplicates. Start-of-turn riders run after the turn becomes active; end-of-turn riders run before condition cleanup. PC and monster sidebars show source, effect, amount/type, timing, and duration.

A rider can be bound to a terrain zone with `zone`. The bearer's position is tested every time the rider comes up, so the effect stops when the bearer leaves the zone and starts again if it returns:

```json
{
  "kind": "condition",
  "name": "grabbed",
  "duration": "saveEnds",
  "riders": [{
    "id": "blood-tick",
    "when": "turnStart",
    "zone": { "tag": "blood" },
    "effects": [{ "kind": "damage", "amount": 3, "damageType": "corruption" }]
  }]
}
```

`zone` takes `tag` or `tags` (any one of them is enough) and optionally `"adjacent": true` for "in or adjacent to"; a bare `"zone": "blood"` also works. It is always the bearer of the condition who is tested, whoever the rider's `target` is. When the bearer is not in the zone the rider does nothing that turn and chat says so ("Cal is not in blood: Drag does nothing at the start of turn."). On a scene with no zones the board cannot test it, so the rider applies and its chat line adds "only if in blood" for the GM to judge. Nothing else about the rider changes.

`invisible`: the token is gone from other players' screens (the Director and the token's own player see it faded); strikes against it get a bane, ticked on in the roll window and named. `concealed` (darkness, fog): the bane only. Both follow the condition's duration.

`damageWeakness` and `damageImmunity` are numeric riders. Draw Steel: of every immunity that fits the damage (stat block, hero sheet list, these riders) only the highest counts, and the same for weakness; weakness is added first, then immunity taken off. A rider with `stacks: true` adds instead. Every damage path (abilities, zones, auras, free strikes, the Damage/Heal tool, collisions) uses this and says in chat when it changed a hit ("Goblin: fire immunity 5 (10 → 5)."). Example: `{ "kind": "condition", "name": "damageWeakness", "amount": 5, "damageType": "fire", "duration": "saveEnds" }` makes the target take +5 damage from every fire effect until they save out. These riders are shown in the VTT character/monster condition sidebar with readable labels such as `Fire weakness 5` and an `x` remove button.

Automated conditions store the caster/source token id and name. Source-aware conditions such as `taunted`, `grabbed`, and `frightened` use that metadata for power-roll edge/bane suggestions. If an ability says a target is taunted/frightened/grabbed by a different creature than the caster, set `sourceId` / `sourceName` on the condition effect when that source is known; otherwise the caster is used.

`hiddenEffect` is an ability-applied hidden rider condition. It is not available in the normal condition picker and it does not print its words on the token. It appears in the VTT character/monster sidebar under **Auras, Conditions, & Effects** with an `x` remove button, and the token gets a small `FX` badge while any hidden effect is active. Roll modifier riders become default-on suggested edge/bane buttons in the automated power-roll modal; the user can click the suggestion off before rolling.

### `forcedMovement`

```json
{ "kind": "forcedMovement", "verb": "push", "distance": 3 }
{ "kind": "forcedMovement", "verb": "slide", "distance": 5, "upTo": true }
{ "kind": "forcedMovement", "verb": "push", "distance": 0, "attribute": "Reason", "multiplier": 2, "upTo": true }
```

| Field | Values |
|---|---|
| `verb` | `"push"`, `"pull"`, `"slide"`, `"verticalPush"`, `"verticalPull"`, `"verticalSlide"` |
| `distance` | int squares (the flat base) |
| `attribute` | optional — `"Might"`/`"Agility"`/`"Reason"`/`"Intuition"`/`"Presence"` (or `M`/`A`/`R`/`I`/`P`). Adds that characteristic's score to the distance. |
| `multiplier` | optional int (default 1) — multiplies the attribute bonus. `2` = "twice your Reason score". |
| `upTo` | bool — `true` if the player can move 0..N |

**Total distance = `distance` + (attribute bonus × `multiplier`).** So "push up to twice your Reason score" is `{ "distance": 0, "attribute": "Reason", "multiplier": 2, "upTo": true }`. When the ability runs outside a character context (e.g. a preview with no hero bound) the attribute resolves to 0 and only the flat `distance` is used.

#### Ignoring Stability

Add `ignoreStability` to forced movement when the rule bypasses some or all of the target's Stability:

```json
{ "kind": "forcedMovement", "verb": "slide", "distance": 5, "ignoreStability": true }
{ "kind": "forcedMovement", "verb": "push", "distance": 6, "ignoreStability": 2 }
```

`true` (or `"all"`) ignores all Stability. A non-negative integer ignores up to that many Stability points. Size resistance remains separate and still applies.


`ignoreRestrained: true` — for "a target restrained by this creature can be force moved by this ability". Without it, pushing a restrained creature shows a reminder that it normally can't be force moved; the move picker still opens and you can move it or skip. Nothing is ever blocked, and forced movement never ends restrained by itself.

#### Measured from somewhere else, after a collision, lifted

```json
{ "kind": "forcedMovement", "verb": "push", "distance": 2, "target": "adjacent", "from": "primary" }
{ "kind": "forcedMovement", "verb": "pull", "distance": 3, "from": "area" }
{ "kind": "forcedMovement", "verb": "push", "distance": 4,
  "onCollision": [ { "kind": "forcedMovement", "verb": "push", "distance": 2, "target": "collided", "from": "moved" } ] }
{ "kind": "forcedMovement", "verb": "verticalPush", "distance": 3, "up": "all" }
{ "kind": "forcedMovement", "verb": "push", "distance": 5, "targetAttribute": "Might" }
```

`from`: where the push, pull or slide is measured from when it is not the user. A group's name: its first creature
("each enemy adjacent to the target is pushed away from it": pick the adjacent ones with a target card's `near`, then
`"from": "primary"`). `"area"`: the middle of the area this ability last placed, or `{ "area": "<name>" }` for one by
its card's name ("pulled toward the centre"). Whoever used the ability places it as always; the squares offered run
from the new origin. The creature it is measured from is not moved by it. Stability, the size bonus and who the move
belongs to are unchanged.

`onCollision`: effects that follow when the moved creature hits something. Two groups are set for them: `moved` (the
creature that was moved) and `collided` (the creatures it ran into; nobody for a wall). A ricochet is a `slide` on
`moved`; "the creature it hits is pushed in turn" is a push on `collided` with `"from": "moved"`. Each is one more
placement, right after the first, with its own collision damage.

`"up": "all"` on a vertical verb: all of it goes up, and the question about how much is not asked ("lifted 3
squares"). To drop a lifted creature, follow with `{ "kind": "land" }`.

`targetAttribute` (with `targetMultiplier`, default -1): the target's own characteristic changes the distance asked
for ("reduced by the target's Might score"), before Stability.

### `amendForcedMovement`

Adds squares to **the forced move the target has just been given**, instead of starting a second move. For any
"that forced movement gains a bonus" rule: Explosive Assistance ("the forced movement distance gains a bonus equal to
your Reason score").

```json
{ "kind": "amendForcedMovement", "attribute": "Reason" }
{ "kind": "amendForcedMovement", "distance": 2 }
{ "kind": "amendForcedMovement", "attribute": "Reason",
  "spend": { "resource": "Essence", "amount": 1, "multiplier": 2, "prompt": "Spend 1 Essence: twice your Reason instead?" } }
```

| Field | Values |
|---|---|
| `distance` | int squares added (flat) |
| `attribute` / `multiplier` | as on `forcedMovement`: adds that characteristic's score (times `multiplier`) |
| `spend` | optional `{ resource, amount, multiplier, prompt }`: asked once before anything is added. Spent, the squares are multiplied by `multiplier` (default and least 2). Declined, the plain amount is added. |
| `fallbackVerb` | the verb the squares are placed with when there is no move to add to (default `"slide"`) |

How it adds up (Brandon, November 25, 2026: "they all add together (push plus push plus push) - stability"):

- When an ability force moves a creature, the board writes what the move was on that creature: the squares asked for,
  the creature's Stability, where it started, and who moved it.
- `amendForcedMovement` adds its squares to that total. **Stability comes off the total once.** What the creature
  has already moved comes off what is left.
- **Whoever made the move places the squares that are left**, in the move's own direction. On their own page the
  picker opens at once. If the bonus came from somebody else's page, the question goes to the mover's page, and to the
  Director's when nobody takes it up.
- Push 3 against Stability 2 moved 1. Add 6: 3 + 6 = 9, less 2 = 7, 1 already moved: 6 more to place.
- Push 1 against Stability 3 moved nothing. Add 6: 1 + 6 = 7, less 3 = 4 to place.

Aim it at the creature that was moved. In a trigger on `forcedMovementDealt` or `forcedMovement` that is
`"target": "eventTarget"`; nothing is picked by hand. Give the trigger `"includeResisted": true` so a move that
Stability took all of still readies it.

A move can be added to only in the turn it was made (with no fight running, for two minutes). When there is no such
move (the creature was moved by hand, or in an earlier turn) the squares are placed as a move of their own with
`fallbackVerb`, and the chat line says Stability was not taken off. Nothing is ever a dead end.

### `shift`

Voluntary movement by the caster. Use this for "you shift" effects, including effects that split one movement pool before and after another card.

```json
{ "kind": "shift", "distance": "speed", "pool": "get-in-get-out" }
{ "kind": "shift", "distance": 2 }
```

| Field | Values |
|---|---|
| `distance` | nonnegative integer, or `"speed"` to read the caster's Speed |
| `pool` | optional string. Effects with the same pool share one total distance; later shifts can use only the remaining distance. |
| `label` | optional author note preserved by the normalizer |

The runtime opens the board movement picker for the caster using slide-style legal cells and records the moved distance. When `pool` is set, the first shift creates the pool and later shift effects with the same pool spend from the remaining distance.

### `teleport`

```json
{ "kind": "teleport", "distance": 5 }
```

Opens a destination picker showing every cell within `distance` (Chebyshev). The picker displays the final computed range prominently and uses a distinct teleport-colored legal-cell highlight. Click an empty cell to land there. No stability reduction, no size penalty. Clicking an occupied cell will route through the slide-style collision path (technically wrong for teleport — pick an empty cell).

Set `target: "self"` when the caster teleports. As a compatibility safeguard, an unscoped teleport on an action whose sheet target is `Self` also resolves to the caster instead of inheriting a triggering attacker.

Optional heroic-resource spend lets the teleport go farther. **On the board, nothing is asked before the map**
(November 25, 2026). The picker shows the free squares in the usual colour and every square the hero can pay for in
bands, one band for each price; the label beside the landing says what it costs ("Teleport 7 · 2 Insight"). A landing
that costs something asks first ("Teleport 7 squares: 5 free, 2 more for 2 Insight. You have 4 Insight."), and
"Pick again" goes back to the map with nothing spent. What was agreed is spent after the landing, shown over the token
("-2 Insight") and written in chat. A free landing asks nothing. A landing past what the hero can pay for is still
allowed: it spends what there is and says how far short it was. Undoing the move in the same turn (Ctrl+Z) gives the
resource back with it.

This needs `amount: 1` (each point buys `perAmount` squares) and no `allowOverride`. A spend with a minimum above 1,
a declared override, a monster, or a page that does not draw the price is asked before the map as before.

```json
{
  "kind": "teleport",
  "target": "self",
  "distance": 4,
  "spend": {
    "resource": "Insight",
    "amount": 1,
    "maxAmount": "available",
    "perAmount": 1,
    "prompt": "Spend Insight to teleport 1 additional square per Insight spent?"
  }
}
```

### `abilityTest`

Opens the standard 2d10 roll modal for a non-damaging test, such as a Hide maneuver that is conditionally allowed by another ability. The roll posts to chat and must be interpreted by the table; branch after it with `ifPrompt` if the automation needs to know whether the test succeeded.

```json
{ "kind": "abilityTest", "label": "Hide maneuver", "attribute": "Agility", "skill": "Hide", "text": "Roll an Agility test using the Hide skill." }
```

`skill` is optional. If omitted, the runner tries to match a trained skill from
the test `label` (for example, `"Hide maneuver"` matches the Hide skill). A
matching trained skill adds +2 to the test, plus any extra bonus entered under
that skill on the character sheet.

| Field | Values |
|---|---|
| `label` | modal/chat label for the test |
| `attribute` | `"Might"`, `"Agility"`, `"Reason"`, `"Intuition"`, `"Presence"`, `"Strongest"`, or an attribute array |
| `bonus` | optional flat bonus |
| `rollFormula` | optional dice formula, defaults to `"2d10"` |
| `text` | optional reminder text shown in the roll modal |

### A menu of effects, surge damage of another type, and effects that go off later

```json
{ "kind": "choose", "prompt": "Choose one for {target}.", "options": [
    { "label": "Regain Stamina", "effects": [ { "kind": "heal", "amount": 5 } ] },
    { "label": "Stand up", "effects": [ { "kind": "note", "text": "stands up" } ] },
    { "label": "End one effect", "effects": [ { "kind": "endConditionChoice" } ] } ] }
{ "kind": "buff", "label": "Coat the Blade", "surgeDamageType": "poison", "duration": "endOfEncounter" }
{ "kind": "condition", "name": "other", "text": "Already dead", "duration": "endOfTurn",
  "riders": [ { "when": "turnEnd", "effects": [ { "kind": "kill", "ifStaminaAtMost": "winded" } ] } ] }
```

`choose`: "choose one of the following effects", anywhere an effect goes (a tier, a trigger, a spend). One popup with
a button for each option; the one picked runs its `effects` on the effect's own targets, and chat says which. Two or
more options. For a choice between whole sets of cards (a different target, a different roll), use the `choice` card.

`surgeDamageType` on a `buff`: while it lasts, the surge part of that creature's hits is dealt as a hit of its own, of
that type (with the target's own weakness and immunity to it), and chat says so. Without it surge damage is part of
the hit, as always.

**Later.** An effect that goes off at the end or start of a turn rides a condition: `riders` with `"when": "turnEnd"`
or `"turnStart"` (`"whose": "source"` for the user's turn), and a `duration` that ends at the same moment makes it
happen once. A rider can now also `kill` (with `ifStaminaAtMost`) and `setStamina`, beside damage, healing,
conditions and notes. What still needs the Director: something that waits a number of rounds, and an explosion that
hits an area around the bearer (a rider's effects land on the bearer or the source only).

### New things on the map: `summon` and `banish`

```json
[ { "type": "target", "name": "spot", "mode": "area", "shape": "cube", "size": 1, "distance": { "form": "cube", "value": 1, "within": 5 } },
  { "type": "effect", "target": "self", "effects": [ { "kind": "summon", "name": "Faithful Friend", "at": "spot" } ] } ]
{ "kind": "summon", "name": "Statue of Power", "at": "self" }
{ "kind": "banish", "duration": "saveEnds" }
```

`summon`: a creature or an object the ability puts on the map. `name` is **the name of a token in the token
library**: that token is used, with its picture and its numbers, so the token has to exist and be named the same
thing. No such token: nothing is placed and chat tells the Director. `at`: the name of an area card (the square the
summoner picked), or `"self"` / `"target"` for the square beside the user or the target. `count` (default 1; with
`attribute`, plus that characteristic) puts several side by side.

The token is made through the Director's page with no popup; from a player's page it is asked for on the summoner's
token and appears a moment later (chat says it is waiting when the Director's page is not open). It stands on its
summoner's side: a hero's summon is an ally, so the players can move it. It keeps its own entry in nothing: the
Director gives it a turn or removes it by hand. An object (a statue, a font) is a token whose monster entry is an
object, as any object on the map is.

**What was summoned, afterwards.** The tokens a `summon` placed are a target group named `"summoned"` (or the
effect's `"group"`), so the effects after it can be put on them: `{ "kind": "temporaryStamina", "amount": 10,
"target": "summoned" }`, a `condition`, a `buff`. (From a player's page the group is filled once the Director's page
has made the token; when that page is not open the group is empty and those effects do nothing.)

**How long it stays**, all optional and all on the `summon`:

| Field | What it does |
| --- | --- |
| `"lasts": "encounter"` | Leaves the map when the encounter ends. |
| `"lasts": "round"` | Leaves at the end of the round. |
| `"lasts": "turn"` | Leaves at the end of its summoner's next turn (summoned on the summoner's own turn, it stays through the end of that turn and goes at the end of the one after). Any `lasts` also goes when the encounter ends. |
| `"atZero": "remove"` | Leaves when its Stamina reaches 0 ("it is destroyed"). Without it, a summoned creature at 0 is the Director's, as any monster is. |
| `"withSummoner": true` | Leaves when its summoner is dying. |
| `"replaces": true` | Using the ability again takes this summoner's earlier ones (same ability, same token) off first. |

`{ "kind": "dismissSummons" }` takes back what this ability summoned for its user (`"name"`: only tokens of that
name; `"ability"`: those another ability of theirs summoned; `"any": true`: everything they summoned; `"group"`: the
tokens in that target group). Removing a token is done by the Director's page; chat says each time one leaves.

`banish`: the target is off the map until the effect ends (`duration`, default `endOfTurn`; `turnOf`). It is a quiet
effect named "Banished": listed with the creature's effects in the side panel, not shown over its head. The creature
is not drawn for the players (the Director sees it faded), and areas pass it by. It comes back where it was. Its
turns meanwhile are the Director's to skip.

Not built: shape change, linked doorways, and abilities that come from another creature's space.

### Changing the ability that triggered: `negateTriggering`, and the triggering ability used again

A trigger is resolved while the ability that set it off is still running on somebody else's page. What a reaction
can do to that ability:

| Rule | How |
|---|---|
| "You take half the damage" | `halveTriggeringDamage` |
| "You take no damage and ignore its effects" | `negateTriggering` (below) |
| "The target takes extra damage / gains a condition too" | an effect with `"target": "eventTarget"` |
| "The potency is reduced by 1 for the target" | `potencyReduce` with `"target": "eventTarget"` |
| "The forced movement gains a bonus" | `amendForcedMovement` |
| "Damage equal to the damage you just took" | `"amountFrom": { "source": "triggeringDamage" }` |
| "Your ally's ability also targets one more creature" | `grantAbility` with `"ability": "triggering"` (below) |
| "The enemy's triggered action is cancelled" | `tellDirector` |

```json
{ "kind": "negateTriggering" }
{ "kind": "negateTriggering", "effects": false }
{ "kind": "grantAbility", "target": "eventSource", "ability": "triggering", "free": true }
```

`negateTriggering` (in a trigger on `damage`, or on `targeted`): the ability that set the trigger off does nothing
to the one who reacts. The damage that fired it is given back; what that ability already put on the reactor is taken
off; and the reactor gets a ward ("Ignores Club") so that nothing more of that ability lands on them: its later
damage, its conditions, its forced movement, each with a chat line. The ward goes when that ability has finished (and
at the end of the reactor's turn at the latest). Other creatures the ability hit are untouched, and so is another
ability of the same creature. `"damage": false` keeps the damage; `"effects": false` only gives the damage back.

`grantAbility` with `"ability": "triggering"`: the creature that used the triggering ability is offered that same
ability again (usually `"free": true`), on its own screen, to use on the one more target.

### More buff kinds: speed set or halved, can't shift, can't use triggers, condition immunity, an immunity removed

All are fields on a `buff`. They last the buff's duration and are not used up by a roll.

```json
{ "kind": "buff", "label": "Stasis Field", "speedSet": 0, "noShift": true, "duration": "endOfTurn" }
{ "kind": "buff", "label": "Slow", "speedHalved": true, "duration": "saveEnds" }
{ "kind": "buff", "label": "Steel", "conditionImmunity": ["dazed", "slowed"], "duration": "endOfEncounter" }
{ "kind": "buff", "label": "Shower of Blood", "noTriggeredActions": true, "duration": "endOfTurn" }
{ "kind": "buff", "label": "Primordial Bane", "removeImmunity": "fire", "duration": "endOfEncounter" }
```

| Field | What it does |
|---|---|
| `speedSet` | The creature's speed is this number (0 for "speed is 0"); of several, the lowest. The movement ring and count show it with the buff's name beside it, as Slowed and Grabbed do. Never refuses a move. |
| `speedHalved` | Its speed is halved (rounded down), after everything that is added. |
| `noShift` | "Can't shift": the board's reminder when it shifts, naming the buff. |
| `noTriggeredActions` | "Can't use triggered actions": using one asks "use anyway?", naming the buff. |
| `conditionImmunity` | Conditions it can't be given (names, or `"all"`). An ability's condition does not land and chat says why. The Director can still put one on by hand. |
| `removeImmunity` | A damage type (or a list, or `"all"`): its immunity to that damage does not count while the buff lasts. |

### Roll control: a tier cap, three dice, natural rolls, the tier picking the targets, `reroll`

```json
{ "kind": "buff", "label": "Phase Strike", "tierCap": 2, "side": "against", "duration": "endOfTurn" }
{ "kind": "buff", "label": "Blessing of Fate and Destiny", "dice": "keepHigh", "duration": "endOfEncounter", "consume": "duration" }
{ "kind": "ifRoll", "naturalMin": 17, "then": [ { "kind": "condition", "name": "prone", "duration": "endOfTurn" } ] }
{ "type": "target", "name": "hit", "mode": "token", "predicate": "enemy", "count": { "byTier": [1, 2, 3] }, "distance": { "form": "ranged", "value": 10 } }
{ "kind": "reroll", "keep": "lower" }
```

On a `buff` (and a `hiddenEffect` rider of type `rollBuff`), beside `"tier"` (at least that tier):

- `"tierCap": 1`, `2` or `3`: the roll can't come out better than that tier. In the roll window it is a chip, ticked
  on and named ("Tier 2 at most"), that can be clicked off. With a floor on the same roll the cap wins.
- `"dice": "keepHigh"` or `"keepLow"`: three dice are rolled and the best two (or the worst two) kept. Chat names
  the die set aside. One of each on the same roll is an ordinary roll.

`"side": "against"` puts either on rolls made against the creature that carries it; `consume` and `appliesTo` work
as for any buff.

`ifRoll` takes `"naturalMin": 17`: the two dice alone, before anything is added ("on a natural 17 or higher").
`"critical": true` is still a natural 19 or 20.

A target card placed **after** a power roll can take `"count": { "byTier": [1, 2, 3] }`: how many are picked is set
by the tier the roll landed on (0 for a tier: nobody). Roll first with `"target": "self"`, then the card, then an
effect card on its group.

`reroll`: "the target rerolls the power roll". `keep`: `new` (default), `lower` or `higher`. The roll is the
roller's own, made in their window, so the roller is told on their own screen (their player, or the Director for a
monster) with **Rerolled** / **Too late**, and chat says which. In a trigger on a roll with no target named, the
roller is whoever made the roll. A roll already accepted is undone first; nothing is rerolled by itself.

### Stamina and death rules: `kill`, `setStamina`, `staminaFloor`, `protect`, `transferCondition`

```json
{ "kind": "kill", "ifStaminaAtMost": 10 }
{ "kind": "kill", "ifStaminaAtMost": "winded" }
{ "kind": "setStamina", "to": "winded" }
{ "kind": "staminaFloor", "amount": 1, "duration": "endOfTurn" }
{ "kind": "protect", "share": "half", "duration": "endOfEncounter" }
{ "kind": "protect", "whole": true }
{ "kind": "transferCondition", "which": "choose" }
```

`kill`: "the target dies". A monster's Stamina goes to 0 and it is marked dead (on a player's page chat asks the
Director to mark it: Dead is the Director's, and for monsters only). A hero's Stamina goes to 0 and they are dying.
`ifStaminaAtMost` (a number, or `"winded"`): only then; otherwise chat says it lives. It is not damage: no immunity
and no "can't be reduced below" stops it.

`setStamina`: "its Stamina becomes X" (`to`: a number or `"winded"`). Only ever lowers it.

`staminaFloor`: "can't be reduced below N Stamina" (`amount`, default 1; `duration`, default `endOfTurn`; `turnOf`).
Shown on the creature as "Can't drop below 1 Stamina". Damage is applied and stops there, with a chat line saying how
much was stopped: an ability's, an area's, a collision's, and damage put in with the Damage tool. A number typed
straight into the token is the Director's word and is left alone.

`protect`: a standing "takes the damage instead". The effect's targets are the protected creatures; the protector is
the user, or `"by": "<group>"`. `share`: `"all"` (default), `"half"` (rounded down for the protector) or a number.
The protector's part is taken off every hit on the protected creature and dealt to the protector as their own hit
(their own immunities), with a chat line. `"whole": true` (with all of it): the protector takes the full hit, so an
enemy's ability aimed at the protected creature moves onto the protector entirely: its damage, its conditions and its
forced movement. A share is only damage; the rest of the ability stays on its target. What an ally does to the
protected creature is never moved. For a flat "reduce the damage you take by N", use the `damageImmunity` condition
with `"damageType": "all"`.

`transferCondition`: a condition goes from one creature to the effect's target. `from`: `"self"` (default) or a
group. `which`: `"choose"` (default; one is moved without asking when there is only one), `"all"`, or a condition's
name. Hidden effects and dying are never moved.

### Tied to a creature picked at use time; ending together; a number the table gives

```json
{ "kind": "condition", "name": "frightened", "duration": "saveEnds", "source": "friend" }
{ "kind": "condition", "name": "taunted", "duration": "endOfTurn", "source": "eventSource" }
{ "kind": "condition", "name": "slowed", "duration": "saveEnds", "link": "both" }
{ "kind": "buff", "label": "Sapped", "modifier": "bane", "duration": "saveEnds", "consume": "duration", "link": "both" }
{ "kind": "askNumber", "question": "How many Recoveries does {target} spend?", "max": 3,
  "then": [ { "kind": "heal", "amount": 0, "amountFrom": { "source": "asked", "multiplier": 5 } } ] }
{ "kind": "askNumber", "question": "How many opportunity attacks did the move set off?", "repeat": true,
  "then": [ { "kind": "damage", "amount": 2 } ] }
```

- **`source` on a `condition`**: who it is "of" or "by", when that is not the user: "frightened of the ally you chose",
  "taunted by a willing ally". The name of a target group (its first creature), or `eventSource` / `eventTarget` /
  `eventActor` inside a trigger. Without it the condition is tied to the user, as before.
- **`link`** on a `condition` or a `buff`: effects of one use of the ability with the same `link` end together, so
  "slowed and weakened (save ends both)" is two effects with `"link": "both"`: when either ends (a save, the Director
  removing it), the other ends on that creature too. Each use of the ability is its own set; a creature's effects
  are never ended by another creature's save.
- **`askNumber`**: a number only the table knows. Asked once (`question`; `{target}` is the first target's name;
  `min` default 0, `max` optional). Then `then` runs **once** and an effect inside reads the number with
  `"amountFrom": { "source": "asked" }` (with `multiplier` / `fraction`); or, with `"repeat": true`, `then` runs that
  many times. Zero runs nothing (unless `"runAtZero": true`); closing the question runs nothing. Chat says the
  number. Use it instead of a `note` whenever the only thing missing is a count.

### Numbers: the user's level, multipliers, another creature's resource

```json
{ "kind": "damage", "amount": 5, "attribute": "level", "damageType": "fire" }
{ "kind": "temporaryStamina", "amount": 0, "attribute": "Presence", "multiplier": 3 }
{ "kind": "move", "verb": "shift", "distance": 0, "attribute": "Reason" }
{ "kind": "buff", "label": "Exothermic Shield", "damageBonus": 0, "attribute": "Reason", "multiplier": 2, "duration": "endOfEncounter", "consume": "duration" }
{ "kind": "buff", "label": "Stage Fright", "speedBonus": 0, "attribute": "Presence", "multiplier": -1, "duration": "endOfTurn" }
{ "kind": "resourceGain", "who": "target", "amount": 2 }
{ "kind": "resourceGain", "resource": "own", "amount": 1 }
```

- **`"attribute": "level"`**: the user's level, wherever a characteristic can be added: damage, healing, temporary
  Stamina, a numeric condition (`damageImmunity` "equal to your level"), forced movement, a buff. A hero's is read
  from the sheet, a monster's from its stat block.
- **`multiplier`** with `attribute`: on `damage` (as before), and now on `heal`, `temporaryStamina`, `move` and
  `buff` ("three times your Presence", "twice your Reason").
- **`move`** takes `attribute`: added to its `distance` ("shifts up to your Reason score" for a creature the user
  moves: `"distance": 0, "attribute": "Reason"`).
- **A `buff`'s `damageBonus` and `speedBonus`** take `attribute`: the user's score, times `multiplier`, added to the
  number written and worked out when the buff is applied. A negative `multiplier` makes a penalty. It is always the
  user's score, not the score of the creature the buff is put on.
- **`resourceGain` with `"who": "target"`**: each target of the effect gains (or, with a negative amount, loses) that
  much of its **own** Heroic Resource, whatever it is called; no `resource` name. A creature with no sheet has none,
  and chat says so. Without `who`, it is the user's resource as before.
- **`"resource": "own"`** (in `resourceGain` and in `spend`): the user's bar whatever it is called, for an ancestry's,
  a perk's or a complication's ability, which does not know the hero's class.

### Two more durations: the end of the round, and until the user is dying

On a `condition` or a `buff`:

- `"duration": "endOfRound"`: "until the end of the round". It ends when the Director ends the round.
- `"duration": "untilSourceDying"`: "until you are dying", where "you" is whoever used the ability. It ends, on every
  creature it was put on, when that creature's Stamina first reaches 0 or less. (`untilDying` is the bearer's own.)

Both also end with the encounter, and chat says when either ends.

### A trigger card inside a main action or a maneuver

"Until the end of the encounter, whenever the target moves, it takes 2 damage": the ability is cast once and leaves a
listener behind. Put the `trigger` card **last** in the ability's cards.

- **When the ability is used:** every card runs in order; the trigger card registers its listener and does nothing
  else. The ability's cost is paid and its action is used, once.
- **When the listener fires and is resolved** (clicked, a popup, or by itself): the trigger's own `effects` run, then
  any cards after the trigger card. Cards before it do not run again, and the target groups picked at the cast are
  not there: use `eventTarget` / `eventSource` / `eventActor`, or a fresh target card. **Nothing is paid again and no
  action is used**: the cost and the action belong to the cast.
- An ability whose own type is a triggered action is different: using it only arms it (nothing is paid), and resolving
  it pays its cost and uses the triggered action.

### Acting out of turn: `grantAbility`, `extraAction`, `tellDirector`

```json
{ "kind": "grantAbility", "which": "signature" }
{ "kind": "grantAbility", "which": "heroic", "keyword": "Strike", "discount": 3 }
{ "kind": "grantAbility", "which": "any", "maxCost": 7, "free": true }
{ "kind": "extraAction", "action": "main", "turn": "next" }
{ "kind": "tellDirector", "text": "{target} makes a free strike against a creature {user} chooses." }
```

`grantAbility`: each target may use an ability now. The target's own player is told on their screen ("Indigo lets
Sharon use a signature ability now") with the abilities that fit, **Use it** and **Not now**; the ability picked runs
there as that creature's own (its kit, its features, its roll). Nobody answers: the Director's page shows it after the
usual wait, and whoever clicked has **Do it myself**. A monster's goes to the Director.

| Field | Values | Notes |
|---|---|---|
| `which` | `signature`, `heroic`, `signatureOrHeroic`, `main`, `maneuver`, `mainOrManeuver`, `triggered`, `any` (default) | A hero's signature: a main action with no cost that is not a free strike. Heroic: it has a cost. |
| `keyword` | string | It must have this keyword ("Strike"). |
| `maxCost` | integer | It costs no more than this. |
| `ability` | name | This one ability ("Charge"). |
| `free` | `true` | It costs nothing (Flashback). Otherwise the creature pays the ability's own cost. |
| `discount` | integer | It costs this much less. |
| `text` | string | Words for the offer in place of the ones made from the fields. |
| `refundIfDeclined` | `false` | By default, when nobody takes the offer up the granting ability is given back (its cost and its triggered action). Say `false` when its other effects stand on their own. |

The ability used this way takes none of the creature's own actions for its turn. The list also has "Another one (used
from the ability list, by hand)" for what is not on it: a universal action, an ability with no recipe.

`extraAction`: `action` `main` (default), `maneuver` or `move`; `amount` (default 1); `"turn": "next"` for "on your
next turn". It is a count on the token ("Extra Main Action 1"). The "you already used your main action" question uses
one up instead of asking. What is not used goes when that creature's turn ends.

`tellDirector`: for an ability that makes one of the Director's creatures act (a free strike against its ally, a move
the user directs). The Director reads the text on their screen, with **Done** and **Can't be done**, and chat says
which. `{target}` and `{user}` are filled in. Whoever clicked waits, with **Stop waiting**.

For "takes their turn now / after this one", see `startTurn`, which takes a target.

### `hide` and `searchHidden` (Hide and Sneak, Chapter 9)

`hidden`, `invisible` and `concealed` are three conditions. Hidden is from the opposing side.

```json
{ "kind": "hide" }
{ "kind": "hide", "mode": "auto" }
{ "kind": "searchHidden", "within": 10 }
```

`hide` (default `"mode": "ask"`): the Director is asked on their own screen, "Zepha wants to hide. Is Zepha hidden?",
with **Hidden**, **Hidden, with a test** and **Not hidden**. With a test, the creature's own Agility test with the
Hide skill opens for its player and chat says the total. On the Director's own page nothing is asked: the click is the
ruling. `"mode": "auto"` is for an ability that says the creature is hidden: nobody is asked. `target` works as on any
effect (default: the group the card names).

While hidden: the creature's ability rolls get the **Hidden** edge, ticked on. A hidden creature cannot be targeted
by an ability without the Area keyword, so a hidden monster is not drawn for the players, as an invisible one is not
(the Director sees it faded); it stays in every page's data, so an area still hits it. The token's "hide from
players" toggle is not used: the server sends players no token with it on. A hidden hero stays on the party's screens.
Taking the condition off the token shows it again.

Hidden ends by itself when its bearer has used an ability (after it resolves); on the bearer's own turn the edge stays
until that turn ends ("Was hidden this turn"). An ability that does not reveal its user says so at the top level:
`"keepsHidden": true` (Hide and Search do). An ability that leaves its user hidden again ends with
`{ "kind": "hide", "mode": "auto" }`.

A triggered ability can require a ruling **before** anyone spends it. Add a top-level
`"confirmTrigger": { "question": "Are you hidden and within 5 squares?", "yesLabel": "Protect ally", "noLabel": "Cancel" }`.
Only the question is required. The player or GM selects a pending event first. Declining leaves the event ready and spends nothing.
Accepting claims that event once, even when two people answer. Use `ifPrompt` inside the effects for a choice made **after** committing to an ability.
For a damage reaction, the original hit must supply the target and the amount. See [Night Watch](../../ai-reference/characters/uploads/sharon-night-watch.json).

`searchHidden`: every hidden creature of the other side within `within` squares (default 10) makes an Agility test
with the Hide skill against the searcher's Intuition test with the Search skill, as an opposed `requestedTest`. A
higher total by the searcher ends that creature's hidden; a tie changes nothing. A creature with no player is rolled
without a window, all of them at once; a hero's player rolls their own. `attribute` / `skill` (the searcher's) and
`hideAttribute` / `hideSkill` (the hiders') change what is rolled. Line of effect is the Director's to judge.

On a `requestedTest`: `"skill": "Hide"` adds a hero's skill bonus, `"autoRollUnowned": true` rolls creatures with no
player without a window, and `"opposed": { "attribute": "Intuition", "skill": "Search", "label": "Search test" }`
gives the user's own side a different characteristic and skill.

Senses, on a monster's trait or a hero's feature: `"passives": [{ "kind": "senses", "ignores": ["hidden", "concealed", "invisible"] }]`.
A creature hidden from a target whose senses ignore `hidden` gets no edge against it; a striker whose senses ignore
`concealed` or `invisible` takes no bane for it.

A concealing area: a persistent area with `"tag": "concealment"`. Strikes against a creature standing in it take the
**Concealed** bane, ticked on, as with the `concealed` condition.

### `swap`

```json
{ "kind": "swap" }
```

Caster and target atomically transpose their (column, row). Best-effort footprint check.

### `resourceGain`

```json
{ "kind": "resourceGain", "resource": "wrath", "amount": 1 }
```

Modifies the caster's heroic resource. Negative `amount` = loss. If the named `resource` doesn't match the caster's resource bar title, posts a chat reminder for manual adjust. Floors at 0.

Shadow's "heroic power-roll ability costs 1 less Insight with an edge" rule is
configured on the character sheet's resource card, not in each ability JSON.
Check **Edge costs 1 less (Shadow)**. The listed ability cost is spent first;
after the automation finishes, one accepted edge or double-edge power roll
refunds exactly 1 resource. Multiple targets or multiple qualifying rolls
still produce only one refund. Do not invent a `refundOnEdge` automation field.

### `surgeGain`

```json
{ "kind": "surgeGain", "amount": 1 }
```

Adds or removes surges from each target's character sheet. Surges are separate from heroic resources such as Insight, Wrath, Focus, Drama, or Clarity. Negative `amount` removes surges and floors at 0. Before each PC power-roll modal opens, the VTT refreshes the caster's live sheet surge count. When at least one surge is available, the Surge button is illuminated; after selection, its pressed/armed state and pending damage bonus remain visibly highlighted. The first damage effect from the accepted roll consumes the armed surges.

### `freeStrike`

```json
{ "kind": "freeStrike", "against": "ally", "text": "the target makes a free strike against an ally" }
```

The "by" entity (who's striking) defaults to the **most recent target group** — i.e. the parent ability's target, which is the typical pattern: "the target makes a free strike against ...". The runtime reads the by-entity's M and A from their sheet (falls back to 0 if no sheet), rolls 2d10 + highest, opens a target picker for the "against" creature with the by-entity as the new source, then applies tier damage (`2/5/7 + max(M, A)`) through the normal damage path. The dice math and tier outcome are posted to chat.

For PC self-strikes that need the normal power-roll modal and roll riders, set
`asPowerRoll: true`. This opens the standard power-roll UI, rolls `2d10 + Might
or Agility`, applies tier damage, and lets normal roll suggestions/effects stack
onto the strike.

With `asPowerRoll`, `"autoTarget": "eventSource"` aims the strike at whoever caused the trigger being
resolved ("a free strike against a creature who damaged you"), with no target to pick. When it cannot be told who
that was, the target is picked as usual.

### `cascade`

```json
{ "kind": "cascade", "ability": "Strike", "by": "ally", "text": "an ally within 10 squares uses a strike as a free triggered action" }
```

Cascade = "another ability fires off this one". Chat-reminder this pass.

### `note`

```json
{ "kind": "note", "text": "remember to mark the target judged" }
```

Posts the text to chat as a reminder. Use sparingly.

### `potency` (rider)

Wraps a list of effects gated by a potency check on the target.

```json
{
  "kind": "potency",
  "attribute": "M",
  "level": "weak",
  "onFail": [
    { "kind": "condition", "name": "prone", "duration": "instantaneous" }
  ]
}
```

| Field | Values |
|---|---|
| `attribute` | `"M"`, `"A"`, `"R"`, `"I"`, `"P"` (the target's attribute compared against caster's potency threshold) |
| `level` | `"weak"`, `"average"`, `"strong"` (book reads `M<w`, `M<v`, `M<s`) |
| `threshold` | optional literal numeric threshold, primarily for monster stat blocks such as `M<2`; overrides `level` |
| `onFail` | list of effects that fire when the target's attribute is below the threshold |

The runtime resolves `level` to a number using the caster's character data at run time. For a monster stat block that prints a literal potency value, use `"threshold": 2`. Legacy numeric `"target": 2` is accepted and normalized to `threshold`, but new JSON should use `threshold` so it cannot be confused with effect target-group routing.

#### Two-sided potency branches

Potency evaluates every target separately. `onFail` runs when the target's attribute is below the threshold; optional `onResist` runs when the target equals or exceeds it. Use both when every target receives an effect but the value changes based on the check:

```json
{
  "kind": "potency",
  "attribute": "M",
  "threshold": 2,
  "onFail": [
    { "kind": "forcedMovement", "verb": "slide", "distance": 8 }
  ],
  "onResist": [
    { "kind": "forcedMovement", "verb": "slide", "distance": 5 }
  ]
}
```

This opens one correct movement picker per target and applies Stability once.

### `spend` (rider)

Optional resource spend that, if accepted by the user, triggers extra effects.

```json
{
  "kind": "spend",
  "resource": "Wrath",
  "amount": 1,
  "timing": "postResult",
  "effects": [
    { "kind": "condition", "name": "dying", "duration": "instantaneous" }
  ]
}
```

| Field | Values |
|---|---|
| `resource` | string — the heroic resource name |
| `amount` | int — cost |
| `timing` | `"postResult"` (default): offered when the effect is reached. `"preRoll"`: offered before the power roll's dice, the answer used when the effect is reached; with no roll, offered when reached. |
| `effects` | list of effects to apply on accept |

Runtime prompts the user contextually: "Spend N <resource> for: <effects>?".

For PC abilities, nested `spend` checks the caster's current heroic resource. If the resource doesn't match or the caster has fewer than `amount`, the prompt is skipped and nested effects do not run. `maxAmount` can be a number or `"available"` to let the player choose how much to spend. In the VTT, these prompts use a draggable in-app modal; variable spends show stepper buttons and should be preferred for "spend 1+" riders.

### `ifKeyword` (rider)

Branches based on the ability's `keywords`. Effects in `then` run when the predicate matches; effects in `else` run when it doesn't. Either branch can be empty.

```json
{
  "kind": "ifKeyword",
  "all": ["Strike"],
  "any": ["Melee", "Ranged"],
  "none": ["Magic"],
  "then": [ { "kind": "damage", "amount": 1 } ],
  "else": []
}
```

| Field | Values |
|---|---|
| `all` | array of keywords — predicate requires ALL of these on the ability |
| `any` | array of keywords — predicate requires AT LEAST ONE of these |
| `none` | array of keywords — predicate requires NONE of these |
| `then` | effects to apply when predicate matches |
| `else` | effects to apply when predicate fails |

Predicate matching reads the ability's `keywords` field (or `tags` as a legacy fallback). All comparisons are case-insensitive.

### `ifStrained` (rider)

Branches based on whether the caster is currently strained — defined as the caster's heroic resource value being below 0. The Talent class is the primary user (Clarity below 0 = strained), but anything that lets a resource go negative will trip this.

```json
{
  "kind": "ifStrained",
  "then": [ { "kind": "damage", "amount": 2, "damageType": "psychic" } ],
  "else": []
}
```

| Field | Values |
|---|---|
| `then` | effects applied when the caster is strained (resource < 0) |
| `else` | effects applied when the caster is NOT strained |

Both branches optional; an empty branch silently does nothing. Use this for Talent abilities with "Strained:" riders — drop the rider into `then` and the runtime auto-applies it when applicable.

### `ifPrompt` (rider)

Branches based on a player/GM yes-no answer. Use this when the current runtime cannot inspect a required board condition, but the rest of the ability can still be automated after a table ruling.

```json
{
  "kind": "ifPrompt",
  "question": "Did {target} willingly move this turn?",
  "yesLabel": "Yes",
  "noLabel": "No",
  "target": "primary",
  "then": [],
  "else": [ { "kind": "surgeGain", "amount": 1, "target": "self" } ]
}
```

| Field | Values |
|---|---|
| `question` | text shown in the popup. `{target}` is replaced with the name of the first creature in the group the `ifPrompt` is aimed at (its own `target`, else the effect card's). |
| `yesLabel` | optional text for the yes button. Defaults to `"Yes"`. |
| `noLabel` | optional text for the no button. Defaults to `"No"`. |
| `target` | optional target-group name: who `{target}` names, and who the branch effects land on unless they say otherwise. |
| `then` | effects applied when the player clicks yes |
| `else` | effects applied when the player clicks no |

Place `ifPrompt` before a `powerRoll` when the answer changes pre-roll state, such as gaining surges before making the roll.

**A question about the target must be aimed at the target.** With `"target": "self"` on the `ifPrompt` (or on its effect card and none of its own), `{target}` is the user, and the popup reads "Does Sharon have any of your allies adjacent to them?" when the enemy was meant (Brandon, December 1, 2026: "is there an ally adjacent to the enemy, not to sharon"). Aim the `ifPrompt` at the group the question is about and put `"target": "self"` on the inner effects that are the user's.

**Do not ask what the board can read.** "If the target has none of your allies adjacent to them" is `ifTarget` with `nearby`, which counts them and asks only when the board can't tell (see `ifTarget`).

**Whose question is it? `"ask": "target"`.** Without `ask`, whoever clicked the ability answers. When the answer is the target's own to give ("the target can spend a Recovery", "the target can choose to fall prone"), add `"ask": "target"`:

```json
{
  "kind": "ifPrompt",
  "ask": "target",
  "question": "Does {target} spend a Recovery?",
  "yesLabel": "Spend a Recovery",
  "noLabel": "No",
  "then": [ { "kind": "heal", "recoveries": 1 } ]
}
```

- Each target's own player is asked, on their own screen, with that target's name in `{target}`. A creature with no player (a monster, an object, a test dummy) is the Director's to answer.
- A target that is the clicker's own is asked on the clicker's page, as before.
- While it waits, the clicker sees "Waiting for Sharon's player: ..." with **Answer it myself**. Pressing it takes the question back and asks the clicker instead: an ability is never stuck on somebody who is away. A player who does not take the question up within about 25 seconds has it shown to the Director too.
- Several targets are all asked at once, and `then` / `else` is applied to each target by its own answer (an effect inside with no `target` of its own lands on the one that answered).
- Use it only for a choice the book gives to the target. A ruling about the board ("did it touch the center space?") stays with whoever clicked.

### `ifMark` (rider)

Branches based on whether a target is marked/judged.

```json
{
  "kind": "ifMark",
  "predicate": "targetJudgedBySelf",
  "markType": "judgment",
  "target": "primary",
  "then": [ { "kind": "damage", "amount": 2 } ],
  "else": []
}
```

| Field | Values |
|---|---|
| `predicate` | `"targetJudgedBySelf"`, `"targetJudgedByAny"`, `"actorIsMyJudgedTarget"`, `"sourceIsJudgingTarget"`, `"targetInPersistentZoneJudgedByZoneCaster"` |
| `markType` | string. Defaults to `"judgment"`. |
| `target` | optional target-group name. Defaults to the current target group. |
| `then` | effects applied when the predicate matches |
| `else` | effects applied when it does not match |

### `applyMark`

Applies or transfers a source-owned mark to the target. The main implemented mark type is `judgment`.

```json
{ "kind": "applyMark", "markType": "judgment", "target": "primary" }
```

| Field | Values |
|---|---|
| `markType` | string. Defaults to `"judgment"`. Each mark type is its own slot on a creature: a Tactician's marks use `"mark"`, so a Censor's judgment and a Tactician's mark sit on the same creature side by side. A trigger's `"whose": "markSource"` ("a creature marked by you") matches a mark of any type the caster put there. |
| `target` | optional target-group name. Defaults to the current target group. |
| `duration` | currently `"endOfEncounter"` |
| `exclusivePerSource` | bool. Default `true`; the source can have only one mark of this type. `false`: the creatures it marked before keep their marks (a Tactician marking a second and a third creature). |
| `exclusivePerTarget` | bool. Default `true`; a new source replaces an old source on the same target. |
| `transfer` | bool. Default `true`; recasting moves the source's mark. |

### `endMark`

Ends the caster's current mark or a mark on a named target group.

```json
{ "kind": "endMark", "markType": "judgment", "scope": "selfOwned" }
{ "kind": "endMark", "markType": "judgment", "scope": "target", "target": "primary" }
```

| Field | Values |
|---|---|
| `markType` | string. Defaults to `"judgment"`. |
| `scope` | `"selfOwned"` clears the caster's mark; `"target"` clears a mark from `target`. |
| `target` | optional target-group name, used with `scope: "target"`. |

### `ifScopedFlag` and `setScopedFlag` (riders)

Use these together for "first time this round/turn/encounter" rules. A scoped flag is keyed by source, target, scope, and a custom `key`.

```json
{
  "kind": "ifScopedFlag",
  "scope": "round",
  "key": "first-fire-hit",
  "source": "self",
  "target": "target",
  "mode": "notSet",
  "then": [
    { "kind": "damage", "amount": 2, "damageType": "fire" },
    { "kind": "setScopedFlag", "scope": "round", "key": "first-fire-hit" }
  ],
  "else": []
}
```

| Field | Values |
|---|---|
| `scope` | `"round"`, `"turn"`, or `"encounter"` |
| `key` | string; choose a stable unique key for the ability/rider |
| `source` | `"self"` or `"eventSource"` |
| `target` | `"target"`, `"judgedTarget"`, or `"eventTarget"` |
| `mode` | `"notSet"` (default) or `"set"` for `ifScopedFlag` |
| `then` / `else` | branches for `ifScopedFlag` |

Round flags reset at new round. Turn flags are tied to the active combatant. Encounter flags clear at encounter end.

### `ifDistance` (rider)

Runs one branch or another based on the square (Chebyshev) distance between two tokens — the inline, effect-list equivalent of the `distance` branch condition. Use this when only a couple of effects depend on distance and a full `branch` card would be overkill.

```json
{
  "kind": "ifDistance",
  "from": "self",
  "to": "target",
  "max": 1,
  "then": [ { "kind": "damage", "amount": 3, "damageType": "lightning" } ],
  "else": [ { "kind": "note", "text": "Out of melee reach." } ]
}
```

| Field | Values |
|---|---|
| `from` | `self` (default), `source`/`eventSource`, `eventTarget`, `target`, or a named group |
| `to` | `target` (default; or falls back to `target` field), `self`, `source`/`eventSource`, `eventTarget`, or a named group |
| `fromGroup` / `toGroup` | optional explicit target-group names when `from`/`to` is `target` |
| `min` / `max` | square-distance band (`max: 1` = adjacent). At least one should be set. |
| `then` / `else` | effect arrays to run on match / no-match |

If either token has no board placement, the condition evaluates false and the `else` branch runs. Distance uses the host's `getDistanceBetween(idA, idB)` callback; abilities run outside the VTT (no board callback) always take `else`.

### `ifZone` (rider)

Runs one branch or another based on the terrain zone a token stands in: "if the target is in blood, it is also bleeding". Zones are the tagged areas of a map (`blood`, `water`, `mud`, and so on).

```json
{
  "kind": "ifZone",
  "tag": "blood",
  "then": [ { "kind": "condition", "name": "bleeding", "duration": "saveEnds" } ],
  "else": [ { "kind": "note", "text": "Not in blood." } ]
}
```

| Field | Values |
|---|---|
| `tag` | one zone tag, written as the map writes it (`blood`). Case and spaces are tidied: `Deep Water` becomes `deep-water`. |
| `tags` | several tags; the condition is met by any one of them (`["blood", "water"]`). Use `tag` or `tags`. |
| `adjacent` | `true` for "in or adjacent to": the token is in the zone, or within one square of it (sideways, corner to corner, or up to one square above its surface). Leave it out for plain "in". |
| `who` | `target` (default): each target is checked. `self`: the user of the ability is checked. |
| `target` | optional named target group to check, instead of the card's own targets |
| `question` | optional question to ask when the board cannot answer. `{target}` is replaced by the first target's name. Default: "Is {target} in blood?" |
| `then` / `else` | effect arrays for tokens in the zone / not in it |

With `who: "target"` each target gets the branch that fits where it stands: with two targets, one in blood and one not, only the first receives `then` and only the second receives `else`. With `who: "self"` the whole group follows where the user stands.

A token counts as in a zone the same way movement does: on the zone's floor, on one of its squares, and not above it. A flier over the blood or a token on a bridge or deck above it is not in the blood. A creature that swims, or walks on the liquid, is still in it.

When the scene has no zones at all, or the ability is run outside the VTT, the user is asked the question once and the answer applies to every target, exactly like `ifPrompt`. So an ability written with `ifZone` works on every map; it just stops asking on maps that have zones.

When nobody was targeted (an area placed where no creature stands), there is nothing to check: nobody is asked and neither branch runs. A check with `"who": "self"` still runs, because it is about the user of the ability.

To place a forced move first and check afterwards, put the `forcedMovement` effect before the `ifZone` in the same list: effects run in order, so the check sees where the target ended up.

`ifZone` checks once, when the ability resolves. For an effect that keeps going and must be re-checked every turn ("a grabbed creature who starts its turn in blood takes 3 corruption damage"), bind the condition's rider to the zone instead: see `zone` under persistent `riders` in the `condition` section.

#### Worked example: "if the target is in blood, deal extra damage"

A melee strike that deals its normal damage, then 3 more corruption damage to a target standing in blood. The extra damage sits in its own `effect` card after the power roll, so it is added whichever tier was rolled.

<!-- zone-example:start -->
```json
{
  "schema": "ability-automation/v3",
  "keywords": [
    "Melee",
    "Strike",
    "Weapon"
  ],
  "cards": [
    {
      "type": "target",
      "name": "primary",
      "mode": "token",
      "predicate": "enemy",
      "count": {
        "value": 1,
        "mode": "exact"
      },
      "distance": {
        "form": "melee",
        "value": 1
      }
    },
    {
      "type": "powerRoll",
      "flatBonus": 2,
      "target": "primary",
      "tiers": {
        "tier1": {
          "effects": [
            {
              "kind": "damage",
              "amount": 4,
              "damageType": "untyped"
            }
          ]
        },
        "tier2": {
          "effects": [
            {
              "kind": "damage",
              "amount": 6,
              "damageType": "untyped"
            }
          ]
        },
        "tier3": {
          "effects": [
            {
              "kind": "damage",
              "amount": 8,
              "damageType": "untyped"
            }
          ]
        }
      }
    },
    {
      "type": "effect",
      "target": "primary",
      "effects": [
        {
          "kind": "ifZone",
          "tag": "blood",
          "then": [
            {
              "kind": "damage",
              "amount": 3,
              "damageType": "corruption"
            }
          ]
        }
      ]
    }
  ]
}
```
<!-- zone-example:end -->

What happens at the table:

- On a map with zones, nobody is asked. Chat says "Cal is in blood." and Cal takes the extra 3, or "Cal is not in blood." and takes only the strike.
- On a map with no zones, the GM is asked "Is Cal in blood?" once.
- The extra 3 is flat damage, so damage bonuses that apply to rolled damage (a captain's "+N damage bonus to strikes", a hero's kit) do not add to it. It is still reduced by the target's corruption immunity.

To make the extra damage depend on the tier instead, put an `ifZone` inside each tier's `effects`. To check where the user of the ability stands ("while this creature stands in blood, its strikes deal 3 extra damage"), add `"who": "self"`.

### `ifTarget` (rider)

Checks a fact about each target and gives each target the branch that fits it: "+4 damage against a prone target", "size 1 or smaller only", "if the target is winded", "a non-giant". The facts come from the token, so nobody is asked; what the board can't tell (a hero's stability, a token with no size) is asked once, like `ifPrompt`.

```json
{
  "kind": "ifTarget",
  "condition": "prone",
  "then": [ { "kind": "damage", "amount": 4 } ],
  "else": []
}
```

| Field | Values | Notes |
|---|---|---|
| `condition` | string or array | Passes when the target has any of these conditions. Custom ("other") conditions count by their name, e.g. `"wet"`. |
| `conditionFrom` | `"any"` (default), `"self"` | `"self"`: only conditions this creature put on the target ("the creature you have grabbed"). |
| `sizeMax` / `sizeMin` | size: `1`, `"1T"`, `"1S"`, `"1M"`, `"1L"`, `2`, `3`... | "Size 1 or smaller" is `sizeMax: 1` (any size 1); `sizeMax: "1S"` stops at 1S. A hero token one square wide counts as 1M. |
| `sizeVsSelf` | `smaller`, `sameOrSmaller`, `same`, `sameOrLarger`, `larger` | Compares the target's size to the user's ("its size or smaller"). |
| `stabilityMax` / `stabilityMin` | integer | Read from the monster's stat block; asked for heroes. |
| `stamina` | `winded`, `notWinded`, `full`, `belowFull`, `dying` | From the token's Stamina. |
| `keyword` / `notKeyword` | string or array | The kind of creature, matched against the monster's role, types and name ("giant", "undead", "fire giant"). |
| `nearby` | `{ "predicate", "within", "min", "keyword", ... }` | Creatures counted around the checked creature: passes with `min` (default 1) or more within `within` squares (default 1 = adjacent). `predicate` `ally` / `enemy` are the user's allies and enemies; the user is not counted (`"includeSelf": true` to count them), nor a hidden token, nor an object. The board's own distance is used, so height counts. |
| `who` | `"target"` (default), `"self"` | `"self"` checks the user of the ability instead; the whole group then follows that answer. |
| `target` | group name | Which group to check (defaults to the effect's group). |
| `question` | string | Optional wording when the user has to be asked. `{target}` is replaced by the names. |
| `then` / `else` | effect arrays | `then` runs on the targets that pass, `else` on the rest. |

All the fields you give must pass ("size 1 or smaller and winded"). Chat says who passed: "Goblin is prone; Ogre is not."

"If the target has none of your allies adjacent to them, you gain 1 surge before making the power roll" (I Work Better Alone): check the target and give the user the surge when the check fails. Nobody is asked while the board can tell; chat says "Goblin is not next to an ally of Sharon." The `question` is only for when it can't (no scene, or a token it can't measure to).

```json
{ "kind": "ifTarget", "target": "target", "nearby": { "predicate": "ally", "within": 1, "min": 1 },
  "question": "Is any ally of yours adjacent to {target}? (Not counting you. No: you gain 1 surge before the roll.)",
  "then": [], "else": [ { "kind": "surgeGain", "amount": 1, "target": "self" } ] }
```

### `move` (other creatures)

"Allies shift up to their speed", "one ally within 3 shifts 2", "each ally in the burst moves half its speed, then makes a free strike". Each target moves itself:

- a monster or other token is moved by whoever uses the ability, with the move picker (Skip leaves it);
- a hero gets a popup on its player's screen (and the Director's) with its reach shown: Shift/Move or Skip. The ability waits for every hero; its user can stop waiting.

```json
{ "kind": "move", "verb": "shift", "distance": "speed", "then": [ { "kind": "freeStrike" } ] }
```

| Field | Values | Notes |
|---|---|---|
| `verb` | `shift` (default), `move`, `teleport` | `move` is a walk and can set off opportunity attacks; `shift` can't; `teleport` uses the teleport picker. |
| `distance` | number, `"speed"`, `"halfSpeed"` | Speed is the creature's own (sheet or stat block, plus captain and movement bonuses). |
| `bonus` | integer | Added to the distance. |
| `then` | effects | Run on each creature after it moved (not on one that stayed). |
| `heroesMove` | `true` (default) | `false`: heroes are moved with the picker too, no popup. |

With no targets the user moves.

### `grantAction`

"An ally gets a main action", "the target uses its signature ability against a creature of your choice": a chat line naming who gets what. The Director runs it.

```json
{ "kind": "grantAction", "grant": "a main action", "text": "It can use it now." }
```

### `useAbility`

"Uses Bite twice", a villain action that chains the creature's abilities, "the target uses its signature ability". The named ability runs inside this one, each use with its own targets and its own roll.

```json
{ "kind": "useAbility", "ability": "Bite", "times": 2 }
```

| Field | Values | Notes |
|---|---|---|
| `ability` | name, or `"signature"` | Matched by name (or part of it). `"signature"`: the ability whose keywords or text say signature, else the first action. |
| `who` | `self` (default), `target` | `target`: each target uses its own ability ("the target uses its signature ability"). |
| `times` | integer | Default 1. |
| `edge` | `1`, `2`, `-1`, `-2` | Edge (or bane, negative) on its rolls. |
| `sameTargets` | `true` | Use this ability's targets instead of picking again. |

It costs nothing more. Monsters' abilities come from their stat block; heroes' from their sheet.

### `move` along a path (`alongPath`): trample, blazing charge

"Each creature you move through takes 5 damage", "each enemy you come next to is knocked prone". On a `move` effect:

```json
{ "kind": "move", "verb": "shift", "distance": "speed",
  "alongPath": { "through": [ { "kind": "damage", "amount": 5 } ], "adjacent": [ { "kind": "condition", "name": "prone", "duration": "endOfTurn" } ], "predicate": "enemy" } }
```

| Field | Notes |
|---|---|
| `through` | Effects on each creature the mover went through. |
| `adjacent` | Effects on each creature it came next to (and not through). |
| `predicate` | `enemy`, `ally` or `creature` (default). |
| `confirm` | Default `true`: the creatures are shown pre-picked; click one to drop it, then Done. `false`: no question. |

Works for creatures moved with the picker (monsters, the user); heroes moving from a popup don't report a path.

**One power roll against the creatures on the path.** `"throughGroup"`, `"adjacentGroup"` and `"group"` (both
together) name target groups filled with the creatures the move went through or next to, for the cards that follow.
`through` / `adjacent` effects are then optional. The groups are made even when nobody is in them.

```json
[ { "type": "effect", "target": "self", "effects": [
    { "kind": "move", "verb": "shift", "distance": "speed", "alongPath": { "throughGroup": "trampled", "predicate": "enemy" } } ] },
  { "type": "powerRoll", "attribute": "Might", "target": "trampled", "tiers": { "tier1": { "effects": [ { "kind": "damage", "amount": 3 } ] }, "tier2": { "effects": [ { "kind": "damage", "amount": 6 } ] }, "tier3": { "effects": [ { "kind": "damage", "amount": 9 } ] } } } ]
```

**The squares moved as an amount.** After the user's own `move` in the same ability, a damage / heal / temporary
Stamina effect can take `"amountFrom": { "source": "movedSquares" }` ("damage equal to the squares you moved"), with
`fraction` / `multiplier` as on any `amountFrom`. For "takes N damage for each square it willingly moves" on another
creature, use a `move` trigger with `"amountFrom": { "source": "triggeringMovement" }`. A grabbed creature already
comes along when its grabber moves itself.

### `land`

"Knocked out of the sky", "loses its flight": each flying target stops flying; the board's fall review settles the fall from its height. `{ "kind": "land" }`.

Flying the other way: a `buff` with `"fly": true` makes the creature fly (just above its ground; hovering if prone, grabbed, restrained or unconscious) while the buff lasts, and land (fall) when it ends.

### Vertical push, pull and slide

`forcedMovement` with `verticalPush` / `verticalPull` / `verticalSlide` first asks how many of the squares go up (for a flier, minus = down); the rest is the usual picker. A flier's height changes (to the ground = it lands and falls). A creature on the ground goes up and falls back: Draw Steel fall damage (3 squares or more after Agility), prone, asked Apply / Skip like the fall review.

### Grabs

The grabbed condition remembers its grabber (the ability's user; added by hand, the Director clicks the grabber, Esc for none).

- The grabber walks or shifts: the grabbed creature is dragged along, next to it (Undo Move puts both back).
- The grabbed creature is moved any other way, or either is force moved or teleported apart: the grab ends with a warning.
- "Most creatures can grab only one": a warning when it holds more than its `grabLimit` (movement passive field, default 1).
- A push on a grabbed creature warns it normally can't be force moved.
- Target `"grabbed"` (on an effect or target block) = every creature the user has grabbed. `ifTarget` `conditionFrom: "self"` checks "grabbed by you".

### Opposed tests

On a `requestedTest`: `"opposed": { "win": [...], "lose": [...], "tie": [...] }`. The user rolls the same test (sent to its own player); each opponent's total is compared and chat says who won; `win` effects land on an opponent the user beat, `lose` on one that beat the user. (After a page reload mid-test, compare by hand.)

### `counter` and `ifCounter`

Named counters on a creature: rage, a dragon's deathcount, charges. `counter` changes one; `ifCounter` checks one. The counter shows as a badge on the token and as a row with − and + in the monster panel; everyone can see it.

```json
{ "kind": "counter", "name": "rage", "amount": 1 }
{ "kind": "ifCounter", "name": "rage", "min": 3, "then": [ { "kind": "damage", "amount": 4 } ] }
```

Counting creatures in an amount: `"amountFrom": { "source": "count", ... }` on `damage`, `heal` or `temporaryStamina`, for "2 damage per adjacent goblin", "+1 damage for each adjacent recruit", "+5 for each winded target":

| Field | Default | Notes |
|---|---|---|
| `predicate` | `creature` | `ally` or `enemy` of the user. |
| `keyword` | none | The kind of creature ("goblin", "recruit"). |
| `within` | `1` | Squares (1 = adjacent). |
| `around` | `target` | Counted around each target, or `self` (the user). |
| `in` | `area` | `targets`: count among the ability's targets instead. |
| `condition` / `stamina` | none | Only creatures with this condition / Stamina state (`winded`...). |
| `includeSelf` | `false` | Whether the user counts. |
| `max` | none | A cap on the count. |
| `multiplier` | `1` | Per creature counted. |

The count is said in chat. A count of 0 with nothing else deals no damage. `ifTarget` has the same count as a check: `"nearby": { "predicate": "ally", "keyword": "craver", "within": 1, "min": 3 }` ("an enemy adjacent to 3 or more cravers").

`counter` fields:

| Field | Values | Notes |
|---|---|---|
| `name` | string | The counter, e.g. `"rage"`. Lower case is used. |
| `op` | `add` (default), `spend`, `set` | `spend` never goes below the minimum; chat says when there wasn't enough. |
| `amount` / `amountDice` | integer / dice | Default 1 (0 for `set`). |
| `min` / `max` | integer | Limits for this change; otherwise the counter passive's, else 0 and no maximum. |
| `target` | group or `"self"` | With no target, the effect's targets; with none, the user. |

`ifCounter` fields: `name`, `min`, `max` (the band that passes), `who` (`self` default, or `target`: each target gets the branch that fits it), `then`, `else`.

Counters work in triggers that resolve by themselves: "when the werewolf takes damage, its rage goes up by 1" is a `damage` trigger with `"resolve": "auto"` and a `counter` effect.

### `buff`

A timed bonus on a creature: "your next strike gets +2 damage", "you have an edge on your next roll", "+1 potency until the end of your turn", "allies have an edge on strikes against the target until the end of your next turn". The buff's name shows on the token (x to remove it). In the roll window it is already ticked; after that roll it is used up. Untick it to keep it for later.

```json
{ "kind": "buff", "target": "self", "label": "Poison the Blade", "damageBonus": 2, "modifier": "edge", "appliesTo": "strikes" }
```

| Field | Values | Notes |
|---|---|---|
| `label` | string | Shown on the token and in the roll window. |
| `modifier` | `edge`, `bane`, `doubleEdge`, `doubleBane` | Optional. |
| `damageBonus` | integer | Optional. Added to the roll's first damage effect. |
| `potencyBonus` | integer | Optional. Added to the roll's potencies ("+1 potency"). |
| `side` | `own` (default), `against` | `own`: the bearer's rolls. `against`: rolls made against the bearer ("ability rolls made against the target gain an edge"), anybody's unless `rolledBy` says whose. |
| `rolledBy` | `ally`, `selfOrAlly`, `enemy` | With `"side": "against"`: whose rolls against the bearer it is for, counted from the user of the ability. `ally`: the user's allies, not the user ("the next ability roll an ally makes against the target"). `selfOrAlly`: the user too ("you and allies gain an edge on power rolls made against that creature"). `enemy`: the user's enemies ("enemies take a bane on rolls against the target"). Left out: anybody's. The other side is never offered it, whoever bears it. |
| `appliesTo` | `abilityRolls` (default), `strikes`, `melee`, `ranged`, `tests` | Which rolls it is ticked for. |
| `keywordsAny` / `keywordsAll` | string arrays | Also needs one / all of these ability keywords (e.g. `["Magic"]`). |
| `duration` | `endOfTurn` (default), `saveEnds`, `endOfEncounter` | When it ends if not used. Put on during the bearer's own turn, `endOfTurn` ends at the end of that turn. |
| `consume` | `nextRoll` (default), `duration` | `nextRoll`: used up by the next roll it is ticked in. `duration`: stays for every matching roll until it ends. |

With no `target`, the buff goes on the effect's targets; `"target": "self"` puts it on the user.

**When the book says whose rolls, say it: `rolledBy`.** Remote Assistance: "The next ability roll an ally makes against the target before the start of your next turn gains an edge."

```json
{ "kind": "buff", "label": "Remote Assistance (an edge on the next ability roll an ally of its user makes against this)",
  "modifier": "edge", "side": "against", "rolledBy": "ally", "duration": "startOfTurn", "consume": "nextRoll" }
```

Without `rolledBy` the edge was given to whoever rolled against the bearer (Brandon, December 1, 2026: Indigo put it on Sharon, "then an enemy attacked sharon and the enemy got remote assistance on his attack"). With it, an ally of the user who rolls against the bearer sees it ticked and named, and that roll uses it up; the user's enemies never see it. The target is never refused: put on a creature of the user's own side, chat says what it does there ("Sharon is on Indigo's side: the edge is only for the next ability roll one of Indigo's allies makes against Sharon. It does nothing for Sharon's own rolls."). Say what the pick is for in the target card's `promptText` ("Pick the creature or object your allies will have an edge against").

### `maliceGain`

The Director gains Malice: "gain 1 Malice when a demon dies within 10 squares", "gain 2 Malice". The counter goes up by itself and chat says why; the Director can still change it by hand.

```json
{ "kind": "maliceGain", "amount": 1 }
```

`amount` (default 1) or `amountDice`; a negative amount takes Malice away. Works in triggers that resolve by themselves (`autoResolve`). Only the Director's screen keeps the counter: anywhere else, chat reminds the Director to add it.

### `loseRecoveries`

The target loses Recoveries, with no healing: "the target loses 1d3 Recoveries".

```json
{ "kind": "loseRecoveries", "amountDice": "1d3" }
```

`amount` (default 1) or `amountDice`. Works on heroes (their sheet); a monster has no Recoveries, so chat says to skip it.

### `endCondition`

Ends conditions on each target: "an ally within 5 ends one condition on them", "end one save-ends effect on yourself".

```json
{ "kind": "endCondition", "duration": "saveEnds", "count": 1, "target": "self" }
```

| Field | Values | Notes |
|---|---|---|
| `condition` | string or array | Only these conditions (custom ones by name). Leave out for any condition. |
| `duration` | `any` (default), `saveEnds`, `endOfTurn`, `endOfEncounter` | Only conditions with this duration. |
| `count` | integer, default 1 | How many it ends on each target. |
| `pick` | `choose` (default), `all` | `choose`: when there are more than `count` to choose from, the user picks which. `all`: ends every match. |

Hidden effects and dying are never offered. Chat says what ended.

### `ifRoll` (rider)

Branches on the accepted power roll of this ability: "+5 damage if the roll had an edge", "on a critical, also prone". Put it inside a tier's `effects`.

```json
{ "kind": "ifRoll", "edge": "anyEdge", "then": [ { "kind": "damage", "amount": 5 } ] }
```

| Field | Values | Notes |
|---|---|---|
| `edge` | `edge`, `doubleEdge`, `anyEdge`, `bane`, `doubleBane`, `anyBane`, `none` | The net edge/bane of the accepted roll, after edges and banes cancel. |
| `critical` | `true` | A natural 19 or 20 on 2d10. |
| `tier` | `"tier3"` or an array | The tier the roll landed on (after any manual change). |
| `then` / `else` | effect arrays | Run on the effect's own target group. |

With no power roll yet in the ability, `ifRoll` takes `else`.

### Conditions that follow actions or movement

For an effect that lasts as long as a specific condition, place a rider on
that condition. This example suggests a bane when the bearer uses Escape Grab
and resolves the damage once when the player commits to the maneuver, even
on a successful escape. Use `"actionKind": "main"` in place of `actionId`
for any main action. A new use can trigger the rider again while the condition
remains. The ability user supplies the score when applying the condition.

```json
{
  "kind": "condition", "name": "grabbed", "duration": "endOfEncounter",
  "riders": [{
    "when": "actionUsed", "actionId": "universal-escape-grab",
    "label": "Escape Grab", "modifier": "bane",
    "effects": [{ "kind": "damage", "attribute": "Agility", "multiplier": 2 }]
  }]
}
```

To bind a movement cost to a condition, use a rider such as
`{"when":"move","includeForced":true,"effects":[{"kind":"damage","amount":1,"perSquare":true}]}`.
The rider uses actual movement and ends when that condition is removed.
Teleportation does not trigger it.

Use `"perSpent":"dice"` on a spend when the damage has a fixed base and
extra dice per point spent. Put the base and dice on one damage effect.
For a regular Stamina cost after the hit, use
`{"kind":"loseStamina","target":"self","amountDice":"1d6"}` after damage.
The cost is paid once and bypasses temporary Stamina.

### Distance and damage reductions

For a creature that must be near the victim, set `rangeToTarget: true` in
`match.filter`. Omit it to measure to the attacker. On a damage event,
`keywordsAll: ["Melee","Strike"]` requires both keywords. Use `keywordsAny`
when just one of the listed keywords is enough.

```json
{ "kind": "reduceTriggeringDamage", "amount": { "source": "level" } }
```

The amount can also be a constant. Both reductions return only the original
loss, preserving the split between regular and temporary Stamina. An uncertain
record prompts a review of the pools.

### `halveTriggeringDamage` (rider - trigger blocks only)

Soaks half of the damage that fired the trigger. The board has already applied the full damage by the time the trigger resolves; this effect heals back the difference so the net damage on the placement equals the rounded half.

```json
{ "kind": "halveTriggeringDamage", "rounding": "up" }
```

| Field | Values |
|---|---|
| `rounding` | `"down"` (default, player takes 6 of 13) or `"up"` (player takes 7 of 13) |

Requires a `trigger` block with `match.event: "damage"` so the runtime can read the original damage payload. Without that match, the effect posts a chat reminder instead of healing.

Use this for "you take half damage instead" triggered actions like Resist the Unnatural, Unearthly Reflexes, and Feedback Loop (when paired with a re-damage effect targeting the source).

### A potency checked by itself (auras and areas)

`potency` is one of the effects that can run with nobody at the controls: in an aura's or a persistent area's
`effects` (not in a condition's `riders`, which take no characteristic). Each creature it reaches is checked on its own, against the numbers of
whoever the aura or the area came from; `onFail` lands on a creature the potency beats and `onResist`
on one that resists, and the chat line says who resisted.

```json
{ "kind": "aura", "radius": 1, "affects": "enemy", "triggers": [ { "event": "occupantTurnStart" } ],
  "effects": [ { "kind": "potency", "attribute": "Presence", "level": "strong",
                 "onFail": [ { "kind": "condition", "name": "frightened", "duration": "saveEnds" } ] } ] }
```

### `floatingText`

Shows the VTT's giant centered banner, using the same visual treatment as the Hesitation Is Weakness popup.

```json
{ "kind": "floatingText", "text": "HESITATION IS WEAKNESS!", "audience": "all", "tone": "danger" }
```

| Field | Values |
|---|---|
| `text` | Required display text |
| `audience` | `"all"` (default, synced to connected clients) or `"self"` (only this browser) |
| `tone` | `"danger"` (red), `"gold"`, `"ally"` (blue), or `"neutral"` |
| `durationMs` | optional display duration; default 2100 |

### `startTurn`

Requests a combat turn start for the resolved target, usually the caster. The runner preflights this effect before the ability's action cost is spent, so invalid use can warn the player before spending heroic resource.

```json
{
  "kind": "startTurn",
  "target": "self",
  "condition": "enemyPickNoActive",
  "confirmOnInvalid": true,
  "invalidMessage": "Wait until the active turn is finished before using Hesitation Is Weakness."
}
```

| Field | Values |
|---|---|
| `target` | `"self"` default; can be a named target group if an ability starts another combatant's turn |
| `condition` | `"enemyPickNoActive"` (default), `"pickPhase"`, or `"any"` |
| `confirmOnInvalid` | default `true`; when false, invalid state aborts without asking |
| `invalidMessage` | optional override for the warning/confirm text |

Use `enemyPickNoActive` for Hesitation Is Weakness-style timing: combat must be active and no one can currently be taking a turn. The ability may claim the character's turn during either team's pick phase, including the enemy selection phase. If another combatant is actively taking a turn, the VTT blocks the preflight before spending resource and tells the player to wait for that turn to finish. The accepted allied start is sent as an explicit server override; players still cannot start enemy turns.

### `aura`

Switches a token aura on or off when the ability runs. Auras are a VTT token feature (radius + color, rendered as a square / Chebyshev area). Use this for abilities that create a persistent field around the caster.

```json
{ "kind": "aura", "enabled": true, "radius": 3, "color": "#22d3ee" }
```

An aura can also carry automation that checks the aura's live occupants when a timing trigger fires:

```json
{
  "kind": "aura",
  "radius": 3,
  "color": "#facc15",
  "affects": "selfAndAlly",
  "triggers": [{ "event": "turnEnd", "whose": "self" }],
  "effects": [{ "kind": "surgeGain", "amount": 1 }],
  "expires": { "event": "combatEnd", "whose": "any" }
}
```

| Field | Values |
|---|---|
| `enabled` | `true` (default — turn the aura on) or `false` (turn it off) |
| `radius` | `1`-`20` squares (clamped). Square area: a radius-3 aura reaches 3 squares out in every direction including diagonals. |
| `radius` as a characteristic | `"Reason"` (or `"radiusAttribute": "Reason"`): the size is the hero's score, at least 1. Mantle of Essence: "distance equal to your Reason score". |
| `toggle` | `true`: using the ability again switches the aura off, and again on (Mantle of Essence, "activate and deactivate at will"). The runner's chat says which. |
| `autoOn` | `"combatStart"`: when a fight starts and the aura is not on, the Director's page switches it on by running the ability for free (no action used). It stays on after the fight (the Null Field). |
| `followsAura` | an aura's ability name (`"Null Field"`): this aura has that one's size, grown or not, has no ring of its own, and does nothing while that one is off (the Field's options, Synapse Field). |
| `potency` | `{ "occupants": -1 }`: creatures inside it that it `affects` have their potencies changed by that (the Null Field: enemies reduce their potencies by 1). `{ "against": 1 }`: potencies used by the owner or the owner's allies against creatures inside it that it affects (Synaptic Break). An aura with only `potency` needs no triggers or effects. Chat says when it changed a potency. |
| `requires` | `{ "resourceMin": 3, "notDying": true }`: while the owner has less of their heroic resource, or is dying (Stamina 0 or below), the aura does nothing when it would act, and chat says why. The aura stays on. |
| `color` | optional hex string; omit to keep the token's current aura color |
| `target` | `"self"` (default — the caster's token) or `"target"` (each resolved target) |
| `affects` | Target predicate for live occupants: `"creature"`, `"enemy"`, `"ally"`, `"selfOrAlly"`, `"selfAndAlly"`, etc. Defaults to `"creature"`. |
| `occupants` | A standing rule for whoever is inside right now (that the aura `affects`), which stops the moment they leave; nothing is put on the creature. `{ "modifier": "bane" }` (or `edge`, `doubleEdge`, `doubleBane`): on their own ability rolls, shown in the roll window ticked on and named for the ability. With `"side": "against"`: on rolls made against them, anybody's unless `"rolledBy"` says whose, counted from the aura's owner (`"enemy"` for "enemies take a bane on ability rolls made against you or any ally adjacent to you"; `"ally"`, `"selfOrAlly"`). `"appliesTo"`: `strikes`, `melee`, `ranged`, `tests` narrows which rolls. `"concealed": true`: strikes against them take the Concealed bane. `"ignoreDifficultTerrain": true` and `"speedBonus": 2`: their movement. An aura may have only `occupants` and no triggers. Enemies and allies treated differently: two auras with `id`s. |
| `id` | A name of its own (`"enemies"`, `"allies"`). One ability can carry **two auras** this way: write two `aura` effects, each with its own `id`, `affects`, triggers and effects ("enemies in it take 2 damage at the end of your turn; allies in it gain a surge at the start of theirs"). Without an `id` an ability has one aura, and a second one replaces the first. |
| `triggers` | Array of trigger objects. Supported timing/occupancy `event`: `"turnStart"`, `"turnEnd"`, `"roundStart"`, `"roundEnd"`, `"combatStart"`, `"combatEnd"`, `"enter"`, `"occupantTurnStart"`. Event-bus triggers such as `"actionUsed"`, `"damage"`, and `"powerRoll"` are also accepted; use `filter` fields such as `keywordsAny`, `actionKind`, `damageType`, and `minAmount`. Timing events default `whose` to `"self"`; event-bus triggers default `whose` to `"occupant"`. |
| `effects` | Effects to apply to the live occupants when a trigger fires. Supported aura tick effects include `damage`, `heal`, `temporaryStamina`, `surgeGain`, `condition`, `ifMark`, `floatingText`, `note`, and `other`. |
| `expires` | Optional lifetime object using the same shape as trigger expiry: `{ "event": "combatEnd", "whose": "any" }`, `{ "event": "turnEnd", "whose": "self", "count": 1 }`, etc. |

Nest inside `ifStrained` to grow the aura when the caster strains (e.g. radius 3 normally, 4 when strained). Falls back to a chat reminder if the runtime has no token (such as the Hero Sheet preview). Automated auras are token-attached: if the owner moves, the aura moves with them, and trigger resolution checks who is currently inside the aura. Multiple automated auras can coexist on the same token; the VTT keys them by source/ability and lists each one separately in the token right-click settings so they can be toggled off individually.

### `other`

```json
{ "kind": "other", "text": "the target is forced to use an ability of your choice" }
```

Use **only** when nothing else fits. Runtime prints the text to chat as a reminder. The GM applies it manually.

---

## Worked examples

### 1. Brutal Slam (single-target strike with damage + push, scaling)

> Power Roll + Might:
> ◆ 3 + M damage; push 1   ◆ 6 + M damage; push 2   ◆ 9 + M damage; push 4

```json
{
  "schema": "ability-automation/v3",
  "cards": [
    { "type": "target", "mode": "token", "predicate": "creatureOrObject", "count": { "value": 1, "mode": "exact" }, "distance": { "form": "melee", "value": 1 } },
    {
      "type": "powerRoll",
      "attribute": "Might",
      "tiers": {
        "tier1": { "effects": [ { "kind": "damage", "amount": 3, "attribute": "M" }, { "kind": "forcedMovement", "verb": "push", "distance": 1 } ] },
        "tier2": { "effects": [ { "kind": "damage", "amount": 6, "attribute": "M" }, { "kind": "forcedMovement", "verb": "push", "distance": 2 } ] },
        "tier3": { "effects": [ { "kind": "damage", "amount": 9, "attribute": "M" }, { "kind": "forcedMovement", "verb": "push", "distance": 4 } ] }
      }
    }
  ]
}
```

### 2. Holy Mace (damage + potency-gated condition)

> Power Roll + Intuition:
> ◆ 3 + I holy damage; a<w, prone   ◆ 6 + I holy damage; a<v, prone   ◆ 9 + I holy damage; a<s, prone and can't stand (save ends)

```json
{
  "schema": "ability-automation/v3",
  "cards": [
    { "type": "target", "mode": "token", "predicate": "enemy", "count": { "value": 1, "mode": "exact" }, "distance": { "form": "melee", "value": 1 } },
    {
      "type": "powerRoll",
      "attribute": "Intuition",
      "tiers": {
        "tier1": { "effects": [
          { "kind": "damage", "amount": 3, "attribute": "I", "damageType": "holy" },
          { "kind": "potency", "attribute": "A", "level": "weak", "onFail": [ { "kind": "condition", "name": "prone" } ] }
        ] },
        "tier2": { "effects": [
          { "kind": "damage", "amount": 6, "attribute": "I", "damageType": "holy" },
          { "kind": "potency", "attribute": "A", "level": "average", "onFail": [ { "kind": "condition", "name": "prone" } ] }
        ] },
        "tier3": { "effects": [
          { "kind": "damage", "amount": 9, "attribute": "I", "damageType": "holy" },
          { "kind": "potency", "attribute": "A", "level": "strong", "onFail": [ { "kind": "condition", "name": "prone", "duration": "saveEnds", "text": "and can't stand" } ] }
        ] }
      }
    }
  ]
}
```

### 3. Wellspring of Grace (no-roll, area, ally heal)

> Effect: You spend a Recovery and each ally in the area regains Stamina equal to your recovery value.

```json
{
  "schema": "ability-automation/v3",
  "cards": [
    { "type": "target", "name": "allies", "mode": "area", "shape": "burst", "size": 3, "predicate": "ally" },
    { "type": "effect", "target": "allies", "effects": [ { "kind": "heal", "recoveries": 1 } ] }
  ]
}
```

### 4. Out of the Way! (slide multiple targets)

> Power Roll + Agility:
> ◆ 4 + A damage; slide 2   ◆ 5 + A damage; slide 3   ◆ 6 + A damage; slide 5

```json
{
  "schema": "ability-automation/v3",
  "cards": [
    { "type": "target", "mode": "token", "predicate": "creature", "count": { "value": 3, "mode": "upTo" }, "distance": { "form": "ranged", "value": 5 } },
    {
      "type": "powerRoll",
      "attribute": "Agility",
      "tiers": {
        "tier1": { "effects": [ { "kind": "damage", "amount": 4, "attribute": "A" }, { "kind": "forcedMovement", "verb": "slide", "distance": 2 } ] },
        "tier2": { "effects": [ { "kind": "damage", "amount": 5, "attribute": "A" }, { "kind": "forcedMovement", "verb": "slide", "distance": 3 } ] },
        "tier3": { "effects": [ { "kind": "damage", "amount": 6, "attribute": "A" }, { "kind": "forcedMovement", "verb": "slide", "distance": 5 } ] }
      }
    }
  ]
}
```

### 5. Driving Assault (powerRoll + spend rider for extra effect)

> Spend 1 Wrath: You can end one effect on the target ended by a saving throw or end of turn.

```json
{
  "schema": "ability-automation/v3",
  "cards": [
    { "type": "target", "mode": "token", "predicate": "enemy", "count": { "value": 1, "mode": "exact" }, "distance": { "form": "melee", "value": 1 } },
    {
      "type": "powerRoll",
      "attribute": "Might",
      "tiers": {
        "tier1": { "effects": [ { "kind": "damage", "amount": 3, "attribute": "M" } ] },
        "tier2": { "effects": [ { "kind": "damage", "amount": 6, "attribute": "M" } ] },
        "tier3": { "effects": [ { "kind": "damage", "amount": 9, "attribute": "M" } ] }
      }
    },
    {
      "type": "effect",
      "effects": [
        {
          "kind": "spend",
          "resource": "Wrath",
          "amount": 1,
          "timing": "postResult",
          "effects": [ { "kind": "note", "text": "End one effect ended by a saving throw or end of turn." } ]
        }
      ]
    }
  ]
}
```

### 6. Wall of Fire (persistent zone)

> Effect: You create a wall. Each enemy who enters the area or starts their turn there takes fire damage equal to your Reason score.
> Persistent 1: The wall lasts until the start of your next turn.

```json
{
  "schema": "ability-automation/v3",
  "cards": [
    { "type": "target", "name": "wall", "mode": "area", "shape": "wall", "length": 10, "distance": { "form": "wall", "value": 10, "within": 10 }, "predicate": "creatureOrObject" },
    {
      "type": "persistent",
      "cost": 1,
      "resource": "Essence",
      "tickAt": "startOfTurn",
      "effects": [ { "kind": "damage", "amount": 0, "attribute": "R", "damageType": "fire" } ]
    },
    { "type": "effect", "effects": [ { "kind": "note", "text": "Wall persists. Each enemy entering or starting their turn there takes Reason fire damage." } ] }
  ]
}
```

### 7. My Life for Yours (triggered ability)

> Trigger: The target takes damage.
> Effect: You take the damage instead.

```json
{
  "schema": "ability-automation/v3",
  "cards": [
    { "type": "target", "name": "protectee", "mode": "token", "predicate": "ally", "count": { "value": 1, "mode": "exact" } },
    {
      "type": "trigger",
      "target": "protectee",
      "condition": "The target takes damage.",
      "match": { "event": "damage", "filter": { "whose": "target", "minAmount": 1 } },
      "effects": [ { "kind": "note", "text": "Caster takes the damage instead of the target." } ]
    }
  ]
}
```

### 7b. End-of-turn auto-reminder (timing trigger)

> Effect: At the end of your next turn, lose 1d6 fire damage.

```json
{
  "schema": "ability-automation/v3",
  "cards": [
    { "type": "target", "mode": "token", "predicate": "enemy", "count": { "value": 1, "mode": "exact" } },
    {
      "type": "trigger",
      "condition": "At the end of the target's next turn.",
      "match": { "event": "turnEnd", "filter": { "whose": "target" } },
      "effects": [ { "kind": "note", "text": "Roll 1d6 fire damage on the marked target." } ]
    }
  ]
}
```

### 7c. Opportunity-attack-style authored trigger (move filter)

> Trigger: An adjacent enemy leaves your reach.

```json
{
  "schema": "ability-automation/v3",
  "cards": [
    {
      "type": "trigger",
      "condition": "An adjacent enemy leaves your reach.",
      "match": { "event": "move", "filter": { "whose": "enemy", "leavesAdjacency": true } },
      "effects": [ { "kind": "freeStrike", "against": "enemy", "text": "Take a melee free strike against the mover." } ]
    }
  ]
}
```

### 7d. Feedback Loop (reflect half the triggering damage)

> Trigger: The target deals damage to an ally.
> Effect: The target takes psychic damage equal to half the triggering damage.

The `trigger` card listens for an ally taking damage; after it resolves you pick the enemy who dealt it, and `amountFrom` re-deals half that captured amount as psychic damage. Swap `fraction` / add `attribute` to express "all the damage" or "half + R".

```json
{
  "schema": "ability-automation/v3",
  "keywords": ["Psionic", "Ranged"],
  "cards": [
    {
      "type": "trigger",
      "condition": "The target deals damage to an ally.",
      "match": { "event": "damage", "filter": { "whose": "ally", "minAmount": 1 } },
      "effects": []
    },
    {
      "type": "target",
      "name": "source",
      "mode": "token",
      "predicate": "enemy",
      "count": { "value": 1, "mode": "exact" },
      "promptTitle": "Pick the Triggering Enemy",
      "promptText": "Choose the enemy that dealt damage to your ally.",
      "distance": { "form": "ranged", "value": 10 }
    },
    {
      "type": "effect",
      "target": "source",
      "effects": [
        { "kind": "damage", "damageType": "psychic", "amountFrom": { "source": "triggeringDamage", "fraction": 0.5, "rounding": "down" } }
      ]
    }
  ]
}
```

### 8. Wellspring + flat condition (homebrew "other")

```json
{
  "schema": "ability-automation/v3",
  "cards": [
    { "type": "target", "mode": "token", "predicate": "enemy", "count": { "value": 1, "mode": "exact" } },
    {
      "type": "effect",
      "effects": [
        { "kind": "condition", "name": "other", "duration": "endOfTurn", "text": "ink-marked: cannot use signature abilities" }
      ]
    }
  ]
}
```

---

## Authoring rules of thumb

1. **One target block per pool.** If the ability hits "the primary target and each ally in the area", make two target blocks with distinct `name`s and reference them from later effects via `target: "..."`.

2. **Tier text uses semicolons in the book** — every chunk separated by `;` becomes a separate effect inside the tier's `effects` array.

3. **Damage `+ M`** in the book means `attribute: "M"` (single letter) — not `Might`. The runtime resolves the bonus.

4. **Potency lowercase `<w>`, `<v>`, `<s>`** map to `level: "weak" | "average" | "strong"`.

5. **Save-ends `(save ends)`** → `duration: "saveEnds"`. **End-of-turn `(EoT)`** → `duration: "endOfTurn"`. No suffix → `duration: "instantaneous"`.

6. **Tier-1 with no rider** is fine — many abilities only apply riders at tier 2+. Just put `{ "effects": [ damage-only ] }` in tier1.

7. **The book's flat `Effect:` line** = a separate `{ "type": "effect" }` block. Place it before the power roll if it's a precondition, after if it's a consequence.

8. **Don't invent kinds.** If the book says something the registry doesn't support, use `{ "kind": "other", "text": "…" }` or `{ "kind": "note", "text": "…" }` so the GM applies it manually.

9. **Don't include the ability name or description** — those live on the character sheet.

10. **`schema` field is required** — set it to `"ability-automation/v3"`.

11. **Account for every clause — in both `fields` and `automation`.** When you use the combined paste format, the `fields.*` keys render the visible card and `automation` runs it; they are two copies of the same ability and both must be complete. Map each tier's damage to `tierNDamage`/`tierNDamageType` and **every rider after it** (push/pull/slide, conditions, potency `<w>/<v>/<s>` lines) to `tierNNotes`, and put before/after-roll lines in `testBeforeEffect`/`testAdditionalEffect`. The common failure is filling `automation` fully but leaving the tier `Notes`/before/after fields blank, so the printed card silently drops those riders. Re-read the book text at the end and confirm nothing was dropped from either side.

---

## Feature modifiers

Some character traits and kits change how abilities work without being abilities themselves — e.g. "+1 damage on weapon strikes," "+1 range on ranged attacks," "all your damage is fire instead." That's what **feature modifiers** are for.

Feature JSON lives on a feature (paste it via the Automate button on the feature card, edit mode). The shape is:

```json
{
  "schema": "ability-automation/v3",
  "modifiers": [
    {
      "label": "Sword Mastery",
      "match": { "keywordsAll": ["Strike", "Weapon"] },
      "apply": { "damageBonus": 1 }
    }
  ]
}
```

A feature can carry multiple modifier rules. Each has two parts:

### Match (when does this rule apply?)

| Field | Meaning |
|---|---|
| `keywordsAll` | Ability must have **every** keyword in this list |
| `keywordsAny` | Ability must have **at least one** keyword in this list |
| `keywordsNone` | Ability must have **none** of these keywords |
| `damageType` | At least one damage effect in the ability uses this type |
| `attribute` | The ability's power roll uses this attribute (`Might`, `Agility`, etc.) |

An empty match (`{}`) matches every ability.

### Apply (what does this rule do?)

| Field | Effect |
|---|---|
| `damageBonus` | int — added to every `damage.amount` in the ability |
| `rangeBonus` | int — added to every target block's `distance.value` |
| `forcedMovementBonus` | int — added to every `forcedMovement.distance` |
| `damageType` | string — overrides the damage type on every damage effect |
| `note` | string — free-text reminder shown in the inspector |

### How it runs

When you click an ability:

1. Before the dice modal renders, the runtime walks your features.
2. For each modifier that matches THIS ability, the bonuses are folded into an **in-memory copy** of the ability's automation.
3. The tier preview, power-roll modal, and chat output all show the **post-modifier** numbers.
4. The saved JSON on the ability never changes — swap the kit and the modifier stops applying.

A chat message names which modifiers kicked in so the table can see "Sword Mastery applied" etc.

### Worked examples

**Sword Mastery kit — +1 damage on weapon strikes:**

```json
{
  "schema": "ability-automation/v3",
  "modifiers": [
    {
      "label": "Sword Mastery",
      "match": { "keywordsAll": ["Strike", "Weapon"] },
      "apply": { "damageBonus": 1 }
    }
  ]
}
```

**Sniper kit — +1 range on all ranged attacks:**

```json
{
  "schema": "ability-automation/v3",
  "modifiers": [
    {
      "label": "Sniper",
      "match": { "keywordsAny": ["Ranged"] },
      "apply": { "rangeBonus": 1 }
    }
  ]
}
```

**Brutal kit — +1 push/pull/slide distance on all forced movement:**

```json
{
  "schema": "ability-automation/v3",
  "modifiers": [
    {
      "label": "Brutal",
      "match": {},
      "apply": { "forcedMovementBonus": 1 }
    }
  ]
}
```

**Elemental Affinity (fire) — all your weapon damage becomes fire:**

```json
{
  "schema": "ability-automation/v3",
  "modifiers": [
    {
      "label": "Fire Affinity",
      "match": { "keywordsAll": ["Weapon"] },
      "apply": { "damageType": "fire" }
    }
  ]
}
```

**Combined feature with multiple rules:**

```json
{
  "schema": "ability-automation/v3",
  "modifiers": [
    {
      "label": "Marksman — Range",
      "match": { "keywordsAll": ["Ranged"] },
      "apply": { "rangeBonus": 2 }
    },
    {
      "label": "Marksman — Damage on Strikes",
      "match": { "keywordsAll": ["Ranged", "Strike"] },
      "apply": { "damageBonus": 1 }
    }
  ]
}
```

### Authoring rules of thumb for modifiers

1. **Match generously, apply minimally.** A `match: {}` is fine for "applies to all my abilities" features. Don't over-narrow if you don't have to.
2. **No nested effects yet.** `apply` is a set of bonus fields, not a list of effects. To insert a new effect (e.g. "after damage, also apply slowed"), that's a phase-2 feature — flag in your notes as a TODO.
3. **Stacking is additive.** If two of your features both add `+1 damage`, the ability gets `+2`. No cap right now.
4. **No "once per combat" tracking.** All modifier rules are always-on while the feature exists. Per-encounter / spend-based modifiers are phase-2.
5. **Ally features don't apply to your abilities.** Only the running character's own features are checked. Aura/buff effects from allies are phase-2.

### What modifier fields DO NOT exist (don't invent)

- `actionTypeRequired` (e.g. "only for main actions") — not yet
- `replaceEffect` (e.g. "use new damage table") — not yet
- `insertEffectAfter` (e.g. "after damage, also push") — not yet
- `cost` / `perEncounter` / `perRound` — not yet

## Passive automation

Passive automation lives at top-level `automation.passives[]` on a feature or monster passive ability. It is read by the VTT from board state; the user does not click the passive to activate it.

### Stand Firm

Use this for text like "While adjacent to an ally, the creature gains 3 stability and can't be knocked prone or frightened."

```json
{
  "schema": "ability-automation/v3",
  "passives": [
    {
      "kind": "standFirm",
      "label": "Stand Firm",
      "stabilityBonus": 3,
      "preventConditions": ["prone", "frightened"]
    }
  ]
}
```

Runtime behavior:
- Active only while the token is adjacent to an ally on the current VTT board.
- The VTT character/monster sidebar shows Stability as the stored value plus the temporary bonus, highlighted green.
- Forced-movement automation uses the boosted Stability while active.
- If `prone` or `frightened` is applied while active, the VTT shows a warning banner. It does not auto-remove the condition; remove/undo it manually after confirming the ruling.

### Edge and bane traits (`rollModifier`)

Always-on traits that give edges or banes: "while winded, the demon has an edge on strikes, and strikes against it have an edge" (Lethe); "strikes against allies within 2 of the guard take a bane" (Wide Guard); "an edge against prone creatures". The roll window shows each one already ticked, named after the trait. Untick it if it doesn't apply.

```json
{ "schema": "ability-automation/v3", "passives": [
  { "kind": "rollModifier", "label": "Lethe", "modifier": "edge", "side": "both", "appliesTo": "strikes", "when": { "winded": true } }
] }
```

| Field | Values | Notes |
|---|---|---|
| `label` | string | The name shown in the roll window. Defaults to the trait's or feature's name. |
| `modifier` | `edge`, `bane`, `doubleEdge`, `doubleBane` | |
| `side` | `own` (default), `against`, `both` | `own`: this creature's rolls. `against`: rolls made against it. `both`: either. |
| `appliesTo` | `abilityRolls` (default), `strikes`, `melee`, `ranged`, `tests` | Which rolls. |
| `keywordsAny` / `keywordsAll` | string arrays | Also needs one / all of these ability keywords. |
| `scope` | `self` (default), `alliesWithin` | `alliesWithin`: rolls against this creature's allies within `within` squares (itself included). |
| `within` | integer | With `scope: "alliesWithin"`. |
| `when.winded` / `when.notWinded` | `true` | This creature is (not) winded. |
| `when.targetWinded` | `true` | The creature on the other side of the roll is winded. |
| `when.selfCondition` / `when.targetCondition` | string or array | This creature / the other side has any of these conditions (custom ones by name). |
| `when.adjacentAlly` | `true` | This creature is next to an ally. |
| `when.resourceMin` | number | The hero has that much or more of their heroic resource (the most this turn): the Null's "6 Discipline: edge on Grab and Knockback". |
| `when.note` | string | A gate the board can't read ("outdoors", "in darkness"). The trait shows ticked, with the note as its reason. |

A trait only shows when the gates the board can read pass. It works on monster traits and abilities, and on hero features.

### Rise again (`deathRule`)

"The first time the skeleton is reduced to 0 Stamina by damage that isn't fire or holy, it has 1 Stamina and falls prone instead." The creature is set back by itself, with a banner, and it has not died (its "when it dies" triggers don't fire). Every part is a field with a default, so other creatures need only different numbers:

```json
{ "schema": "ability-automation/v3", "passives": [
  { "kind": "deathRule", "label": "Arise", "notWhenDamageTypes": ["fire", "holy"] }
] }
```

| Field | Default | Notes |
|---|---|---|
| `label` | the trait's name | Shown in chat; each rule counts its own uses. |
| `setStamina` | `1` | The Stamina it comes back with. |
| `conditions` | `["prone"]` | Conditions it gets. `[]` for none. |
| `conditionDuration` | `endOfEncounter` | Also `saveEnds`, `endOfTurn`, `untilDying`. |
| `uses` | `1` | How many times; `"unlimited"` for always (a troll). |
| `resetAt` | `combatEnd` | When the uses come back; `never` for once ever. |
| `notWhenDamageTypes` | none | Damage types that stop it (fire, holy). |
| `onlyWhenDamageTypes` | none | If given, only these damage types set it off. |
| `banner` | "X rises again!" | The banner text. |

It works on damage from abilities and on damage put in by hand. A Stamina number typed into the token is the Director's word and is left alone. Minions in a squad never rise again.

### Counters (`counter` passive)

Declares a counter the creature keeps, so it shows on the token and in the panel from the start:

```json
{ "schema": "ability-automation/v3", "passives": [ { "kind": "counter", "name": "rage", "label": "Rage", "start": 0, "max": 10 } ] }
```

| Field | Default | Notes |
|---|---|---|
| `name` | | The counter's name, used by `counter` / `ifCounter`. |
| `label` | the name | Shown on the token and panel. |
| `start` | `0` | Its value before anything changes it, and after a reset. |
| `min` / `max` | `0` / none | Its limits. |
| `resetAt` | `combatEnd` | Also `roundStart`, `turnStart` (its own turn), `never`. |
| `showWhenZero` | `true` | `false` hides the badge while it is 0. |

A counter no passive declares (set by an ability) goes away when combat ends.

### Movement rules (`movement`)

"+2 speed", "ignores difficult terrain", "moving doesn't provoke opportunity attacks", "can move through creatures". The movement ruler's speed, the terrain cost and the opportunity-attack "!" follow them; nothing is blocked.

```json
{ "schema": "ability-automation/v3", "passives": [ { "kind": "movement", "label": "Fickle and Free", "ignoreDifficultTerrain": true } ] }
```

| Field | Notes |
|---|---|
| `speedBonus` | Added to speed (the ruler, "move up to its speed", the panel shows it). |
| `ignoreDifficultTerrain` | No zone costs extra movement. The words "ignores difficult terrain" in the movement line do the same. |
| `noOpportunityAttacks` | Its movement lights no opportunity-attack "!". |
| `moveThroughCreatures` | Recorded for the table (the board does not stop movement through creatures). |
| `when` | `winded`, `notWinded`, `selfCondition`. |

The same fields on a `buff` make a timed movement buff ("+2 speed until the end of your turn"); such a buff lasts its duration.

`grabLimit` (movement passive): how many creatures it can hold at once before the board warns (default 1).

### Object tokens (`object`) — traps, hazards, siege engines

A monster-style token whose organization or role says Hazard, Trap, Fortification, Siege, Power Fixture, Mechanism, Object or Dynamic Terrain is an object; so is one with an `object` passive.

- It has no turn in the combat tracker (`"inTracker": true` gives it one) and sets off no opportunity attacks.
- Its triggers work as any monster's; with `"resolve": "run"` they fire on their own with a chat line. Typical: `entersSpace` (a creature steps on it), `damage` + `whose: self` (it is hit), `staminaZero` + `whose: self` (destroyed), `roundStart`, `turnEnd` + `withinSquares: 1` (a creature ends its turn next to it).
- The Director uses its actions from its own panel (a ballista).

```json
{ "schema": "ability-automation/v3", "passives": [ { "kind": "object" } ] }
```

`"object": false` says a creature whose organization reads like an object is not one.

### Custom conditions (`conditionRule`)

"Wet", "slagged", "dragonsealed": a condition with its own rules, written on the monster whose abilities give it. Whenever an ability puts a condition of that name on a creature, it carries these:

```json
{ "kind": "conditionRule", "name": "wet", "description": "Soaked: lightning hurts more.",
  "rider": { "type": "rollModifier", "modifier": "bane", "side": "own" },
  "weakness": { "type": "lightning", "amount": 3 }, "speedBonus": -1,
  "riders": [ { "when": "turnEnd", "effects": [ { "kind": "note", "text": "No movement left: prone." } ] } ] }
```

| Field | Notes |
|---|---|
| `name` | The condition's name (any case). |
| `description` | Shown with the condition. |
| `rider` | A roll rider like a buff's (`modifier`, `damageBonus`, `potencyBonus`, `side: own/against`, `appliesTo`): ticked on in the roll window under the condition's name, never used up. |
| `weakness` / `immunity` | `{ "type": "fire", "amount": 3 }` (no type = all damage; `"all"` for immunity). Counted with the rest (highest wins). |
| movement fields | `speedBonus`, `ignoreDifficultTerrain`, `noOpportunityAttacks`, `fly`... |
| `riders` | Effects at the bearer's turn start / end, as on a condition effect. |

Put the rules on any monster on the scene; the giver's own rules win.

Monster **traits** keep their automation on the board now (they were dropped when a monster was put on the map), so passives can be written on a trait or a passive ability.

### Solo turns (`soloTurns`)

A solo monster takes two turns a round. The combat tracker shows its extra turns as faded copies of it; double-click one to start that monster's turn again. Starting it right after its own last turn shows a reminder ("solo turns can't be back to back"); the turn still starts.

Nothing needs writing for a monster whose organization or role is Solo: it gets 2 turns. Otherwise, or to change the number:

```json
{ "schema": "ability-automation/v3", "passives": [ { "kind": "soloTurns", "turns": 2 } ] }
```

| Field | Default | Notes |
|---|---|---|
| `turns` | `2` | Turns a round. `3` for three; `1` turns it off for a Solo monster. |
| `backToBackReminder` | `true` | `false`: no reminder. |

### End Effect (solos and leaders)

"At the end of each of their turns, the creature can take 20 damage to end one effect on them that can be ended by a saving throw. This damage can't be reduced in any way."

Nothing needs writing: the VTT reads this from the trait's words. The save popup that opens at the end of the creature's turn gets an **End it: take 20 damage** button for each save-ends effect. Pressing it deals the damage (immunity ignored) and ends that effect; the button disappears once used (twice for "up to two"). Rolling the save is still there.

To set it by hand (other wording, a different number), add a passive:

```json
{ "schema": "ability-automation/v3", "passives": [ { "kind": "endEffect", "damage": 20, "count": 1 } ] }
```

| Field | Values | Notes |
|---|---|---|
| `damage` | integer | Damage taken to end one effect. |
| `count` | integer, default 1 | How many effects it can end at the end of one turn. |
| `label` | string | Shown on the damage, default "End Effect". |

---

## Monster abilities

Monster automation reuses the same v3 schema PCs use, with a few practical differences. Author per-ability JSON in the monster creator (`Automate` button next to each ability row); the JSON is stored on the ability and the VTT monster ability tray launches it from the same runner.

To create a complete monster at once, use the Monster Creator **Import JSON** button. The full-monster schema and copyable template live at:

`dnd/strixhaven/monster-creator/MONSTER_JSON_IMPORT_TEMPLATE.md`

### Rules of thumb

- **Keep the prose `effect` field to flavor; put tiers in `test`.** The monster stat block renders the tier table from `test.tier1/2/3`, not from prose. Do not restate "Tier 1: 5 damage. Tier 2: …" in `effect` — that duplicates the tiers and the copies drift. `effect` is one flavor sentence (or the full text for no-roll abilities). Per-tier flat riders ("pull 2", "prone") go in each tier's `tier_effect`; potency lines ("M<2 prone") go in the tier's attribute-check fields. See `dnd/strixhaven/monster-creator/MONSTER_JSON_IMPORT_TEMPLATE.md` for the full field-ownership table.
- **Set `roll_bonus` to match `flatBonus`.** The ability's displayed roll uses `roll_bonus`; the automation uses `flatBonus`. They are the same number — set both, or the printed roll shows "2d10+0" while the VTT rolls the real bonus.
- **Use static numbers.** Damage and potency in monster JSON are literals, not formulas. Write `"amount": 12` and `"threshold": 13`, never `"amount": "7+M"`.
- **Use `flatBonus` on `powerRoll`.** Set the literal roll bonus directly:
  ```json
  { "type": "powerRoll", "flatBonus": 6, "tiers": { ... } }
  ```
  Monster attributes are available as a fallback, but `flatBonus` is clearer and avoids relying on stat lookup.
- **`whenWinded` works the same as PCs.** A monster token is winded at HP ≤ floor(maxHP/2). Use the modifier to swap power-roll values or effects when the monster is bloodied.
- **Heroic resource is PC-only; recoveries and surges target the other creature's sheet.** Monsters have no heroic resource: a `spend` card currently falls through to a native `confirm()` dialog (the monster context omits `spendHeroicResource`), and `resourceGain` posts a manual chat reminder. But `recoveries`-based heals act on the **target's** sheet via `spendRecoveryForTarget` (wired for monsters), so a monster ability that heals or drains a PC target's recoveries works. `surgeGain` works the same way: `applySurgeGain` is passed to monsters, so a monster or retainer ability can give heroes surges.
- **Marks are shared board state.** The current monster runner passes mark hooks through, so `applyMark`, `endMark`, and `ifMark` can affect marks. For most monster abilities, prefer a `note` unless you intentionally want the monster to participate in the same mark system PCs use.
- **Villain/malice abilities auto-deduct from the malice pool.** Put the cost in the ability's `resource_cost` field (e.g. `"3"`, `"3 points"`, `"3 Malice"` — the runner parses the first integer). When fired, the monster runner reads `window.MaliceTracker.get()`, prompts if there's a deficit, and calls `window.MaliceTracker.spend(cost)`.
- **Triggered actions arm on their own.** A `trigger` card with a structured `match` listens for its event on every page and lights the `!` (or asks / runs at once, by `resolve`: `popup`, `auto`, `run`). Clicking a triggered action in the monster tray asks for a confirm first; `resolve: "run"` skips that.
- **Summons / spawns post a chat note.** Use a `note`-kind effect describing what to place — the GM grabs and places the new token manually. (v1: no auto-token-placement from automation.)

### Example monster JSON — Fire Elemental "Burning Slam" (Action, 2 Malice variant)

```json
{
  "schema": "ability-automation/v3",
  "version": 3,
  "cards": [
    { "type": "target", "mode": "token", "predicate": "enemy", "count": 1, "distance": { "form": "melee", "value": 1 } },
    {
      "type": "powerRoll",
      "flatBonus": 5,
      "attribute": "Might",
      "tiers": {
        "tier1": { "effects": [{ "kind": "damage", "amount": 4, "damageType": "fire" }] },
        "tier2": { "effects": [{ "kind": "damage", "amount": 8, "damageType": "fire" }, { "kind": "condition", "name": "slowed", "duration": "endOfTurn" }] },
        "tier3": { "effects": [{ "kind": "damage", "amount": 12, "damageType": "fire" }, { "kind": "condition", "name": "slowed", "duration": "saveEnds" }, { "kind": "forcedMovement", "verb": "push", "distance": 2 }] }
      },
      "whenWinded": { "flatBonus": 7 }
    }
  ]
}
```

When this monster is winded the roll bonus rises from +5 to +7, modeling "enraged when bloodied" mechanics without needing two ability cards.

### Full monster import JSON

The Monster Creator can import one complete monster from a JSON file. Use the template at `dnd/strixhaven/monster-creator/MONSTER_JSON_IMPORT_TEMPLATE.md` when asking an LLM to generate the whole monster, including stats, traits, ability text, and per-ability automation.

Monster `immunities` and `weaknesses` (each an array of `{ "type", "value" }` entries) are applied by VTT automated damage when an entry's `type` matches the incoming `damageType` (no type, `"all"` or `"any"` = all damage). Only the highest matching entry counts (Draw Steel); `"stacks": true` on an entry adds it instead. `"value": "all"` = immune to all of that damage. Hero sheet list lines read `fire 5`, `fire immunity 5`, `5` (all damage), `poison all`, `+fire 2` (adds). The legacy single-field form (`immunity_type` / `immunity_value` / `weakness_type` / `weakness_value`) is still accepted for back-compat; it's auto-promoted to a one-entry list on import. Temporary automation-applied riders still use `damageImmunity` and `damageWeakness` conditions.



### Runtime corrections, October 2, 2026

Multiple authored trigger cards in one ability register independently; their ready
indicator still represents one ability. Area predicates are relative to the caster.
Forced movement follows Big Versus Little: no penalty for moving a larger creature;
+1 square when a larger caster uses a melee weapon ability on a smaller creature.
The runner forwards effective keywords for this check. No new authoring fields.
Surge damage spends at most three surges, using the highest characteristic for each,
and asks for one recipient when the first damage effect has multiple targets.
The potency surge option remains manual.

## Null support (November 2026)

- **`auraSize`** effect: `{ "kind": "auraSize", "aura": "Null Field", "by": 1, "until": "combatEnd" }` grows a named aura of the user's (Synapse Field); at the fight's end it is its own size again.
- **`endConditionChoice`** effect: `{ "kind": "endConditionChoice", "among": { "aura": "Null Field", "includeSelf": true, "whose": "ally" } }` asks which save-ends or end-of-turn effect to end, on the user or a creature in the aura (Reorder).
- **Aura trigger filter `rolledOnly`**: only damage from a power roll's tier ("rolled damage"); an aura's own damage never is, so it cannot set itself off.
- **`amountFrom: { "source": "pushedSquares" }`**: the squares this ability really force moved the creature (a wall or Stability can stop it short). Impart Force: 1 psychic damage per square. A scaled amount of 0 deals nothing.
- **Forced movement events** now carry `movedDistance` (where it stands now), `requestedDistance`, `effectiveDistance` (after Stability), `squaresLeft`, `stoppedBy` (`wall` / `creature`), `collidedIds`, `slamDamage`, and `resisted` when Stability took all of it. A push all taken by Stability is said in chat and asks for no square.
- **Passive `forcedMovementDamage`** on a hero feature or a stat block: `{ "kind": "forcedMovementDamage", "reduce": "level" }` (or a number) cuts the damage the creature being moved takes from slams (Inertial Sink).
- **Hero triggers can ask**: a hero's trigger card with `"resolve": "popup"` offers it to the hero's player on their own page (the Director when nobody takes it up within about 25 seconds). It is a notice at the top of the board, not a window that must be answered: **Use it** runs it as the ready trigger; the × dismisses it, and the trigger stays ready in the triggers tray like any other, with nobody asked again, so it can still be clicked after the move is resolved; when the turn it was set in ends, or it is used from the tray meanwhile, the notice goes away by itself. Add `"usesTriggeredAction": true` when it costs the triggered action (Inertial Shield).
- **Action labels**: `No action`, `Free Maneuver` and `Free Triggered Action` use neither the main action nor the maneuver.

## One vocabulary (November 26, 2026)

The same idea used to be spelled differently depending on where it was written. Each idea now has one name. Every older spelling is still read, wherever that idea is written, and means the same thing, so nothing saved needs changing.

| Idea | The name | Also read |
|---|---|---|
| A moment in a fight | `turnStart`, `turnEnd`, `roundStart`, `roundEnd`, `combatStart`, `combatEnd` | `startOfTurn`, `endOfTurn`, `startOfRound`, `endOfRound`, `startOfCombat`, `endOfCombat`, `startOfEncounter`, `endOfEncounter`, `encounter`, `ownerTurnStart`, `selfTurnStart` (and their ends) |
| What happens to a creature in an area (an aura or a `persistent` zone) | `enter`, `occupantTurnStart`, `occupantTurnEnd` | `onEnter`, `enters`, `onOccupantTurnStart`, `targetTurnStart` (and their ends) |
| How long a "once a ..." mark lasts | `turn`, `round`, `encounter` | `combat`, `fight`, `perTurn`, `perRound` |

So a `persistent` card takes `"tickAt": "turnStart"` and `"triggers": ["enter"]`, and a trigger's `match.event`, a lifetime's `expires.event`, a condition rider's `when` and a heroic resource rule's `event` take `"startOfTurn"` or `"endOfEncounter"`. (A condition's `duration` is its own word list: `saveEnds`, `endOfTurn`, `endOfEncounter`, `untilDying`.)

**Effects that run by themselves.** An aura's `effects`, a `persistent` zone's `effects`, a condition's `riders[].effects` and a trigger with `"autoResolve": true` all run through one piece of board code, and take the same effects: `damage`, `heal`, `temporaryStamina`, `surgeGain`, `condition`, `forcedMovement`, `counter`, `maliceGain`, `ifMark`, `floatingText`, `note`, `other`. Exceptions: a self-resolving trigger does not take `forcedMovement` (somebody has to place a forced move), and a zone at a turn's start or end runs only `damage`, `condition` and notes (each step there must be confirmed). A zone's damage now adds its caster's characteristic however it is written (`"attribute": "Reason"` used to add nothing), and a zone's condition keeps its `amount`, `damageType` and `riders`.

**Trigger events `winded`, `dying`, `maliceSpent`.** A trigger card or an aura can watch for Stamina first dropping to half or less, to 0 or less, and the Director spending Malice (heroic resource rules already could).

### A roll's own edge, bane and bonuses

A `powerRoll` card can start with edges or banes: `"edge": 1`, `"bane": 2` (0 to 2). Use this instead of `"bonus": 2` for "you gain an edge on this roll".

`bonuses` are given only when something is true of the target (or of the user, with `"who": "self"`). `when` takes the facts `ifTarget` takes (`condition`, `stamina`, `sizeMax`, `keyword`, `nearby` and the rest); leave `when` out and the bonus is always given.

```json
{
  "type": "powerRoll",
  "attribute": "Might",
  "target": "foe",
  "bonuses": [
    { "label": "Kick them when they are down", "when": { "condition": "prone" }, "modifier": "edge", "damage": 2 },
    { "label": "Ganging up", "when": { "nearby": { "predicate": "ally", "within": 1, "around": "target" } }, "potency": 1 }
  ],
  "tiers": { "tier1": { "effects": [{ "kind": "damage", "amount": 3, "attribute": "Might" }] } }
}
```

- Give one or more of `"modifier"` (`edge`, `bane`, `doubleEdge`, `doubleBane`), `"damage"` (added to the roll's damage as one hit, like a kit bonus), `"potency"` (added to the roll's potencies) and `"tier"` (the outcome is at least that tier).
- Each shows in the roll window as a lit chip with its `label`; the user can switch it off. When the board cannot tell (a size it does not know), the chip is there unlit, to switch on. Nothing is asked.
- With several targets, add `"targetTiers": true` so each target is judged on its own.

### "The next roll is automatically a tier 3"

`buff` (and a `hiddenEffect` rider of type `rollBuff`) takes `"tier": 1`, `2` or `3`: the roll it applies to obtains at least that tier, whatever the dice say. With `"consume": "nextRoll"` (the default) it is used up by that roll.

```json
{ "kind": "buff", "label": "Make Peace With Your God!", "tier": 3, "appliesTo": "abilityRolls", "duration": "endOfTurn" }
```

`"tierShift": 1` (or `-1`; up to 2 either way): the outcome is one tier higher (or lower) than the roll gives. It is
taken before a `tier` floor or a `tierCap`. The roll window shows it as a chip, "Tier +1".

### Reacting to a roll before it is accepted

"Whenever an ally within 5 makes an ability roll, you can use a triggered action to raise the outcome by one tier";
"when an enemy rolls against you, they take a bane on that roll". A trigger on the event **`rollMade`** hears of the
roll when its dice are on the table and nothing is accepted. What it puts on the roller (`"target": "eventActor"`)
reaches the roller's open roll window about a second later: the chip appears ticked on, the tier is worked out
again, and the window and chat say what changed it.

```json
{ "type": "trigger", "event": "rollMade", "filter": { "whose": "ally", "rollEvent": "powerRoll" }, "within": 5,
  "effects": [ { "kind": "buff", "target": "eventActor", "label": "Inspired Strike", "tierShift": 1, "duration": "endOfTurn", "consume": "nextRoll" } ] }
```

- Any roll chip works this way: `"modifier": "edge"` / `"bane"`, `"tierShift"`, `"tier"`, `"tierCap"`, `"damageBonus"`.
  An edge or a bane that arrives after the dice changes the total by 2 (or the tier, for a double), as the book has
  it; the dice are not rolled again. For a new roll, use `reroll`.
- Filters are `powerRoll`'s (`whose`, `targetWhose`, `keywordsAny`, `actionKind`, `tier`, `minTotal`, `maxTotal`):
  `"tier": ["tier1"]` reacts only to a roll that stands at tier 1.
- Nothing stops the roller accepting before the reaction is answered. The reaction's buff then stays on them for its
  duration and counts for their next roll, so give it a short `duration`. To react to the **accepted** result, use
  `powerRoll` / `abilityRoll`.

### A rider on the turns of whoever applied the condition

A condition rider runs at its bearer's turn start or end. Add `"whose": "source"` for "at the end of each of YOUR turns":

```json
{ "kind": "condition", "name": "bleeding", "duration": "saveEnds",
  "riders": [{ "id": "entrails", "when": "turnEnd", "whose": "source", "target": "bearer", "effects": [{ "kind": "damage", "amount": 2 }] }] }
```

### Used through another ability

- `useAbility` runs the named ability as its own ability: its own keywords, and its user's kit and other features on it (Shadowstrike's two strikes each get the kit bonus).
- A `freeStrike` with `"asPowerRoll": true` is a melee weapon free strike: the user's kit applies to it. `"autoTarget": "eventSource"` aims it at whoever set the trigger off.

### Numbers equal to a characteristic

Wherever the book says "equal to your Might score", write the characteristic, not the hero's number: the recipe then stays right as the hero grows.

- **A weakness or immunity**: `{ "kind": "condition", "name": "damageWeakness", "duration": "endOfTurn", "amount": 0, "attribute": "Might" }`. The characteristic of whoever applies it is added to `amount` (`"multiplier": 2` for twice it). `attribute` takes a list for "the highest of": `["Might", "Reason", "Intuition", "Presence"]`.
- **A condition rider's amount**: `"effects": [{ "kind": "damage", "amount": 0, "attribute": "Might" }]`. It is the applier's score when the condition is applied; the number is written into the rider then.
- **A shift**: `{ "kind": "shift", "distance": 0, "attribute": "Agility" }` is "shift up to your Agility score"; `"distance": 1` with it is "1 + Agility".

### Whose Recovery, whose free strike

- **A Recovery is its creature's own to spend.** A `heal` with `recoveries` on another player's hero asks that player first, on their own page ("Does Sharon spend a Recovery to regain Stamina?"); whoever clicked sees "Waiting for Sharon's player" with **Answer it myself**. Nothing is asked for the clicker's own hero, for `"recoverySource": "self"` (the user's own Recovery), or when the recipe already put the question to that player with `ifPrompt` + `"ask": "target"`.
- **A free strike another creature makes**: `{ "kind": "freeStrike", "ask": "target", "against": "enemy" }`. The creature that strikes is the effect's target, and with `"ask": "target"` its own player picks whom it strikes, on their page; whoever clicked sees "Waiting for ... makes a free strike" with **Do it myself**. Without `ask`, whoever clicked the ability picks (right for "the target makes a free strike against an enemy of YOUR choice").

### Trigger filters

- `move`: `"teleport": true` makes a teleport count as a move for this watch.
- `damage` / `damageDealt`: `"includesSurge": true` (or `false`) keeps only damage that has (has not) a surge in it.

### A creature's own numbers for a while

A `buff` can change the bearer's own numbers for its duration: `"stabilityBonus": 1`, `"saveBonus": 1` (saving throws), `"potencyResist": 1` (each characteristic counts 1 higher for resisting potencies). `"attribute": "Reason"` adds the user's characteristic to each number written. They last the buff's duration (not one roll) and several add up ("this benefit is cumulative").

```json
{ "kind": "buff", "label": "Acolyte of Earth", "stabilityBonus": 1, "duration": "startOfTurn" }
```

A trigger that resolves by itself, an aura and an area can apply a `buff` too (`"resolve": "auto"`, `"effectTarget": "self"`).

### Whose turn a duration counts

- `"duration": "endOfTurn"` is the book's EoT: the end of the BEARER's next turn.
- `"duration": "endOfTurn", "turnOf": "source"` is "until the end of YOUR next turn". Put on during the user's own turn, the end of that turn is passed over once.
- `"duration": "startOfTurn"` is "until the start of your next turn" (the user's; `"turnOf": "target"` for the bearer's). Also written `"start of next turn"`.

### Moving through solid matter

`"moveThroughWalls": true` on a `buff` (with `ignoreDifficultTerrain`, `noOpportunityAttacks` as the ability says): a walk with a wall on the straight line there goes through it.

### Changing the map

- **Destroy pieces of it**: `{ "kind": "breakTerrain", "count": 2, "within": 10, "what": "floor" }`. The board outlines what can break within `within` squares of the user (`what`: `"any"`, `"wall"` for walls, objects and blocks of summoned walls, `"floor"` for squares of a breakable floor), the user picks up to `count` (`"all"` for every one), and they break. Whoever stands on a broken floor square falls. With `"area": "<area card name>"` everything of that kind in the placed area breaks and nothing is asked. Only what the map marks as breakable can break; with nothing in reach chat says so.
- **Raise a pillar**: `{ "kind": "raiseTerrain", "attribute": "Reason", "at": "pillar", "material": "stone" }`. `height` blocks (plus the characteristic) of a summoned wall rise `"at"`: `"self"`, `"target"` (under each target) or the name of an area card (every square of it). Whoever stands there on the ground is lifted onto the top. Each block breaks like any summoned wall.
- **A wall** is still an area card with `"shape": "wall"` (`"structure": true` for one that stays).

### Areas

- `"perSquare": true` on a damage effect in an area's `effects`: the amount for each square of the area the creature stands in ("for each square of the area they start their turn in or enter").
- `"terrainFor": "enemies"` beside `"difficultTerrain"` on a `persistent` card: only the enemies of whoever made the area pay for it (`"allies"` for the other way round).

### Bonuses that take off

Every number a `buff` carries may be negative: `"stabilityBonus": -1`, `"saveBonus": -2`, `"potencyResist": -1`, `"potencyBonus": -1`, `"damageBonus": -2`, `"speedBonus": -2`. A bonus and a penalty on the same creature are added up; the save window, the panels and the roll window show the sign.

### Spending for more, or instead

On a `spend` rider:

- `"else": [ ... ]` is what happens when nothing is spent ("Spend 1 Essence: twice your Reason instead": the plain effect goes in `else`).
- `"perSpent": true` with `"maxAmount"` ("for each essence spent"): the effects are written for one point, and their numbers (`recoveries`, `amount`, `distance`) are multiplied by how many were spent.

Effects inside a `spend` go to the targets picked last, not to the card's own `target`. Inside a trigger's effect card on `eventTarget`, give each inner effect its own `"target": "eventTarget"`.

A teleport that goes farther for a price can price it by a characteristic: `"spend": { "resource": "Essence", "amount": 1, "maxAmount": 1, "perAttribute": "Reason" }` on a teleport of `Reason` squares is "twice your Reason for 1 Essence". The map shows the free squares and the paid band, and nothing is asked first.

### Where a hero's passive trigger goes

The board listens for a hero's triggers only in the sheet's **Triggers** list. A feature that reacts to something ("whenever you use an Earth ability...", "the first time each round that you take damage...") is a Triggers entry labelled `Free Triggered Action`, with `"resolve": "auto"` when there is no choice to make. A feature card's own Automate takes bonuses (`modifiers`) and standing rules (`passives`) only.

### An aura that answers its owner's own events

An aura trigger with a `filter` keeps `whose` inside it. `"target": "occupants"` sends the effects to everyone in the aura that it `affects`, not to the creature the event is about:

```json
{ "event": "actionUsed", "target": "occupants", "filter": { "whose": "self", "keywordsAny": ["Fire"] } }
```

That is Smoldering Step: each enemy adjacent to you takes fire damage whenever you use a Fire ability.

### Lowering the potency of damage already taken

In a trigger on `damage`: `{ "kind": "potencyReduce", "amount": 1, "target": "eventTarget" }` (Skin Like Castle Walls: "the potency is reduced by 1 for the target"). A condition put on by a failed potency remembers what it was resisted against. The board goes back to the ones the target got from the creature that dealt the damage: one the target would have resisted at the lower number is ended, one it still fails stays. Only conditions can be taken back; a potency that pushed farther or hurt more is said in chat, to be put right by hand. Chat lines about it say "under 2", never "<2": the chat reads a "<" as markup and drops the rest of the line.

### A number read when it happens

`surgeGain` takes a reference as well as a number: `{ "kind": "surgeGain", "amount": { "source": "victories" } }`. With a trigger on `combatStart` that resolves itself, that is Disciple of Fire ("at the start of a combat encounter, you gain a number of surges equal to your Victories"). It runs on the Director's page, after every hero's surges are put to 0.

### Disengage

A shift dragged by hand (Shift held) on a creature's own turn is its Disengage move action: the count beside the ruler reads "Disengage: shift 1 / 2", and on the flat board the ring is that many squares. The number is the sheet's Disengage (1 when blank; it already holds the kit's bonus), plus `"disengageBonus"` on a feature's movement rule (`{ "kind": "movement", "speedBonus": 1, "disengageBonus": 1 }`: Enchantment of Celerity). Nothing is refused.

### A teleport at any point of a move

`"duringMove": true` on a `teleport` in a trigger on `move` (Subtle Relocation): the creature may leave from any square of the move that set the trigger off. The map offers every square in reach of any of them, the free squares and the paid band counted from the nearest, and the chat says which square it left from. The squares it walked after that one are not given back to its movement count (that count lives on its player's page).

### Moving a placed area

`{ "kind": "moveArea", "distance": 5, "ability": "Storm of Sands" }`, on an entry of its own with no keywords (moving it is not using the ability again). The area that creature placed with the ability named is put down again with the area picker, the same size; its squares all take the same step. Past the distance is a warning that can be gone past. Nothing happens to a creature because the area came to it.

### Objects are on nobody's side

An object's token (a monster record with the Object role) is nobody's ally and nobody's enemy: "an ally takes damage" does not hear a crate, and an aura that affects enemies leaves it alone. Targeting is not changed by this.

### The square opposite the user

`{ "kind": "teleport", "to": "opposite" }`: the target goes to the one square adjacent to the user and opposite where it stands (Phase Inversion Strike). The map offers that square alone. When it is off the map or a creature stands in it there is no teleport. A push written after it with `"afterTeleport": true` then does not happen ("if the target can't be teleported this way, you can't push them").
