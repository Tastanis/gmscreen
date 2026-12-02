# Ability Automation

This folder contains the character-sheet ability automation system: paste-in JSON authoring, runtime execution, and inspector for debugging.

Start here before changing automation code. Saved ability data, paste UI, runtime execution, and VTT board effects are kept separate.

**Never block an ability; only inform** (Brandon, October 19, 2026: "never block abilities. just inform. we should always be able to force through things"). Out of range, no line of sight, not enough heroic resource, a target or square that does not fit: the runner and the board say so (a warning, a highlight, a note in the prompt) and the user can always go ahead. Do not add a check that refuses an ability or leaves it impossible to finish. Target picking already works this way: any token can be picked, and range is shown as a guide only.

For LLM-friendly authoring docs, read [`AUTHORING.md`](AUTHORING.md). For the registry of every supported field, hook, and feature, read [`REGISTRY.md`](REGISTRY.md).

## File Map

- `primitives.js` — Single source of truth for vocabulary: block types, effect kinds, conditions, damage types, durations, forced-movement verbs, target predicates, distance forms. Add new vocabulary here first.
- `schema.js` — Normalizes/validates JSON automation against v3. Lenient — surfaces warnings but never blocks save (per A2 questionnaire answer). Exposes `normalizeAutomation`, `summarizeBlock`, `describeAutomationSteps`, `hasAutomation`.
- `catalog.js` — Shorthand parser (LLM-import only). Not used by the runtime.
- `runner.js` — VTT runtime executor. Walks `automation.cards` top-to-bottom, dispatches effects through context callbacks. Exposes `window.AbilityAutomationRunner.open(options)`.
- `paste.js` — Character-sheet authoring UI: a JSON paste dialog. Replaces the v2 builder. Exposes `window.AbilityAutomation.open(actionId, type, currentAutomation, onSave)` matching the legacy signature so the sheet integration is zero-touch.
- `inspector.js` — Read-only inspector modal for one ability. Shows runtime steps, normalized JSON, raw JSON, warnings. Exposes `window.AbilityAutomationInspector.open({ action })`.
- `automation.css` — Styles for runner, paste, inspector, and the small "configured" pip on character-sheet ability buttons.
- `AUTHORING.md` — Format spec. Paste alongside an ability description into an LLM to get JSON output. Self-contained — should never need a code grep.
- `REGISTRY.md` — Flat reference of every supported value, hook, and feature with implementation status.
- `../../vtt/assets/js/ui/automation-target-prompt.js` - Shared VTT target-picker prompt markup used by the board and smoke fixture.
- `../../vtt/assets/js/ui/automation-trigger-ready.js` - Shared trigger-ready state helpers and blue `!` token indicator renderer used by the board and smoke fixture.
- `../../vtt/assets/js/ui/automation-move-display.js` - Shared presentation helper for the final forced-movement or teleport range shown by the board picker.
- `../../vtt/assets/js/ui/automation-resistance.js` - Pure resistance math for partial/all immunity and Stability bypass; imported by the board and covered by focused tests.
- `../../vtt/assets/js/ui/automation-trigger-lifetime.js` - Shared authored-trigger lifetime helpers for turn, round, and combat boundary expiry.
- `../../vtt/assets/js/ui/forced-move-record.js` - What a forced move was, kept on the creature it moved (`placement.lastForcedMove`), and the sums for adding to it: one total, Stability once (`amendForcedMovement`).
- `../../vtt/assets/js/ui/ability-log.js` - What each ability did, kept on its user's token during a fight (`placement.abilityLog`).
- `../../vtt/assets/js/ui/scoped-flags.js` - "Once a turn / round / fight" marks, written on the token during a fight (`placement.scopedFlags`) so every page knows.
- `../../vtt/assets/js/ui/owner-question.js` - A yes/no put to the player who owns a token, on that player's screen (`ifPrompt` with `"ask": "target"`): whose page asks, the question as written on the token, and the answer (`placement.questionAnswers`).
- `../../vtt/assets/js/state/normalize/automation-words.js` - The format's one vocabulary for the board's modules (moments, area hooks, "once a ..." scopes, the effects that run by themselves, duration words). The same tables as `primitives.js`; a test holds them together.
- `../../vtt/assets/js/ui/teleport-cost.js` - The price of a teleport that goes farther for a spend: bands on the map, the question at a landing that costs.

