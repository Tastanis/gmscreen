# Ability Automation — Field & Hook Registry

Scene copy preparation remaps stored condition source/duration placement references
and mark source/target references, preserving ability IDs and rider definitions.
It drops condition instance/execution receipts so a future installed copy cannot
reuse the original encounter's turn receipts. External placement references reject
preparation. This pure helper does not yet install scenes or execute effects.

A flat reference of every value the JSON schema accepts, every runtime hook, and every feature with its current implementation status. Update this when you add anything new — the LLM author reads this list to know what exists without having to grep the code.

For *how* to write JSON, see `AUTHORING.md`. This file is `what is supported`.

## Shared action hooks

| JSON field | Supported values and behavior |
|---|---|
| Target distance or count, teleport distance, trigger proximity | A literal integer or a reference with `source` of `attribute`, `abilityRange`, `level`, `currentResource`, `victories`, `rollTotal`, `rollTier` or `triggerAmount`. The first two take a `name`. Attribute accepts `Strongest`. Integer modifiers are `multiply`, `add`, `min` and `max`. |
| `spend.allCurrent`, `spend.perSpentCap` | Request the positive current pool, even for a hero allowed to go into debt. A declared override never changes the pool. With `perSpent`, cap the number of effect units using a number or sum of references, e.g. `[{"source":"level"},{"source":"attribute","name":"Strongest"}]`. Psychic Blast asks once before the roll. Each target’s tier applies its own cap. Canceling before the dice refunds an actual payment. |
| `target.eligible[]` | Alternative sets of required facts. Facts include `kind` (creature or object), `relation` (self, ally or enemy), `condition`, `role`, `casterSizeOrSmaller` and `maxSizeFrom` with an attribute and minimum score. |
| `teleport.rangeOrigin`, `teleport.previewTargets` | Measure from self or a named target or area. Preview uses a numeric `within` and a target `predicate`. |
| `powerRoll.targetTiers`, `rollMode`, `allowCritical`, `oncePerRoll` | Per-target outcomes on shared dice, individually rolled targets when specified, critical eligibility and tier-keyed effects once per roll. A shared roll emits one `powerRoll` event carrying `targetResults[]` (`id`, `total`, `tier`, `edge`, `bane` per target); a trigger filter on `tier`, `minTotal` or `maxTotal` reads the watcher’s own row, or the rows of its `targetWhose` targets, and the shared values when neither is among them. Each row’s effects, wrapped ones included, go to that row’s target only. A `spend` inside the tiers is asked and charged once per roll. A roll with no targets still opens and says so in chat. |
| `automation.maintenance` | Positive `cost`, mode of `extend`, `repeat`, `targets` or `steps`, and optional reuse `action`. Successful opening uses emit `maintenanceCastResolved` with a cast ID. Linked zones, target markings and upkeep belong to that instance. |

A maintenance plan can set `breakOnTurnDamage` to a numeric threshold or action-value reference. A turn’s cumulative damage prompts only for instances that have reached their threshold.

[Authoring examples](../../ai-reference/vtt-json/elementalist-shared-hooks.json)

## Shared resolution and board effects

On a reaction, `match.filter.withinSquares` measures to the source by default.
Set `rangeToTarget: true` for distance to the victim, including a range based on
a characteristic. A damage watch can require every tag in `keywordsAll` or any
one of `keywordsAny`. Use `reduceTriggeringDamage` with a numeric `amount` or
an action number to return at most the damage actually taken. For a redirected
strike, `replacement: "self"` names the reactor and `halfOnRedirect: true`
reminds the table to halve the replay against that reactor. It leaves later
strikes untouched.

For a forced movement reaction, `rangeAtStart: true` checks distance to the
moved token's previous square when known. This includes a hand-dragged slide
or push. `targetStamina: "alreadyWinded"` handles damage outside a new winded
or dying threshold. `"notDying"` checks the resulting Stamina. Explicit
`usesTriggeredAction: false` leaves the triggered action free even if the
card is shown with an older action label.

Use these fields in source recipes. The schema, runner and board callbacks are
shared by all classes. A missing actor, canceled picker or uncertain save is
never permission to replay an ability against the caster. Keep narrative
choices and uncertain map facts visible to the table.

| JSON | How the VTT resolves it |
|---|---|
| `abilityTest.choose`, `assist.{tier1,tier2,tier3}` | Pick a characteristic and optional skill. Assist targets another creature and suggests the tier’s modifier on its next matching test. Leaving the chip off keeps it available. See Make or Assist a Test in `universal-actions.json`. |
| `moveThenStrike` | Use `distance` (squares or `speed`), `keyword`, `straightLine` and `avoidDifficultTerrain`. After movement, a turn flag offers the strike again without another main action. Any cost on the chosen attack still applies. |
| `choice.fromHero`, `branch` | `classTrack` matches an option ID. A missing track or level prompts once for that use. |
| `choose.perTarget`, `ask: "target"`, `asActor` | For two to eight options, send labels to each owner and resolve the returned option's cards on the asking page. The GM can take over. `asActor` uses each target's own statistics. `uniquePerRoll` prevents repeating a choice in one roll. |
| Option `cost`, `target.extraCost` | Price a choice or set `{after, amount, resource: "Malice"}` on a token picker. Cancel before resolution to release the provisional spend. |
| `target.eligible[].grounded`, `trigger.armAfter` | Filter by ground contact, or wait for a specific setup card to complete before registering a watch. |
| `trigger.trackStrike`, `answerStrike` | On a `targeted` trigger link the target’s strike ID. Use `mode` of `half`, `bane` or `redirect`. An early reaction changes the incoming hit. A late reaction uses that hit’s recorded regular and temporary losses. Redirection leaves the new attack to the table. |
| `catchFall` | Use the `fall` trigger. Only the falling creature and a catcher it landed on can recover recorded fall damage. The GM handles prone, broken terrain and other consequences. |
| `copyStrike` | Supply `attribute`, `damageType` and `maxCost`. Resolve visible catalog strikes in this round’s log via `api/v2/recorded-strikes.php`. No unrecorded, custom or recursive copies. |
| `chooseForm.kits` | Map a kit ID to animal name. Use library art when available, a marker otherwise. True form clears the override. For an optional shift to animal or hybrid only, set `keepCurrent: true`. |
| `condition.riders[].when: "actionUsed"` | Require `actionKind` or a stable `actionId`. The bearer takes the listed effects once per committed use. The same rider can suggest a roll `modifier`. Removing the condition ends both. |
| `condition.riders[].when: "move"` | Listen on the bearer only. Use `includeForced: true` to include pushes, pulls and slides. `damage.perSquare` uses the distance actually moved. Teleports and fully resisted movement do nothing. |
| `spend.perSpent: "dice"` | Scale the number of dice on damage, including inside an `ifTarget` branch. Apply the flat amount, characteristic and defenses once. |
| `loseStamina` | `amount` or `amountDice` removes regular Stamina. Temporary Stamina and damage reactions are unaffected. |
| `restoreFallen.eligible[]` | Supply monster `id` and `max`. The GM selects fallen tokens and destinations before a single placement write. The restored tokens keep their own actions. |
| `summon.copySource` | Specify `abilities`, `stamina`, `swap`, `halfDamage` and `removeOnDamage` or request a harmless `decoy`. Put `count`, `within` and `lasts` on the summon. For a distinct creature use a named summon profile in `universal-actions.json`. The token runs its commands and the summoner pays. |
| `forcedMovement.towardOrigin`, `shiftIntoVacated` | Use the supplied origin for a slide, or offer a follow-up shift into the footprint just vacated after confirmed movement. The movement passive `stopAdjacentShifts` warns when a shift continues past an adjacent square. |
| `linkPortals` | `within` sets the range. `extendAtTurnStart` offers another opening. An eligible crossing offers an exit. A completed collision remains for GM review. |
| `breakTerrain.beforeFall`, `unreducedTier` | Resolve the nested roll on an eligible breakable floor. Carry full-height damage into fall review on the configured tier. |
| `wallRule` on a wall | `passAllies`, `clearOccupied`, `untilDying` and `untilEncounterEnd` control movement, creation and expiry. `onAdjacent` and `onForcedContact` use `attribute`, `level`, `condition` and `duration: "saveEnds"`. See Wall of Ice. |
| `requestedTest.zones`, `persistent` | A zone can use `center`, `applyOnCreate`, `affects`, `excludeCaster`, `excludeMonsterIds` or `departureCube`. `moveArea.tag` and `count` select existing areas. Tracking an area never grants sight of hidden tokens. |
| `aura.marker`, `excludeCaster`, `occupants` | Track a visible radius, omit the source or apply standing `concealed` and `saveBonus` effects. `ifBelow` gates a save bonus. `auraSize.until` can limit a size increase to next turn start. |
| `damage.onZero`, `heal.excessToTemp`, `setStamina` | Run the first list on a drop to zero. Convert surplus healing into temporary Stamina when requested. Use `revive: true` with a positive `to` value for exact restoration, or `lowerMultiple` for a downward step. |
| `condition.tether`, damage filters, timed riders | A tether has `key`, `range` and optional `exclusive`. Defenses support `onlyUntyped`, `exceptDamageTypes` and `untilDealsDamage`. A rider’s `when` can be `roundStart` or `roundEnd`. `objectWhen` selects a separate boundary for objects. |
| `buff` | `appliesTo` includes `allRolls` and `resistanceTests`. Use `unlessTaunting`, `againstSource` for own rolls, or `bySourceOrMonsters` for incoming rolls from the source and selected monster IDs. |
| `resourceGain`, `counterRules` | `who: "target"` with `split: true` and `maxEach` divides a positive amount. Token counters can supply turn offers, expiry and reset rules. The GM decides whether environmental requirements such as moonlight apply. |
| `counterRules[].ownerTurn`, `eachTurnEnd` | The source counter offers an extra action from `actions` on its own turn. At each turn end, a creature with at least `min` of `counter` can add `amount` once. Set the source counter’s `resetAt` to `combatEnd` for encounter duration. See Moonfall in `universal-actions.json`. Prompt text states the GM ruling. Await `changeCounter` before using the new value. The board recalculates from the saved token if another counter or extra action changed during the save. |
| `freeStrike.each`, `freeStrike.then`, `note.eligibleTurns` | Grant one attack per selected creature or follow a locally resolved attack on its actual target. `team` or `targets` in the note lists eligible turns in chat. Only the GM changes the tracker. |

For library-only monster repairs see
[`hooks/monster-automation.md`](../../ai-reference/hooks/monster-automation.md).
Use `__tests__/universal-workflows.test.mjs` for examples that exercise complete
cards, cancellation and payment with disposable actors.

## Normalization metadata

### Power-roll execution and board modifiers

Active automatic edges and banes accumulate, capped at two on each side before
cancellation. High ground compares the grounded caster's feet with the top of
the target's full space, using confirmed terrain/floor/cube support heights;
caster size does not grant High ground. A Prone target grants an edge to melee
abilities, not ranged strikes. Prone attackers take a bane on strikes.

The roll popup allows one pending roll/chat operation at a time. A rejected
operation stops and cleans up the ability chain instead of leaving its popup
promise pending. Closing during a pending operation prevents later continuation;
it never retries a possibly accepted write or rolls/effects again automatically.
Launching or canceling a free ability before picking targets does not mark its
turn action used. The first actual roll, confirmed positive cost, or mechanical
effect attempt dispatches `actionUsed` once; later cancellation or an uncertain
partial effect does not undo or replay that mark. Requested-test flows retain
their existing deferred mark/refund boundary. The VTT action-use event adapter
still sends its existing asynchronous board update without awaiting a separate
canonical action-mark acknowledgment; this change does not claim that transport
has been upgraded.
When a use that went off has finished, the runner dispatches `actionResolved`
once, after everything else: `{ actorId, actionId, actionName, actionKind,
rolledWith }`, where `actionKind` is the ability's own kind (a granted main
action is still `main`) and `rolledWith` lists the characteristic each accepted
roll was made with. It is not a trigger event a recipe can listen for; the board
applies "after it is resolved" rules there (bleeding, `bleeding-rules.js`). A
requested test says the same for each creature it was rolled for (`test: true`).
Token multi-pick, optional and custom prompts use the board's existing target
prompt exclusively, including Done/cancel controls; the runner does not place
a second overlapping target popup over it.

### VTT template ownership

Temporary measurement templates record the authenticated author. Players can edit
and remove their own temporary templates; older ownerless templates remain
GM-managed. Board structures created by the permanent-wall callback carry VTT
runtime metadata `persistent: true`: after creation only the GM can edit/remove
them. This is board storage metadata, not a new authored ability JSON field.
Placement-owned persistent zones and their existing explicit End controls remain
separate from the measurement-template lifecycle.

Unknown properties are ignored by the runtime but preserved in a single `_extra` object on the corresponding automation, card, effect, choice option, modifier, passive, or usage-limit node. `_extra` is reserved and is never itself collected as an unknown property. Legacy nested `_extra._extra...` chains are flattened during normalization; distinct fields survive, and the value closest to the real schema node wins if malformed layers repeat the same key. Repeated normalization is idempotent.

---

## Block types — `cards[].type`

