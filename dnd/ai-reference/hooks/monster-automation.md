# Monster Automation Reference

**New library tokens and saved map tokens.** The VTT applies `character_sheet/ability-automation/monster-library.json` when it reads a matching library card. `vtt/lib/MonsterAutomationCatalog.php` checks monster ID, ability group, title and the complete card revision. The stored library file stays unchanged. A revision with a changed card keeps its own automation. Linked library templates pick up current abilities when a new token is placed. Existing scene tokens keep their saved copies. The revision is a lookup guard and does not belong in imported monster JSON.

The optional `guidance` in this local library file replaces one exact outdated sentence on a matched card. Use it to retire a direction that would otherwise cause a GM to apply the automated result twice. The original source text stays in the saved data. Do not add this field to a Monster Creator import.

For trigger placement, individual choices, reaction timing and temporary copies, see [shared resolution](../../character_sheet/ability-automation/REGISTRY.md#shared-resolution-and-board-effects). Prefer a target picker unless the printed trigger identifies a particular creature. `targetName` and `endsNextTo` are exact token name filters. Keep turn eligibility in chat when the GM controls the tracker.

Single entry point for authoring `automation` JSON on **monster** abilities (Strixhaven Monster Creator → VTT monster tray). The canonical field/enums registry is `../../character_sheet/ability-automation/REGISTRY.md` — everything there applies to monsters unless this file says otherwise. Read this file first, then confirm exact field shapes in REGISTRY.md.

## Where automation lives

Each monster ability object may carry an `automation` object using the same `ability-automation/v3` schema PCs use:

```json
{
  "name": "Tile Slide",
  "keywords": "Earth, Magic",
  "range": "Ranged 10",
  "targets": "Each creature in the area",
  "effect": "…stat block text…",
  "automation": {
    "schema": "ability-automation/v3",
    "cards": [ … ]
  }
}
```

Abilities live in `monster.abilities.<category>` arrays. Use ONLY these category keys:

`passive`, `maneuver`, `action`, `triggered_action`, `villain_action`, `malice`

The category is the array the ability sits in — there is no `category` field on the ability itself. PHP round-trips `automation` opaquely (`dnd/vtt/api/monster_helpers.php`); validation happens in `schema.js`.

Tier rules text uses `test.tierN.tier_effect` for flat riders alongside damage and potency fields. Both VTT normalizers retain it, and the tray hover card, chat post and stat block display it. This is descriptive text, independent of automation; old board snapshots stripped by earlier normalizers need replacement or re-import to recover missing text.

## Monster authoring rules (differences from PCs)

| Rule | Detail |
|---|---|
| Static numbers | No `7 + M` formulas. Damage amounts and distances are literal integers. |
| `flatBonus` on power rolls | Use `"flatBonus": 2` instead of `"attribute"`. Attribute lookup exists as a fallback (reads the monster's M/A/R/I/P) but `flatBonus` is the convention. |
| Static potency thresholds | Hard-code the potency `threshold` integer from the stat block (e.g. `M<2` → `"threshold": 2`). Numeric `target` is accepted only as a legacy alias; new JSON should not use it because string `target` means effect target-group routing. |
| `whenWinded` | Works exactly like PCs: shallow-merge override on `powerRoll` (bonus/tiers) or `effect` (effects/target) when token HP ≤ half max. |
| `usageLimit` | Works for monsters (scoped flags are placement-keyed). `{ "scope": "encounter", "key": "my-key", "target": "self", "message": "1/encounter." }` |
| No heroic resources | `spend` falls back to a native confirm dialog; `resourceGain` posts a chat reminder. `surgeGain` works (a monster or retainer can give heroes surges). |
| No recoveries on monsters | `heal` with flat `amount` works. `recoveries` only works when the recovery **source** resolves to a PC sheet (a monster ability can drain/heal a PC target's recoveries); a monster-as-source recovery skips with a chat note. |
| Malice costs | Put the cost in the ability's `resource_cost` string (e.g. `"3 Malice"`). Nothing goes in the automation JSON — the runtime parses the first integer. |
| Marks | `applyMark`/`endMark` are passed through but are PC mechanics — prefer `note` unless intentionally sharing mark state. |

## Runtime layer (what the monster tray adds around the runner)

Selecting a monster token opens the monster ability tray (`monster-ability-tray.js`) and summary panel, gated by `window.canViewMonster(placement)` (GM, ally team, or claimed token). Clicking an automated ability calls `window.MonsterAbilityRunner.start(monster, ability, category, placement)` (`monster-ability-runner-glue.js`), which layers on:

| Behavior | When | Effect |
|---|---|---|
| Malice auto-spend | category `villain_action`, `malice`, or a Malice-costed `triggered_action` | Parses cost from `resource_cost` (first integer), calls `window.MaliceTracker.spend(cost)`. Confirm dialog if the pool is short. Triggered actions without a numeric Malice cost spend nothing. |
| Confirm-fire | category `triggered_action` | "Fire triggered action now?" dialog before the runner opens. |
| Manual trigger resolution | category `triggered_action`, fired without a captured event | The glue sets `manualTriggerResolution`, so the runner **executes** the trigger card's effects (plus any later cards) instead of just arming a listener. |
| Once-per-round gate | non-free triggered actions | `consumeTriggeredAction` marks the token's triggered action used for the round. A `resource_cost` containing "free" makes it a free triggered action (no consumption). |
| Requested tests | a `requestedTest` card runs | Routes the standard test window to each selected token's linked owner, or GM/fallback user, and pauses the monster ability until accepted tiers return. Canceling refunds malice and triggered-action use. |
| PC-only resource skip | `spend`/`resourceGain`/etc. | Chat note + continue; never throws. |

Board callbacks passed through 1:1 to the runner: target/area selection, requested tests, damage, heal, temporary stamina, conditions, potency, forced movement, teleport, swap, free strikes, persistent zones, marks, scoped flags, auras, floating text, turn starts, trigger events, distance queries. Same surface as PCs (`window.VTTBoardCallbacks`).

## Triggered actions — how they actually fire

Monster trigger blocks are **armed automatically**: whenever a monster placement is in the active scene, the board registers every `trigger` card that has a structured `match` on `window.AbilityTriggerBus` (`registerMonsterAuthoredTriggersForPlacement` in `board-interactions.js`). This happens on ALL clients — player clients keep a stripped `monsterTriggerHooks` field even when the enemy stat block is hidden — because event detection runs on the acting client (the player who pushes or damages the monster).

Flow:

1. Scene loads / placement changes → trigger cards with `match.event` register on the bus. Listener id is `placementId:category:abilityName`.
2. A matching event fires (see event catalog below) → the monster token gets the blue `!` ready marker, the tray row highlights, and chat posts "trigger is READY".
3. The GM confirms a highlighted ability, chooses the event if several are waiting and claims that offer on the confirmed placement. The runner receives the matched trigger card and payload. Another client cannot claim the same pending offer. Damage reductions use the saved Stamina pools. A canceled tray confirmation leaves the offer available.
4. The GM can also fire a triggered action manually at any time (no ready marker) — it executes immediately after the confirm dialog.

Ready markers expire at turn end (standard trigger lifetime rules). Trigger cards in ANY category register (a `passive` trait with a `trigger` card arms too); only the `triggered_action` category consumes the round's triggered action, and only when its `resource_cost` doesn't say "free".

Authoring implication: give every monster triggered action a `trigger` card with a structured `match` — that is what makes it light up on its own. A trigger card without `match` only posts a chat reminder.

## Trigger event catalog (condensed — payloads and full filter fields in REGISTRY.md)

| `match.event` | Fires when | Common filters |
|---|---|---|
| `damage` | automated damage lands on a token | `whose` (`self` = this monster), `minAmount`, `damageType` |
| `damageDealt` | a token DEALS automated damage | same, `whose` resolves against the dealer |
| `staminaChange` / `staminaZero` | any stamina delta / drop to 0 (includes manual VTT damage) | `whose`, `direction` |
| `move` | a token finishes normal movement | `whose`, `leavesAdjacency`, `entersAdjacency`, `minDistance`, `maxDistance` |
| `forcedMovement` / `forcedMovementDealt` | automated push/pull/slide resolves | `whose`, `verb`, `minDistance`, `targetWhose` |
| `powerRoll` / `abilityTest` / `abilityRoll` | an automated roll is accepted | `whose`, `actionKind`, `keywordsAny`, `attribute`, `tier`, `minTotal` |
| `potency` | an automated potency check starts | `whose`, `attribute`, `level`, `minTargets` |
| `actionUsed` | an ability automation run starts | `whose`, `actionKind`, `keywordsAny`, `costIncludes` |
| `markApplied` | a mark is applied/transferred | `whose`, `markType`, `source` |
| `targeted` | a creature is picked as a target (before any roll; once per target) — "when targeted" interrupts, applied by hand from the `!` | `whose` (`self` = targets this monster), `keywordsAny`, `actionKind` |
| `conditionGained` / `conditionEnded` | a condition comes onto / leaves a creature | `whose`, `conditionName` |
| `saveFailed` / `saveSucceeded` | a save-ends roll fails / succeeds | `whose`, `conditionName` |
| `entersSpace` | a creature moves onto (`within: 0`) or within N of this token, by any movement — traps, pressure plates | `whose`, `within` |
| `turnStart` / `turnEnd` / `roundStart` / `roundEnd` / `combatStart` / `combatEnd` | combat boundaries | `whose` (turn events) |
| *(any event)* | — | `withinSquares` / `minSquares` — distance band between this monster and the event's token |

`whose: "self"` means "the event happened to THIS monster" (it was damaged, it was force-moved). `whose: "enemy"` compares combat teams. Trigger effects default to targeting `eventActor`; override with `effectTarget` on the trigger card. Add `expires` for "until the end of the next round"-style listeners. How it resolves is `resolve`: `click` (default), `popup` (the GM is asked at once; a monster's own "when it dies" defaults to this), `auto` (= `autoResolve: true`: the trigger's own simple effects, no GM click), `run` (the whole ability runs at once with a chat line — traps and objects).

## Effect kinds — monster quick sheet

Full table in REGISTRY.md. Monster-relevant summary:

- **Fully automatable, use freely:** `damage` (with `amountDice`, `damageType`), `condition`, `forcedMovement` (push/pull/slide), `shift`, `potency` (+ `onFail`), `heal` (flat amount), `temporaryStamina`, `teleport`, `swap`, `freeStrike` (uses the monster's `free_strike` stat), `abilityTest`, `aura` (visual + automated tick rules), `floatingText`, `note`, `ifPrompt`, `ifKeyword`, `ifDistance`, `ifZone`, `ifScopedFlag`, `setScopedFlag`, `halveTriggeringDamage`, `usageLimit` (top level), `whenWinded` (modifier).
- **Added October 2026 (phases 1–6), use freely:** `ifTarget` (target condition / size / Stamina / nearby count checks), `ifRoll` (the roll had an edge or bane, tier), `endCondition`, `loseRecoveries`, `maliceGain`, `buff` (timed edge / bane / +damage / +potency / movement / `fly`), `counter` and `ifCounter` (rage, charges), `move` (allies or others move; heroes get a popup; `alongPath` for trample), `grantAction` (chat reminder), `useAbility` (run another named ability: "uses Bite twice", "the target uses its signature ability"), `land` (a flier falls). `amountFrom` sources `damageDealt` (lifesteal) and `count` (per adjacent creature). `requestedTest` takes `opposed`. Target group `"grabbed"`.
- **Passives (in `automation.passives`, on a trait or a `passive` ability):** `rollModifier` (always-on edge / bane), `endEffect`, `deathRule` (rise again), `counter`, `soloTurns`, `movement` (speed, ignore difficult terrain, no opportunity attacks, `grabLimit`), `object` (trap / hazard / siege token), `conditionRule` (a custom condition's rules: wet, slagged), `standFirm`. Full fields in AUTHORING.md, "Passive automation".
- **Works but PC-flavored — prefer `note`:** `applyMark`, `endMark`, `ifMark`, `startTurn`.
- **Chat-reminder only on monsters:** `spend`, `resourceGain`, `cascade`, `other`.
- **Do NOT automate (post a `note` instead):** summoning/spawning tokens, mind control (a charmed foe moved like an ally), terrain-state changes the board can't draw (scree, pits — describe them; areas from an ability go in a `persistent` block), effects requiring an ally's choice, faction-wide behavioral constraints. The GM adjudicates these; the note keeps them visible.

### Terrain zones, winded, and squad captains

- **Terrain zones (`ifZone`, and the `zone` branch condition).** "If the target is in blood, ..." can be automated: `{ "kind": "ifZone", "tag": "blood", "then": [ ... ], "else": [ ... ] }`. Each target gets the branch that fits where it stands; `"who": "self"` checks the monster instead. On a map with no zones the GM is asked yes or no, so the same ability works everywhere. A creature that swims or walks on the liquid still counts as in it. Add `"adjacent": true` for "in or adjacent to". For an ongoing effect that must be re-checked every turn ("a grabbed creature who starts its turn in blood takes 3 corruption damage"), put `"zone": { "tag": "blood" }` on the condition's `turnStart` rider: the zone is tested each turn, so dragging the creature out of the blood stops the damage. Full fields and a worked "extra damage in blood" example: AUTHORING.md, "ifZone" and the persistent `riders` part of "condition".
- **`whenWinded` applies by itself.** A monster is winded at half its token's Stamina or less (rounded down), read from the token at the moment the ability runs. For a minion squad that means half of the squad's pooled Stamina.
- **Squad captains.** A minion's "With Captain" bonus is applied by the VTT while its squad has a captain with Stamina. Write it in the creature's `with_captain` field, in the monster book's own wording ("+2 damage bonus to strikes", "Gain an edge on strikes", "+2 bonus to speed", "+5 bonus to ranged distance"). Do not write it into a trait: that is only text. Do not add the bonus to the ability's numbers either, or it will count twice. The damage bonus and the edge apply to abilities with the `Strike` keyword. See `docs/minion-squads-and-captains.md`.

## Worked example 1 — action with tiers, potency, and winded override

```json
"automation": {
  "schema": "ability-automation/v3",
  "cards": [
    {
      "type": "target",
      "name": "primary",
      "mode": "token",
      "predicate": "enemy",
      "count": { "value": 1, "mode": "exact" },
      "distance": { "form": "melee", "value": 1 }
    },
    {
      "type": "powerRoll",
      "flatBonus": 2,
      "tiers": {
        "tier1": { "effects": [ { "kind": "damage", "amount": 6 } ] },
        "tier2": { "effects": [
          { "kind": "damage", "amount": 9 },
          { "kind": "forcedMovement", "verb": "push", "distance": 2 }
        ] },
        "tier3": { "effects": [
          { "kind": "damage", "amount": 12 },
          { "kind": "forcedMovement", "verb": "push", "distance": 3 },
          { "kind": "potency", "attribute": "M", "threshold": 2, "onFail": [
            { "kind": "condition", "name": "prone" }
          ] }
        ] }
      },
      "whenWinded": {
        "flatBonus": 3
      }
    }
  ]
}
```

## Worked example 2 — triggered action (auto-arming)

Stat block: "Trigger: The first push, pull, slide, or area effect used against the Render. Effect: halve the damage, ignore the forced movement, square becomes scree. 1/encounter."

```json
"automation": {
  "schema": "ability-automation/v3",
  "cards": [
    {
      "type": "trigger",
      "condition": "First push/pull/slide or area effect against the Render",
      "match": {
        "event": "forcedMovement",
        "filter": { "whose": "self" }
      },
      "effects": [
        { "kind": "floatingText", "text": "THE STONE DIES INSTEAD", "tone": "danger" },
        { "kind": "note", "text": "SQUANDERER'S MARK: halve the damage from the triggering effect, cancel the forced movement, and turn the Render's square into scree." }
      ]
    }
  ],
  "usageLimit": { "scope": "encounter", "key": "squanderers-mark", "target": "self", "message": "Squanderer's Mark is 1/encounter." }
}
```

When a PC's automated ability force-moves this monster, the `!` marker appears on the token, the tray's Triggered tab row glows, and the GM resolves it with one click. Firing marks the encounter-scoped usage flag; a second fire is blocked with the message.

### Resistance bypass and conditional results

- `damage.ignoreImmunity` accepts `true` (or `"all"`) for all matching immunity, or a non-negative integer for that many points. It preserves weakness and the authored damage type.
- `forcedMovement.ignoreStability` accepts `true` (or `"all"`) for all Stability, or a non-negative integer for that many points. Size resistance remains separate.
- `potency.onResist` runs when a target equals or exceeds the threshold, opposite `onFail`. Both branches evaluate per target, so one branch can slide 8 and the other slide 5 without applying Stability twice.

## Checklist before shipping monster automation JSON

1. Category key is one of the six exact strings; ability sits in that array.
2. `schema` is `ability-automation/v3`; only fields listed in REGISTRY.md.
3. Power rolls use `flatBonus`; all numbers literal; potency `threshold` values hard-coded.
4. Triggered actions have a `trigger` card with structured `match` (else they never light up).
5. Malice cost is in `resource_cost`, not in automation.
6. Unsupported mechanics are `note` cards, not invented fields.
7. Per-use limits use `usageLimit`, not prose.
8. **The ability's FULL rules text is written out in the displayed fields** (`effect`, `test.tierN` damage/`tier_effect`/attribute-check fields, `additional_effect`, `trigger`). The GM never sees the automation JSON — every rider (push, condition, potency, zone) that exists in an automation card must also appear in the display text, or the hover card will look like plain damage and be run wrong.
9. **When authoring a whole monster: complete stats are mandatory.** All five `attributes` (`might`, `agility`, `reason`, `intuition`, `presence`) plus `level`, `role`, `ev`, `size`, `speed`, `stamina`, `stability`, and `free_strike` must be present on every monster — a monster without a Might score is invalid. See `dnd/strixhaven/monster-creator/MONSTER_JSON_IMPORT_TEMPLATE.md`.


### Player automation projection (1.19.186)

The PHP player sanitizer now sends a narrow `automationTraits` block and structured
`monsterTriggerHooks` before removing the full enemy monster snapshot. Hydration
retains these inputs. Potency, Stability and defenses use them; player stat panels
must not render them. Shared damage chat suppresses enemy defense arithmetic.
Authored trigger cards have separate registration keys within the ability. A pending offer stores its structured trigger index. Monster main-action event kind is `main` and villain actions remain `villain`. Areas use the caster's side to interpret `enemy` and `ally` on entry and recurring ticks. An unrestricted creature area can still affect the caster. Authored effects that explicitly target self continue to do so.
