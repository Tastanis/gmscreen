# VTT JSON Reference

For a test, an assisted roll, a Charge, a reaction or a summoned creature, start with [the shared action guide](../../character_sheet/ability-automation/AUTHORING.md#choosing-the-right-shared-action). [Field reference](../../character_sheet/ability-automation/REGISTRY.md#shared-resolution-and-board-effects) · [New and existing monster tokens](../hooks/monster-automation.md).

Shared actions, summon profiles and counter rules live in `character_sheet/ability-automation/universal-actions.json`. Edit character recipes in `character_sheet/builder/recipes/` and compile them with `ability-catalog.mjs`. Keep a rule’s inline automation synchronized when it is also stored in `builder/rules.json`. Use the item’s own card for a consumable.

This project has two related JSON surfaces:

- Ability automation JSON: stored on `action.automation` or monster ability `automation`.
- Full monster import JSON: imported by the Strixhaven Monster Creator.

Ten Elementalist examples show how to read action values, combine target rules, apply a shared roll by target, and maintain a cast. Each named entry contains one complete v3 automation. [Elementalist recipes](elementalist-shared-hooks.json)

Thirty-seven more cover the rest of the Elementalist's levels 1 to 5: [Elementalist library](elementalist-levels-1-5.json). Each entry is one automation, named for its ability. A suffix says where it goes on the sheet: `(trigger)` is a new entry in the Triggers list labelled Free Triggered Action, `(feature)` is the feature's own Automate button, `(aura)` is a maneuver labelled "Maneuver (no action required)" that switches the aura on and off. No suffix: the ability of that name.

## Canonical Files

| Surface | Canonical docs/code |
|---|---|
| Ability automation schema | `../../character_sheet/ability-automation/AUTHORING.md` |
| Supported fields, effects, hooks, statuses | `../../character_sheet/ability-automation/REGISTRY.md` |
| Enum source of truth | `../../character_sheet/ability-automation/primitives.js` |
| Normalization and validation | `../../character_sheet/ability-automation/schema.js` |
| Runtime execution | `../../character_sheet/ability-automation/runner.js` |
| Monster import template | `../../strixhaven/monster-creator/MONSTER_JSON_IMPORT_TEMPLATE.md` |
| Monster import normalizer | `../../strixhaven/monster-creator/js/monster-builder.js` |
| Monster upload (file shapes, matching, checks) | `../monsters/UPLOAD-GUIDE.md`; code `../../strixhaven/monster-creator/includes/monster-import.php` |
| VTT monster normalizer | `../../vtt/api/monster_helpers.php` |

## Current Monster Ability Categories

Use only these category keys:

- `passive`
- `maneuver`
- `action`
- `triggered_action`
- `villain_action`
- `malice`

## Authoring Rules

- Monster automation reuses `ability-automation/v3`.
- Monster power rolls should use literal `flatBonus`.
- Monster damage should use static numbers, not PC-style formulas like `7 + M`.
- Use `surgeGain` for Draw Steel surges; do not model surges as heroic resources.
- Use nested `spend` for optional heroic-resource riders, and embedded `teleport.spend` when the spend changes teleport range before the destination picker opens.
- Target cards can set `promptTitle` and `promptText` to explain exactly why the player is picking a token. If omitted, a target card immediately followed by a damage effect on that target group gets a generic "Pick Enemy to Damage" style prompt. Token target cards with custom or inferred prompt text use one compact board picker prompt; optional picks show `Skip` there. The popup wording does not control damage; `damage.amount`, `damage.attribute`, `damage.amountDice`, and either scalar `damage.damageType` or the canonical `damage.damageTypeOptions` choice array on the later effect still do.
- Use a `requestedTest` card when selected creatures must roll an ability-score test. It routes the standard roll UI to linked owners/GM, supports individual, highest-in-group, and equal-stat grouping, and returns accepted tiers to the paused ability. Author it before state-changing cards so a canceled remote roll can safely refund and restart the ability.
- Target `distance` automatically supplies a non-enforcing range overlay during token/area selection. Optional `rangeOrigin: "earlierBlockName"` starts that overlay from a previously selected token or placed area instead of self. Optional `selectionGuide: { range, form }` and legacy numeric `range` normalize to that same UI-only guide; never claim the VTT rejects out-of-range clicks.
- Multi-target token blocks show **Done** after the first pick so they can resolve with fewer than their listed maximum. `count.mode: "upTo"` also allows **Done** before the first pick.
- A normal condition can carry persistent `riders[]` for bounded `turnStart`/`turnEnd` effects while that exact condition instance remains present. Use the documented `{ id, when, target, effects }` shape; do not reuse singular `rider`, which is reserved for `hiddenEffect` roll modifiers.
- PC heroic-resource spend prompts are in-app VTT modals. `maxAmount` enables a variable-spend stepper; use it for "spend 1+" text instead of inventing custom fields.
- Recovery-style heals use `{ "kind": "heal", "recoveries": N }`. In the VTT, matched PC targets decrement `hero.vitals.currentRecoveries` automatically before the stamina heal; unresolved targets fall back to chat/no-op behavior.
- `freeStrike` opens a VTT target prompt, rolls the free strike, and applies damage automatically. Use `text` to tell the player which target the rules require if the current schema cannot enforce that exact source.
- Full monster imports should use `immunities` and `weaknesses` arrays of `{ "type", "value" }`.
- Per-ability automation belongs on the individual ability object as `automation`.
- Monster `test.tierN.tier_effect` is display text retained by both VTT normalizers and shown in the tray hover card, chat post and stat block, including rider-only tiers. It does not execute effects; mirror each rider in the separate tier automation.
- If a mechanic is unsupported, use `note` or `other`, not invented fields.

## Range-guide recipe

Put range guidance on the `target` card that opens the picker. Prefer the normal
`distance` field:

```json
{
  "type": "target",
  "id": "pick-primary",
  "name": "primary",
  "mode": "token",
  "predicate": "enemy",
  "count": { "value": 1, "mode": "exact" },
  "distance": { "form": "ranged", "value": 5 }
}
```

That displays a 5-square box around the source while the target question is
open. It is visual guidance only. It does not reject a click outside the box.

For a later target measured from an earlier selection, give the earlier block a
`name` and add `"rangeOrigin": "thatName"` to the later block. The reference
can point to a token pick or an area placement. Omit it for the normal
caster-centered guide.

Use `selectionGuide` only when the displayed guide intentionally differs from
the ability's rules distance:

```json
"selectionGuide": { "range": 8, "form": "ranged" }
```

Do not add `enforce`, `maximumDistance`, or other invented legality fields.
For areas, author the placement distance normally, for example:

```json
{
  "type": "target",
  "name": "blast",
  "mode": "area",
  "shape": "cube",
  "size": 3,
  "distance": { "form": "cube", "value": 3, "within": 10 }
}
```

This shows the area template and its 10-square placement guide.

## Persistent condition-rider recipe

Put a timed rider on the same `condition` effect that creates the condition:

```json
{
  "kind": "condition",
  "name": "grabbed",
  "duration": "saveEnds",
  "riders": [{
    "id": "crushing-grab",
    "when": "turnStart",
    "target": "bearer",
    "effects": [
      { "kind": "damage", "amount": 5, "damageType": "fire" }
    ]
  }]
}
```

- `id` must be stable and unique within that condition.
- `when` is `turnStart` or `turnEnd`.
- `target` is `bearer` (default) or `source`.
- Supported rider effects are `damage`, `heal`, `temporaryStamina`,
  `surgeGain`, `condition`, `floatingText`, `note`, and `other`.
- Damage/healing can use flat or dice amounts. Riders cannot prompt for a
  damage type and cannot use attributes, recoveries, or captured trigger
  values.
- The rider repeats at each matching boundary only while that exact condition
  remains. Removing or saving out of the condition removes the rider.
- Do not write `instanceId` or `riderExecutions`; the VTT creates and maintains
  those persistence fields.
- Singular `rider` is reserved for `hiddenEffect` roll modifiers. Timed
  ordinary-condition effects always use `riders` as an array.

The PC and monster sidebars display the source ability/creature, rider effect,
amount and damage type, timing, and condition duration.

## Shadow Insight edge discount

Do not add a discount/refund field to Sharon's ability JSON. On Sharon's
character sheet, edit the resource card and enable **Edge costs 1 less
(Shadow)**. The VTT spends the listed ability cost normally, watches the
accepted power roll, and refunds 1 Insight after resolution when the roll has a
net edge or double edge. The refund happens at most once per ability use, even
for multiple targets or multiple power rolls.

Wall template squares optionally carry elevation (whole nonnegative stacking offset, default 0). Distinct elevations at the same column/row remain distinct cubes; all five wall materials are solid movement/sight blockers. This is VTT geometry, not a new ability automation field.