| type | Implementation |
|---|---|
| `target` | Full |
| `powerRoll` | Full. Supports `flatBonus` (literal roll bonus that bypasses attribute lookup — monster-friendly), `whenWinded` overrides (see Universal Modifiers), and the runtime surge button that spends up to three caster surges for damage equal to the highest characteristic per surge on the first damage effect from the accepted roll; a multi-target effect asks which single target receives that bonus. PC-hosted rolls refresh the live sheet surge count before opening; available and armed states are visually distinct, including in the Diablo skin. |
| `requestedTest` | Full on the VTT. Sends an ability-score test to the selected token's linked player, or to an online GM when no linked owner is available, and falls back to the ability user. The remote roller gets the normal power-roll UI using the target token's stats. `rollMode` is `individual`, `singleHighest`, or `groupByAttribute`. The initiating ability pauses until all accepted tiers return. Closing any test cancels the whole batch; tracked resource, malice, and triggered-action use are refunded. Put this card before all state-changing cards. |
| `effect` | Full. Supports `whenWinded` overrides (see Universal Modifiers). |
| `trigger` | Schema + registration against `AbilityTriggerBus`. PC trigger actions in the Triggers list are always-on once that character token is present in the active VTT scene; opening the character summary is not required. Authored `match` config fires the blue `!` overlay when its event/filter matches; click to resolve with the captured event payload. Direct-clicking the trigger ability in the tray resolves the post-trigger cards manually even when no event payload was captured. `autoResolve:true` immediately runs the trigger block's own `effects` instead of showing the ready overlay; it uses the limited ongoing-effect subset documented in AUTHORING.md and schema validation warns on unsupported effects. Trigger cards embedded in PC main actions/maneuvers execute in card order, register as free delayed riders, and survive normal sheet/damage trigger refreshes. No structured `match` -> chat reminder fallback. |
| `persistent` | Schema + registration as a board-side persistent zone. Requires a preceding area `target` block so the zone has a footprint. Ticks at owner's `tickAt` (startOfTurn or endOfTurn): deducts upkeep from owner's heroic resource, applies effects to every creature inside the zone footprint. `expiresAt` / `expires` (owner turn, `endOfRound`, `endOfEncounter`, or a lifetime) mark the zone `endDue`; the Director's page asks Remove / Keep (`askBeforeEnd: false` removes at once). Combat end asks the same for the active scene. Unpaid upkeep still ends it. `label`, `difficultTerrain` (→ `terrainCost`, merged into terrain zones by `abilityTerrainZones` for movement cost), `tag` (seen by `ifZone`). Saved on the caster's `persistentZones`. |
| `branch` | Full. Evaluates a `condition` and runs either nested `then` cards or nested `else` cards before continuing through top-level `cards`. Supports nested target, powerRoll, effect, persistent, and further branch cards. |
| `choice` | Full. Prompts for one option, stores the selected option for the execution, can replace execution keywords, and runs the selected option's nested cards. Leading choice cards run before `actionUsed` trigger fan-out and feature-modifier matching. |

## Universal modifiers (apply to any actor — PC or monster)

| Modifier | Status | Notes |
|---|---|---|
| `usageLimit` | Full | Optional top-level object checked before resource spend or `startTurn` effects. Supports `scope: "round" | "turn" | "encounter"`, `key`, `target: "self"`, and optional `message`. Use `{ "scope": "round", "key": "hesitation-is-weakness", "target": "self" }` for once-per-round abilities. |
| `powerRoll.flatBonus` | Full | Integer. When present, runner uses this as the roll bonus and ignores `attribute`-based stat lookup. PCs typically omit (let attribute resolve); monsters typically set it to a literal value. PC paths untouched when omitted. |
| `whenWinded` (on `powerRoll`) | Full | Sub-object with `bonus`, `flatBonus`, `attribute`, `target`, or `tiers` overrides. Shallow-merged over the base block when the actor's current HP/stamina ≤ floor(max/2). |
| `whenWinded` (on `effect`) | Full | Sub-object with `effects` and/or `target` overrides. The override `effects` array fully replaces the base when actor is winded. |
| `effect.target` | Full | Optional string or string array on any effect. Routes that effect to a named target group, or merged target groups, instead of the parent block's target. |

## Monster-specific runtime behavior

The monster ability tray + `window.MonsterAbilityRunner.start()` add the following layer on top of the runner:

| Behavior | When | Effect |
|---|---|---|
| Malice auto-spend | `category` is `villain_action`, `malice`, or a Malice-costed `triggered_action` | Reads cost from `ability.resource_cost` (first integer), calls `window.MaliceTracker.spend(cost)`. Confirm dialog if pool is short. Reservations and cancellation refunds use the actual debit, so confirming a cost above the pool cannot create Malice on cancellation. An empty pool has no debit or refundable reservation. Triggered actions with no numeric Malice cost spend nothing. |
| Trigger auto-arming | placement in active scene | Every monster trigger block with a structured `match` registers on the trigger bus automatically (all categories; listener id `placementId:category:abilityName`). Player clients register enemy monsters' triggers from the stripped `monsterTriggerHooks` placement field, so events fired on the acting client still mark the monster's trigger ready. |
| Triggered-action confirm | `category` is `triggered_action` | GM-clickable launcher fires a confirm dialog before invoking the runner. Ready triggers resolve with the captured event payload; manual fires pass `manualTriggerResolution` so trigger-card effects execute instead of arm-only. |
| Triggered-action consumption | non-free `triggered_action` resolves | `consumeTriggeredAction` marks the token's triggered action used this round. A `resource_cost` containing "free" marks the listener free-triggered (exempt from the once-per-round gate). |
| `getAttributeBonus` reads monster stats | fallback | Monsters should use `flatBonus` for authored power rolls. If a monster automation uses `attribute` or damage `attribute`, the runner currently resolves it from the monster's Might/Agility/Reason/Intuition/Presence fields. |
| Literal monster potency | monster stat block prints `M<2`, etc. | Set potency `threshold` to that integer. Legacy numeric `target` is normalized to `threshold`. |
| `isWinded()` | always | Derives from `placement.hp <= floor(placement.maxHp / 2)`. |
| Visibility gate | tray/panel open | `window.canViewMonster(placement)` — GM or `team === 'ally'`. Enemy monster sheets remain GM-only. |

## Effect kinds — `effect.kind` (used inside `tier.effects`, `effect.effects`, `trigger.effects`, `persistent.effects`, `potency.onFail`, `spend.effects`)