## Integration points

- `../index.php` — Loads primitives → schema → catalog → paste → inspector → runner for the character sheet (in that order).
- `../../vtt/templates/layout.php` — Loads primitives → schema → catalog → runner for the VTT (paste/inspector aren't needed there).
- `../../vtt/assets/js/ui/character-summary-panel.js` — `startAbilityAutomation()` opens the runner with board hooks.
- `../../vtt/assets/js/ui/board-interactions.js` — Owns `selectTarget`, `selectAreaTarget`, `applyDamage`, `applyCondition`, `checkPotency`, `forceMove` event handlers.

## Saved data shape

```js
action.automation = {
  schema: "ability-automation/v3",
  version: 3,
  warnings: [],   // populated by normalize; surfaced in inspector
  passives: [
    { kind: "standFirm", label, condition, stabilityBonus, preventConditions }
  ],
  cards: [
    { type: "target",     id, name, mode, predicate, count, optional, distance, ... },
    { type: "powerRoll",  id, attribute, bonus, target, tiers: { tier1, tier2, tier3 } },
    { type: "effect",     id, target, effects: [...] },
    { type: "trigger",    id, condition, effects: [...] },
    { type: "persistent", id, cost, resource, tickAt, expiresAt, effects: [...] },
    { type: "branch",     id, condition, then: [...], else: [...] },
    { type: "choice",     id, name, prompt, options: [...] }
  ]
}
```

`automation.cards` (the field name is retained from v2 for minimal sheet-side churn) is the runtime execution order. Block types are orthogonal — multiple targets, multiple effects, etc. all allowed.

Unknown properties are preserved under one `_extra` object on the normalized schema node. `_extra` is reserved normalization metadata, not an author-facing field. Loading or saving legacy data automatically flattens malformed `_extra._extra...` chains; fields nearest the real schema node win only when the same unknown key appears more than once.

`automation.passives` is for always-on board-state traits on features, traits, or monster passive abilities. `standFirm` is active while adjacent to an ally, adds its temporary Stability bonus to forced-movement math, highlights the sidebar Stability value in green, and warns when `prone` or `frightened` is applied.

## Runtime flow

For each block in `automation.cards`:

1. `target` — VTT prompts the user to pick token(s) or place a template. Result is stored under `state.groups[block.name]`.
2. `powerRoll` — Open dice modal; board-hosted runs can show clickable suggested edges/banes from current map state before the user rolls. The user rolls, picks a tier, accepts. The runtime then walks `tier.effects` and dispatches each effect against the resolved target group.
3. `effect` — Walk `block.effects` against the target group (no roll).
4. `trigger` - With structured `match`, registers on the VTT trigger bus. PC trigger actions in the Triggers list auto-register when that character is in the active scene. Trigger cards embedded in main actions/maneuvers run in card order, allowing "hit/select a target, then watch that target" abilities. Optional `expires` metadata unregisters the listener at turn, round, or combat boundaries. Resolving a ready trigger skips the trigger card and runs the follow-up cards with the captured event payload. Without `match`, posts a chat reminder.
5. `persistent` — Register a board-side persistent zone when a prior area target exists; otherwise post a chat reminder.
6. `branch` — Evaluate a condition such as `strained`, `winded`, `keyword`, `prompt`, `mark`, or `scopedFlag`, then run the selected nested card sequence.

7. `choice` - Ask for one option, optionally narrow execution keywords, then run that option's nested cards.

Effects can specify their own `target` to override the parent block target. `target` may be a single group name or an array of group names, allowing one power roll tier to damage multiple targets and apply different riders to each.

Damage effects normally use one scalar `damageType`. When the rules let the
resolver choose among two or more types, authors use
`damageTypeOptions: ["fire", "cold"]` instead. The schema removes duplicates
and unsupported values, and the runtime asks once per effect before applying
that chosen type to all of the effect's targets. The scalar and options fields
are alternatives; an options list never supplies a silent first-item default.

Damage effects can set `ignoreImmunity: true` to bypass all matching immunity or a non-negative integer to bypass that many points. Forced movement uses the parallel `ignoreStability` field. Potency supports both `onFail` and `onResist`, evaluated per target, so conditional values can resolve through one correct effect rather than stacking two resistance calculations.

`condition` effects can apply `hiddenEffect` riders. These are stored on the VTT placement like conditions, but they are hidden from token condition text and the normal condition picker. The sidebar still renders them under Auras, Conditions, & Effects with a remove button. Supported automatic hidden riders currently include `rollModifier` suggestions for edge/bane/double-edge/double-bane in the power-roll modal, with optional `nextMatchingRoll` consumption. Numeric condition riders such as `damageWeakness` and `damageImmunity` also stay removable in the sidebar and token settings, but render with player-facing labels such as `Fire weakness 5`.

Target cards use `distance` to display an advisory selection range. The picker
never rejects an out-of-range click. An explicit
`selectionGuide: { range, form }` is available when the visual guide
intentionally differs from the rules distance; legacy numeric `range` is
normalized into the standard distance path.

Follow-up target or area blocks can set `rangeOrigin` to the name of an earlier
target/area block. The guide is then centered on that selected token or placed
location; omitting it retains the caster default.

Ordinary conditions can carry persistent
`riders: [{ id, when, target, effects }]`. The board assigns a stable
condition-instance identity, records each handled turn boundary before
applying effects, and runs the rider only while that exact condition remains.
Supported timings are `turnStart` and `turnEnd`; see `AUTHORING.md` for the
bounded effect list and paste-ready JSON.

VTT-only utility effects include `floatingText` for the giant centered combat banner and `startTurn` for Hesitation-style turn starts. `startTurn` is preflighted before action-cost spending so invalid timing can warn before heroic resource is spent. After confirmation, an authenticated player can force-start an allied combatant even when another turn is active or that combatant was already marked complete; enemy turns remain GM-only.

PC power-roll surge controls refresh the caster's live sheet value immediately before the modal opens. An available surge lights the control, hover/press feedback makes it visibly actionable, and the selected button remains highlighted as `Surge Armed` until the roll resolves or the selection is removed. VTT heroic-resource changes use the narrow authenticated resource-sync route so allied-character automation does not require full-sheet ownership.

Token `aura` effects can be visual-only or automated. Automated auras store `affects`, `triggers`, `effects`, and optional `expires` on the VTT placement, move with the owning token, and resolve against the live occupants at timing boundaries or when a token enters the aura. Multiple automated auras can coexist on one token and are toggled separately from that token's right-click settings. Aura ticks support damage, healing, temporary stamina, surge gain, conditions, mark-gated branches, floating text, and notes.

Top-level `passives[]` do not run in card order. The VTT reads them from the token's character-sheet features or monster passive data whenever board state needs the trait.

Triggered effects can also target dynamic event groups: `eventActor`, `eventSource`, or `eventTarget` (plus `trigger*` aliases). These resolve from the captured event payload for delayed reactions. `trigger.effects` default to `eventActor` unless the trigger block sets `effectTarget`.

Each effect is dispatched by `kind`:

- `damage`, `condition`, `forcedMovement` (push), `potency`, `spend` — full implementation via board hooks.
- `forcedMovement` (pull/slide/vertical) — verb passed through; board may fall back to push behavior. See REGISTRY.md.
- `heal`, `temporaryStamina`, `teleport`, `swap`, `freeStrike`, `resourceGain`, `floatingText`, `startTurn`, `note` — full implementation via board/sheet hooks.
- `cascade`, `other` — chat reminder; manual application required.

On the VTT, automated damage and forced movement resolve only after the
canonical board save succeeds. Authenticated players may use ability effects
against any visible placement, including enemies. This does not grant ordinary
drag control of enemy tokens, and hidden or GM-only placement fields remain
protected. Damage and healing status messages show exact current/maximum
stamina for allies and for the GM. Player views omit those totals when the
affected placement is marked as an enemy, matching the enemy HP-bar and token
settings privacy boundary.

Canonical turn transitions route start-of-turn and end-of-turn questions to
the user who initiated that transition, while resolving automation from the
selected token's linked character sheet. Players may start or explicitly
override allied turns after confirmation, including restarting a completed
combatant; enemy turns remain GM-only.

## Authoring flow

1. The user types ability text on the character sheet (name, description, range, cost, tests). The sheet handles all of that.
2. The user clicks **Automate** on the ability.
3. `paste.js` opens a modal with a JSON textarea.
4. The user pastes (or types) JSON. Live lenient validation shows warnings/summary.
5. Click **Save** — the JSON is normalized and written to `action.automation`.
6. The user can click **Inspect** later to read the saved JSON, see the runtime-step preview, and confirm warnings.

## Local test bench

Automation tests live under `__tests__`. The support harness loads the real
`primitives.js`, `schema.js`, and `runner.js` into a small test DOM, then runs
ability JSON through the actual runtime with fake VTT hooks. Use it for
pre-deploy checks of target prompts, roll flow, branch choices, trigger
registration, and effect hook payloads.

Ability-specific scenario tests should use
`__tests__/support/ability-scenario-runner.mjs`. The scenario runner accepts a
combined `{ fields, automation }` object, fake board tokens, mark/judgment state,
scripted trigger events, and expected hook calls. It still runs the real schema
and runner, and it uses the same authored-trigger predicate helper as the board.

Example scenario shape:

```js
await runAbilityScenario({
  ability,
  scenario: {
    caster: 'caster-1',
    tokens: [
      { id: 'caster-1', name: 'Hero', team: 'heroes' },
      { id: 'enemy-1', name: 'Enemy', team: 'monsters' }
    ],
    marks: [
      { type: 'judgment', sourceId: 'caster-1', targetId: 'enemy-1' }
    ],
    event: {
      type: 'damageDealt',
      payload: {
        sourceId: 'caster-1',
        targetId: 'enemy-1',
        placementId: 'enemy-1',
        amount: 5,
        keywords: ['Melee']
      }
    }
  }
});
```

Focused command:

```powershell
node --test dnd/character_sheet/ability-automation/**/*.test.mjs
```

Full JS suite:

```powershell
npm test
```

Browser smoke test:

```powershell
npm run test:automation-smoke
```

The browser smoke fixture verifies the actual target picker HTML, power-roll modal path, damage hook dispatch, and trigger-ready token indicator/payload path in a local headless Chrome or Edge session.

## Important invariants

- Plain JavaScript only. No new dependencies.
- Do not modify `handler.php`.
- Saved automation lives on `action.automation`.
- The character sheet's manual `tests` array is separate — never merge.
- `automation.cards` order is execution order.
- `paste.js` saves through the `onSave` callback only — no direct fetch.
- `runner.js` does not mutate the board directly. All board effects flow through `state.context.*` callbacks.
- VTT board state changes propagate through the existing board state persistence/sync paths.
- When adding a new effect kind, condition, etc.: update `primitives.js`, then `schema.js` normalizer, then `runner.js` dispatcher, then `AUTHORING.md` and `REGISTRY.md`.

## What other pages know about an ability (November 25, 2026)

An ability still runs in the browser of whoever clicked it, and its working state (targets, roll, tier) is that page's
own. Four things are now written on tokens, where every page reads them:

- `placement.lastForcedMove` on a creature that an ability force moved: the squares asked for, the size bonus, the
  creature's Stability, where it started, who moved it and from whose page, the round and turn. It is written in the
  same change as the move (or by itself when Stability took all of the move). `amendForcedMovement` adds to it.
- `placement.abilityLog` on the ability's user, in a fight: the last six abilities that went off (name, kind,
  keywords, targets, roll, damage in all and to each creature, squares each creature was moved, resource spent).
  `VTTBoardCallbacks.getAbilityLog(placementId)` reads it. It costs one more board change for each ability used,
  which is why it is written only while a fight is running.
