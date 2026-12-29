# Monster Creator JSON Import Template

Put v3 automation on the individual ability. See the [shared action examples](../../character_sheet/ability-automation/AUTHORING.md#choosing-the-right-shared-action). A passive may have an empty `cards` list and a populated `passives` list. Do not paste library revision keys, runtime receipts or placement IDs into an import. [How revisions apply to new tokens](../../ai-reference/hooks/monster-automation.md).

Use this format when creating a complete monster for the Strixhaven Monster Creator. Two ways in, same monster format and same importer:

- **Upload Monsters** (preferred for AI-written files): a `.json` file with one monster, a list, or a package with `tab`/`subTab`, plus optional picture files. The server previews each monster (NEW / UPDATE by `id` or name+level / BLOCKED) and **Import** saves straight into the tabs. File shapes, matching, pictures, the error/warning rules and a pre-hand-over checklist: [`../../ai-reference/monsters/UPLOAD-GUIDE.md`](../../ai-reference/monsters/UPLOAD-GUIDE.md).
- **Import JSON**: paste one monster (the object below, or `{ "monster": { ... } }`). It opens in editor mode; review it, then use **Save to Tab**. A pasted list or package opens the Upload Monsters preview instead.

`id` is optional; Upload Monsters uses it to update that exact monster.

The importer accepts the canonical lowercase `attributes` object shown below. For compatibility with older or third-party exporters, attribute names are matched case-insensitively and the containers `characteristics` and `stats` are also accepted; imported data is always stored in the Monster Creator's flat lowercase fields. When both nested attributes and legacy top-level fields are present, the documented nested object wins so placeholder top-level zeros cannot mask real scores.

Each imported ability's `automation` is normalized through the current ability-automation schema during import. Unsupported fields remain visible under `_extra` and schema warnings are retained for the automation inspector instead of silently bypassing validation.

---

## ⚠️ Two non-negotiable requirements (read before anything else)

**1. Every ability's FULL rules text must appear in the displayed fields.** The GM reads the stat block and the ability hover card at the table — they can NEVER see the `automation` JSON. If a rider (a push, a condition, a potency line, an all-tiers effect) exists only inside `automation`, the displayed ability looks like it "just does damage" and the GM will run it wrong. So: every single thing the ability does must be written out in the display channels — `effect`, `test.tierN.damage_amount` / `tier_effect` / attribute-check fields, `additional_effect`, and `trigger` for triggered actions. `automation` is a *copy* of that text in executable form, never the only home of a mechanic. Before you finish, re-read each ability and confirm a GM who sees ONLY the displayed fields (never the automation) would run it exactly as intended.

**2. Every monster must have COMPLETE stats.** A monster with a missing Might score (or any other stat) is invalid. Always include ALL of the following, even when a value is 0:

- `name`, `level`, `role`, `types`, `ev`, `size`, `speed`, `stamina`, `stability`, `free_strike`
- `attributes` with **all five** keys: `might`, `agility`, `reason`, `intuition`, `presence` (use explicit numbers; `0` and negatives are fine, omission is not)

If the source material doesn't state a value, derive a sensible one from the monster's level and role — do not leave it out and do not leave it blank.

---

## Read this first: where each piece of an ability goes

Every ability has **three channels**, and each owns a different job. The #1 mistake LLMs make is dumping the whole ability into the prose `effect` field — restating the power-roll tiers as a sentence — and then *also* filling `test` and `automation`. That writes the tiers two or three times, the copies drift apart, and the structured stat block ends up missing the bits that only got typed into prose. Don't do that. Follow the ownership table:

| Channel | Field(s) | What it OWNS | What must NEVER go here |
|---|---|---|---|
| **Prose** | `effect` | Flavor / lead-in only ("The hulk slams a burning fist."). For abilities with **no** power roll, the full rules text. | The tier breakdown. Do not write "Tier 1: 5 damage. Tier 2: …" in `effect`. |
| **Structured power roll** | `roll_bonus` + `test.tier1/2/3` | The whole 2d10 roll: per-tier damage, per-tier rider text, per-tier potency check. This is what renders the tier table. | Flavor prose. |
| **All-tiers rider** | `additional_effect` | One effect that applies on every tier ("All tiers: the square becomes scree."), shown after the tier table. | Anything tier-specific. |
| **Automation** | `automation.cards` | The executable version the VTT runs. | — |

### Hard rules

1. **`effect` is flavor, not tiers.** If the ability has a power roll, the tier numbers live ONLY in `test.tierN`. `effect` is one sentence of flavor (or empty). Restating the tiers in prose is the bug we are fixing.
2. **Write every tier piece into `test`.** Each tier carries up to three things, and each has its own field — none should be dropped:
   - **damage** → `damage_amount` + `damage_type`
   - **a flat rider** ("pull 2 toward the cluster", "prone", "slide 3") → `tier_effect`
   - **a potency-gated effect** ("M<2 prone") → `has_attribute_check` + `attribute` + `attribute_threshold` + `attribute_effect`
3. **`roll_bonus` must equal the automation `flatBonus`.** They are the same number in two places (display vs. execution). Set both. If you set one and forget the other, the printed roll says "2d10+0" while the VTT rolls the real bonus.
4. **Before/after and all-tiers effects are their own thing.** A rider that happens regardless of tier goes in `additional_effect` (display) **and** as a separate `{ "type": "effect" }` card placed *before* or *after* the `powerRoll` card in automation (a precondition goes before, a consequence goes after). Do not fold it into the prose or into a tier.
5. **Keep the book's exact wording.** Put the source text verbatim into the field that owns it — `tier_effect` gets "pull 2 toward the cluster", not a paraphrase. Same words, correct field.
6. **`test` and `automation` must agree.** Every tier's damage/rider in `test` has a matching effect in the same tier of `automation.tiers`, and vice versa. They are the display copy and the executable copy of the same thing.
7. **Nothing may live ONLY in `automation`.** The GM never sees automation JSON — they see the displayed fields. Any effect present in an `automation` card (forced movement, condition, potency, zone, note) must also be written out in the matching display field (`tier_effect`, attribute-check fields, `additional_effect`, `effect`, or `trigger`). An automation-only rider is a bug: the hover card will look like plain damage.
8. **All five attributes, always.** `attributes.might/agility/reason/intuition/presence` are all required on every monster, along with `level`, `role`, `ev`, `size`, `speed`, `stamina`, `stability`, and `free_strike`. Never omit a stat.

---

## Template

```json
{
  "id": "ember_hulk_optional_unique_id",
  "name": "Ember Hulk",
  "level": 5,
  "role": "Brute",
  "types": "Elemental, Fire",
  "ev": 24,
  "size": "2",
  "speed": 6,
  "movement": "climb 4",
  "stamina": 96,
  "stability": 2,
  "free_strike": 8,
  "immunities": [
    { "type": "fire", "value": 5 },
    { "type": "poison", "value": 3 }
  ],
  "weaknesses": [
    { "type": "cold", "value": 5 }
  ],
  "attributes": {
    "might": 3,
    "agility": 0,
    "reason": -1,
    "intuition": 1,
    "presence": 2
  },
  "traits": [
    {
      "name": "Molten Hide",
      "text": "An adjacent creature who deals melee damage to the hulk takes 3 fire damage."
    }
  ],
  "abilities": {
    "passive": [],
    "maneuver": [],
    "action": [
      {
        "name": "Cinder Maul",
        "keywords": "Melee, Weapon, Fire",
        "range": "Melee 2",
        "targets": "1 creature",
        "roll_bonus": 5,
        "effect": "The hulk slams a burning fist into the target.",
        "has_test": true,
        "test": {
          "tier1": { "damage_amount": "5", "damage_type": "fire", "tier_effect": "" },
          "tier2": { "damage_amount": "9", "damage_type": "fire", "tier_effect": "push 2" },
          "tier3": { "damage_amount": "13", "damage_type": "fire", "tier_effect": "push 3", "has_attribute_check": true, "attribute": "might", "attribute_threshold": 2, "attribute_effect": "prone" }
        },
        "additional_effect": "The struck square is scorched and becomes difficult terrain until the end of the encounter.",
        "automation": {
          "schema": "ability-automation/v3",
          "cards": [
            {
              "type": "target",
              "name": "primary",
              "mode": "token",
              "predicate": "enemy",
              "count": { "value": 1, "mode": "exact" },
              "distance": { "form": "melee", "value": 2 }
            },
            {
              "type": "powerRoll",
              "flatBonus": 5,
              "tiers": {
                "tier1": { "effects": [{ "kind": "damage", "amount": 5, "damageType": "fire" }] },
                "tier2": { "effects": [{ "kind": "damage", "amount": 9, "damageType": "fire" }, { "kind": "forcedMovement", "verb": "push", "distance": 2 }] },
                "tier3": { "effects": [{ "kind": "damage", "amount": 13, "damageType": "fire" }, { "kind": "forcedMovement", "verb": "push", "distance": 3 }, { "kind": "condition", "name": "prone" }] }
              }
            },
            {
              "type": "effect",
              "effects": [{ "kind": "note", "text": "The struck square is scorched difficult terrain until the end of the encounter. Mark the map." }]
            }
          ]
        }
      }
    ],
    "triggered_action": [
      {
        "name": "Flare Back",
        "trigger": "A creature within 3 squares damages the hulk.",
        "keywords": "Fire",
        "range": "3",
        "targets": "Triggering creature",
        "effect": "The target takes 4 fire damage.",
        "automation": {
          "schema": "ability-automation/v3",
          "cards": [
            {
              "type": "effect",
              "effects": [{ "kind": "damage", "amount": 4, "damageType": "fire" }]
            }
          ]
        }
      }
    ],
    "villain_action": [
      {
        "name": "The Floor Becomes Flame",
        "resource_cost": "3 Malice",
        "keywords": "Area, Fire",
        "range": "Burst 3",
        "targets": "Each enemy in the burst",
        "roll_bonus": 5,
        "effect": "Fire erupts from the ground around the hulk.",
        "has_test": true,
        "test": {
          "tier1": { "damage_amount": "5", "damage_type": "fire", "tier_effect": "" },
          "tier2": { "damage_amount": "8", "damage_type": "fire", "tier_effect": "" },
          "tier3": { "damage_amount": "11", "damage_type": "fire", "tier_effect": "" }
        },
        "automation": {
          "schema": "ability-automation/v3",
          "cards": [
            {
              "type": "target",
              "name": "flames",
              "mode": "area",
              "predicate": "enemy",
              "shape": "burst",
              "size": 3,
              "distance": { "form": "burst", "value": 3 }
            },
            {
              "type": "powerRoll",
              "flatBonus": 5,
              "tiers": {
                "tier1": { "effects": [{ "kind": "damage", "amount": 5, "damageType": "fire" }] },
                "tier2": { "effects": [{ "kind": "damage", "amount": 8, "damageType": "fire" }] },
                "tier3": { "effects": [{ "kind": "damage", "amount": 11, "damageType": "fire" }] }
              }
            }
          ]
        }
      }
    ],
    "malice": []
  }
}
```

## Field Notes

- `abilities` categories: `passive`, `maneuver`, `action`, `triggered_action`, `villain_action`, `malice`.
- The importer also accepts common aliases such as `actions`, `triggeredActions`, and `villainActions`.

### Ability-level fields

- `roll_bonus` — integer. The 2d10 bonus shown on the displayed stat block (e.g. "Cinder Maul (2d10+5)"). **Must match the `flatBonus` you set on the ability's `powerRoll` automation card.** Set it on any ability that has a test; omit (or 0) for abilities with no roll.
- `effect` — flavor / lead-in prose only when the ability has a test. For abilities with no test, this holds the full rules text. Never restate the tier breakdown here.
- `has_test` — `true` if the ability has a 2d10 power roll. Required for the tier table to render.
- `additional_effect` — one effect that applies on every tier, rendered after the tier table (e.g. "All tiers: the target's square becomes scree."). Mirror it as a standalone `effect` card before/after the `powerRoll` in automation.

### Per-tier fields (inside `test.tier1` / `tier2` / `tier3`)

- `damage_amount` — the tier's damage as a string (`"11"`, or dice like `"2d6"`). `damage_type` — the damage type (`"fire"`, etc.); omit/empty for untyped.
- `tier_effect` — **free-text rider for a flat (non-potency) effect on that tier**, e.g. `"pull 2 toward the cluster"`, `"prone"`, `"slide 3"`. This is the structured home for tier riders that used to get stranded in prose. The creator and VTT preserve this text, including tiers containing only a rider. The VTT hover card and chat post show it after damage and before potency; the VTT stat block also shows it. Mirror it with the matching automation effect (`forcedMovement`, `condition`, etc.) in the same tier. Existing board snapshots that already lost the field must be replaced or re-imported to recover it.
- `has_attribute_check` + `attribute` + `attribute_threshold` + `attribute_effect` — a **potency-gated** rider for "Attribute ≤ N: effect" lines (the book's `M<2 prone`). The display shows "Might ≤2: prone". Set `has_attribute_check: true`, pick the `attribute`, the numeric `attribute_threshold`, and the `attribute_effect` text. Use `tier_effect` for flat riders and these fields for potency-gated ones — a tier can use both.

### Automation

- Damage effects may use `"ignoreImmunity": true` (or `"all"`) to ignore all matching immunity, or a non-negative integer to ignore that many immunity points. The damage remains typed and weakness still applies.
- Forced-movement effects may use `"ignoreStability": true` (or `"all"`) to ignore all target Stability, or a non-negative integer to ignore that many Stability points. Size resistance remains separate.
- Potency effects may include both `onFail` and `onResist`. They are evaluated per target, allowing different single-step results such as a longer slide for `M<2` and a normal slide otherwise.

- For monster automation, use static numbers and `flatBonus`. Do not write PC-style `7 + M` formulas for monsters.
- A fixed automated damage type uses scalar `"damageType": "fire"`. If the
  monster's rules explicitly let the resolver choose among types, use
  `"damageTypeOptions": ["acid", "cold", "fire"]` on each applicable damage
  effect. Use at least two registered types; do not combine the options array
  with scalar `damageType`. This field belongs inside `automation`, not the
  display-only per-tier `damage_type`.
- Effects that happen **before** the roll (a precondition, e.g. "first the hulk shifts") go in an `effect` card *before* the `powerRoll` card. Effects **after** the roll, or that apply regardless of tier, go in an `effect` card *after* the `powerRoll` card. Tier-specific effects go inside that tier's `effects` array.
- Ability automation uses the shared v3 format documented in `../../character_sheet/ability-automation/AUTHORING.md` and `../../character_sheet/ability-automation/REGISTRY.md`. In target cards, put `mode`, `predicate`, `count`, `distance`, `shape`, and `size` directly on the card; do not use the old nested `{ "target": { "kind": ... } }` shape.
- A target card's `distance` automatically displays the same advisory range
  guide used for PC automation. It never enforces legality. Use explicit
  `"selectionGuide": { "range": 8, "form": "ranged" }` only when the visual
  guide intentionally differs from the rules distance.
- A monster condition can carry a timed rider with
  `"riders": [{ "id": "crushing-grab", "when": "turnStart", "target": "bearer", "effects": [{ "kind": "damage", "amount": 5, "damageType": "fire" }] }]`.
  Use `turnStart` or `turnEnd`; target `bearer` or `source`. The VTT supplies
  the internal condition identity and replay marker—do not author
  `instanceId` or `riderExecutions`. Timed condition effects use plural
  `riders`; singular `rider` remains reserved for `hiddenEffect` roll
  modifiers.

### Traits, passive abilities, organization

- A trait may carry `automation` like an ability (`{ "name": "Ghost Step", "text": "...", "automation": { "schema": "ability-automation/v3", "passives": [ ... ] } }`); Import JSON keeps it. Passives work the same on a trait or on an ability in `abilities.passive`: `rollModifier`, `endEffect`, `deathRule`, `counter`, `soloTurns`, `movement`, `object`, `conditionRule`, `standFirm` (AUTHORING.md, "Passive automation").
- `organization`: `Solo`, `Elite`, `Platoon`, `Horde`, `Minion`, `Retainer`, `Leader` (a Solo gets two turns a round by default). `with_captain`: a minion's "With Captain" bonus in the book's wording ("+2 damage bonus to strikes", "Gain an edge on strikes"); the VTT applies it while the squad has a captain. Don't also add it to the numbers.
- Traps, hazards, fortifications and siege engines: give them an `object` passive (`{ "kind": "object" }`): no turn of their own, no opportunity attacks, triggers with `"resolve": "run"` fire on their own.

### Immunities / weaknesses

- `immunities` and `weaknesses` are arrays of `{ "type": "<damage type>", "value": <int> }` entries. Use one entry per damage type — e.g. an undead with "Immunity: corruption 1, poison 1" becomes two entries. Empty `type` matches any incoming damage type. The legacy single-field form (`immunity_type`/`immunity_value`/`weakness_type`/`weakness_value`) is still accepted for back-compat; the importer auto-promotes it to a one-entry array.
- The VTT applies Draw Steel's rule: only the **highest** matching immunity counts (and the highest weakness); weakness is added first, then immunity taken off. An entry with `"stacks": true` adds to the highest instead ("fire immunity equal to your level, added to other fire immunity"). `"value": "all"` = immune to all of that damage.
- To create a temporary weakness or immunity that automation damage does apply, use condition effects named `damageWeakness` or `damageImmunity`.