| kind | Status | Runtime behavior |
|---|---|---|
| `damage` | Full | Applies via board, supports immunity/vulnerability on PC sheets, monster stat-block weakness/immunity, and temporary `damageWeakness` / `damageImmunity` conditions. Fields: `amount`, optional `amountDice` (`"1d6"`), optional `attribute`, optional `multiplier` (int, default 1 — multiplies the attribute bonus only, e.g. `attribute:"P", multiplier:2` = "twice your Presence score"; ignored without an attribute), optional `markBonusDice` + `markPredicate`, optional `damageType`, optional `amountFrom` (scales the captured trigger value into the amount sum — see Trigger value sources), optional `raw` (bool — when true this damage ignores feature modifiers: no `damageBonus`, no `damageType` override. Use for self-inflicted strained backlash and other flat damage that should not ride the ability's buffs). |
| `condition` | Full | Applies via board condition tracker (save-ends durations integrate with token tracker). Optional `riders[]` attach bounded `turnStart`/`turnEnd` effects to the exact persisted condition instance. |
| `forcedMovement` (`push`) | Full | Push works end-to-end (board preview, collisions) |
| `forcedMovement` restrained | Warning only | A restrained target shows a "normally can't be force moved" banner and the move picker still opens. `ignoreRestrained: true` (the dwarf rule) skips the banner. Forced movement never ends restrained. |
| `forcedMovement` (`pull`) | Full | Legal cells strictly nearer to caster, monotonic-toward-source path |
| `forcedMovement` (`slide`) | Full | Any cell within Chebyshev distance, no source-distance constraint |
| `forcedMovement` (`vertical*`) | Partial | Falls through to horizontal push/pull/slide. Z-axis not modeled |
| `freeStrike` `autoTarget` | Full | With `asPowerRoll`: `"autoTarget": "eventSource"` aims the strike at whoever caused the trigger being resolved, with no target to pick ("a free strike against a creature who damaged you"). Falls back to the picker when it cannot be told who that was. |
| `amendForcedMovement` | Full | Adds squares (`distance`, or `attribute` × `multiplier`) to the forced move the target was just given, as the board wrote it down on the creature (`placement.lastForcedMove`: squares asked for, Stability, start square, who moved it). One total, Stability taken off once, less what was already moved; whoever made the move places the rest (their page, else the Director's). Optional `spend { resource, amount, multiplier, prompt }` multiplies the squares. Only in the turn the move was made; with no move to add to, the squares are placed as their own `fallbackVerb` (slide) and the chat line says so. Explosive Assistance. |
| `forcedMovement` attribute scaling | Full | Optional `attribute` (M/A/R/I/P or full name) + `multiplier` (default 1). Total distance = `distance` + (attribute bonus × multiplier), e.g. `{ distance:0, attribute:"Reason", multiplier:2 }` = twice Reason. Resolves to flat `distance` when no character context is bound. |
| `shift` | Full | Voluntary caster movement. Opens a slide-style picker for the caster, supports `distance: "speed"` and shared `pool` keys so split shifts can spend from one total movement allowance. |
| `potency` | Full | Calls `checkPotency`, runs `onFail` effects on failed targets. Use `level` (`weak`/`average`/`strong`) for caster-derived thresholds or numeric `threshold` for a literal monster stat-block value. |
| `spend` | Full | PC runner checks and spends the caster's heroic resource before prompting/running nested effects. Fixed spends skip the prompt if the resource is missing or insufficient. `maxAmount` supports variable spends through a draggable VTT modal with stepper buttons. **Monster behavior:** the monster runtime context does not provide `spendHeroicResource`, so a monster `spend` card currently falls through to a native `confirm()` dialog (no heroic pool is tracked). Treat `spend` as PC-only; for monsters prefer `note`. |
| `heal` | Full | Flat `amount` heals via board heal path (capped at max). Optional `attribute` adds the caster's attribute bonus, optional `amountFrom` adds a scaled trigger value (see Trigger value sources); both stack with `amount`. `recoveries` spends recoveries and heals by recovery value x N. Default recovery source is the healed target; set `recoverySource: "self"` (aliases: `"source"`, `"caster"`) to spend/read the caster's recovery value while healing another target. PC recovery spends decrement `hero.vitals.currentRecoveries`. If the recovery source sheet cannot be resolved, the runtime falls back to a chat reminder. **Monster behavior:** flat `amount` heals work fine. `recoveries` acts on the chosen recovery source sheet via `spendRecoveryForTarget` (passed through to monsters), so monster abilities can heal/drain PC target recoveries when the source is a PC target; monster-as-source recoveries still skip because monsters have no recovery pool. |
| `temporaryStamina` | Full | Applies via board heal path with overage allowed (over-max shows as temp). Also accepts optional `attribute` and `amountFrom` (same as `heal`). |
| `teleport` | Full | Reuses the slide-shaped destination picker; the final computed range is displayed prominently and the teleport-colored legal-cell highlight covers any cell within Chebyshev distance. Supports embedded `spend` to increase distance before the picker opens. Use `target: "self"` for caster teleports; an unscoped teleport on a sheet action targeted at `Self` safely resolves to the caster instead of a triggering attacker. No stability or size penalty. Clicking an occupied cell still routes through the slide-style collision path — pick an empty cell to follow the rules. The square left and the square landed in (read with `getPlacementById` before and after) are kept for a later target block with `near: { teleport: true }` (Burning Ash, November 10, 2026). |
| `swap` | Full | One confirmed V2 batch exchanges caster/target columns, rows and floors. Failure rejects before success/zone callbacks. Non-equal sizes remain allowed (GM corrects manually). Forced movement; no walking triggers. |
| `abilityTest` | Full | Opens the standard 2d10 roll modal for a non-damaging test. Supports `label`, `attribute`, `skill`, `bonus`, `rollFormula`, and `text`. Matching trained skills add +2 plus any extra sheet skill bonus; if `skill` is omitted, the runner tries to match the skill from `label`. The table interprets success; pair with `ifPrompt` for follow-up automation. |
| `freeStrike` | Full | "By" entity defaults to the most recent target group's first member (the creature being told to free-strike). PCs roll `2d10 + max(M, A)`. Monsters use their stat-block `free_strike` value when present, otherwise fall back to M/A attributes. Prompts for the "against" target via the standard picker, with the by-entity as source, shows a draggable VTT target prompt, and applies damage through the normal automation damage path. Set `asPowerRoll: true` for PC self-strikes that should use the standard power-roll modal and roll suggestions instead of the board-side quick roll. |
| `cascade` | Chat reminder | Posts message; manual. To run another named ability automatically, use `useAbility`. |
| `resourceGain` | Full | Mutates the caster's own `hero.resource.value` on their sheet. If the JSON names a specific resource and the caster's resource bar has a different title, falls back to a chat reminder. Floors at 0. **Monster behavior:** the monster context omits `applyResourceGain`, so this posts a manual chat reminder — monsters have no heroic resource bar. |
| `surgeGain` | Full | Mutates `hero.surges` on each PC target's character sheet via VTT surge sync. Surges are separate from heroic resources. Floors at 0. **Monster behavior:** the monster context passes `applySurgeGain` through (phase 1, October 2026), so a monster or retainer ability gives the PC targets their surges. |
| `ifKeyword` | Full | Branches based on ability's `keywords`. `then` runs on match, `else` on miss |
| `ifStrained` | Full | Branches on whether the caster's heroic resource value is below 0. `then` runs when strained, `else` runs when not. |
| `ifPrompt` | Full | Opens a yes-no VTT popup and runs `then` on yes or `else` on no. Supports `question`, optional `yesLabel`/`noLabel`, optional branch `target`, and `{target}` substitution from the current target group. Use when a rules condition cannot be inspected automatically. `"ask": "target"` sends the question to each target's own player (the Director for a creature with no player) through the `askTokenOwner` host callback and applies the branch to each target by its own answer; the clicker sees a waiting notice with "Answer it myself". Without the callback, or without `ask`, the clicker is asked. |
| `ifMark` | Full | Branches on Judgment/mark predicates such as `targetJudgedBySelf`, `targetJudgedByAny`, and `actorIsMyJudgedTarget`. |
| `applyMark` | Full | Applies source-owned `judgment` marks. Recasting transfers the caster's mark; a newer censor judging the same target overwrites the old source. Current monster runner passes this hook through too, but monster authoring should usually prefer `note` unless intentionally using shared mark state. |
| `endMark` | Full | Clears the caster's current mark or a mark on a target. Used for willingly ending Judgment. Current monster runner passes this hook through too, but monster authoring should usually prefer `note` unless intentionally using shared mark state. |
| `ifScopedFlag` | Full | Branches on round/turn/encounter scoped source-target flags. Used for first-time-this-round rules. |
| `setScopedFlag` | Full | Sets a scoped source-target flag. Round flags reset at new round; all flags clear at encounter end. |
| `ifDistance` | Full | Branches on the maximum of occupied-square horizontal distance and floor-height difference via the `getDistanceBetween` host callback. This is range, not line of effect. `from`/`to` endpoints: `self`, `source`/`eventSource`, `eventTarget`, `target`, or a named group. `min`/`max` form the square band (`max:1` = adjacent). Evaluates false (runs `else`) when either token has no placement or no board callback is present. |
| `ifZone` | Full | Branches on the tagged terrain zone a token stands in, via the `getZoneTags` host callback. `tag` or `tags` (any of), optional `adjacent: true` for "in or adjacent to", `who` (`target` default, checked per target; or `self`), optional `target` group and `question`. Each target receives the branch that fits it. When the host returns `null` (no zones on the scene, or no callback) the user is asked once, like `ifPrompt`. |
| `ifTarget` | Full | Per-target check read from the token through `getPlacementById`: `condition` (any of; custom "other" conditions by name; `conditionFrom:"self"` = applied by the user), `sizeMax`/`sizeMin` (1T=1, 1S, 1M, 1L, 2=5...; bare 1 as a limit = any size 1; one-square hero tokens = 1M), `sizeVsSelf`, `stabilityMax`/`stabilityMin` (monster stat block), `stamina` (`winded`/`notWinded`/`full`/`belowFull`/`dying`), `keyword`/`notKeyword` (monster role/types/name). Facts the board can't give are asked once through the yes/no prompt. `then` runs on passing targets, `else` on the rest; `who:"self"` checks the user and the whole group follows. |
| `move` | Full | Moves each target (none: the user): `verb` shift/move/teleport, `distance` N/`speed`/`halfSpeed` (+`bonus`; speed from `getSpeed` = sheet/stat block + captain + movement rules). Non-heroes: `forceMove` with the target as its own source (the own-move picker; `walkKind` walk for move, so opportunity attacks can fire; shift for shift). Heroes (other than the user, `isHeroPlacement`): `requestHeroMove` puts `pendingMove` on each token; whoever can move it gets a popup (Shift/Move opens the own-move picker with its reach, Skip); the runner waits until each is done or the user stops waiting. `then` runs on those that moved. `heroesMove:false` skips the popups. |
| `grantAction` | Full | Chat reminder: "X gets {grant}. {text}". |
| `land` | Full | `landToken` callback: `movementMode: ground` (server records the fall; fall review). |
| `useAbility` | Full | Runs a named ability (`getAbility`: monster stat block, hero sheet cache; `"signature"` = keywords/text say signature, else first action) inside the current run: `who` self/target (the target becomes the user for it), `times`, `edge` (±), `sameTargets` (target cards take this ability's targets). Trigger cards are skipped. No cost. |
| `counter` | Full | Changes a token counter through `changeCounter`: `name`, `op` add/spend/set, `amount`/`amountDice`, optional `min`/`max` (else the passive's, else 0 / none). No targets: the user. Allowed in `autoResolve` triggers. |
| `ifCounter` | Full | `name`, `min`/`max` band; `who` self (whole group follows) or target (per target); reads `getCounter`. |
| `buff` | Full | Timed roll bonus. Runner applies a `hiddenEffect` condition with `shown:true` (label on the token, FX list with x) and rider `{ type:"rollBuff", modifier?, damageBonus?, potencyBonus?, side?, appliesTo, consume }`; `appliesTo` strikes/melee/ranged/tests/abilityRolls maps to keyword/rollEvent filters; `consume` nextRoll → `nextMatchingRoll`, duration → `manual`. The board suggests one default-on chip per bonus (edge/bane, `damage` +N, `potency` +N) for the bearer's rolls, or for rolls against the bearer with `side:"against"`. On accept, active `damage` chips add to the tier's first non-raw damage effect, `potency` chips go to `checkPotency` as `thresholdBonus`; the condition is consumed once (refs de-duplicated, removed highest index first). |
| `maliceGain` | Full | `amount` (default 1) or `amountDice`; adds to the Director's Malice through the `gainMalice` host callback (`MaliceTracker.add`, GM only) and chat says "+N Malice (now X)". Non-GM clients and hosts without the callback post a reminder. Allowed in `autoResolve` triggers (the board's ongoing-effect path adds it once, GM only). |
| `loseRecoveries` | Full | `amount` (default 1) or `amountDice`; spends the target's Recoveries through `spendRecoveryForTarget` with no heal. Monsters have no pool: the host skips and chat says so. |
| `endCondition` | Full | Ends conditions on each target through the `removeCondition` host callback: optional `condition` names, `duration` (`any`/`saveEnds`/`endOfTurn`/`endOfEncounter`), `count` (default 1), `pick` (`choose` asks which when there are more than `count`; `all`). Never offers hidden effects or dying. Without the callback, a chat reminder. |
| `persistent` / `aura` occupant turn end | Full | Zones: `onOccupantTurnEnd` (runs after the owner's end-of-turn tick, before the zone can expire). Auras: `occupantTurnEnd`. Next to the existing start-of-turn ones. |
| `ifRoll` | Full | Branches on this ability's accepted power roll: `edge` (`edge`/`doubleEdge`/`anyEdge`/`bane`/`doubleBane`/`anyBane`/`none`, net after cancelling), `critical:true` (natural 19-20 on 2d10), `tier`. Takes `else` when there is no accepted roll yet. |
| `halveTriggeringDamage` | Full | Use after a structured `trigger` matching `damage`. `rounding` (`up`/`down`) sets the damage the target keeps. A confirmed hit records regular and temporary Stamina separately. A delayed response uses the original split and subsequent damage. Ambiguous or missing receipts require review. |
| `floatingText` | Full | Shows the VTT's giant centered floating text banner. Fields: `text` (required), `audience` (`"all"` default, or `"self"` for local browser only), `tone` (`"danger"`, `"gold"`, `"ally"`, `"neutral"`), optional `durationMs`. `"all"` syncs through combat state so other connected clients display the same banner. |
| `startTurn` | Full | Requests that the resolved target (usually `target:"self"`) start a combat turn. Fields: `target` (`"self"` default), `condition` (`"enemyPickNoActive"` default for Hesitation-style turn stealing, `"pickPhase"`, or `"any"`), `confirmOnInvalid` (default true), optional `invalidMessage`. The runner preflights this before action cost spend. `enemyPickNoActive` accepts either team's open pick phase and blocks without spending while another combatant has an active turn. |
| `aura` | Full | Switches a token aura on (`enabled:true`, default) or off (`enabled:false`) on the caster's token (`target:"self"`, default) or the resolved targets (`target:"target"`). `radius` is clamped 1-20 squares (Chebyshev/square). Optional `color` (hex). Auras can carry `affects`, `triggers`, `effects`, and `expires`; the VTT stores those rules on the token aura, moves the aura with the token, and checks live occupants when timing/occupancy triggers (`turnStart`, `turnEnd`, `roundStart`, `roundEnd`, `combatStart`, `combatEnd`, `enter`, `occupantTurnStart`) or event-bus triggers such as `actionUsed`, `damage`, and `powerRoll` fire. Multiple automated auras can coexist on one token and are toggled separately from token right-click settings. Supported aura tick effects: `damage`, `heal`, `temporaryStamina`, `surgeGain`, `condition`, `ifMark`, `floatingText`, `note`, and `other`. Falls back to a chat reminder if the runtime has no token (e.g. Hero Sheet preview). |
| `note` | Full | Posts text to chat |
| `other` | Chat reminder | Posts text to chat |

### Resistance bypass and two-sided potency

- `damage.ignoreImmunity` accepts `true` (or `"all"`) to ignore all matching damage immunity, or a non-negative integer to ignore up to that many immunity points. Weakness still applies, and the authored `damageType` is preserved for triggers, ongoing riders, and chat.
- `forcedMovement.ignoreStability` accepts `true` (or `"all"`) to ignore all target Stability, or a non-negative integer to ignore that many Stability points. Size resistance remains separate and still applies.
- `potency.onResist` is the optional opposite branch to `onFail`. Potency evaluates each target independently: `onFail` runs when the target's attribute is below the threshold; `onResist` runs when it equals or exceeds the threshold. This allows a single movement picker per target, such as slide 8 on `M<2` and slide 5 otherwise.

## Damage types — `damage.damageType`

`untyped`, `acid`, `cold`, `corruption`, `fire`, `holy`, `lightning`, `poison`, `psychic`, `sonic`

### Character resource switches

The character resource card has an **Edge costs 1 less (Shadow)** switch
(`hero.resource.discountOnPowerRollEdge`). This is sheet configuration, not an
ability-automation JSON field. When enabled, a paid heroic ability that
accepts at least one power roll with a net edge or double edge receives one
resource back after resolution. It refunds at most once per ability use and
does not refund a canceled or unaccepted roll, a normal or bane roll, or an
ability whose cost hook spent nothing.

## Conditions — `condition.name`

`bleeding`, `dazed`, `dying`, `frightened`, `grabbed`, `hidden`, `invisible`, `concealed`, `hiddenEffect`, `prone`, `restrained`, `slowed`, `taunted`, `unconscious`, `weakened`, `damageWeakness`, `damageImmunity`, `other`

When `name === "other"`, supply `text` describing the homebrew condition.

`damageWeakness` and `damageImmunity` carry numeric riders: `amount` (int, required) and `damageType` (string, optional). Stored on the placement; read by `getAutomationDamageAdjustment` when computing adjusted damage. Empty / "untyped" `damageType` matches every type. `amount: "all"` = immune to all of it; `stacks: true` adds to the highest instead of competing (`pickDefense` in automation-resistance.js: highest wins, weakness first). `invisible`: `isInvisibleToViewer` keeps it off other players' boards (2D and 3D; client side), faded for the Director and owner; `invisible` / `concealed` give a ticked bane on strikes against it (`bane-concealed-<id>` in power-roll-suggestions.js). The VTT character/monster condition sidebar and token settings list render these with readable labels such as `Fire weakness 5` and keep the remove button available.

Automated conditions store the applying token as `sourceId` plus `sourceName` when available. Source-linked rules use that metadata: taunted/grabbed creatures are penalized when the roll targets someone other than the source, and frightened applies the correct source/target edge or bane.

Ordinary conditions may carry persistent `riders: [{ id, when, target, effects }]`. Supported timings are `turnStart` and `turnEnd`; targets are `bearer` and `source`; supported effects are `damage`, `heal`, `temporaryStamina`, `surgeGain`, `condition`, `floatingText`, `note`, and `other`. Amounts may be flat or dice-based; interactive damage-type choices, attributes, recoveries, and captured values are rejected in riders. Each stored condition receives a stable `instanceId`, and `riderExecutions` records the last handled combat boundary per rider. The marker is persisted before effects run, so stale replay/reload cannot double-apply a boundary. The conservative network-failure case is a skipped effect, not duplicated damage. Removing the condition removes its riders.

`hiddenEffect` carries hidden ability-applied rider effects. It is not selectable in the normal condition picker and does not render as token condition text. It remains visible in the VTT character/monster sidebar with an `x` remove button and marks the token with a compact `FX` badge. Supported automatic rider type: `{ "type": "rollModifier", "modifier": "edge" | "bane" | "doubleEdge" | "doubleBane", "appliesTo": { ... }, "consume": "manual" | "nextMatchingRoll" }`.

Board-hosted power roll modals can show clickable suggested edges/banes from current VTT state through `getPowerRollSuggestions`. These are runtime hints; normal board hints are not automation JSON fields. High Ground, Flanking, and Cover are always visible as suggestion toggles; High ground defaults on when known elevations place the grounded actor fully above every selected target; uncertain footing or target altitude remains manual. Suggestions refresh before rolling and retain manual overrides for the current attack context. Flanking defaults on only for visible adjacent creatures on the same participating floor. Cover remains manual because line-of-effect obstruction is not modeled as a reliable roll predicate. Suggestion tooltips explain these boundaries. Additional board-derived suggestions include prone/restrained/unconscious targets, hidden attackers, weakened/restrained/prone attackers, and source-linked frightened/grabbed/taunted attackers when those facts are present in board state. Ability-applied `hiddenEffect` rollModifier riders also appear as default-on suggestions when their `appliesTo` filters match, and `consume: "nextMatchingRoll"` riders are removed after the accepted matching roll.

## Durations — `condition.duration`

`instantaneous`, `endOfTurn`, `saveEnds`, `endOfEncounter`, `untilDying`

(The token tracker handles save-ends and end-of-turn natively.)

## Forced-movement verbs — `forcedMovement.verb`

Floor height and shared openings determine aura reach, Stand Firm adjacency,
and opportunity-attack endpoint adjacency. Flanking retains its same-floor
opposite-side check. Disabled/deleted floors do not prove adjacency. Movement
between floors uses endpoint adjacency; no intermediate floor path is inferred.
The normal-move trigger retains levelId in both endpoint footprints. No new
authored ability JSON fields are needed.

Board persistence now resolves destination support (including holes) on the
server for position patches. Generic position patches bypass walking stair
triggers. The internal movement command's `movementKind`, path, and
`_floorTraversal` fields are runtime metadata, not authored ability JSON fields.
Tokens now have a manual Ground/Fly/Hover movement mode. Fly and Hover bypass
automatic stair/support changes; landing resolves support, and applying Prone,
Grabbed, Restrained, or Unconscious
ends ordinary flight but preserves hover. This is token runtime state, not an
authored ability JSON field or a new effect kind. Use `note`/`other` for grants or
loss of flight. Flight eligibility, other speed-zero effects, height, fall damage, and
vertical-distance automation remain manual.

Selected-token movement undo restores only position/floor/stair progress from a
server receipt and does not re-fire normal movement triggers. It does not reverse
damage, triggered ability effects, or resource spending. `_movementUndo` and
`undoRevision` are persistence metadata, not authored automation JSON.

`push`, `pull`, `slide`, `verticalPush`, `verticalPull`, `verticalSlide`

Forced-movement highlights account for target stability and size across PCs and monsters. The highlight is advisory only: the GM can still click any destination, including cells outside the legal highlight.

Target and area range visuals are also advisory. They default to the caster. A target block can set `rangeOrigin` to the `name` of an earlier token or area target block; the overlay then starts from the first selected token in that group or from the chosen area location. Missing references safely fall back to self. Numeric legacy `range` and optional `{ "selectionGuide": { "range": N, "form": "ranged" } }` normalize to the same overlay. `selectionGuide.enforce` is always false; clicking outside the visual is allowed.

Target blocks support optional `promptTitle` and `promptText` fields. These control the target-picker modal title/instructions and board status text, but they do not affect targeting legality or the effects that run later. When omitted, a target block immediately followed by an effect card that damages the same target group gets a generic damage prompt such as "Pick Enemy to Damage"; the later `damage` effect still controls amount, attribute, dice, and damage type. Token target blocks with custom or inferred prompt text use the board picker as the single visible prompt; optional picks expose `Skip` in that picker.

Token target blocks support `excludeGroups: ["groupName"]`, which prevents selecting a token already stored in one of those target groups. Use this for split-role abilities where the second prompted target must be different from the first.

Token target blocks support `near: { group, within, includeSelf? }` (splash). The runner lists the scene's tokens (`getActiveScenePlacements`), keeps those fitting `predicate` (team read from the token, relative to the user) within `within` squares (`getDistanceBetween`) of any member of `group`, skips hidden tokens and the group itself, and sends them as `preselectedIds` to `selectTarget`; the board pulses them. Each returned id toggles in or out; Done ends. With nobody fitting there is no picker. Inferred damage prompts don't apply to these blocks.

Multi-target token blocks always show the board picker. After the first target,
the next picker exposes **Done** and continues with the selected targets.
`count.mode: "upTo"` additionally exposes **Done** before the first selection,
allowing an empty target group. `count: "all"` (or `"each"`, or `{ mode: "all" }`) keeps
picking until **Done**.

## Target predicates — `target.predicate`

`creature`, `enemy`, `ally`, `object`, `creatureOrObject`, `self`, `selfOrAlly`, `selfAndAlly`

Prompts show `creatureOrObject`, `selfOrAlly` and `selfAndAlly` in words ("Pick 2 creatures or objects within 10"), through `AbilityAutomationPrimitives.targetPredicateWords(predicate, count)`. The other predicates are shown as written.

For effect resolution, `target: "self"` is a special target group resolved directly to the source token. It does not require a preceding target card.

## Distance forms — `target.distance.form`

`self`, `melee`, `ranged`, `meleeOrRanged`, `burst`, `aura`, `cube`, `line`, `wall`

## Area shapes — `target.shape` (when `mode: "area"`)

`cube`, `rectangle`, `burst`, `aura`, `line`, `wall`

## Attributes — `powerRoll.attribute` and `damage.attribute`

Long form (power roll): `Might`, `Agility`, `Reason`, `Intuition`, `Presence`, `Strongest`

Short form (damage `attribute` and potency `attribute`): `M`, `A`, `R`, `I`, `P`

## Damage types — `damage.damageType` / `damage.damageTypeOptions`

Registered values: `untyped`, `acid`, `cold`, `corruption`, `fire`, `holy`,
`lightning`, `poison`, `psychic`, `sonic`.

- `damageType` is one scalar type and does not prompt.
- `damageTypeOptions` is an array of two or more allowed registered types. The
  resolver chooses once per damage effect; that chosen type is used for every
  target and all downstream damage rules and event payloads.
- Options normalize to lowercase, preserve first occurrence order, remove
  duplicates/unsupported entries, and warn when malformed or fewer than two
  valid options remain.
- Do not author both fields. When two or more valid options exist they are
  authoritative and the scalar is discarded with a warning; no option is
  silently chosen as a default.

## Potency levels — `potency.level`

`weak`, `average`, `strong`

(Resolves to caster-specific integer thresholds at runtime.)

`potency.threshold` is an optional literal number that overrides `level`. Use it for monster lines such as `M<2`. Numeric `potency.target` remains a backward-compatible alias; string/array `target` continues to mean effect target-group routing.

## Spend timings — `spend.timing`

`postResult` (default): the spend is offered when its effect is reached. `preRoll`: in an ability with a power roll, the spend is offered before the dice are rolled, and the answer is used when the effect is reached (the same spend written into each tier is asked once); in an ability with no roll it is offered when reached.

## Trigger value sources — `amountFrom.source`

`count` (Full — creatures counted per target or around the user, or among the targets: `predicate`, `keyword`, `within`, `around`, `in`, `condition`, `stamina`, `includeSelf`, `max`; scaled by `multiplier`; counts said in chat; a 0 count with no other amount deals no damage), `triggeringDamage` (Full — reads the captured damage `amount`), `triggeringForcedMovement` (Full — reads `distance` / `movedDistance` from normal move and forced-movement trigger payloads), `damageDealt` (Full — the damage this ability has dealt so far, summed over its damage effects and targets, after immunity/weakness as `applyDamage` reports it; works without a trigger). `triggeringMovement` and `movedDistance` are accepted as names for `triggeringForcedMovement`.

`amountFrom` is accepted on `damage`, `heal`, and `temporaryStamina`. The captured value is scaled by `multiplier` × `fraction` (both default `1`) then rounded (`rounding`: `down` default, `up`), and the result is added on top of the effect's own `amount` / `attribute` / `amountDice`. Only populated when the effect runs from a resolved trigger payload (`state.triggerPayload`); contributes `0` on a normal ability use. `halveTriggeringDamage` remains the dedicated "you take half" refund; `amountFrom` is for turning the captured value into a new damage/heal on any target.

## Persistent tick points — `persistent.tickAt`

`startOfTurn`, `endOfTurn`, `never`

## Persistent expiry points

`startOfTurn`, `endOfTurn`, `never`

## Tier keys — `powerRoll.tiers`

`tier1` (≤ 11), `tier2` (12–16), `tier3` (17+).

## Count modes — `target.count.mode`

`exact` (requires a first pick, then may finish a multi-target block early),
`upTo` (may finish before selecting any), `all` (every legal token).

## Branch condition kinds

| kind | Fields | Runtime behavior |
|---|---|---|
| `strained` | none | True when the caster's heroic resource value is below 0. |
| `winded` | none | True when the actor is at or below half Stamina/HP. |
| `keyword` | `all`, `any`, `none` arrays | Uses the ability's keywords, same as `ifKeyword`. |
| `prompt` | `question`, `yesLabel`, `noLabel`, optional `target` | Opens the yes/no VTT prompt and runs the chosen branch. |
| `mark` | `predicate`, `markType`, optional `target` | Uses the same mark predicates and `checkMark` hook as `ifMark`. |
| `scopedFlag` | `scope`, `key`, `source`, `target`, `mode` | Uses the same `checkScopedFlag` hook as `ifScopedFlag`. |
| `distance` | `from`, `to`, optional `fromGroup`/`toGroup`, `min`, `max` | True when the square distance between the two endpoints is in `[min, max]`. Uses the `getDistanceBetween` host callback. False when either token lacks a placement. Same endpoint keywords as the `ifDistance` rider. |
| `zone` | `tag` or `tags`, optional `adjacent`, `who` (`target`/`self`), `target`, `question` | True when any checked token stands in a zone with one of the tags. Uses the `getZoneTags` host callback and asks the user when it returns `null`. Same fields as the `ifZone` rider. |
| `target` | same fields as `ifTarget` | True when any checked token passes the target check. |
| `roll` | same fields as `ifRoll` | True when the accepted power roll passes the roll check; false with no roll yet. |
| `counter` | same fields as `ifCounter` | True when the user's counter (or any target's, `who:"target"`) is in the band. |

Branch cards use nested card arrays: `then: [ ...cards ]` and `else: [ ...cards ]`. Give alternative target cards the same `name` when later top-level cards should use whichever branch was selected.

## Choice options

`choice` cards use `options[]`, each with `id`, `label`, optional `description`, optional `keywords`, and optional nested `cards`. The selected option is stored only for the current execution. If `keywords` is present, `getAbilityKeywords()` returns that option's keywords for the rest of the execution.

---

## Runtime context hooks (provided by the VTT or character sheet)

These are called by `runner.js` and dispatched as `vtt:automation-*` CustomEvents on the page. The board (`board-interactions.js`) handles them.

| Hook | Payload | Returns |
|---|---|---|
| `selectTarget(config)` | target block fields + `{ pickIndex, pickTotal, allowDone }`; may include `promptTitle` / `promptText` for picker wording | `{ id, name, hidden?, placement? }` or `{ skipped }` / `{ done }` / `{ canceled }` |
| `selectAreaTarget(config)` | target block fields + `sourcePlacement` | `{ targets: [...] }` or `{ skipped }` / `{ canceled }` |
| `chooseDamageType(payload)` | `{ abilityName, actionId, options }` for a normalized `damageTypeOptions` choice | selected type string or `{ damageType }`; `null`/an invalid type cancels before resource spending or effect application |
| `applyDamage(payload)` | `{ placementId, amount, damageType, abilityName }`; `damageType` is the already-selected scalar even when the authored effect used `damageTypeOptions` | Resolves after the canonical placement save with `{ name, amount, current, max, hidden, hideHitPointValues, vulnerability, immunity }`; rejects when the server rejects the effect. Players may damage any visible placement. |
| `applyHeal(payload)` | `{ placementId, amount, allowTempHp, abilityName }` | `{ name, change, current, max, hidden, hideHitPointValues, allowTempHp }` |
| `applyCondition(payload)` | `{ placementId, condition: {name, duration}, sourceId, sourceName }` | `{ ok }` |
| `checkPotency(payload)` | `{ placementId, attribute, threshold, sourceStats, thresholdBonus? }` | `{ passes: bool, threshold }`; `thresholdBonus` (a ticked +potency buff) is added to the threshold. |
| `forceMove(payload)` | `{ movement, verb, verbLabel?, distance, upTo, ignoreStability?, targetId, target, sourcePlacement, sourceTraits, abilityName }` | Resolves after the canonical placement save with `{ name, movedDistance, collision?, skipped? }`; rejects when the server rejects the move. Players may force-move any visible placement, including enemies. |
| `cancelTargetSelection()` | none | none |
| `cancelAreaSelection()` | none | none |
| `getAttributeBonus(name)` | string attribute name | int |
| `getStrongestAttribute()` | none | `{ attribute, bonus }` |
| `postChat(entry)` | `{ message, type, payload }` | bool |
| `spendResource(action)` | the action object | `{ canceled? }` or any non-canceled |
| `requestTest(payload)` | normalized `requestedTest` fields, selected target snapshots, serialized tier continuation, and tracked resource reservation | Pauses until `{ canceled }` or `{ results: [{ requestId, tier, total, targetIds }], requestIds }`. The VTT owns routing, queueing, reload recovery, and atomic result claiming. |
| `completeRequestedTests(requestIds)` | canonical request IDs whose tier effects finished | Removes completed canonical requests. |
| `refundAbility(payload)` | tracked resource spend, triggered-action spend, action, and source placement | Restores exact tracked character resource or monster malice plus triggered-action availability after whole-batch cancellation. |
| `clearScopedFlag(payload)` | `{ scope, key, sourceId, targetId }` | Removes the matching usage marker when a requested-test batch cancels before effects resolve. |
| `spendHeroicResource(payload)` | `{ amount, maxAmount?, resource, abilityName, prompt, exact? }` (`exact: true`: an amount already agreed to elsewhere, taken with no question) | `{ spent, resource, current }`, `{ canceled }`, or `{ skipped, reason }` |
| `getSurges(payload)` | `{ abilityName, actionId }` | `{ current }`; refreshes the caster's live sheet surge count immediately before a power-roll modal opens. |
| `applySurgeGain(payload)` | `{ placementId, amount, abilityName }` | `{ applied, current, name }` or `{ skipped, reason }` |
| `registerTrigger(entry)` | `{ casterId, abilityId, abilityName, match: { event, filter }, effects, targetGroup, targetIds, condition, note }` | `{ registered: bool, abilityId, eventType }` |
| `applyResourceGain(payload)` | `{ amount, resource, abilityName }` | `{ applied, delta, resource, current }` or `{ skipped, reason }` |
| `applyTeleport(payload)` | `{ placementId, distance, abilityName, sourcePlacement, paid? }` | `{ name, movedDistance, paid? }` or `{ skipped, reason }`. `paid` in: `{ resource, squaresPer, maxSpend, have }` (a teleport that goes farther for a price; the board draws the price on the map and asks at a landing that costs). `paid` out: `{ spend, squares, short, resource }`, what the landing cost. |
| `peekHeroicResource(payload)` | `{ resource }` | `{ resource, current, capacity }` or `{ skipped, reason }`. Reads what the hero can spend; changes and asks nothing. PC only. |
| `teleportPaysByDistance` | (a flag, not a function) | `true` on a board that draws a paid teleport's price on the map. The runner then asks nothing before the map and spends after the landing. |
| `amendForcedMove(payload)` | `{ targetId, bonus, sourcePlacement, abilityName }` | `{ applied: true, name, total, allowed, moved, remaining, sentence, mover, placedBy: "here"\|"mover"\|"nobody", placed? }`, or `{ applied: false, reason }` when there is no move to add to (`none`, `earlier-turn`, `fight-over`, `too-long-ago`). |
| `showTokenNotice(payload)` | `{ placementId, text, tone }` | Nothing. A few words over a token on this page, like a damage number ("-2 Insight"). |
| `applySwap(payload)` | `{ targetId, sourcePlacement, abilityName }` | `{ name, sourceId, targetId }` or `{ skipped, reason }` |
| `runFreeStrike(payload)` | `{ byCandidateIds, againstPredicate, text, abilityName, casterName }` | `{ skipped, byId, againstId, tier, damage, damageResult }` |
| `getRecoveryValueForTarget(payload)` | `{ placementId }` | `{ recoveryValue, currentRecoveries }` - `recoveryValue` is null when unknown |
| `spendRecoveryForTarget(payload)` | `{ placementId, recoveries, abilityName }` | `{ spent, recoveryValue, currentRecoveries, name }` or `{ skipped, reason }`; decrements the requested PC sheet before the heal is applied. `heal.recoverySource: "self"` sends the caster placement id here while applying the heal to the selected target. |
| `registerPersistentZone(payload)` | `{ casterId, abilityId, abilityName, area: { template, shape, ... }, upkeep: { cost, resource }, tickAt, expiresAt, effects, attributeBonuses, note }` | `{ registered, zoneId, zoneCount }` or `{ registered: false, reason }` |
| `isHeroPlacement(id)` / `getSpeed(id)` / `requestHeroMove(payload)` | | Moving other creatures (see `move`). `requestHeroMove({ moves:[{placementId,name,distance,verb}], abilityName, sourceName })` resolves `{ results:[{placementId, moved}] }`. |
| `getAbility(payload)` | `{ placementId, name }` | The ability object (with `automation`) or null. |
| `getMovementRules(id)` | | `{ speedBonus, ignoreDifficultTerrain, noOpportunityAttacks, moveThroughCreatures, labels }`. |
| `getCounter(payload)` | `{ placementId, name }` | The counter's value (the passive's start when unset). |
| `changeCounter(payload)` | `{ placementId, name, label?, op, amount, min?, max? }` | `{ value, previous, label }`; clamps to the limits and saves it on the token (`placement.counters`). |
| `gainMalice(payload)` | `{ amount, abilityName }` | `{ added, current }` on the GM's screen; `{ skipped, reason }` elsewhere. |
| `removeCondition(payload)` | `{ placementId, condition, abilityName }` - the condition object as read from the token | `{ removed: bool }`; removes the matching condition (and its riders) and shows the "has ended" banner. |
| `applyMark(payload)` | `{ markType, sourceId, sourceName, targetId, targetName, abilityId, abilityName, duration, exclusivePerSource, exclusivePerTarget, transfer }` | `{ applied, oldTargetId, oldTargetName, replacedSourceId, replacedSourceName }` |
| `endMark(payload)` | `{ markType, sourceId, targetId, scope, reason }` | `{ cleared, targetName, sourceName }` |
| `checkMark(payload)` | `{ predicate, markType, sourceId, targetId, triggerPayload }` | `{ matched: bool }` |
| `fireTriggerEvent(payload)` | `{ eventType, payload }` | none; fans out through `AbilityTriggerBus.fire()` |
| `checkScopedFlag(payload)` | `{ scope, key, sourceId, targetId }` | `{ set: bool }` |
| `setScopedFlag(payload)` | `{ scope, key, sourceId, targetId }` | `{ set: bool }` |
| `setAura(payload)` | `{ placementId, enabled, radius, color, automation? }` | `{ applied, enabled, radius }` or rejects when the token is off-scene. Triggerable automation auras are stored as separate per-ability aura records. |
| `showFloatingText(payload)` | `{ text, audience, tone, durationMs, sourceId, abilityName }` | `{ shown, audience, text }`; `audience:"all"` syncs a combat turn effect, `audience:"self"` stays local. |
| `startTurn(payload)` | `{ placementId, condition, confirmOnInvalid, invalidMessage, preflight?, abilityName }` | `{ started, valid, reason, canceled?, accepted? }`; preflight validates before resource spend, non-preflight starts the requested combatant's turn. `enemyPickNoActive` permits an allied start during either open pick phase but returns `accepted:false` while a turn is active. A successful Hesitation Is Weakness start broadcasts its special banner through shared combat effects. Enemy turns remain GM-only. |
| `getPowerRollSuggestions(payload)` | `{ actorId, actionId, actionName, actionKind, keywords, range, attribute, rollEvent, targetIds }` | Array of `{ id, kind, label, active, count?, conditionRef?, consume? }` suggestions shown in the power-roll modal. |
| `consumeRollRiders(payload)` | `{ actorId, actionId, actionName, rollEvent, targetIds, suggestions }` | `{ removed }`; removes active hidden-effect suggestions with `consume: "nextMatchingRoll"`. |
| `getDistanceBetween(idA, idB)` | two placement ids | int square (Chebyshev) distance, or `null` when either token is not on the board. Synchronous; used by the `distance` branch condition and `ifDistance` rider. |
| `getZoneTags(placementId, options)` | one placement id; `options.adjacent: true` asks for the zones the token is in or next to | Array of the zone tags the token stands in (possibly empty), or `null` when the board cannot say (the scene has no zones, or the token is not on the board). Used by the `zone` branch condition and `ifZone` rider, which ask the user on `null`. |

---

## Trigger event bus (window.AbilityTriggerBus)

Lightweight event-driven registry for triggered abilities. JSON-authored `trigger` blocks register against the bus as passive listeners; built-in triggers also use it. Players do not click triggered actions to start listening.

| Method | Signature | Notes |
|---|---|---|
| `register(entry)` | `entry = { tokenId, eventType, predicate, abilityId? }` | Adds or refreshes a passive listener. `predicate(payload, entry) -> bool`. Returning true marks the trigger ready. |
| `unregisterByToken(tokenId)` | string | Removes all triggers for a token (call on token destroy / scene leave). |
| `fire(eventType, payload)` | string, object | Dispatches the event; ready triggers update their token state. |
| `markReady(placementId, abilityId?)` | string, string \| null | Sets `placement.hasReadyTrigger = true`, adds to `readyTriggerAbilities`. Surfaces blue `!` overlay on token + TRIGGER button. |
| `clearReady(placementId, abilityId?)` | string, string \| null | Clears specific ability or all triggers on a token. |

### Built-in event types

| eventType | Payload shape | Status |
|---|---|---|
| `move` | `{ placementId, sourceId, from: {column,row,width,height,levelId}, to: {...}, distance, movedDistance, kind: "normal", sceneId, perWatcher }` | Fires once per `vtt:token-moved` (normal movement only). `distance` / `movedDistance` is maximum-axis endpoint displacement including floor height (null for an unknown floor). `perWatcher` is a `Map<watcherId, { leaves, enters }>` so a predicate's adjacency filter can resolve relative to its own watcher. |
| `forcedMovement` | `{ placementId, targetId, sourceId, actorId, distance, movedDistance, requestedDistance, verb, abilityName, actionId, actionKind, keywords }` | Fires after an automated push/pull/slide/vertical forced movement resolves. Predicates resolve `whose` against the moved token. |
| `forcedMovementDealt` | Same payload as `forcedMovement`. | Fires alongside `forcedMovement`, but predicates resolve `whose` against the source/actor who caused the forced movement. Mirrors `damageDealt`. |
| `powerRoll` | `{ actorId, actorName, actionId, actionName, actionKind, cost, keywords, attribute, rollTotal, tier, targetIds, targetNames }` | Fires after the roll is accepted and before tier effects apply. |
| `abilityTest` | Same core payload as `powerRoll`. | Fires when an `abilityTest` effect's roll is accepted. |
| `abilityRoll` | Same payload as `powerRoll`, with `rollEvent` set to `powerRoll` or `abilityTest`. | Generic roll event for abilities that care about "an ability roll" instead of specifically power rolls or tests. |
| `potency` | `{ actorId, sourceId, targetId, targetIds, targetCount, actionId, actionName, actionKind, cost, keywords, attribute, level }` | Fires before an automated potency check resolves. Predicates resolve `whose` against the actor/source using the potency. |
| `damage` | `{ placementId, targetId, sourceId, amount, originalAmount, damageType, abilityName, damagePools }` | Automated hits and the manual Damage control include a damage event even when temporary Stamina absorbs the hit. A direct HP correction has no hit details. Ready offers use the confirmed amount when available. |
| `staminaChange` | `{ placementId, before, after, delta, kind }` | Fires from both `handleAutomationDamageRequest` and `handleAutomationHealRequest`. `kind` ∈ {`damage`, `heal`, `temporaryStamina`}. |
| `turnStart` | `{ placementId, team }` | Fires once from an accepted canonical `turn.start` transition on the initiating user's client. The selected token's linked sheet supplies resource and feature rules. |
| `turnEnd` | `{ placementId, team }` | Fires once from an accepted canonical turn completion or override on the user who initiated that boundary, immediately before save-ends UI opens. |
| `roundStart` | `{ round }` | Fires when a new combat round begins, including round 1 when combat starts. |
| `roundEnd` | `{ round }` | Fires immediately before the GM advances out of the current combat round. |
| `combatStart` | `{ round }` | Fires when combat starts. |
| `combatEnd` | `{ round }` | Fires immediately before combat state is cleared. |
| `vtt:token-moved` (DOM event) | Underlying DOM event the `move` fan-out subscribes to. Still also used by the hard-coded opportunity-attack auto-detect. |

Canonical V2 movement emits this DOM event only for locally acknowledged walking
commands, including stair/fall transitions produced by those commands. Its `from`
and `to` footprints include `levelId`. Forced movement, teleport, movement undo,
generic placement patches, remote replay, and snapshot recovery do not emit a
normal-movement event. Floor-changing undo retains its `undo` intent in the
structural placement event. The authored `move` fan-out still reports planar
distance; physical elevation and cross-floor adjacency require manual adjudication.

Additional accepted events:

| eventType | Payload / status |
|---|---|
| `damageDealt` | Same live payload and source as `damage`; useful for wording like "when you deal damage." Predicates resolve `whose` from `sourceId`; the damaged token is still `placementId`/`targetId`. Automated power-roll surge damage includes `includesSurge:true`, `surgeSpent`, and `surgeDamage`. |
| `forcedMovement` / `forcedMovementDealt` | Automated forced movement only. Use `forcedMovement` for "the target is force moved"; use `forcedMovementDealt` for "the target force moves a creature or object." |
| `powerRoll` / `abilityTest` / `abilityRoll` | Automated runner rolls only. `powerRoll` is specific to power-roll cards; `abilityTest` is specific to ability-test effects; `abilityRoll` is fired for both. |
| `potency` | Automated potency checks only. Useful for "uses an ability with potency" listeners. |
| `staminaZero` | Fires when automated damage, manual VTT damage/HP edits, or character-sheet stamina sync drops a target from above 0 stamina to 0 or lower. |
| `markApplied` | Fires when automation applies or transfers a mark. Supports `markType` and `source` filters. |
| `targeted` | Runner `fireTargetedEvents` after a target block is set (token picks and areas), one per target (not the user, not when the run itself is a `targeted` trigger). Payload: sourceId, actorId, targetId, targetIds, targetCount, actionId/Name/Kind, cost, keywords. |
| `conditionGained` / `conditionEnded` | Board `noticeConditionChanges` diffs conditions in `updatePlacementById` / `updatePlacementsByIds` (saved changes only). Payload: placementId, sourceId, conditionName, label, durationType. Also runs `conditionChangeRules` (grab limit warning, fly buffs). |
| `saveFailed` / `saveSucceeded` | Save-ends prompt: success in `applySaveEndsSuccess`; failure when the prompt advances/closes without a success (`reportSaveFailure`). |
| `entersSpace` | Board `fireEntersSpace` from the token-moved listener, forced/teleport drags, and ability forced moves; `perWatcher` gaps from `object-tokens.mjs entryGaps` (-1 on its squares, 0 next to it). Filter `within`. |
| `actionUsed` | Fires once when an ability rolls, attempts a concrete effect, confirms a positive resource cost, or completes successfully (including manual `note`/`other` effects), when the host exposes `fireTriggerEvent`. Canceling target selection before those steps does not use an action. Partial or uncertain effect attempts retain the mark; they are never replayed or refunded automatically. Requested-test abilities defer the event until successful completion. Arming a triggered-only ability does not emit it. Payload: `{ actorId, actionId, actionName, actionKind, keywords }`. |

### Authored trigger `match` shape

Trigger blocks may carry a structured `match` alongside the free-text `condition` label. The board auto-registers PC trigger actions from active-scene character sheets AND monster trigger blocks from active-scene monster placements, converting each `match` into a bus listener with a generated predicate. The runner can still forward the same match via the host's `registerTrigger` callback as a fallback/debug path.

```json
{
  "type": "trigger",
  "condition": "When the target takes fire damage",
  "match": {
    "event": "damage",
    "filter": { "whose": "target", "damageType": ["fire"], "minAmount": 1 }
  },
  "effects": [ ... ]
}
```

| Event | Filter fields |
|---|---|
| `damage` | `whose` (`self`/`ally`/`enemy`/`target`/`judgedTarget`/`markSource`/`any`), `minAmount` int, `maxAmount` int, `damageType` string\|string[] |
| `staminaChange` | `whose`, `direction` (`up`/`down`/`either`) |
| `turnStart`, `turnEnd` | `whose` |
| `roundStart`, `roundEnd`, `combatStart`, `combatEnd` | no filter usually; `whose` defaults to `any` |
| `move` | `whose`, `leavesAdjacency` bool, `entersAdjacency` bool, `minDistance`, `maxDistance`, `verb` (the kind of move: `walk` or `move`, `shift`, `teleport`) |
| `damageDealt` | same fields as `damage`; `whose` resolves against `sourceId` |
| `forcedMovement` | `whose`, `targetWhose`, `minDistance`, `maxDistance`, `verb` |
| `forcedMovementDealt` | same fields as `forcedMovement`; `whose` resolves against `sourceId` |
| `powerRoll`, `abilityTest`, `abilityRoll` | `whose`, `targetWhose`, `actionKind`, `keywordsAny`, `costIncludes`, `attribute`, `tier`, `minTotal`, `maxTotal` |
| `potency` | `whose`, `targetWhose`, `attribute`, `level`, `minTargets`, `maxTargets` |
| `staminaZero` | same as `staminaChange` |
| `actionUsed` | `whose`, `actionKind`, `keywordsAny`, `costIncludes`, `lineOfEffectTo` (`eventActor`/`eventSource`/`eventTarget`: the caster must have line of effect to that creature, past the map's walls; when it can't be told, the trigger is not stopped) |
| `markApplied` | `whose`, `markType`, `source` (who put the mark on: `self`, `ally`, `enemy`, `any`) |
| `targeted` | `whose`, `keywordsAny`, `actionKind`, `costIncludes`, `lineOfEffectTo` |
| `conditionGained`, `conditionEnded`, `saveFailed`, `saveSucceeded` | `whose`, `conditionName` (list; matches name or label, any case) |
| `entersSpace` | `whose`, `within` (0 = onto its squares, 1 = next to it) |
| *(any event)* | `withinSquares` int, `minSquares` int — square-distance band between the caster and the event's other token; skipped if either lacks a placement |
| *(any event)* | `excludeSelf` bool — never arm off an event the caster themself caused (pair with `whose:"ally"`, which is a team check that INCLUDES self). `casterHasNotActed` bool — only arm while the caster has not yet taken (and is not currently taking) their turn this combat round. Use both for "another hero ends their turn" reactions like Hesitation Is Weakness. |
| *(events with target ids)* | `targetWhose` — requires at least one payload target (`targetId`, `placementId`, or `targetIds[]`) to match `self`/`ally`/`enemy`/`target`/`judgedTarget`/`markSource`/`any`. Use with `whose:"ally"` + `targetWhose:"target"` for "an ally rolls against the watched target." |

`whose` resolves against:
- `self` -> the caster's own placement id
- `target` -> ids in the target group named by `block.target` (or `filter.targetGroup`), else the targets picked last
- `judgedTarget` -> the caster's current `judgment` target
- `markSource` -> a token marked by the caster
- `ally`/`enemy` -> team comparison against the caster's combat team
- `any` (default) -> no filter

When a trigger resolves, effect targets can use dynamic trigger groups:
- `eventActor` / `triggerActor` -> the token that performed the triggering event.
- `eventSource` / `triggerSource` -> the source token from the event payload.
- `eventTarget` / `triggerTarget` -> the token or tokens affected by the event payload.

For `trigger.effects`, the default resolution target is `eventActor`. A trigger block can set `effectTarget` / `resolveTarget` to change that default, and individual nested effects can still use their own `target`.

If `match` is omitted, the runner falls back to a chat reminder so the GM at least sees what should happen.

### `resolve` on a trigger block

`resolve`: `click` (default: mark ready, resolve from the abilities list), `popup` (default for `staminaZero` + `whose:"self"`: the snapshot is marked `popup:true`; the GM's page, on drawing a monster token with such a waiting trigger, asks once with `confirmBoardAction`; Use it runs `MonsterAbilityRunner.start` with the captured payload, either answer clears the ready mark), `auto` (= `autoResolve`). Popup triggers are free (no triggered action) unless `usesTriggeredAction: true`. Squad minions dropped by pool damage each fire `staminaZero` (`squad:true`), the hit minion first, then nearest members; when the whole squad drops, the hit one is told by the normal path.

### Authored trigger lifetime

Structured trigger blocks can add `expires` to unregister the listener at a turn, round, or combat boundary:

```json
{
  "type": "trigger",
  "condition": "The target moves before the end of your next turn.",
  "match": { "event": "move", "filter": { "whose": "target", "minDistance": 1 } },
  "expires": { "event": "turnEnd", "whose": "self", "count": 1, "skipCurrent": true },
  "effects": [ ... ]
}
```

Accepted `expires.event`: `turnStart`, `turnEnd`, `roundStart`, `roundEnd`, `combatStart`, `combatEnd`.
Accepted `expires.whose`: `self`, `target`, `ally`, `enemy`, `any` (default).
`count` defaults to `1`; `skipCurrent:true` ignores the first matching boundary when it is the active combatant at registration time. Recasting the same authored ability still replaces the old listener.

### Built-in opportunity attack

Auto-detected on every normal movement during combat:

- Listens for `vtt:token-moved` with `kind === "normal"`
- For each opposing-team token that *was* adjacent (Chebyshev gap = 1, footprint-aware) to the moving token's `from` and is *not* adjacent to its `to`, calls `markReady(watcherId, "__opportunityAttack__")`
- Skipped when `combatActive === false`
- Skipped for forced movement (push/pull/slide) and teleport because those don't fire `vtt:token-moved`
- Cleared at the start of each combat round via `resetTriggeredActionsForActiveScene`

The blue `!` and highlighted tray row mean an offer is waiting. A GM or the hero can choose the hit by source, name and amount. The first confirmed claim wins. Other pending hits stay available. A dismissed hero reminder can still be taken from the tray. The opportunity-attack row still uses a matching PC free strike.

Each new ready snapshot carries an `offerId` and, for authored triggers, a `triggerIndex` within structured trigger cards. These values are set by the board. Keep them out of authored JSON. A token holds up to 64 pending offers per ability. At the limit the board reports the problem and preserves existing offers. The original expiry rules still apply. `halveTriggeringDamage` and the damage portion of `negateTriggering` use the saved hit. They do not roll back unrelated effects or open a pre-resolution interrupt window.

Top-level `confirmTrigger` accepts a required `question` and optional `yesLabel` and `noLabel` strings. A tray or popup asks about the selected event before claiming it. Declining leaves it available. An accepted event passes the confirmed question to the runner so the user is asked only once. Direct resolution without the required event stops before costs or use tracking. Pair with `keepsHidden: true` when the rules explicitly preserve Hidden.

When a ready PC trigger resolves and the action label is non-free triggered, the runner consumes the token's triggered action for the round. While `triggeredActionReady === false` or `triggeredActionUsedThisRound === true`, authored non-free trigger predicates do not mark ready. Free triggered actions are exempt. The VTT's triggered-action tray dot can manually override this state: toggling a spent triggered action back to ready also clears `triggeredActionUsedThisRound`, allowing authored non-free triggers to arm again before the next round reset.

## Ability keywords

Standard set (case-insensitive normalization to canonical casing):

`Melee, Ranged, Strike, Weapon, Magic, Psionic, Area, Charge, Persistent, Resistance, Routine, Free, FreeStrike, FreeTriggered`

Custom strings are accepted. JSON authoring puts them in `automation.keywords` at the top level. Runtime falls back to `action.keywords` and then `action.tags` from the character sheet if `automation.keywords` is absent. A leading `choice` option with `keywords` replaces the keyword list for that single execution before `actionUsed` triggers and feature modifiers are evaluated.

Used by:
- `ifKeyword` effect (conditional gating of effects)
- Feature-modifier `match.keywordsAll` / `keywordsAny` / `keywordsNone`
- `actionUsed` trigger filters such as `keywordsAny`

## Feature modifiers

Top-level `automation.modifiers[]` on a feature's automation JSON. Each modifier has:

| Field | Shape |
|---|---|
| `label` | string — shown in chat + inspector when this modifier applies |
| `match.keywordsAll` | string[] — ability needs all of these keywords |
| `match.keywordsAny` | string[] — ability needs any of these |
| `match.keywordsNone` | string[] — ability needs none of these |
| `match.damageType` | string — at least one damage effect must use this type |
| `match.attribute` | string — power-roll attribute must match |
| `match.reach` | `"melee"` or `"ranged"` (optional) — the damage bonus lands only on a target within the ability's melee distance (melee) or beyond it (ranged), judged per target when the damage lands; the distance bonus goes to melee or ranged distances only. When the distance can't be told the bonus applies. Without it: any distance. |
| `apply.damageBonus` | int — added to every `damage.amount` |
| `apply.rangeBonus` | int — added to every `target.distance.value` |
| `apply.forcedMovementBonus` | int — added to every `forcedMovement.distance` |
| `apply.damageType` | string — overrides damage type on every damage effect |
| `apply.note` | string — free-text shown in inspector |

Applied at the start of `runner.open()`, before any rendering. The tier preview, dice modal, and chat output all see post-modifier values. The saved ability JSON is never mutated.

Stacking is additive. Multiple matching modifiers all apply. Per-encounter / spend-based / replace-effect modifiers are deferred.

## Passive automation

Top-level `automation.passives[]` on a feature, trait, or monster passive ability. Passive automation is read from board state and does not require clicking the ability.

| Passive | Status | Runtime behavior |
|---|---|---|
| `deathRule` | Full | "Rise again". When damage (automated, or by hand with a damage record) drops a monster from above 0 to 0 or lower, the first eligible rule sets `hp.current` to `setStamina` (default 1), adds `conditions` (default prone, `conditionDuration` default end of encounter), counts a use in `placement.deathRuleUses[label]` and shows a banner (`banner`); `staminaZero` is then not fired. Eligible: uses left (`uses` default 1, or `unlimited`), damage type not in `notWhenDamageTypes`, and in `onlyWhenDamageTypes` if given. Uses clear at combat end unless `resetAt: "never"`. Squad minions never rise. |
| `counter` (passive) | Full | Declares a token counter: `name`, `label`, `start` (0), `min` (0), `max`, `resetAt` (`combatEnd` default, `roundStart`, `turnStart` = own turn, `never`), `showWhenZero`. Shown as a badge on the token and a −/+ row in the monster panel (everyone sees it). Undeclared counters set by effects clear at combat end. |
| `movement` | Full | Movement rules (`movementRulesFor`): passives (monster, hero features) with `when` winded/notWinded/selfCondition, and the same fields on buff riders: `speedBonus` (movement controller `getSpeedBonus`, `getSpeed`, panel Speed bonus), `ignoreDifficultTerrain` (terrain `movementWaiver` → `zoneCostFor` 1; also the words "ignores difficult terrain" in the movement text), `noOpportunityAttacks` (the built-in opportunity-attack mark skips this mover), `moveThroughCreatures` (recorded only). |
| `rollModifier` | Full suggestion | Always-on edge/bane trait. Read from monster traits/abilities and hero features (`collectRollPassives`; hero sheets from the VTT's sheet cache, loaded once on demand). `getPowerRollSuggestions` adds a default-on suggestion labelled with the trait name: `side` `own` (actor's passives), `against` (each target's), `both`; `scope:"alliesWithin"` + `within` (rolls against the guard's allies within N, itself included); `appliesTo` `abilityRolls`/`strikes`/`melee`/`ranged`/`tests`; `modifier` edge/bane/doubleEdge/doubleBane. Gates: `when.winded`/`notWinded`/`targetWinded`/`selfCondition`/`targetCondition`/`adjacentAlly` decide whether it shows; `when.note` can't be read, so it shows with the note as reason. |
| `soloTurns` | Full | Turns a round (`turns`, default 2; monsters whose organization/role says Solo get 2 with no passive; `turns:1` turns it off). The tracker renderer (`getSoloTurns`) adds faded entries `data-solo-turn-of` / `data-solo-turn` (no `data-combatant-id`) after the monster; turn N is done when `placement.soloTurnsTaken` (round-stamped, counted at each `turnStart` boundary) reaches N. Double-click / Enter starts the monster's turn again (`turn.start` with override). If no other turn started since its last turn ended (`endedAtTurnCount === roundTurnCount`), a reminder banner (`backToBackReminder:false` turns it off); never blocked. |
| `endEffect` | Full | Solo/leader End Effect. The save-ends popup at the end of the creature's turn shows "End it: take N damage" per effect; pressing it applies N damage with immunity ignored and ends that effect, up to `count` times per popup. Read from an `endEffect` passive (`damage`, `count`, `label`) or, with none, from trait/ability text "take N damage to end one / up to two ... effect(s)" (`end-effect.mjs`). |
| `standFirm` | Full advisory + Stability adjustment | Active while the token is adjacent to an ally. Adds `stabilityBonus` (default `3`) to VTT forced-movement Stability math and renders the character/monster sidebar Stability value in green as base plus bonus. `preventConditions` defaults to `["prone", "frightened"]`; applying either condition while active shows a warning banner, but the condition is left in place for manual undo/confirmation. |

`standFirm` fields:

| Field | Shape |
|---|---|
| `kind` | `"standFirm"` |
| `label` | optional string; defaults to `"Stand Firm"` |
| `stabilityBonus` | optional int; defaults to `3` |
| `preventConditions` | optional array; currently supports `prone` and `frightened` |

## Schema versioning

| Version | Status |
|---|---|
| `ability-automation/v2` | Discarded on load — paste a v3 JSON |
| `ability-automation/v3` | Current |

---

## Files in this folder

| File | Role |
|---|---|
| `primitives.js` | Registry of enums + normalizers (single source of truth for vocabulary) |
| `schema.js` | Normalize JSON, validate, summarize blocks, describe runtime steps |
| `catalog.js` | Shorthand parser used only for LLM-import tooling (not the runtime) |
| `runner.js` | Walks `automation.cards` at runtime |
| `paste.js` | Paste-JSON dialog (replaces the v2 builder) |
| `inspector.js` | Read-only inspector modal for an ability |
| `automation.css` | Styles for runner, paste, inspector |
| `AUTHORING.md` | Format spec — paste alongside an ability for LLM authoring |
| `REGISTRY.md` | This file — implementation status of every concept |
| `README.md` | Folder map + invariants for code contributors |

## Current limits (don't invent in JSON)

- Any effect kind not in the table above. Use `other` or `note` for manual effects.
- Targeting predicates beyond the 8 listed. Do not write `dead`, `willing`, `hero`, or `monster`.
- Free-text math such as `"5 + Might"` in numeric fields. Use structured fields: `amount: 5`, `attribute: "M"`, or `amountDice: "1d6"`.
- `cascade` is a chat reminder only. To run another named ability, use `useAbility` (it runs the ability inline, each use with its own targets and roll).
- Auto-placing summoned/spawned tokens. Use `note` with placement instructions.
- Trigger resolution follows `resolve`: `click` (default: the blue `!`, resolved from the abilities list), `popup` (the GM is asked at once), `auto` (the block's own simple effects run by themselves; no power rolls), `run` (the whole ability runs on the GM's page with a chat line).
- Damage from the Damage/Heal tool fires `damage`, `staminaChange` and `staminaZero` (and `damageDealt` when one other token is selected as the source), like automated damage.
- Monster-side PC-only state: the monster context omits `spendHeroicResource` and `applyResourceGain`. `applySurgeGain` is passed through (since phase 1, October 2026), so a monster or retainer ability can give heroes surges. So heroic `spend` falls through to a native `confirm()` dialog and `resourceGain` posts a manual chat reminder; `surgeGain` works. Recovery spends are NOT monster-blocked — `spendRecoveryForTarget` is wired and acts on the target's sheet, so monsters can heal/drain a PC target's recoveries. Mark hooks are shared board state; use them intentionally.

Condition display hydration is shared by the interactive VTT and passive player
preview in `vtt/assets/js/ui/token-conditions.js`. It preserves duration targets,
numeric riders, hidden-effect metadata, instance IDs and handled rider boundaries.
This extraction adds no effect kinds, trigger events or execution hooks. Preview
condition/mark painters are passive and cannot consume or remove effects.

Aura records and display now share `token-aura-records.js` and
`token-aura-renderer.js` between the board and passive player preview. Legacy aura
IDs, enabled flags, radii, colors and manual/automation deduplication retain their
existing behavior. This extraction adds no automation hooks or effects. Visibility
follows the owner, then clips player aura footprints through intervening floor
cutouts. This affects display only; it does not change aura targeting, distance or
effect execution. GM overview remains unmasked.

Persistent-zone runtime records now include `levelId`, captured from the selected
area template at registration; this is runtime metadata, not an authored effect
field. Board area-selection results and automation placement snapshots carry the
floor. Occupancy and entry require the zone's floor to match the creature's floor.
Legacy zones with no stored floor resolve to `level-0`, independently of caster
movement. Wall zones use footprint rectangle intersections, so partial fractional
overlap counts while edge-only contact does not. Display and preview filter player
zones by floor and clip lower-floor footprints through cutouts. GM overview stays
unmasked. The preview has no zone-ending controls. Deleting a floor ends its zones
atomically, including zones owned by casters on another floor, and preserves zones
on surviving floors. Cleanup does not execute zone ticks or walking triggers.

Persistent-zone onEnter now detects positive footprint overlap along a confirmed
straight movement segment, including a long drag ending beyond the zone. Tangent
contact and movement beginning inside do not count as entry. For a floor-changing
move, destination entry is checked without assuming the intermediate floor path.
Normal walking entries now reserve a durable claim before effects execute.
Forced movement, teleport and swap entries now use durable claims too.

Normal `vtt:token-moved` events now include `movementOperationId` and
`movementRevision` from the locally acknowledged V2 event. These are runtime
correlation fields, not authored ability fields. Server events retain trusted
movement receipts for zone-entry claim validation; full receipts are not
sent to players. This foundation does not yet make entry effects reload-safe.

A server zone-entry reservation endpoint now exists at `vtt/api/v2/zone-entries.php`.
It validates trusted accepted walking evidence and reserves a world-scoped pending
claim unique to scene, zone, creature and combat boundary. A repeat reservation
never authorizes execution again. Claims retain evidence but do not execute effects.
Normal walking hooks use this reservation and acknowledge completion only after
supported damage/condition callbacks complete. Condition callbacks now await their
canonical save. Unsupported effects are sent to manual review before any effects
run; rejected/uncertain callbacks leave a review record, including partial execution.
The GM Scenes recovery panel never replays effects. Completed/reviewed walking
entries remain reserved across reload. Broader interruption and concurrent-client validation remain ongoing. A timeout cannot cancel an
already dispatched effect; inspect actual stamina/conditions before resolving.

Walking entry eligibility is checked against server claims each time, including
on players whose legacy local entry sets do not reset at GM round boundaries.
Overlapping granted zone effects on one creature execute sequentially per client.
The round regression covers two zones across three rounds, including competing
GM/player drags; other interruption and forced-movement cases remain separate.
Before dispatching each claimed effect, the runtime checks that the zone still
exists with the same owner, floor, effects, geometry and target filter in the latest
received board state. Ended or changed zones stop queued work and retain review
evidence. This does not cancel effects already sent or make remote removal atomic
with damage application.

Teleport/swap use destination-only entry; forced movement uses swept geometry.
These actions share durable zone/creature/combat-boundary claims with walking.
Claimed damage waits for queued PC stamina synchronization before completion;
rejected sheet updates remain for review. Board/sheet writes are not one transaction.

Movement/teleport/swap effects wait for zone-entry completion before resolving their
callbacks. Pending/needs_review outcomes reject so subsequent automation does not
silently continue; accepted movement is retained. This is not yet general ability
resume support or transactional rollback of a multi-step ability.

Character-stamina writes require an explicit success acknowledgment and have a
15-second deadline covering HTTP and JSON-body completion. Timeout aborts the
request and rejects confirmation without retrying an uncertain write. Claimed zone
effects therefore enter GM review instead of holding movement callbacks forever.
This does not make board/sheet writes atomic or prove that an aborted server write
did not commit; inspect both values before resolving an uncertain outcome.

Zone claim outcome acknowledgments now retain reporting actor, server timestamp
and a bounded reason in private ledger evidence. The client sends up to 500
characters; the server validates string type and a 2000-byte maximum. The first
acknowledgment survives idempotent retries; original movement/effect evidence and
terminal-outcome restrictions remain intact. Recovery renders the report as text
and identifies its author, with a missing-details fallback for older/pending rows.
These are client reports, not server proof of which effects committed.

Persistent-zone registration reports registered: true only after its placement
save is acknowledged. Rejection calls the supplied reject callback, or returns
registered: false with save-unconfirmed for resolve-only callers. Sequential
registrations therefore read the previously accepted zone list instead of racing
optimistic arrays. Concurrent callers still use normal revision conflict handling;
there is no blind retry or alternate shared-state writer.

All zones for one caster expiring at the same boundary are removed with one
combined placement patch, preserving nonmatching zones. Manual single-zone End
uses the same helper. Local zone bookkeeping is cleared only after accepted
persistence. Turn-start processing can produce one confirmed revision conflict
(HTTP 409), followed by the existing one-time retry (HTTP 200). The expiration
browser test verifies exactly one accepted write, not merely request count.
Tick/expiration ordering and interrupted boundary recovery remain separate work.

Placement-batch conflict retries compare each edited field with its pre-submit
confirmed value. Retry is allowed only if the conflict snapshot retains that
value or already contains the desired value. Same-field concurrent changes reject
after applying the authoritative snapshot, preserving the other edit. Adds retry
only when the ID remains absent; removals require an unchanged entity revision.
The existing one-retry limit remains. This guard covers placement batches; walking
movement and other domain command policies remain separate.

Canonical turn zone processing is ordered: at start, await owner expiration,
then owner ticks, then occupant triggers; at end, await owner ticks before
expiration. Failed expiration or a scene change stops subsequent zone stages and
reports that review is needed. This ordering does not serialize all other turn
automation, add durable boundary-effect outcomes, or change legacy tick handlers
that currently tolerate individual effect failures. Those remain limitations.

Canonical owner ticks and occupant-turn-start effects now use strict effect
acknowledgments, active-zone checks and confirmed character-stamina synchronization.
Failures propagate to the ordered boundary stages instead of being swallowed. A
failed final tick prevents expiration and leaves the zone for review; failed
removal after unpaid upkeep also stops subsequent work. Already committed effects
are retained. Review is currently a status message: durable boundary-effect
recovery records and transactional upkeep still remain to implement.

Zone upkeep now calls sync-resource with spend and optional resourceName using
the linked character profile. Under the existing character-sheet write lock, the
server validates a positive integer cost (maximum 1000000), checks the current
resource name/balance and deducts only that field. Confirmed insufficient funds
return paid: false without writing; malformed/mismatched requests or failed saves
reject. The client requires an explicit paid result, bounds HTTP/body waiting to
15 seconds and never retries uncertain payment. Missing linked resources require
manual review; they no longer grant free upkeep. Failed payment preserves the
zone and stops its effects; only confirmed insufficient funds trigger removal.

Heroic-resource rule saves now use narrow sync-resource writes for GM, owner and
other authorized VTT users. Rule writes include expectedValue; under the existing
write lock the server rejects a stale balance before mutation. Successful resource
saves alone mark applied resource-rule limits and announce success. Failed saves
invalidate the cached sheet and ask for review. Resource-only refund routing also
uses the narrow endpoint, though its separate read/modify/refund lifecycle still
needs stronger concurrency and interruption guarantees. Recovery full-sheet saves
and damage-rule limit behavior are unchanged by this milestone.

Ordinary heroic-resource rule writes and zone upkeep share confirmResourceWrite.
Its 15-second deadline includes body parsing, aborts stalled requests and rejects
without retry; only explicit successful acknowledgments allow cache/broadcast
updates. Resource rules report an unconfirmed save and do not mark applied limits
after timeout. Abort does not establish whether a server write committed, so
manual review remains necessary; durable operation receipts are still pending.

The automation recovery-spend hook uses sync-vitals with spendRecoveries. Under
the existing sheet write lock, the server validates a positive integer cost up
to 1000, checks the current count and subtracts only recoveries. It returns spent: 0
for confirmed insufficiency, preserving stamina and resources. The client waits
for a bounded acknowledgment, invalidates its cached sheet and rejects uncertain
saves without retrying. Recovery-value calculation remains the existing client
logic; spending and the subsequent healing action are not one transaction.

Automation sheet lookup, PC classification, character-card context and surge gain
now use getCharacterSheetProfileIdForPlacement. A valid saved profile takes
precedence over the token display name; the existing name-alias fallback remains
for older unlinked tokens. Renaming a linked token cannot redirect these paths to
another character with the same display name. This does not change roster
permissions or infer a new owner from the name.

Surge-gain automation now requires explicit success and an integer saved surge
count. Rejected, malformed or timed-out responses call reject (or return an
unconfirmed skipped result for resolve-only callers), never grant success or
automatically repeat a delta. Surge, recovery-spend and resource-write adapters
share confirmCharacterWrite for a 15-second HTTP/body deadline and no retry.
An aborted request may have committed. Surge gains now persist operation receipts; other character write receipts and recovery UI remain pending.

Surge-gain writes carry a transport operationId (not an ability JSON field).
The handler stores the surge result and receipt in one atomic character-file save.
Reusing that ID with the same actor, character and normalized input returns the
original saved result with replayed=true; the result is historical, not a claim
about the current count after later edits. A different request using the same ID
is rejected. confirmCharacterWrite verifies the returned ID and includes it on
errors, without automatic replay. No ability authoring fields or hooks changed.

Recovery-spend and heroic-resource adapters now carry operation IDs too. The
handler records successful and insufficient spends, as well as state-dependent
resource rejections, atomically with any changed character data. Replaying an ID
returns its original outcome without applying it against a later balance. This
is transport behavior, not a new ability JSON field. The adapters still require
explicit acknowledgement and do not automatically replay interrupted actions;
healing and subsequent zone effects are not part of the character transaction.

Receipt-backed character writes now retain unconfirmed attempts in a per-user,
per-operation browser journal. Action review checks GET operation-status without
replay and can remove a local reminder. Receipt lookup is actor/GM scoped and
never initializes missing storage. A recorded payment does not prove later
healing or zone steps completed; the panel explicitly preserves that boundary.
Confirmed writes leave the journal, so multi-step interruption after confirmation
still needs a separate action lifecycle. No ability JSON fields changed.


### Height-aware aura reach and adjacency

canReachFloor combines vertical range with a symmetric exact opening check through
all intervening blocking floors, within the lower creature's occupied footprint.
It must be paired with horizontal footprint/radius checks. Automation aura membership
uses it; player aura painting also rejects floors beyond its radius and removes old
nodes when range changes. GM overview is retained. Roll-suggestion adjacency uses
the same height/opening check; flanking retains planar opposite-side checks.

This is vertical opening reach, not a general wall or diagonal-ray line-of-effect
solver. Existing hidden/opacity/map-image floor blocking semantics are retained.
No new automation JSON fields or trigger payloads. Full suite passed 769 tests;
a real-DOM local browser renderer check passed radius cutoff/reach/stale cleanup
and GM overview. Full gameplay aura-trigger journey, remaining range consumers,
edge/bane auto-selection UI, and remaining goal scope still require work.


### Automatic roll suggestion rules

Existing ability-runner suggestion buttons now receive active High ground when the
actor is grounded/not prone or climbing, stands fully above every selected target's
space, and target altitude is known. Creature space uses the board footprint's
largest dimension per cubic size convention; flying/hovering targets stay manual.
High-ground reason labels are short. Ranged strikes with a nearby enemy receive
Enemy adjacent using height-aware adjacency; ranged non-strikes and melee strikes
do not. Ambiguous melee/ranged keyword combinations remain pending mode selection.

14 focused suggestion tests and the full 771-test/101-file suite passed. Existing
runner consumes active suggestions and supports manual toggles. Live re-evaluation,
override persistence, browser journey, generic roller integration and differing
multi-target modifiers remain unfinished. A proposed compact per-target modifier
row was presented via an async question; do not implement that UI before approval.
Other full-goal scope remains active. No production writes/deployment.


### Power-roll suggestion refresh - 1.19.123

The existing ability roll window refreshes board suggestions every second before
rolling and immediately before each roll/reroll. Manual suggestion toggles survive
refreshes and temporary absence of that suggestion for the same actor/action/block/
target set. A new roll block or changed actor/targets resets those overrides.
Automatic refresh freezes after rolling and stops when the window closes or is
removed. Unchanged suggestions do not rebuild controls. No new UI or schema fields.
Focused regressions cover overrides, context changes, refresh, frozen rolls and
cleanup. Browser interaction QA remains pending; this is not a full gameplay claim.
Generic dice roller integration, mixed-target handling (UI approval pending),
remaining range consumers and the rest of the active goal are still unfinished.

Full regression suite passed: 773 tests across 102 files.


### Height-aware targeting guides - 1.19.124

Token and area selection range boxes now compare source/viewer floor elevations.
A floor beyond the range shows no range box. Reachable floors retain the full
horizontal range (maximum-axis distance, not a diagonal/hypotenuse calculation).
Unknown floors do not receive a misleading box. These remain advisory guides;
this does not enforce target legality or claim visibility/line of effect.
Both guides refresh from current source placement during existing token rendering,
including floor configuration/view changes. No new broad subscription or writes.
Area range initialization now runs after its overlay is assigned, fixing the
previous missing initial update. Local browser test test-range-height-browser.cjs
passed token/area opening, exact boundary, max-axis width and live height changes.
The browser uses a fresh loopback floor fixture and canonical GM floor edits.
General effect-range consumers and the rest of the active goal remain unfinished.

Full regression suite: 775 passing tests across 102 files.


### Client stamina receipts - 1.19.133

writeSheetStamina now assigns one operation ID, records the attempt in the existing
per-actor character journal before sending, and requires the same receipt ID in a
successful response. Confirmation clears that record; failures/timeouts retain it
and expose error.operationId. Late success after the deadline cannot clear it.
No write is replayed and no Action review UI was restored. The receipt describes
only the character stamina write, never completion of subsequent ability steps.

Real localhost browser checks passed for a normal client write and a server-
committed write whose response was withheld: exactly one send, canonical saved
value, read-only receipt confirmation and unconfirmed journal retention across
reload. Forced/teleport zone damage and rejected sheet synchronization also pass.
Full npm test: 791 tests across 105 files, zero failures. Unit coverage includes
mismatched receipts and late response retention. No live campaign writes.

Remaining: read-only recovery integration and explicit board/sheet reconciliation,
not automatic replay of damage or whole abilities. Preserve all other original
goal requirements and pending UI proposals.


### Read-only stamina response recovery - 1.19.134

After an unconfirmed stamina response, writeSheetStamina performs one bounded
GET operation-status lookup (up to three seconds). It requires the same operation
ID, stamina action, successful receipt and requested saved values. A matching
receipt confirms this write and clears its local reminder; no POST is replayed.
Missing, mismatched, failed or stalled reads retain uncertainty and reject the
original action. This check happens inside the still-pending stamina callback,
not after the ability has already been abandoned or reloaded. It does not replay
later ability steps, reconcile newer conflicting values, or scan old reminders.

Browser verification passed for an accepted save with its response withheld:
only one write, receipt-based completion and no stale reminder after reload.
Unit checks cover missing/mismatched receipts, wrong saved value, late original
response and stalled read deadlines. Full suite passed 792 tests/105 files before
one additional focused rejection/deadline test, which also passed. No live writes.
The broader goal, mismatch reconciliation and pending UI decisions remain open.

Fresh forced-zone browser check also passed with VTT_TEST_STALL_SHEET=1: a missing receipt keeps the action unconfirmed, with one write and no replay.


### Aura ability save confirmation - 1.19.135

handleAutomationSetAuraRequest now requests and awaits the canonical placement
save before resolving applied:true. Failed persistence rejects its callback;
optimistic aura state is not proof of completion. Existing aura identities and
payload shapes are unchanged. No visible UI additions.

New test-aura-registration-browser.cjs first reproduced the old behavior: its
callback resolved while the write was held. After the fix it passes held-save
pending state, accepted canonical record, rejected save and reload persistence
on a fresh loopback fixture. Actual cross-height aura effect membership remains
an independent unfinished journey; do not substitute this registration test.

Current requirement/evidence navigation is docs/vtt-active-goal-status.md. The old
roadmap checklist is retained as history, with an explicit current-status link.
Pending UI proposals and all remaining original scope stay open.

Shared damage, healing, temporary stamina and damage-refund chat omit enemy current/maximum stamina when the board returns `hideHitPointValues:true`. This flag is derived from the player audience even for GM-run abilities. Damage amounts and immunity/weakness adjustments remain visible. It is a runtime hook result, not an authored JSON field.

### September 27 movement clarification

Existing teleport distance is checked against the selected destination's maximum
horizontal/vertical displacement. The user chooses the destination height before
the move commits; a grounded airborne arrival yields a separate fall review.
Height labels are surface elevation + 1. Forced-movement collision damage now uses
the shared authoritative resolver and durable per-target records, including authored
damage type. Falls offer editable damage and Prone with uncertain outcomes retained
for GM review, never automatic replay. No new ability JSON fields were introduced.


### October 2 test-report corrections (1.19.186)

- Player projection carries `automationTraits` (characteristics, size, Stability,
  immunity and weakness) and `monsterTriggerHooks`. These are automation inputs,
  not a player stat panel. Shared enemy damage chat omits defense arithmetic as
  well as stamina totals. Hidden-token/floor projection still applies.
- Authored trigger cards register separately by their card index under one ability
  readiness ID. Runtime delayed-trigger replication remains unsupported.
- Area ally/enemy/self filters use the casting placement, including monsters.
- Monster action events map action to main, triggered_action to triggered, and
  villain_action to villain. Initial monster cost handling does not emit a second
  generic resource-spend reminder; existing Malice reservation remains authoritative.
- Damage and healing events read canonical hp.current; automated healing awaits
  its placement save before reporting success or firing stamina events.
- Forced movement has no smaller-versus-larger penalty. A larger creature's melee
  weapon ability adds one square before Stability. Runtime requests carry effective
  ability keywords. Legacy ignoreSizePenalty remains accepted without introducing
  an automatic size penalty. Voluntary shift/collision behavior is still pending.
- Winded fallback reads live placement HP, captured placement HP, then PC vitals.
- Surge damage uses the highest characteristic, at most three surges, on one chosen
  target of the first damage effect. Separate later damage effects and the two-surge
  potency option remain outside this automated selection; resolve those manually.

### One vocabulary - November 26, 2026

- `primitives.js` holds the one list of each: `ONGOING_EFFECT_KINDS`, `MOMENTS` + `MOMENT_ALIASES` (`normalizeMoment`), `AREA_HOOKS` + `AREA_HOOK_ALIASES` (`normalizeAreaHook`), `LIMIT_SCOPES` + `LIMIT_SCOPE_ALIASES` (`normalizeLimitScope`). The board's modules read the same tables from `vtt/assets/js/state/normalize/automation-words.js`; `__tests__/one-vocabulary.test.mjs` fails when the two differ.
- Aliases are read at: `persistent` `tickAt` / `expiresAt` / `expires` / `triggers`; trigger `match.event`; lifetime `expires.event`; aura `triggers[].event`; condition rider `when`; `usageLimit.scope`, `oncePer.scope`, `setScopedFlag.scope`, `ifScopedFlag.scope`; heroic resource rule `event` and `limit.scope`. Stored values keep the form each reader always used.
- `powerRoll.edge`, `powerRoll.bane` (0-2): kept by the schema (they were dropped into `_extra` and never read).
- `powerRoll.bonuses[]`: `{ label, when (ifTarget facts), modifier, damage, potency, tier }`. Shown as roll-window chips by the runner (`cardRollBonusSuggestions`).
- `buff.tier`, hiddenEffect rider `tier` (1-3): the roll's outcome is at least that tier (`suggestedMinimumTier` in the runner; a `tier` suggestion from `power-roll-suggestions.js`).
- Condition rider `whose`: `bearer` (default) or `source` (runs at the turn start or end of the creature that applied the condition).
- Trigger and aura events add `winded`, `dying`, `maliceSpent`.
- Board: a `persistent` zone's effects run through `applyOngoingAutomationEffects` (the same code as auras, riders and self-resolving triggers). `boardConditionDuration` and `normalizeConditionDurationValue` live once, in `automation-words.js`.
- Not merged: the three stores behind "once a ..." marks (scoped flags on the token, heroic resource rule limits, zone entries). They share their scope words only; a resource rule's limit and an ability's scoped flag still cannot see each other.

### Second round - November 26, 2026

- `condition` (`damageWeakness`, `damageImmunity`): `attribute` (one or a list) and `multiplier` are added to `amount` when applied.
- Condition rider effects take `attribute` (and `multiplier`); the runner writes the number into the rider as the condition is applied. Auras and areas do the same from the caster's kept characteristics.
- `shift.attribute`: added to `distance`.
- `freeStrike.ask`: `"target"` sends the strike to the striking creature's own player (an owner question carrying a task, `owner-question.js`).
- `heal.recoveries` on a creature that is not the clicker's own asks that creature's player first (`askTokenOwner`).
- Trigger `match.filter`: `teleport` (move), `includesSurge` (damage, damageDealt).
- "Once a ..." marks are one store: `placement.scopedFlags` (`scoped-flags.js`). A heroic resource rule's `limit` is a mark with `resource:` in front of its key; `placement.resourceLimits` is no longer written. Round and turn marks name their fight (`round:3@<fight id>`).
- `persistent.terrainCost` is read back as well as `difficultTerrain` (a saved area lost its difficult terrain).
- Chat: an area's line says why it went off; a feature modifier is announced only when it changed the ability.

### Third round - November 26, 2026

- `buff`: `stabilityBonus`, `saveBonus`, `potencyResist` (+ `attribute`); `moveThroughWalls`; `turnOf`. Read by `vtt/assets/js/ui/stat-bonuses.mjs` (forced-movement Stability, the save window's bonus, the potency check) and `movementRulesFor`. `buff` is one of `ONGOING_EFFECT_KINDS`: the rider is built by `AbilityAutomationPrimitives.buffRider` for the runner and the board.
- `condition` / `buff` `duration`: `startOfTurn`; `turnOf` (`source`, `target`). On the token: `duration: { type: 'end-of-turn', targetTokenId, at: 'start' }` and `skipTurn: true` (`combat-effects.js` `partitionEndOfTurnConditions(..., { at })`; cleared at the turn-start boundary).
- `breakTerrain` (`count`, `within`, `what`, `area`, `label`): context `breakTerrain` -> `VTTBoardCallbacks.breakTerrain` -> `ability-break-picker.mjs` -> `api/v2/ability-break.php` (`SyncV2Store::abilityBreakOffer`, `abilityBreak`). The Director's page drops whoever stood on a floor square a confirmed change broke (`dropOnNewlyBrokenFloor`).
- `raiseTerrain` (`height`, `attribute`, `at`, `material`): context `raiseTerrain` -> `VTTBoardCallbacks.raiseTerrain` (`templateTool.createWallOfCubes`, then each occupant is set on top and landed).
- Area `effects` damage: `perSquare` (`persistent-zone-geometry.js` `countPersistentZoneSquares`). `persistent.terrainFor`: `enemies` / `allies` (`terrain-zones.mjs` `zoneCostFor(zone, waiver, mover)`).
- Every window that asks something opens at one spot (`vtt/assets/js/ui/popup-spot.js`); a second one open at the same time steps aside.
- Recipes: `ai-reference/vtt-json/elementalist-levels-1-5.json` (it was `elementalist-levels-1-3.json`, with 15).

### Fourth round - November 26, 2026

- `ownerQuestionRoute({ ranTheTurn })`: the user who held the turn keeps what its end asks. Board: `thisUserRanTheTurn` (set in `runAcceptedCombatTransitionEffects` from `interactionOwnerId` / `previousInteractionOwnerId`). Server: `resolvePromptRecipient(..., $fallbackFirst)` gives a turn's start to whoever started it when the hero's own player is away.
- `popup-attention.js` `mountPopupAttention().hold({ target, ms })` (`window.vttPopupAttention`): a one-second shield over the page and a ring on the question. Called by `holdClicksFor` in `runPendingHeroResourcePrompt` and for a handed move (`pendingMove.by` is who asked).
- A buff's numbers may be negative; `stat-bonuses.mjs` `signed()`.

### Fifth round - November 26, 2026

- Recipes: `ai-reference/vtt-json/elementalist-levels-1-5.json`, 35 Elementalist abilities and features of levels 1 to 5. The name's suffix says where it goes: `(trigger)` a Triggers entry, `(feature)` the feature card, `(aura)` a no-action maneuver.
- `spend` rider: `else` (nothing spent) and `perSpent` (runner `effectsTimes`). Teleport `spend.perAttribute` (runner `teleportSquaresPer`).
- A `buff` sent to a picked group with nobody in it goes to nobody (runner `applyEffects`); it used to land on the user.
- Aura triggers: `whose` is read back from its saved place beside `filter` (it was lost on the second read, becoming `occupant`); `whose: "self"` matches an ability its owner used (board `automationAuraTriggerMatches`, the event's `actorId`).
- A `persistent` card that is only terrain (`tickAt: "never"`, no triggers) no longer warns.

### Sixth round - November 27, 2026

- `potencyReduce` effect; a condition's `potency` record (token-conditions.js `normalizeConditionPotency`, runner `applyPotencyEffect`, board `handleAutomationReducePotencyRequest`, callback `reducePotency`).
- `surgeGain.amount` may be a number reference (board `actionNumberForPlacement`). The fight's start waits for authored triggers to be registered (`fireCombatStartBoundaries`).
- Disengage: `disengageBonus` on a movement rule, board `disengageSquaresFor`, controller option `getDisengage` and `formatDisengageSummary`.
- Teleport `duringMove`: the `move` event carries `squares`; teleport-cost.js `squaresWalked`, `squaresFrom` (nearest of several); the picker's `origins`.
- `moveArea` effect; board callbacks `getPlacedArea`, `movePlacedArea`.
- `getTeamForPlacementId` gives an object no side.
- Recipes: 37 in the Elementalist library (`Disciple of Fire (trigger)`, `Storm of Sands (move the area)` added).
- Not built: a surge's damage as fire (Disciple of Fire); giving back the movement after a mid-move teleport; concealment inside an area.

### Seventh round - November 28, 2026 (Brandon's first evening on the real map)

- Push preview: the number is the square asked for, "stops after N" beside it, and the squares past a wall on the push's line are offered in the second colour (board `predictAutomationMoveLanding` `asked`, guide `wallCells`, board3d `integration.mjs`).
- Teleport `to: "opposite"` (board `onlyCells`), forced movement `afterTeleport` (runner `state.teleported`). Recipe: `ai-reference/characters/uploads/pippa-phase-inversion-strike.json`.
- The hover highlight follows the pointer over a mini's own box too (`tokenLayer` pointermove).
- Minion squads: one command for the whole squad (`writeSquadStateToMembers` uses `updatePlacementsByIds`); "Minions Drop" shows on the Director's page only (`watchSquadPoolsForDrops`).
- "Universal" is a tab that starts shut, in both trays (universal-actions.js `universalHeading`, `universalOpen`); a sheet's own copy of a universal action is listed under it.
- `moveArea` with nothing placed says so over the token.
- The Smoldering Step aura's switch carries no keywords.

### Eighth round - November 28, 2026 (later that evening)

- Push label as tags: "Push 6 · wall 2 · damage 6" ("7/6" when past the push's distance).
- The square opposite is never refused: with none usable nothing is highlighted and any square can be picked; `afterTeleport` only says what the book says.
- A cancelled turn takes its start-of-turn gain back and returns the same amount when the turn starts again that round (board `noteTurnStartGain`, `moveTurnStartGains`; marks `resource-gained:` / `resource-back:` among the token's scoped flags; the Director's page does it).
- "Dead (off the tracker)" in the Director's condition list sets the body mark (`placement.dead`, `setPlacementDead`); a dead creature is left out of the turn tracker's entries and the Table's foe list, and a group shows through another member (combat-renderer).
- An entry labelled "no action" (an aura that is simply on) is listed under Passive in the hero tray; the sheet is not changed.
- A sheet's own copy of a universal action with no automation of its own is not listed in the tray: the universal one is (universal-actions.js `heroUniversalNames`, the list's `formerly` names such as Knockback's "Push"; character-summary-panel.js `plainCopy`). One with a recipe of its own is kept. The sheet is not changed. Zepha's manifest no longer needs her four entries deleted for the tray to be right; deleting them only tidies the sheet.