- `placement.scopedFlags` on the token a "once a turn / round / fight" mark belongs to, in a fight.
- `placement.questionAnswers` on a token whose owner was asked a yes/no by another page's ability (`ifPrompt` with
  `"ask": "target"`). The question travels as one of the token's open questions (`pendingHeroResourcePrompts`, event
  type `ownerQuestion`), the same road as every question sent to a player, so there is no new feed and nothing new
  for the host to answer while it waits: the asking page watches its own copy of the token. One routed question is
  three board changes (asked, taken up, answered). Old answers are dropped as new ones are written.

**A change an ability makes after its last awaited step must itself be awaited.** A board change belongs to the undo
group that is open when it is SENT, not when it is asked for. The ability's record is its last change; sent after the
runner had closed the group, it became a group of its own and the first Ctrl+Z took back only the record. The runner
waits for it.

## Who is asked (November 26, 2026)

Every question that is sent to somebody follows one rule (`questionIsForThisPage` in `owner-question.js`): the user it
was sent to shows it; a page that has taken it up keeps it, and shows it again after a reload; the Director's page
shows anybody's once it has waited 25 seconds with nobody taking it up. A token's open questions
(`pendingHeroResourcePrompts`), an area whose time is up and a trigger's offer each had their own copy of this.

What travels as an open question on a token, by `eventType`: a heroic resource gain (the default), `ownerQuestion` (a
yes/no for a target's own player), `saveEnds` (a creature's saving throws at the end of its turn), `auraForcedMove`,
`persistentBreak`. (`forcedMoveAmend` is no longer written: squares added to a forced move are placed by whoever used
the ability, on their own page. One left by a page that has not been reloaded is still shown.) A new round drops the
ones that are no longer wanted and keeps `ownerQuestion` and `saveEnds`.

