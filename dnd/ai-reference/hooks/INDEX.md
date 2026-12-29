# Automation Hooks Reference

## Resolving a shared action

Start with the [field registry](../../character_sheet/ability-automation/REGISTRY.md#shared-resolution-and-board-effects) and [examples](../../character_sheet/ability-automation/AUTHORING.md#choosing-the-right-shared-action). Paths here are relative to `dnd/vtt/assets/js/`.

| Gameplay job | Call path |
| --- | --- |
| Apply or decline help | `ui/power-roll-suggestions.js` provides toggles. `getPowerRollSuggestions`, `askedTestBonuses` and `consumeRollRiders` share token conditions with The Table’s requested tests. |
| Choose targets and pay for a follow-up | `ui/character-summary-panel.js` and `ui/monster-ability-runner-glue.js` feed the same runner. Separate the actor and action payer for summon commands. Distinguish a canceled picker from a completed move. |
| Ask each owner | `askTokenOwner` uses `ui/owner-question.js` and the existing pending prompt and answer lists. A player chooses an index. Only the originating card contains executable effects. Respect the popup attention guard and the GM’s takeover. |
| Correct one recorded hit | `answerStrike`, `sync-v2/placement-stamina.js`, `sync-v2/placement-rebase.js`. Preserve separate regular and temporary Stamina. Retry against the current confirmed revision. A fall uses its own ID. |
| Read a strike from this round | `getRecordedStrikes` calls the authenticated `api/v2/recorded-strikes.php` on demand. The server checks the active scene, encounter, visibility and catalog or matching monster card. Keep custom strikes manual. |
| Maintain map effects | `ui/linked-areas.js`, `ui/wall-effects.js`, `ui/token-aura-records.js` and `ui/counter-rules.js` use confirmed movement and existing turn boundaries. Wall rules are also checked by PHP movement validation. |
| Restore or create tokens | Use `fallenTokens` and `restoreFallen` for existing bodies, `summonCopies` for temporary copies and `ui/summons.js` for command profiles. Never replace a body’s own abilities from a template. |

The canonical hook registry is `../../character_sheet/ability-automation/REGISTRY.md`. This file maps the registry to the code that implements the hooks.

JSON authors can reference current action values, filter targets, choose a teleport origin, apply one roll by target, and maintain separate casts. [Field registry](../../character_sheet/ability-automation/REGISTRY.md#shared-action-hooks) · [Runnable recipes](../vtt-json/elementalist-shared-hooks.json)

## Main Flow

1. Ability JSON is normalized by `../../character_sheet/ability-automation/schema.js`.
2. The runner in `../../character_sheet/ability-automation/runner.js` walks `automation.cards`.
3. PC abilities get VTT callbacks through `../../vtt/assets/js/ui/character-summary-panel.js`.
4. Monster abilities get the same board callbacks through `../../vtt/assets/js/ui/monster-ability-runner-glue.js`.
5. Board-side CustomEvents are handled in `../../vtt/assets/js/ui/board-interactions.js`.

## Board Callback Surface

`window.VTTBoardCallbacks` is exported from `board-interactions.js` and includes target selection, area selection, damage, healing, PC recovery spending, conditions, potency checks, forced movement, teleport, swap, free strikes, persistent zones, token auras, marks, trigger events, scoped flags, floating combat text, automation-driven turn starts, board-state power-roll suggestions, and hidden roll-rider consumption through `consumeRollRiders`.

`showFloatingText` drives the giant centered VTT banner. `audience:"all"` syncs the banner through combat turn effects; `audience:"self"` stays in the current browser. `startTurn` requests a combat turn start and supports a preflight mode. For Hesitation Is Weakness, either team's open pick phase is valid; an active combatant blocks the ability before resource spending and tells the player to wait. A successful Hesitation start records the special centered banner as a shared combat effect so every connected client displays it. Other confirmed player overrides can force-start allied combatants; enemy starts remain GM-only. The PC runner's `getSurges` context hook refreshes the live sheet value before rendering a power-roll surge control.

Board damage and healing callbacks may return exact stamina values to the local runner, but player-facing status text must not display current/maximum stamina for placements whose canonical combat team is `enemy`. The GM and allied placements retain exact totals. This is presentation privacy, not an automation JSON field.

Token stamina floats are transient synced combat effects. The initiating client displays the float immediately, then shares the same stable effect ID with other clients. The final renderer rejects a second delivery of that ID while allowing separate effects with the same amount, so multi-hit abilities are not collapsed.

`setAura` can be visual-only or carry automation metadata from an `aura` effect. Automated token auras store `affects`, `triggers`, `effects`, and optional `expires` on the placement. Multiple automated auras can coexist on one token, keyed by source/ability and toggled separately from token right-click settings. They move with the owner token and check live occupants when timing triggers fire, when an occupant starts their turn, when a token enters the aura, or when an event-bus trigger such as `actionUsed` fires.

Check `REGISTRY.md` before authoring against a hook. If it is not listed there, treat it as unsupported.

## Trigger Bus

`window.AbilityTriggerBus` lives in `board-interactions.js`. Authored trigger blocks use `match.event` and `match.filter`; PC trigger actions in the active scene are registered by the board as passive listeners. The runner's `registerTrigger` context hook still exists as a fallback/debug path. PC triggered actions are always-on once the character token is present in the active VTT scene; the player does not click the ability or open the character summary to start listening. Triggered abilities light the ready marker and are resolved manually unless the trigger block has `autoResolve:true`, in which case the trigger block's own `effects` run immediately. The triggered-action tray dot is also a manual override: clicking a spent/red dot makes the token ready again and clears the round-used flag so non-free authored triggers can arm before the round resets.

## VTT Automation Prompt UI

PC heroic-resource spends use draggable in-app VTT modals, not native browser `prompt`/`confirm` dialogs. Variable spends (`maxAmount`) show stepper buttons. Free-strike target selection uses the board picker plus a small draggable target prompt; right-click map panning remains available because these dialogs do not use a blocking backdrop.

Target-selection prompts can be customized from ability JSON with `promptTitle` and `promptText` on a `target` card. The runner also supplies a generic damage prompt when a target card is immediately followed by damage against that same target group. Token target cards with custom or inferred prompt text use the board picker as the single visible prompt, including `Skip` for optional target cards.

Recovery-style heals (`{ "kind": "heal", "recoveries": N }`) call `spendRecoveryForTarget`, which acts on the **target's** sheet: for a matched PC target it decrements `hero.vitals.currentRecoveries` before applying stamina healing. This works regardless of whether the caster is a PC or a monster, so a monster ability can heal or drain a PC target's recoveries. Targets with no recovery pool (e.g. another monster) skip or fall back to a chat reminder.

Manual Damage fires `damage` and `damageDealt`, including hits fully paid by temporary Stamina. Direct total edits and sheet syncs can emit `staminaChange` or `staminaZero` without inventing an attacker. Ready damage offers wait for a tracked hit to be confirmed. `damagePools` records the placement, regular and temporary amounts, plus post-hit totals when temporary points were spent. The runner passes `damageRefund` to the board for reductions. A changed or unverified pool may require GM review.

## Monster-Specific Runtime Notes

The full monster authoring reference is `monster-automation.md` (this folder). Monster ability execution is bridged by `monster-ability-runner-glue.js`.

- Villain and malice categories spend from `window.MaliceTracker`.
- Malice reservations record the actual debit. If the GM confirms an ability whose cost exceeds the pool, cancellation restores only the points removed, including zero when the pool was empty; it cannot create Malice from the unfunded portion of the cost.
- Monster trigger blocks with a structured `match` are auto-armed on the bus whenever the placement is in the active scene (`registerMonsterAuthoredTriggersForPlacement` in `board-interactions.js`). Player clients arm them too via the stripped `monsterTriggerHooks` placement field, so events caused by a player's own client still mark enemy triggers ready.
- Confirm a monster reaction before claiming it or paying Malice. A cancellation in the tray leaves it ready. The confirmed token revision decides which client took the offer. An actor may choose between separate events for the same ability. The snapshot carries `offerId` and `triggerIndex`. A manual fire still uses `manualTriggerResolution`. Non-free triggered actions use `consumeTriggeredAction`. Each Malice spend stays with its own action for Undo.
- Monsters should use `flatBonus`; attribute lookup exists as a fallback.
- Monster heroic `spend` falls back to a native `confirm()` dialog (the monster context omits `spendHeroicResource`); `resourceGain` and `surgeGain` post manual chat reminders (`applyResourceGain` / `applySurgeGain` are not passed). Recovery heals are NOT monster-blocked — `spendRecoveryForTarget` is wired and acts on the target's sheet.
- `showFloatingText` and `startTurn` are passed through to monsters like PCs.
- Winded state is based on token HP at or below half max HP.

Zone-entry correlation: locally acknowledged normal `vtt:token-moved` hooks include
movementOperationId and movementRevision. Server movement receipts are built by
`../../vtt/lib/ZoneEntryReceipt.php` and stripped from player event projection.
Canonical entry reservations are available through api/v2/zone-entries.php.
Normal walking entries now reserve before applying supported damage/condition effects,
then acknowledge completion. Condition callbacks await canonical persistence, just
as damage callbacks do. Failed or uncertain effects leave a GM recovery record;
completed or reviewed entries cannot receive a second execution grant after reload.
Unsupported zone effects require manual review. Forced movement, teleport and swap entries use accepted operation IDs and durable claims. No authored JSON fields changed.
Walking claims bypass the legacy local round cache; server boundaries decide.
Granted effects on the same creature execute sequentially per client, preventing
overlapping zones from racing their own placement saves.
Claimed zone effects validate the latest received zone record before dispatch.
Ended or materially changed zones leave review status instead of executing stale
queued effects. Already dispatched callbacks cannot be cancelled by this check.

`vtt:automation-apply-swap` exchanges both tokens' columns, rows and floors in one
forced placement batch. It requires actual scene placements and awaits acceptance
before reporting success or checking zone entry. Save failure rejects the callback
(or resolves skipped/save-failed when no reject callback exists). Normal walking
hooks do not fire. Forced/swap zone claims use the same durable authority.

Teleport/swap check zone entry at the destination; forced movement checks its path.
Zone entry and recurring effects interpret targets relative to the caster. An enemy-only zone cannot hit its own caster. Claimed damage and conditions wait for confirmed changes. A failed step leaves a GM review record with the steps that were already confirmed. A single linked primary hero can settle the token and sheet via the same Sync V2 placement command. A response without `sheetSettled` still uses the character-write adapter.

Forced-move, teleport and swap callbacks now wait for their zone-entry outcomes.
Unresolved entries reject instead of reporting success to a later ability step;
the movement itself remains accepted. Swaps wait for both tokens' entry checks.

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

Round-, turn-, and encounter-limited heroic-resource rules require active combat when the
event happens. The board rechecks the original scope when it delivers and applies a
delayed offer. Explicit combat-start and combat-end rules still run at the boundary.
At turn start, the connected hero's player gets the resource or upkeep question.
When that player is away, a connected Director can answer as soon as the turn starts.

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

A late acknowledgement after the confirmation deadline does not remove its
interrupted-action reminder; the caller already failed and later ability steps
may not have run. Use read-only receipt review to reconcile that outcome.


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


### Height-aware adjacency effects - 1.19.125

Opportunity-attack and authored move predicates use each recorded endpoint floor,
height and shared openings, rather than filtering on the mover's final floor.
A one-square open vertical gap may be adjacent; a five-square gap or solid floor
is not. Stair/fall transitions inspect endpoints only, without invented floor
paths. The existing same-floor square-step pass-by check remains bounded at 200
steps; fractional final steps now terminate at the destination instead of
oscillating. This is not a new continuous swept-path solver. Move hook endpoint
payloads retain levelId. Stand Firm applies the same vertical/opening reach filter
before its existing ally/footprint checks. No new UI or authored fields.

Full suite passed 780 tests across 103 files, including acknowledged movement
floor retention, ascent/descent, openings, pass-by, fractional movement and Stand
Firm integration. Full browser opportunity-attack gameplay remains to be verified.
The rest of the original goal remains active, including the pending approved-UI
responses, remaining distance consumers and broader gameplay/recovery checks.


### Ability distance integration - 1.19.126

The board getDistanceBetween callback, heroic-resource getSquareDistance environment,
and zone-rule getSquareDistance environment now share placementSquareDistance.
It measures nearest occupied squares and takes max(horizontal, floor elevation
separation); it does not use token centers or a hypotenuse. Missing tokens, invalid
coordinates or unknown floors return null. Distance is separate from visibility
and openings. Normal-move trigger distance also includes endpoint floor height,
while movement budgets and push/pull direction calculations retain their existing
horizontal semantics. No authored JSON or visible controls added.

All 781 tests across 103 files passed. test-ability-distance-browser.cjs passed
against a fresh --floors --distance disposable fixture: actual board callback,
5-square altitude, large-token edge distance, symmetric lookup, missing target,
canonical floor-height edit and reload. No live campaign writes. Broader gameplay
and remaining approved goal scope are still active.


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

### September 26 drag movement kinds

Locally acknowledged Shift drag movement emits `vtt:token-moved` with kind `shift`
and its accepted operation/revision. Built-in opportunity attacks remain restricted
to `normal`; other move predicates receive the actual kind. Ctrl/Space drag commits
use forced/teleport receipts and explicitly await zone-entry claims without emitting
a duplicate normal-walking hook. Alt ignores intervening path entry; Ctrl clipping
and collision damage use the existing awaited damage adapter after movement.
Collision damage is not atomically coupled to movement and must not be replayed
after an uncertain write. No authored ability JSON fields were added.

Ctrl-drag collisions now reserve per-target outcomes from the accepted movement's
server-computed plan. Movement, zone outcomes and damage remain awaited in order.
An uncertain damage write is never replayed; GM review is in Scenes > Zone entry
recovery. The ledger does not yet cover the authored ability-picker collision
path. forcedDestination is internal movement transport, not an authored effect
field or new automation hook. See docs/vtt-reliability-pass-2026-09-26.md.

### Map movement and falling review (September 27)

Ability-driven forced movement shares canonical collision intent and durable
typed-damage recovery with Ctrl-drag. Teleport abilities use their existing distance
and now request a destination standing height (actual surface elevation + 1).
The server checks maximum horizontal/vertical displacement. The destination chooser
warns in red about excess range but permits players to confirm it through internal
allowOutOfRange movement intent. No extra confirmation or new authoring keys.
Selected air arrivals fall unless flying. Cancellation commits no movement.
Fall Apply/Dismiss is actor-only, with editable damage, Agility and Prone; interrupted
effects remain GM-reviewable without replay. The Agility reduction is never negative;
negative Agility gives no reduction and adds no damage. Future sheet-based fall reduction and
vertical forced throws remain manual. See docs/vtt-map-runtime-release.md.
Fall Prone uses the effective ground-fall threshold, with the separate rule that
landing on another creature makes the faller prone. Each struck creature compares
the faller's size against its own Might using strict greater-than. The popup shows
these condition outcomes as text; damage overrides do not rewrite them.


October 2, 2026: player monster automation uses server-projected `automationTraits`
and `monsterTriggerHooks`, without rendering enemy defense numbers. Monster action
categories emit main/maneuver/triggered/villain event kinds. Multiple trigger cards
register independently. See the automation REGISTRY October 2 corrections.