- **Saving throws.** A turn's end runs on the page of whoever ended it. The creature's own player rolls its saves, on
  their own page; a monster's are the Director's. The Director, ending a turn from the Director's page, keeps them.
- **Notices cost nothing.** "X's Slowed has ended." and the list of conditions at the start of a turn are also shown on
  the page of the creature's own player. Nothing is sent for them: every page already sees the change.


### Taking someone else's turn

Whoever was taking a creature's turn keeps what that turn asks (Brandon, November 26, 2026: "I do want players to be able to take other players turns sometimes"). "Taking it" means they started it, Director or player:

- **Its start**: the hero's own player gets the question if they are at the table; if not, whoever started the turn does (`SyncV2Store` `turnStartResourceRecipientId`).
- **Its end** (saving throws, an area whose time is up): whoever was holding the turn keeps them (`thisUserRanTheTurn`, from the transition's `previousInteractionOwnerId`; `owner-question.js` `ranTheTurn`). The Director ending a turn from the Director's page keeps them as before.
- A player who only ended another hero's turn by starting their own was not taking it: that hero's questions go to its own player.

### A second to see it

A question that arrives unasked (one another page sent here, a move an ability hands this player's hero) freezes this page's clicks and keys for one second while a ring closes in on the window (`vtt/assets/js/ui/popup-attention.js`). A click already on its way to the map cannot land on the new question, or on a creature while a target is being asked for. Never for what a player opened by their own click, and not on the page of whoever used the ability.

### Where a question opens

Every window that asks something on the board opens at one spot (`vtt/assets/js/ui/popup-spot.js`): a quarter of the way down the screen, just right of where the hero panel sits, on the part of the board nothing covers. That covers the ability windows (confirm, targets, the roll), the spend window, resource questions, the damage type, the confirm windows and the save. It is never under the chat or a Table drawer, and a window follows the spot while nobody has dragged it. The notices across the top, the waiting line and the dice window keep their own places, moved onto the uncovered board. The fall review keeps its own place too (about 62% across), measured on the uncovered board.

A new kind of question calls `window.vttPopupSpot.place(modal)` (and `.clamp(left, top, modal)` while dragging) rather than working out a place of its own.

## Known gaps (deferred to later phases)

- Trigger listeners auto-mark the watcher's blue `!`; they do not mutate a triggering roll that has already been accepted. Roll-changing reactions still need player/GM resolution from the ready trigger. (A forced move CAN be added to after it is made: `amendForcedMovement`. Damage is given back by `halveTriggeringDamage`. A roll has no such record yet.)
- Vertical forced movement (Z-axis); horizontal push/pull/slide are fully wired.
- `cascade` effect kind — fires another ability as a free triggered action. Needs stable cross-ability identifiers and a recursive runner entry point. Phase D candidate.
- Recovery-style heals now decrement the target PC's `currentRecoveries` through the VTT sheet save path. Non-PC targets or unresolved sheets still fall back to chat/no-op behavior.
- Marks (judged by, marked by, bonded).
- Teleport's destination picker reuses the slide overlay, which means clicking an occupied cell triggers a slam (technically wrong for teleport). Picking an empty cell behaves correctly.
- Auto-resolution of fired triggers — today the bus marks the watcher's blue `!` overlay and the user clicks to resolve. Intentional: keeps the player in the loop.
- Standalone inspector page listing every ability across every character.

When implementing any of these, update `REGISTRY.md` so authors know.
