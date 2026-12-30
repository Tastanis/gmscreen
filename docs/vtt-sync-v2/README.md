# VTT Sync V2 — Canonical Implementation Plan

**Status:** Phase 8 complete; Sync V2 is the only shared-board synchronization system
**Canonical handoff:** This file is the source of truth for the synchronization
replacement. Read it before changing VTT persistence, Pusher delivery, board
state, combat turns, or rendering subscriptions.

## Turn automation in build 708

A turn change and the claim to run its effects are still separate commands.
The claim reads its owner and scene from the recorded transition. It takes
the same write lock, checks the revision, and stores the event and operation
receipt together with a conditional revision and timestamp update. A repeat
with the same operation ID receives the original event. The browser runs the
effects only for the first acceptance.

The claim leaves the world JSON and map parts alone in both layouts. Clear
the request's cached snapshot after advancing the revision. If a snapshot is
due, read the current world inside the transaction so an intervening edit is
included. A future base revision still returns the recovery snapshot. The
turn change and every command that edits the world keep their normal saves.
Release `lib/SyncV2Store.php` and `lib/SyncV2Layout.php` together under
`dnd/vtt`. No database migration or player data update is needed.

Run `node --test dnd/vtt/assets/js/sync-v2/__tests__/sync-v2-server.test.mjs`
for the receipt, retry, snapshot failure and intervening edit tests. The
optional Chrome check below also allocates a new player through the PHP
roster, changes the display name and login, and checks sight and movement
prompts with shared movement enabled.

## Table controls in build 707

- The character sheet owns the two shared Hero Tokens. Authenticated sync
  responses include the confirmed pair even when the board revision is
  unchanged. The Table and character card share one controller. Sheet writes
  set a specific pip to the requested state under the existing lock. Duplicate
  spends leave the other pip alone. Deploy `character_sheet/HeroTokens.php`
  with the handler and VTT. No sheet, map or database migration is needed.
- Player sight and automatic camera selection read the projected PC association.
  Preserve nulls for unavailable heroes. On older scenes only, use profile
  metadata and configured aliases. Show movement decisions to the linked
  player and GM without changing who can move an ally. Draw the current
  portrait only from the viewer's visible combatants.
- An explicit GM open request can unlock a door in the same operation.
  The server checks the authenticated role. A closed secret door stays
  concealed from players. Manual wall templates use material defaults with
  optional Stamina per square. Ability-created walls keep their own rules.

Run the optional Chrome check on loopback in PowerShell from the repo root.
It creates its own PHP site, accounts, sheets, maps and SQLite database.

```powershell
$env:VTT_TEST_TABLE_CONTROLS = '1'
node --test --test-name-pattern="Table controls" dnd/vtt/assets/js/ui/__tests__/pages-start.test.mjs
Remove-Item Env:VTT_TEST_TABLE_CONTROLS
```

## Decision

Specific-player preview has a GM-only GET endpoint `api/v2/player-preview.php`.
It validates a configured roster ID and projects a canonical snapshot with the
normal player sanitizer, without touching presence, session identity or board
state. It does not provide a write capability. GM Scenes now exposes Player view
details with roster selection, scene/floor, Follow/Browse and canonical primary
association. Its map/fog dialog renders grid, floor maps/cutouts and player fog on
an independent passive surface. Tokens now use shared floor/fog visibility,
stacking, transforms and direction badges. Fractional render positions survive
recovery/reload; backdrop padding remains part of the coordinate origin. Preview
stamina bars and trigger readiness use shared painters with explicit player
visibility; enemy numeric stamina remains hidden even in a GM preview. Condition
labels and judgment marks now use shared normalization/painters without removal
hooks or tooltip handlers. Auras use explicit shared record normalization and
painting, including owner floor/fog visibility. Token hydration shares legacy
overlay aliases and readiness handling. Persistent zones share a passive painter
with floor filtering/cutout masks and no preview End controls. Combat group colors
use the projected combat snapshot and existing group normalization in private maps.
The dialog is a captured board with explicit refresh, not a live remote viewport.
Player aura footprints now intersect intervening floor cutouts
using explicit pixel bounds in the shared template presentation helper. Same-floor
and GM repaints clear prior masks; GM overview remains unmasked. Drawing paths reuse the normal
renderer with an explicit private SVG layer and selected floor. Local preview zoom
and Fit never write canonical camera, scene or floor state.
Template floor visibility and cutout masking are extracted into the shared
template-presentation module and used by the normal board and passive areas.
The passive path does not mount template editing tools.
Circle/rectangle geometry and labels use a shared passive area painter in the
normal board and preview. Saved-template normalization, snapping and clamping use
independent template-geometry contexts. Preview areas match player bounds, labels,
rotation, colors and cutout masks. Walls use the shared passive wall painter for
tiles, diagonal joins and labels, with the same floor masks as the player board.

A GM-only `checkpoint.restoreLayout` authority now plans and atomically restores
one scene's floors, canonical grid, fog, drawings/templates and existing token
positions. Current token fields/resources, newer tokens, turns, routing and other
scenes are preserved. Missing/unsupported floors produce previewed relocations;
linked following and saved viewer-floor repair preserve Browse preferences.
`scene.layoutRestored` replaces only those four owned domains with advancing
revisions, is player-projected like snapshots, and uses focused renderer flags.
Strict reviewed world revisions reject stale previews; accepted retries survive
checkpoint archive deletion. Checkpoint rows expose Preview layout through
`GET checkpoints.php?id=...&preview=layout` and an explicit scoped confirmation
through the normal V2 command endpoint. Browser QA covers stale rejection, newer
token/resource preservation, GM/two-player convergence and reload without walking
hooks. Reopened-grid QA now
passes: existing canonical scene grids win over catalog metadata on activation,
and recovery/live grid or routing events update the active rendering grid.

Scene import authority now has an internal `installScenePackage` transaction:
one `scene.installed` event adds the four new scene domains without touching routing
or existing scenes. The same transaction writes a world-scoped `vtt_scene_imports`
catalog receipt. Retries are bound to actor and request hash, including after restart
and scene deletion. GM scene-list GET recovers pending catalog entries under the
shared catalog lock, preserving already-saved entries with the receipt marker.
Player event delivery applies the same hidden-token/floor projection as snapshots.
The reducer installs only a new scene and emits focused domain change flags.
The GM HTTP/UI importer is now exposed via `api/v2/scene-import.php` after store-level
file validation. New scenes start with playerVisible false. Show Players controls
the party map. The UI retains operation IDs on retries. The runtime's
recovery path must confirm all four imported domains before local catalog refresh
and Open copy for GM become available. Failure retains the same request for retry.
Browser QA covers both import and duplication, including catalog refresh failure
and opening the copy without navigation. The player stays on the previous scene.
The player sync snapshot can still include ordinary placements on other maps.
The catalog flag alone does not make all encounter details private.

Keep the VTT's game features, assets, token library, automation, character
sheets, and visual design. Replace the multiplayer synchronization spine in
bounded vertical slices.

The target system uses:

- PHP for authenticated command handling and authority;
- SQLite for canonical state, monotonic revisions, idempotency, recent events,
  and recovery snapshots;
- the existing Pusher Channels app as the initial realtime transport;
- HTTP event replay and snapshot recovery when Pusher messages are missed;
- a transport adapter so Pusher can later be replaced without changing game
  commands, reducers, persistence, or rendering.

Pusher is delivery, not authority. The server decides and persists the result
before anything is broadcast.

## Authorized data boundary

The user explicitly approved discarding current runtime map and board state
during this migration:

- `dnd/vtt/storage/board-state.json`
- `dnd/vtt/storage/scenes.json`
- uploaded map files and transient map-level/fog/drawing/template/combat state

Do **not** interpret that approval as permission to delete unrelated campaign,
character-sheet, monster, automation, chat, or Strixhaven data.

Preserve when practical:

- token library metadata (`dnd/vtt/storage/tokens.json`);
- token images (`dnd/vtt/storage/tokens/`);
- other reusable uploaded token art;
- character sheets, monsters, and automation definitions.

No runtime data should be deleted merely to begin Phase 0. Resolve and verify
exact paths before any later reset.

## Non-negotiable architecture

### Confirmed state

Only accepted canonical server events modify confirmed shared state.

### Ephemeral client state

Drag previews, selection, targeting, hover, camera position, rulers, open
menus, and pending indicators remain local. A drag may visually move a token,
but it does not rewrite confirmed state on every pointer movement.

### Command envelope

Clients submit intent, not a board snapshot:

```json
{
  "operationId": "uuid",
  "type": "token.move",
  "sceneId": "scene-1",
  "baseRevision": 1842,
  "entityRevision": 36,
  "payload": {
    "placementId": "token-12",
    "column": 8,
    "row": 5
  }
}
```

### Canonical event envelope

The server validates, persists, assigns revisions, and emits the actual result:

```json
{
  "revision": 1843,
  "operationId": "uuid",
  "type": "token.moved",
  "actorId": "player-2",
  "sceneId": "scene-1",
  "entityId": "token-12",
  "entityRevision": 37,
  "payload": {
    "column": 8,
    "row": 5
  },
  "serverTime": 1785350000000
}
```

Never broadcast a submitted command as though it were accepted state.

### Single event reducer

HTTP acknowledgement, Pusher delivery, event replay, and tests must all feed
the same client event reducer. Transport handlers do not mutate DOM directly.

### Snapshot policy

Full snapshots are allowed only for:

- initial bootstrap;
- scene activation when a whole scene must be mounted;
- unrecoverable revision gaps;
- explicit recovery or migration;
- backups/checkpoints.

Routine token, combat, template, drawing, fog, level, or condition changes must
not save, fetch, merge, or render the complete board.

## Incremental rendering contract

Applying an event produces a change set, for example:

```js
{
  revision: 1843,
  placements: {
    added: [],
    updated: ["token-12"],
    removed: []
  },
  combat: false,
  fog: false,
  templates: false,
  drawings: false,
  sceneRouting: false
}
```

The render coordinator routes only those changes:

| Event | Permitted rendering |
|---|---|
| `token.moved` | That token transform and directly dependent movement UI |
| `token.staminaChanged` | That token display, open summary, relevant tracker row |
| `token.conditionsChanged` | That token badges, open summary, tracker row |
| `token.added` | One new token node |
| `token.removed` | One token node plus its selection/summary/tracker entry |
| `turn.started` | Combat tracker, turn borders, movement permissions |
| `turn.completed` | Combat tracker and affected condition displays |
| `template.updated` | One template node |
| `drawing.added` | Drawing layer only |
| `fog.patched` | Affected fog cells/layer only |
| `level.changed` | Affected visibility and level controls |
| `scene.activated` | Full scene/map mount is intentionally allowed |
| Recovery snapshot | Full board reconciliation is intentionally allowed |

For one ordinary token move the diagnostic budget is:

```text
page reloads       = 0
map loads          = 0
full board applies = 0
fog renders        = 0
stairs renders     = 0
template renders   = 0
drawing renders    = 0
token patches      = 1
```

## Persistence target

The initial SQLite design may keep canonical state as JSON while still making
the state change and event append atomic:

```text
vtt_world_state
  world_id
  revision
  state_json
  updated_at

vtt_events
  revision PRIMARY KEY
  operation_id UNIQUE
  actor_id
  scene_id
  entity_type
  entity_id
  event_type
  payload_json
  created_at

vtt_operations
  world_id
  operation_id
  event_json
  created_at

vtt_snapshots
  revision
  state_json
  created_at
```

Normalized entity tables may be introduced later if actual query or write
patterns justify them. Do not normalize the schema speculatively.

## Recovery contract

A reconnecting client requests:

```text
GET /dnd/vtt/api/v2/sync.php?after=<last-confirmed-revision>
```

The server returns ordered canonical events or a snapshot when the event gap
predates retention. A client that has revision 100 and receives revision 102
must buffer 102 and recover 101; it must not silently advance to 102.

## Audience security

Hidden state must be filtered on the server before delivery. Sync V2 should use
authenticated private/audience-specific Pusher channels or equivalent
per-user delivery. Rendering hidden data conditionally is not access control.

Before production Sync V2 traffic, rotate the Pusher secret currently exposed
in Git history and load the replacement from an untracked server-only file or
environment variable.

## Migration rule

A shared domain is owned exclusively by V1 or V2. Never dual-write the same
entity. Shadow reads and comparison logging are allowed; parallel writers are
not.

Feature flags are domain-specific:

```text
sync_v2.token_movement
sync_v2.placements
sync_v2.combat
sync_v2.templates
sync_v2.drawings
sync_v2.fog
sync_v2.levels
sync_v2.scenes
```

## Phases and deletion gates

There are nine phases total, numbered 0 through 8.

### Phase 0 — Baseline, diagnostics, and fault harness

- [x] Record the canonical implementation plan.
- [x] Record the authorized runtime-data boundary.
- [x] Add counters for legacy saves, Pusher deliveries, revision gaps,
      recovery, full-board applies, token reconciliations, map loads, and page
      reload navigation.
- [x] Add a deterministic multi-client network harness with latency, duplicate,
      reorder, drop, disconnect, and reconnect controls.
- [x] Keep the existing suite green.

**Gate:** The harness and diagnostics work without changing production sync
semantics.

### Phase 1 — V2 foundation in shadow mode

Create:

```text
dnd/vtt/api/v2/commands.php
dnd/vtt/api/v2/sync.php
dnd/vtt/api/v2/snapshot.php
dnd/vtt/assets/js/sync-v2/command-client.js
dnd/vtt/assets/js/sync-v2/event-stream.js
dnd/vtt/assets/js/sync-v2/event-reducer.js
dnd/vtt/assets/js/sync-v2/recovery-client.js
dnd/vtt/assets/js/sync-v2/pending-commands.js
dnd/vtt/assets/js/sync-v2/entity-store.js
dnd/vtt/assets/js/sync-v2/change-router.js
```

Add SQLite schema/bootstrap, operation idempotency, monotonic revisions, event
replay, recovery snapshots, and Pusher transport adapter. Keep V2 read-only or
shadowed at this gate.

- [x] Add a separate SQLite authority that never reads or writes V1 board JSON.
- [x] Add an unpruned operation ledger so idempotency outlives event retention.
- [x] Add GM-only `shadow.observe` command handling with atomic state/event
      persistence and strict base-revision conflicts.
- [x] Add ordered HTTP replay and current-snapshot recovery fallback.
- [x] Add a disabled-by-default Pusher delivery adapter.
- [x] Add the entity store, single event reducer, command client, pending
      commands, recovery client, event stream, and change router.
- [x] Keep every live-domain ownership flag disabled.
- [x] Verify acknowledgement/broadcast deduplication, revision monotonicity,
      gap recovery, retention fallback, and three-client convergence under
      reorder, duplicate, loss, and disconnect.

**Gate:** Duplicate acknowledgements/broadcasts apply once; revisions never
decrease; missing revisions recover deterministically.

#### Phase 1 operating boundary

- The browser receives `syncV2.mode = "shadow"` and eight domain flags set to
  `false` from `dnd/vtt/config/sync-v2.php`.
- The new client modules are intentionally not imported by the production VTT
  bootstrap yet.
- The only accepted command type is `shadow.observe`; live types such as
  `token.move` are rejected.
- Phase 1 endpoints are GM-only because audience-specific private-channel
  authentication is not implemented yet.
- Sync V2 Pusher publishing requires the explicit server environment flag
  `VTT_SYNC_V2_PUSHER_ENABLED=1`; do not set it before credential rotation and
  private-channel authentication are complete.
- The server must have PHP's `pdo_sqlite` extension enabled. The local Windows
  PHP install includes the extension DLL but test commands load it explicitly
  because the CLI has no default `php.ini`.
- The ignored runtime database is `dnd/vtt/storage/sync-v2.sqlite`.

### Phase 2 — Incremental store and render coordinator

Introduce focused token, combat, fog, template, drawing, and scene renderers.
Canonical reducer output becomes a change set.

- [x] Replace routine full-state reducer cloning with structural domain updates.
- [x] Add a render coordinator that consumes only canonical change sets.
- [x] Add focused token, combat, fog, template, drawing, level, and scene
      renderer adapters.
- [x] Add render metrics that distinguish one-token patches, domain patches,
      scene/map mounts, and explicit full-board recovery reconciliation.
- [x] Expand the shadow reducer event catalog without enabling live-domain
      commands or production imports.
- [x] Prove with a deterministic DOM fixture that `token.moved` changes one
      token node, preserves every unrelated node/map surface, performs zero map
      loads, and invokes no unrelated renderer.
- [x] Prove unaffected state branches retain reference identity after a token
      move.

**Gate:** A synthetic `token.moved` event touches only one token and its direct
dependencies.

#### Phase 2 operating boundary

- The render coordinator lives at
  `dnd/vtt/assets/js/sync-v2/render-coordinator.js`.
- Focused adapters live under `dnd/vtt/assets/js/sync-v2/renderers/`.
- `entity-store.js` exposes an internal confirmed snapshot for reducer/render
  coordination and retains cloned public snapshots for mutation safety.
- Full-board reconciliation is reachable only through an explicit snapshot
  change set.
- Scene activation is the only Phase 2 route that may report a map load.
- The production VTT bootstrap still does not import Sync V2, and all eight
  ownership flags remain `false`. Phase 3 is the first live vertical slice.

### Phase 3 — Token movement vertical slice

Move drag/drop and keyboard movement to `token.move`. Use ephemeral visual
preview, server validation, entity revision conflict handling, and canonical
commit.

- [x] Make Sync V2 the exclusive owner of existing-token coordinates.
- [x] Route drag release and keyboard movement through `token.move`.
- [x] Preserve local GPU-composited previews without writing shared state.
- [x] Validate authenticated movement permissions on the server.
- [x] Use per-token entity revisions for simultaneous same-token conflicts.
- [x] Allow unrelated tokens to move without a whole-world revision lock.
- [x] Apply acknowledgement and HTTP replay through the same event reducer.
- [x] Patch one token transform after a canonical event without a board/map
      reload.
- [x] Overlay V2 coordinates after legacy non-movement snapshot merges.
- [x] Reject or strip legacy V1 coordinate writes while the domain flag is on.
- [x] Preserve private information by redacting hidden-token replay events
      without creating revision gaps.
- [x] Verify three-client convergence, missed-event recovery, duplicate
      handling, and simultaneous same-token retry.

**Gate:** Three clients converge under latency, reorder, duplicate, loss,
disconnect, and simultaneous same-token moves without reload or map reload.

#### Phase 3 operating boundary

- `sync_v2.token_movement` is live and is the only owner of `column`/`row` for
  existing placements.
- Drag previews and pending keyboard positions are ephemeral. Confirmed
  compatibility-store coordinates change only after a canonical event.
- Player-visible movement uses the existing Pusher board channel for fast
  delivery, with authenticated HTTP acknowledgement and ordered replay as the
  authority and recovery path. Hidden movement never enters that shared
  channel; private audience channels remain a Phase 7 hardening item.
- V1 still owns placement creation/removal and every non-coordinate placement
  field until Phase 4. V1 snapshot and op handling preserves existing legacy
  coordinates so old or cached clients cannot become a second movement owner.
- Recovery/conflict snapshots are projected per authenticated viewer. Hidden
  token events become revision-preserving `sync.redacted` no-ops for players.
- A normal accepted move performs one focused token transform patch. It does
  not call the legacy board persistence path, reload the page/map, or apply the
  full board.

### Phase 4 — Remaining placement mutations

Migrate add, remove, stamina, conditions, visibility, levels, size, ownership,
stack order, monster references, and automation-driven placement changes.
Support atomic batch commands for legitimate multi-token effects.

- [x] Import full legacy placement data and claims once without overwriting
      Phase 3 canonical coordinates or entity revisions.
- [x] Make `placement.batch` the exclusive authority for add, remove, patch,
      ownership, and legitimate multi-token mutations.
- [x] Validate the complete batch against one SQLite write-locked working copy
      and commit one state revision/event or roll back every action.
- [x] Move claim permission checks inside the same canonical transaction as
      ownership changes and placement mutations.
- [x] Route the existing placement writer choke point through V2, including
      stamina, conditions, visibility, level, size, stack order, monster data,
      automation markers, and direct token settings.
- [x] Make multi-token drag and keyboard movement atomic rather than a
      sequential series of single-token commits.
- [x] Overlay canonical placements and claims during PHP bootstrap so stale
      compatibility JSON cannot flash old placement state on reload.
- [x] Reject cached V1 placement/claim ops and strip placement collections
      from legacy full-snapshot writes while the V2 domain flag is enabled.
- [x] Disable live legacy placement dirty tracking and omit placements from
      non-placement full-snapshot payloads.
- [x] Apply frequent overlay-only updates (stamina, conditions, action usage)
      to affected token nodes and tracker/summary dependencies without a page,
      map, or full-board render.
- [x] Verify atomic multi-token success, whole-batch rollback, idempotency,
      ownership permissions, reducer change sets, and the full JS suite.

**Deletion gate:** Remove legacy placement dirty tracking, snapshot saves,
timestamp arbitration, and placement full-broadcast merges only after every
placement writer uses V2.

#### Phase 4 operating boundary

- `sync_v2.placements` is live. SQLite is the authority for the complete
  placement objects and `claimedTokens`; `board-state.json` is only an
  in-memory compatibility projection for domains that still use V1.
- Existing feature code may still construct legacy-shaped placement ops, but
  the persistence choke point translates them into one canonical
  `placement.batch` command. They never reach `state.php`.
- Entity revisions are the conflict boundary. A behind world revision may
  mutate unrelated tokens, while a stale revision for any token rejects the
  entire batch without partial state changes.
- Single-token movement retains the Phase 3 transform-only path. Multi-token
  movement uses one atomic placement batch. Frequent overlay-only placement
  fields patch affected token nodes; structural changes reconcile the token
  layer only. Neither path reloads the page or map or applies the full board.
- The shared Pusher channel is used only when a placement event is
  byte-for-byte safe for all viewers. Events containing hidden or GM-only
  placement data use authenticated HTTP replay (normally within 500 ms) until
  Phase 7 supplies private audience channels.
- V1 continues to own templates, drawings, pings, fog, map-level definitions,
  scenes, grid, and viewer routing. Placement `levelId` itself is V2-owned;
  the wider map-level domain migrates in Phase 6.

### Phase 5 — Server-authoritative combat

The server exclusively decides combat start/end, encounter, round, phase,
active combatant, completed combatants, permissions, and conflicting turns.
Automation runs from accepted canonical transitions.

- [x] Import each legacy scene combat record once without granting it ongoing
      write authority.
- [x] Add explicit `combat.start`, `turn.start`, `turn.complete`,
      `turn.cancel`, `combat.uncomplete`, `round.advance`, `combat.end`, and
      restricted `combat.patch` commands.
- [x] Decide every transition under SQLite `BEGIN IMMEDIATE`, then persist
      canonical combat and append one `combat.transitioned` event atomically.
- [x] Resolve simultaneous turn starts against current canonical state so one
      wins and later contenders receive a conflict snapshot.
- [x] Enforce GM-only encounter/round control and canonical player ownership
      checks for ally turns.
- [x] Route acknowledgement, Pusher delivery, replay, and conflict recovery
      through the same exact-replacement combat reducer.
- [x] Strip combat from ordinary board snapshots and reject cached V1 combat,
      turn, and round writes at `state.php`.
- [x] Remove the live client sequence/timestamp winner, GM intent reassertion,
      and legacy `combat.set` writer path.
- [x] Trigger combat automation only after an accepted canonical transition;
      one idempotent server-side automation claim elects exactly one GM client
      across tabs and devices.
- [x] Project hidden combat identities out of player snapshots, recovery,
      acknowledgements, and shared-channel events.
- [x] Verify atomic races, permission rejection, idempotency, focused reducer
      changes, no snapshot reconciliation for normal combat, and the full JS
      suite.

**Deletion gate:** Remove client combat sequences, timestamp comparisons,
synced advisory locks, local intent reassertion, legacy combat snapshots, and
remote/local winner logic only after all combat transitions use V2.

#### Phase 5 operating boundary

- `sync_v2.combat` is live. SQLite is the sole shared authority for encounter,
  round, pick side, active/completed combatants, and the canonical turn lock.
- Browser turn locks and optimistic tracker changes are advisory/ephemeral.
  They cannot win a race or overwrite the accepted server result.
- Authenticated players may submit an explicitly confirmed `turn.start`
  override for any allied combatant, including replacing the active turn or
  restarting a combatant in `completedCombatants`. The canonical transition
  removes a restarted combatant from that list. Enemy turn starts remain
  GM-only, and the server enforces both boundaries. GM activation entry points
  send an explicit override when bypassing the current pick side, while
  accepted automation preflights carry their override into the final canonical
  command. Requiring the explicit flag preserves simultaneous-start race
  protection for ordinary commands.
- Ordinary board, movement, visibility-change, and unload saves contain no
  combat record. Cached V1 combat operations are stripped server-side.
- `combat.patch` is deliberately narrow: auxiliary malice, groups, effect
  display history, and intent history may change without replacing turn
  authority. Player patches are limited to effect-display fields.
- Internal GM-only `combat.automation.claim` operations elect one automation
  executor by deriving an idempotency key from the accepted transition.
- A normal combat transition patches only the scene combat compatibility
  record and its directly dependent combat UI. It does not reload the page,
  map, fog, drawings, templates, stairs, or full board.
- Player-visible combat events may use the existing shared Pusher channel.
  Events whose combat or transition payload would reveal a hidden placement
  use authenticated HTTP replay until Phase 7 adds private audience channels.
- Token stamina floats display immediately on the initiating client and retain
  one stable effect ID through the combat patch and replay paths. The final
  renderer keeps a bounded tab-local ID history, so an HTTP/Pusher/snapshot
  echo of that same effect cannot display twice; distinct IDs still allow
  legitimate repeated equal-damage hits.

### Phase 6 — Remaining board domains

Migrate templates, drawings, pings, fog, levels/stairs, scenes, grid, and
viewer-specific routing independently. Do not introduce a generic
`board.updateAnything` command.

- [x] Import templates, drawings, pings, scene configuration, and viewer
      routing once into the canonical SQLite world.
- [x] Add explicit commands for template upsert/remove, drawing upsert/remove,
      ping add, fog replace, map-level replace, per-user level routing,
      activate-level, grid replace, scene activation, and viewer routing.
- [x] Use entity revisions for templates/drawings and scene/routing revisions
      for configuration races; reject stale same-entity writes.
- [x] Preserve player permissions for template/drawing/ping creation and
      player-owned viewer levels while keeping destructive/configuration
      commands GM-only.
- [x] Route acknowledgement, Pusher delivery, replay, and conflict recovery
      through the single canonical reducer.
- [x] Overlay canonical Phase 6 state into bootstrap and compatibility state
      so stale V1 JSON cannot flash or restore old board domains.
- [x] Strip migrated collections, scene fields, routing fields, and cached V1
      ops from `state.php` and ordinary snapshot saves.
- [x] Render templates, drawings, pings, fog, grid, and level/stair changes
      through focused callbacks; reserve a full scene/map mount for an actual
      scene or viewer-route change.
- [x] Correct the placement V2 interception block so placement commands execute
      at the persistence choke point instead of falling through the heartbeat
      helper.
- [x] Verify idempotency, permissions, entity conflicts, focused reducer
      change sets, PHP syntax, and the complete JavaScript suite.

**Deletion gate:** Phase 6 domains no longer have a live V1 writer. Keep the
remaining V1 transport/recovery shell until Phase 7 reconnect hardening and
Phase 8 removal are complete.

#### Phase 6 operating boundary

- SQLite now owns templates, drawings, pings, fog, map levels/stairs, runtime
  grid state, active-scene routing, and GM-configured player map routing.
- Scene catalog CRUD and uploaded map asset management remain in the existing
  `scenes.php`/upload APIs; Sync V2 owns the shared runtime state that selects
  and renders those assets.
- There is deliberately no whole-board mutation command. Shared configuration
  commands patch only their named field under one SQLite write lock.
- Same-template and same-drawing stale revisions are rejected rather than
  silently replayed over the winner. Shared scene configuration retries only
  after replacing its revision cursor from the authoritative conflict
  snapshot, and each command changes only its named field.
- Pings are append-only canonical events with bounded retention. They do not
  rewrite placements, the map, or the full board.
- Normal template, drawing, ping, fog, grid, and level events invoke only their
  matching compatibility update and renderer. `scene.activated` and a viewer
  route that changes the displayed map are the intentional full-scene mount
  exceptions.
- Sync V2 no longer publishes live canonical events on the shared public board
  channel. Authenticated role-specific channels now carry projected
  low-latency delivery; HTTP replay remains authoritative.

### Phase 7 — Recovery and reconnect hardening

Complete event replay, snapshot fallback, gap buffering, private audience
recovery, retention, and operational visibility.

- [x] Authenticate Pusher subscriptions and split canonical delivery into
      private GM and player audience channels.
- [x] Project every acknowledgement, live event, replay event, and recovery
      snapshot through the same server audience filter.
- [x] Remove hidden placements and hidden-level maps, fog, stairs, viewer
      state, and placements from player payloads while preserving revision
      continuity with redacted no-op events.
- [x] Recover immediately after first Pusher connection and every reconnect
      instead of waiting for the next periodic poll.
- [x] Require replay cursor metadata and a strictly contiguous event sequence;
      reject truncated replay responses without advancing confirmed state.
- [x] Bound the out-of-order buffer, detect conflicting events claiming one
      revision, and fall back to authoritative recovery on invalid input.
- [x] Retry ambiguous network, timeout, rate-limit, server, and malformed
      success responses with the exact same operation ID and command body.
- [x] Add recovery request timeouts and preserve caller cancellation.
- [x] Bound retained recovery snapshots independently from retained events
      while keeping the operation ledger long-lived for idempotency.
- [x] Add GM-only operational status for current/minimum revisions, retained
      events, snapshots, operation-ledger size, and configured retention.
- [x] Add recovery, reconnect, retry, overflow, and revision-conflict
      diagnostics and deterministic regression coverage.

**Gate:** Reconnect starts ordered HTTP healing immediately; gaps cannot advance
past missing revisions; duplicate or ambiguous submissions preserve one
operation identity; player transports never receive the GM projection; ordinary
recovery does not reload the page or map.

#### Phase 7 operating boundary

- Pusher remains transport only. Live commands commit to SQLite before
  `SyncV2PusherTransport::publishAudiences()` sends the accepted event.
- GM clients subscribe to `private-vtt-sync-v2-gm`; players subscribe to
  `private-vtt-sync-v2-players`. `/dnd/vtt/api/v2/pusher-auth.php` authorizes
  only the channel matching the authenticated role.
- HTTP acknowledgement, private Pusher delivery, ordered replay, and snapshot
  recovery use the same reducer. Pusher loss cannot lose canonical state.
- The 500 ms recovery poll remains a fallback, but a Pusher connection or
  reconnection also requests replay immediately from the last confirmed
  revision.
- Event retention defaults to 1,000, snapshots are created every 100 revisions,
  and only the newest 20 snapshots are retained. The operation ledger is not
  pruned with either recovery store.
- `/dnd/vtt/api/v2/status.php` is a read-only GM endpoint for operational
  revision and retention visibility.
- `VTT_PUSHER_SECRET` now overrides the legacy checked-in credential. The
  Pusher dashboard credential still must be rotated and the new secret placed
  in that server environment variable before treating the private channels as
  production-secure; code cannot perform that external dashboard rotation.
- Phase 8 removal must wait for a real three-client soak session exercising
  disconnect/reconnect and every deletion gate. Phase 7's automated fault
  harness is necessary but is not a substitute for that live soak.

### Phase 8 — Remove V1 synchronization

Remove routine snapshots, legacy Pusher full merges, grace-period guards,
authored-snapshot suppression, obsolete op buffers, and the broad store
subscriber only after every domain passes its deletion gate and real-session
soak testing.

- [x] Remove the V1 board-state route from browser configuration and stop
      bootstrap hydration from fetching or merging board snapshots.
- [x] Retire `api/state.php` with HTTP 410 so cached clients cannot perform
      whole-board reads, writes, version bumps, or public broadcasts.
- [x] Remove the V1 board-state service, op buffer, HTTP poller, public Pusher
      subscriber, local op applier, timestamp/version guard, and authoritative
      V1 snapshot merger from the production module graph.
- [x] Remove the public board Pusher channel from server and browser
      configuration; only authenticated Sync V2 audience channels remain.
- [x] Stop live bootstrap and API requests from re-running legacy JSON-to-V2
      migration or reading `board-state.json` as shared authority.
- [x] Keep the historical `_persistBoardState` feature-module interface only as
      a thin V2 command adapter; unsupported legacy operations fail closed
      instead of falling back to a snapshot.
- [x] Remove the broad `boardApi.subscribe(applyStateToBoard)` renderer.
      Canonical events now use focused V2 render callbacks, with full board
      reconciliation reserved for initial bootstrap, recovery snapshots, and
      actual scene-routing changes.
- [x] Remove obsolete V1 tests and add a source-boundary regression test that
      prevents retired modules, routes, broad subscriptions, and startup calls
      from returning.
- [x] Verify the remaining VTT and ability-automation suite, Sync V2
      replay/reconnect/race tests, PHP syntax, and SQLite authority tests.

**Gate:** The running browser has one shared-state writer and one recovery
protocol. Ordinary mutations cannot reach a board snapshot endpoint, public
board broadcast, V1 poller, version/grace winner, or broad render subscriber.

#### Final operating boundary

- SQLite, authenticated V2 commands, monotonically revised canonical events,
  private Pusher delivery, and ordered HTTP recovery are the complete
  multiplayer synchronization spine.
- Requested ability tests are canonical `requestedTests` state. Create,
  reassign, resolve, claim, cancel, and complete are explicit V2 commands.
  HTTP recovery projects records only to the initiator, assigned roller, and
  GM; the shared player Pusher event is redacted. Atomic `claim` prevents two
  open tabs from applying the same returned tier effects.
- Feature modules may still call `_persistBoardState` by its historical name,
  but it accepts only recognized placement or board-domain operations and
  derives explicit V2 commands from dirty domain markers. It never serializes
  or transmits the board.
- A placement batch that changes `levelId` also resolves any unique PC
  profile/name association and writes that player's viewer level in the same
  SQLite transaction and canonical event. Unlinked or duplicate matches do
  not pull a viewer. Player bootstrap repairs stale pre-existing viewer state
  from the unique linked PC token; ordinary GM browsing and Activate remain
  separate viewer-routing commands and never move tokens.
- `api/state.php` intentionally returns 410 for every request. Do not restore
  it as a compatibility fallback; cached clients must refresh.
- Initial load and an authoritative recovery snapshot may reconcile the full
  board. An actual scene-routing change may mount a full scene. Token,
  placement, combat, fog, grid, level, template, drawing, and ping events use
  their focused render paths.
- Placement fields that own separate visual layers must explicitly refresh
  those layers from the focused placement event. In particular,
  `persistentZones` remains canonical placement state, while remote zone
  casts and removals redraw only the persistent-zone overlay instead of
  relying on a broad board subscription.
- A PC character sheet is the cross-scene authority for current and maximum
  Stamina. Each scene placement keeps a V2-owned projection for combat and
  rendering. The GM refreshes linked PC placements from their sheets after
  startup and scene activation; subsequent token changes write the linked
  sheet through the narrow stamina endpoint. Dormant placements never push
  merely because they exist, and explicit profile metadata takes precedence
  over normalized token-name aliases.
- Interactive controls inside focused overlay layers must be excluded before
  map capture-phase pointer handlers begin selection, targeting, or panning.
  Persistent-zone End controls submit their placement patch once, wait for
  the canonical result, and report a rejected save instead of failing silently.
- Scene catalog and uploaded asset CRUD remain in their dedicated APIs.
  Runtime scene selection and every shared board domain remain V2-owned.
- Before production sign-off, rotate the external Pusher credential into
  `VTT_PUSHER_SECRET` and run the documented GM plus two-player soak session.
  These are deployment validation tasks, not reasons to restore V1 code.

## Required verification

### September 2026 product reliability work

- [x] Template edits use explicit entity commands for the changed shapes only.
  Authentication assigns ownership; players can edit/remove their own temporary
  templates, while persistent/ownerless structures remain GM-managed. Templates
  refresh on startup/recovery and hidden-floor payloads are omitted for players.

- [x] Drawing gestures use explicit V2 upsert/remove commands and focused
  startup/recovery rendering. Erase/clear/undo use entity deltas, not a whole-scene
  replacement. Players manage their own drawings; GM can manage any drawing.
  Author IDs are assigned by server authentication. Hidden-floor drawing payloads
  are excluded from player snapshots/events. See `docs/vtt-improvement-plan.md`
  for behavior, test commands, and the remaining product roadmap.
- [x] Diagnostic capture uses the authenticated GM logical snapshot endpoint;
  restores initialize a new isolated SQLite world with current local source,
  Pusher disabled, and separate local sessions. No raw live WAL copy or production
  state command is used. Separate file assets are not a transactional site backup.

Use at least GM, Player A, and Player B clients. Inject latency, jitter,
duplication, reordering, dropped broadcasts, disconnects, reconnects, and
duplicate operation IDs.

Invariants:

- clients at the same revision have identical permitted projections;
- revisions never decrease;
- an operation ID applies at most once;
- rejected commands never alter confirmed state;
- accepted combat transitions trigger automation once;
- hidden information never reaches player payloads;
- ordinary changes never request or render a full board;
- disconnects heal without user reload.

## Stop conditions

Stop and investigate instead of layering on another guard when:

- a V1 and V2 path both write the same domain;
- a transport callback contains game rules or DOM mutations;
- a normal command needs a full snapshot to succeed;
- browser timestamps are proposed as shared authority;
- a revision advances without applying the corresponding canonical event;
- a test passes only by disabling reorder, duplicate, or reconnect behavior.

## Current-code orientation

Command client diagnostics include `commandState` lifecycle notifications with
operation ID, command type, status, and failure reason/status (no full payload).
The UI retains unresolved operation notices independently of later accepted actions.
An ingestion failure after server acceptance is unconfirmed locally and requires
reconciliation; it must not be described as a server rejection. This display does
not persist or retry new commands and is not a second shared-state writer.

Recovery/bootstrap failures emit dedicated diagnostics and carry `syncRecovery`
on their error objects. The board routes these to connection status instead of
token-save notices. Connected status requires a recent successful server check;
the manual check uses the existing recovery stream and never replays a rejected
command as a new write. External transport readiness alone is not synchronization
proof.

### Authoritative floor movement (September 7 follow-up)

`FloorGeometry.php` resolves stair traversal and destination support within the
token-move or placement-batch transaction. A floor-changing token move emits a
`placement.batchApplied` event with its complete placement and linked-user level
mutations. Ordinary moves retain `token.moved`, including canonical floor and
resumable `_floorTraversal` metadata. Players cannot patch that metadata or choose
an arbitrary floor. Client stair/fall listeners do not submit additional V2 writes.
Movement commands accept bounded waypoint paths and `walk`, `forced`, or `teleport`
intent; generic position patches default to forced movement. Both forced and
teleport movement bypass stairs but check destination support. `MovementUndo.php`
stores bounded server-owned receipts on canonical placements. `token.move` with
`undoRevision` restores the receipt's coordinates, floor, and stair progress;
supplied coordinates cannot override the receipt. Actor, token revision, and
geometry must match. This is a new accepted event, not a revision rollback. Receipts
are stripped from added/cloned placements and cannot be patched by a client.
Flight and whole-group undo remain pending in `../vtt-improvement-plan.md`.

Token movement requires an existing canonical placement. It never reconstructs a
missing token from an earlier API read. Player token/team and hidden-floor
permissions are checked again inside the same SQLite transaction as movement,
so concurrent deletion or permission changes cannot be bypassed by stale input.

Floor-changing `token.move` results retain `movementKind` when represented as
`placement.batchApplied`. Normal-movement DOM hooks are emitted for acknowledged
walking only; undo, forced/teleport movement, unrelated patches, and remote replay
are excluded. The DOM footprints retain source and destination floor IDs.

Startup player-view reconciliation preserves explicit `manual` and `activate`
viewer entries. My token's floor explicitly submits the existing `level.user.set`
command for the caller's linked token floor; it does not submit a placement edit.
Automatic linked-view changes on canonical token floor transitions are unchanged.

Explicit `level.user.set` and `level.activate` validate their destination against
the current scene configuration inside the write transaction. Level 0 remains
valid. Missing destinations are rejected; hidden destinations are allowed only for
the authenticated GM's own view, never for a player view or group activation.

`levels.set` also reconciles saved viewer entries within its transaction. Players
on hidden or deleted floors return to the nearest surviving visible lower floor,
or Level 0. The GM may retain an existing hidden-floor view, but deleted floors
are invalid for everyone. Cleanup uses a manual view without a stale token link;
valid views and token positions are untouched. `levels.replaced` carries the
resulting viewer state, with hidden GM entries removed from the player projection.
The reducer replaces that viewer state alongside floor configuration, so replay
and offline reload agree.

`level.delete` is a GM-only, scene-revision-checked command. It removes the named
floor and relocates its current occupants in one transaction and `levels.replaced`
event. Token destinations use the old floor ordering and current surviving support:
skip hidden floors and fully unsupported footprints, preserve partial support,
and stop at Level 0. Position/resource fields stay intact; traversal and movement
undo receipts referencing the removed geometry are cleared. Linked player views
follow each token's actual landing. `levels.set` uses the same relocation logic
when it removes floors, so alternate configuration paths cannot strand occupants.
The event carries placement mutations through normal audience projection, reducer,
and focused token rendering without walking hooks. The scene list refreshes from
the canonical floor event. The deletion button no longer sends separate placement
and viewer saves.

Floor removal also deletes drawings/templates bound to removed floors and their
`fogOfWar.byLevel` entries in the same transaction. `removedContent` carries
idempotent, scene-scoped entity removals; hidden-floor entity identifiers are
omitted from player events. The cleaned fog projection travels in the same floor
event. Incoming stair `linkedLevelId` references are cleared on base and surviving
floors, preserving stair shapes and unrelated links. Other floors/scenes and media
files are untouched. Both `level.delete` and floor removal through `levels.set`
use this cleanup. The confirmation explains these effects before deletion.

Floor hide/unhide events capture affected-floor entities in their transaction.
The player audience turns these into removals or sanitized reveals, removing the
raw visibility payload. Projection-only placement mutations preserve entity
revisions (including migrated revision zero); they do not represent movement or
new library usage. Drawing/template reveals preserve revisions as well. GM
canonical entities remain unchanged. Fog visibility uses the same floor event.

The initial player HTML now projects its canonical snapshot through the same
V2 audience filter as snapshot recovery, before converting to compatibility
board state. Hidden floors and their entities must not appear briefly in bootstrap
data. Viewer-floor changes refresh the focused token, template, fog and persistent
zone layers as well as map layers and the floor indicator; they do not remount
the whole board or write shared state.

Token `movementMode` is `ground` (default), `fly`, or `hover`, selected manually
through token settings. Fly/Hover bypass stair crossings and unsupported-floor
falls for ordinary and alternate movement. Landing runs support resolution inside
the placement batch; applying Prone, Grabbed, Restrained, or Unconscious converts Fly to Ground and resolves any fall,
while Hover persists. Mode changes clear traversal and stale movement receipts.
Players may change modes only on movable, non-hidden-floor tokens. Canonical
revisions and linked floor following remain authoritative. This adds no ability
effect kind: flight eligibility, height, other speed-zero effects, fall damage, and
vertical targeting remain manual, as shown beside the control.

### Configured player roster

The VTT roster is configured in `dnd/vtt/config/player-roster.json`, with an
optional server-only `VTT_PLAYER_ROSTER_PATH` override. It is a JSON array of up
to 100 existing player profile IDs: lowercase letters, digits, hyphens, and
underscores (1–64 characters, starting with a letter or digit). `gm` is implicit
and must not appear. IDs are normalized and deduplicated; invalid configuration
fails visibly. The default preserves the current four players. This does not
create login accounts or character sheets; IDs must match those existing records.

The store loads this roster for token/profile floor following. Bootstrap includes
the same public IDs and initializes client bindings before any board state or UI
mounts. Show players includes offline roster members. Character profile eligibility
and name fallback use the configured client list; duplicate-token ambiguity still
returns no implicit primary token. Shared allied movement permissions are unchanged.
Reload clients after changing server configuration. The GM Tokens panel includes
a collapsed Player roster editor. Its GM-only `api/v2/player-roster.php` endpoint
reads the public IDs and a content hash, then saves under a separate file lock
with atomic replacement. A stale hash returns 409; the editor retains the draft
and offers Load current roster. Validation failures also retain the draft. Saves
do not mutate canonical board state or its revision. The UI explains that accounts
and sheets must already exist and asks users to reload open VTT tabs after saving.

The GM token menu can select `primaryPc` for a linked PC placement. It is runtime
association metadata, not an ability JSON field or ownership grant. Switching
copies clears the previous flag and sets the new flag in one placement batch.
The server rejects duplicate primary flags, invalid types, and unlinked profiles.
Players cannot change the flag or profile/owner/controller metadata. The resolver
prefers the single explicit primary, falls back to a unique linked placement, and
does not choose between ambiguous duplicates. The choice affects subsequent floor
following and My token's floor; selecting it does not move a token or camera.
Player snapshot/bootstrap projection includes a derived `pcTokenAssociations` map
per scene. Each configured profile maps to its visible selected token ID, or null
when hidden, on a hidden floor, missing, or ambiguous. This is audience metadata,
not a canonical writer domain. The shared player event stream carries the same
map in `viewerPcAssociations` on placement batches and floor configuration events.
The reducer updates association state without changing scene entity revisions and
refreshes floor controls only when the map changes. An explicit null prevents
fallback to a visible duplicate. Hidden token IDs are also removed from saved
viewer references in player snapshots, and hidden-token movement cannot pull a
linked viewer. Revealing the token restores the association through normal events.
Broader camera policy remains pending.

Players can choose Follow my token's floor or Browse floors per scene. The
canonical `level.user.set` entry optionally includes boolean `followToken`, with
the absent value retaining legacy follow behavior. The preference survives later
manual/token view entries and GM activation. Placement batches, token movement,
undo, and deletion relocation skip automatic token-follow updates when false;
deleted/hidden viewing-floor cleanup still chooses a valid floor. My token's floor
is a one-time return and does not enable following. Selecting Follow returns to
the available primary in the same view command and enables later floor following.
This controls floor selection only; it does not move tokens or grant ownership.

Roster removal leaves historical primary flags inert. They cannot block unrelated
placement changes; newly selecting or relinking a primary still requires a valid
configured profile. The GM can clear an obsolete primary and relink it in one
batch. This avoids stranding a scene after a roster edit without allowing fresh
invalid associations.

### Named scene checkpoint archive

The GM scene list also offers Export scene JSON through the read-only
`api/v2/scene-export.php`. `ScenePackage` emits `gmscreen-scene/v1`, combining the
selected catalog scene and folder metadata with placements, sceneConfig, drawings,
and templates from one canonical snapshot. It includes image URL references and
the source board revision. User floor preferences, projected association metadata,
entity revisions, undo receipts, and interrupted stair receipts are excluded.
Fog/floor geometry and placed token resource/condition values are retained.
The package is limited to 16 MB. Metadata is read separately from canonical state;
image bytes, character-sheet stores, chat, and global combat are not bundled.
Export does not create checkpoints or mutate board state. Import/duplication and
full scene geometry restoration remain pending.

The GM Scenes panel supports Preview scene JSON through
`api/v2/scene-import-preview.php`. It accepts only `gmscreen-scene/v1` packages,
checks domain structure, unique/matching entity IDs, floor/stair/fog references,
floor/entity count limits, and HTTP(S)/site-relative image references. The request
limit is 32 MB to allow formatted JSON; compact package data remains limited to
16 MB. Counts and image references are derived from contents, not trusted from
the package manifest. The preview renders file text through textContent and never
writes catalog or board state. It is a review step, not a completed installer:
canonical field validation, ID remapping, installation, and retry recovery remain
pending.

Scene catalog creation (including folders), grid/visibility updates, and deletion
serialize their full read/modify/write sequence with `withVttBoardStateLock`.
This is catalog-file coordination, not a return to legacy board-state persistence.
Previously only deletion held that lock, allowing concurrent creates/edits to lose
catalog entries or resurrect deleted records. Import/duplication must use the same
coordination boundary. The disposable concurrency regression launches 18 PHP
writers while holding the deletion lock, then verifies all creations and unrelated
field updates survive after release.

`SceneCheckpointArchive.php` stores immutable scene captures in
`vtt_scene_checkpoints`, partitioned by world ID. Capture/read/list/delete are
exposed only through the GM-authenticated `api/v2/checkpoints.php`. A capture
records one coherent canonical snapshot revision and the scene's placements,
sceneConfig, drawings, and templates. It does not capture character-sheet files,
chat, global combat, routing, media bytes, or other campaign stores. Asset paths
remain references. The archive is limited to 100 entries per world and 16 MB per
capture; old checkpoints are never silently pruned.

Archive operations do not mutate canonical state or advance its revision. Reusing
an ID with the same name/scene returns the original immutable capture, including
after scene removal; changing its identity is rejected. Restore must be implemented
as new canonical commands/events with explicit scopes, never by replacing the
world row with an archived snapshot. The scene preparation UI supports capture,
listing, download, confirmed deletion, and reviewed position restoration.

`GET checkpoints.php?id=...&preview=positions` produces a read-only plan against
the current world revision. It lists only column/row/floor changes on still-existing
captured placements, counts newer placements preserved, lists skipped missing
tokens/floors, and flags changed grid/floor configuration.

`checkpoint.restorePositions` is GM-only. It accepts the checkpoint ID and the
reviewed world revision, recomputes the position plan on the server, and checks
that revision again inside the placement-batch transaction. A stale preview is
rejected without retrying against newer state. The result is one ordinary
`placement.batchApplied` event, including linked player floor changes, with no
walking automation. Restore preserves current stamina, conditions, other fields,
and newer tokens; missing tokens/floors are skipped exactly as shown in the preview.
The internal restore batch supports up to 5,000 position changes within the normal
1 MB action payload limit; ordinary public placement batches retain their 100-action
limit. Accepted operation IDs return their original event on retry, even after
archive deletion. Full scene geometry restoration remains pending.

The legacy paths being replaced are primarily:

- `dnd/vtt/assets/js/ui/board-interactions.js`
- `dnd/vtt/assets/js/state/store.js`
- `dnd/vtt/assets/js/state/persistence.js`
- `dnd/vtt/assets/js/services/board-state-service.js`
- `dnd/vtt/assets/js/services/board-state-poller.js`
- `dnd/vtt/assets/js/services/pusher-service.js`
- `dnd/vtt/assets/js/services/board-state-op-applier.js`
- `dnd/vtt/api/state.php`

Do not delete them wholesale. Route one domain to V2, verify its gate, then
remove only that domain's obsolete V1 branches.

Persistent-zone floor ownership is placement runtime state: the selected area
result supplies levelId, registration preserves it, and occupancy/entry compare
floors through persistent-zone-geometry.js. No whole-board writer or new sync
command is introduced; zone records remain inside their owning placement's V2
update. Legacy missing floor data resolves to level-0. Rendering and preview use
that saved floor. Floor deletion removes deleted-floor zones from all owning
placements atomically with relocations. Each affected placement advances once;
zone-only mutations do not trigger linked-view changes. Retained zones repaint
after map-image load on recovery. Never infer zone floor from a moving caster.

Zone-entry deduplication work now has trusted movement evidence. ZoneEntryReceipt
is generated inside movement authority from accepted footprints and canonical
combat encounter/round state. Walking, forced and teleport actions produce it; undo does not. Full receipts stay
in server/GM event records and are stripped from player projection; client hooks
carry only the accepted operation ID and revision. Zone-entry claims must
resolve that stored event rather than trusting client coordinates or round keys.
POST api/v2/zone-entries.php now validates the movement actor, canonical boundary,
current token position/permissions, existing visible floors and zone entry geometry.
It reserves a pending claim in the world-scoped vtt_zone_entry_claims SQLite ledger,
unique by scene/zone/creature/boundary. Stored evidence includes the zone and receipt.
Reservations never execute effects or change board revisions; repeats do not grant
execution again. GET lists up to 200 oldest unresolved entries, restricted to the
claimant except for the GM. POST action=finish acknowledges completed or
needs_review outcomes; only the GM can dismiss. Final completed/dismissed outcomes
are immutable, and repeated acknowledgements are idempotent. These are client
outcome acknowledgements, not server proof that effects executed. They never replay
effects or release a reservation. The GM Scenes panel now exposes unresolved entry
review, recorded evidence, Mark resolved and Dismiss without replay. It loads on
opening and refreshes explicitly, with no gameplay writes. The tested client claim
coordinator requires a fresh grant, acknowledges success, and leaves uncertain
responses for review without retrying effects. Normal walking entry hooks now use
that coordinator with their accepted operation ID. Damage and condition effects
await persistence; unsupported effects, rejected callbacks, scene changes or a
30-second acknowledgement timeout leave review status. Partial effects are never
rolled back or replayed automatically. Forced movement, teleport and swap entry paths now use accepted operation IDs and the same durable claim authority. Multi-client races,
round transitions and interruption variants remain broader validation tasks.

Walking eligibility must not consult enteredThisRound: GM-only timing resets do
not update that local cache on players. Always let the canonical claim boundary
decide. Within one client, granted effects for a scene/creature are queued in order
to avoid overlapping zone effects racing their placement saves. Failed executions
release the queue but keep their own review claim. The isolated browser regression
covers overlapping zones across rounds and competing GM/player walking drags.
Before every queued claimed effect dispatch, compare the captured zone with the
latest projected record. Ended zones or changed owner/floor/effects/geometry stop
undispatched work and retain needs_review. Never infer that this check cancels an
already dispatched save or provides atomicity with a remote zone removal.
Automation swaps use updatePlacementsByIds to submit both destination positions
and floors as one forced placement batch. Await its save before success callbacks;
do not split the transpose into separate per-token saves or treat boolean helper
returns as persistence receipts. Existing batch validation/projection applies.

Receipts preserve normalized movementKind. Teleport/swap claims check destination
entry; forced claims check the path. Claimed damage awaits queued character-stamina
synchronization before completion. Failed sheet writes remain needs_review; the
board and sheet are not one transaction. Old queue completions must not delete
newer entries for the same scene/profile.

Movement automation must await its zone entry promises before reporting success.
Only completed/dismissed outcomes permit continuation; unresolved results reject
without undoing accepted movement. Swaps await both participants. The picker stays
busy through the commit and effect phase, rejecting replacement pickers and ignoring
repeat destination clicks. Cancellation cannot cancel an already accepted save.

Client cutout consumers share normalizeMapLevelCutout: preserve finite fractional
coordinates and dimensions instead of truncating canonical geometry. Map masks,
template/aura/zone masks and editor copies use the same normalization. Look-down
edge visibility expands all positively overlapped cells. This does not change
canonical movement authority or introduce a new persistence path.

Token visibility preserves fractional positions and dimensions, enumerating every
positively overlapped grid cell. Cross-floor interaction intersects actual cutout
rectangles across blocking floors within the occupied part of each token cell.
Disjoint holes in one cell must not create an interaction path. Existing look-down
border presentation remains separate. Canonical server movement/fall authority is
unchanged; the old client fall processor is bypassed during V2 movement.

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
An aborted request may have committed; durable outcome records remain pending.

Movement undo history entries now include the server-accepted operationId for
new single and batch moves. Every moved member of a batch shares that ID. Older
receipts remain valid for single-token undo; absence of an operation ID must not
be guessed into group membership. This is the receipt foundation for group undo,
not its command or UI. Group membership must be derived from the accepted server
operation and every member validated before any restoration is committed.

### Atomic group movement undo command

`movement.undoGroup` accepts an anchor scene/entity and its entity revision. The
server resolves original group members from the accepted operation journal, checks
actor, current permissions, latest receipt and floor geometry for every member,
then restores all positions, floors, stair progress and linked floor views in one
world-revision-guarded placement batch. A stale member rejects the entire group.
Later moves that have themselves been undone do not invalidate an earlier group
receipt merely because the entity revision advanced. Repeated operation IDs replay
the accepted result after database reopening. Events retain the normal structural
reducer shape, carry movementKind undo and issue no zone-entry evidence. The
internal anchor is removed from player projection. Browser adapter/UI work remains.

New group movement history entries carry groupMove. The browser Undo control uses
that marker to call movement.undoGroup with only anchor and receipt revision,
including after reload. Selected groups must share the accepted operation. A
conflict refreshes the projected snapshot but never issues a new undo command.
Legacy unmarked histories retain single-token undo behavior. Browser verification
covers a real player group stair drag, floor/view restoration after reload and
whole-group rejection after a member moves again. A rename survives the undo.


### Floor-height foundation (next improvement goal)

Client map-level normalization preserves `elevationSquares` and supplies successive
one-square legacy defaults in physical order, including hidden floors. The virtual
base is zero. Player projection resolves default heights before removing hidden
floors, so filtering never changes visible distances. This is a projection only;
no broad board rewrite or V1 writer is introduced. Shared maximum-axis distance
math is independent of line of effect. Editable height authority and UI integration
remain pending in this slice; see the improvement roadmap.


### Floor-height authority validation

Canonical levels.set now rejects explicit elevationSquares values outside whole
numbers 1..1000000. Scene import validation and checkpoint layout planning use the
same validator; omitted legacy heights remain supported. A new authority regression
checks saving height 5, database reopening, idempotent replay, unchanged placements,
and rejection of null/boolean/string/zero/negative/fractional/oversized values without
any state mutation. Full regression suite: 765 tests across 101 files passed.

The floor editor, numeric token badges, height-aware ability/aura consumers, dice
suggestions, inventory tables, and remaining reliability journeys remain open.
Next slice should implement the approved floor editor against this authority path.
No live gameplay changes or deployment were performed.


### Approved compact floor editor implemented

Floor cards now show name, editable elevationSquares, View, and a retained Edit
disclosure containing map upload/rename/display/opacity/cutouts/hide/delete and a
Stairs shortcut. Ground is shown at height zero. New floors default one square
above the highest existing floor. Height edits reorder zIndex to match physical
height and reject duplicate heights in the editor. Existing level IDs and stair
links are retained. View uses explicit user-level.set through the V2 adapter;
local state changes alone are not sufficient. Cutout availability follows the
GM's actual viewed floor. Open Edit disclosures survive scene rerenders.

Browser validation passed height 5 save/reload, View and retained disclosure at
1280x720 in dark/light/Diablo. Full suite passed 765 tests; scene-manager tests
passed 11 checks. Numeric token badges and range/aura/dice consumers remain next,
alongside the remaining full-goal items. No live site writes or deployment.


### Numeric floor-height token badges

Token presentation now uses verticalFloorDistance for the displayed distance while
retaining floor-step-based visual scale. Shared token painting adds a short square-
distance tooltip/accessibility label; the passive preview inherits the same painter.
44 token-level tests passed, including explicit 5-square above/below badges and
3-square differences between elevated floors. The disposable floor-editor browser
journey now verifies a 5-square lower-token badge after height save/reload and View.

Range/aura integration remains open. Be careful: getTokenLevelPresentation's
look-down presentation still builds expanded cutout cell sets even with interaction
mode; do not use that as proof of strict line of effect. The older
getPlayerTokenMapLevelVisibility interaction path checks exact openings but only
supports looking downward. A shared bidirectional strict opening check is needed
before permitting cross-floor adjacency/auras. Existing same-floor exclusions must
not simply be replaced with display visibility. Goal remains active.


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


### Stamina operation receipt foundation - 1.19.132

sync-stamina POST accepts the existing character operationId contract. Its receipt
and stamina values are saved in the same locked AtomicJsonFile replacement.
Identical retries return the original outcome without rewriting a later edit;
reusing the ID with different values fails. Read-only operation-status can inspect
the saved result. Calls without an ID retain existing behavior. No automation JSON
fields, visible panels or automatic retries were added.

The disposable test-stamina-receipt-browser.cjs passed against the real endpoint:
receipt/value persistence, preserved maximum when omitted, newer edit retained by
old replay, changed payload rejected, read-only receipt lookup and reload.
Client writeSheetStamina does not yet issue these IDs: connect and verify that
next, preserving its timeout/no-replay boundary. This foundation does not resolve
board/sheet mismatch, guarantee cross-store atomicity or authorize automatic effect
replay. Keep the full original goal and pending UI approvals open.

Validation: PHP syntax check and full npm test pass (790 tests, 105 files).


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

## September 23 scene and visibility correction

Save Scene now marks GM scene activation/routing and persists its initial scene
configuration through the existing V2 adapter. Previously that form only updated
local state. Accepted token movements recompute shared floor/fog presentation;
the transform fast path is retained when presentation is unchanged. Visibility
changes reconcile the token layer. Fog domain events also refresh tokens and
persistent-zone overlays, without remounting the scene or restoring a broad
subscriber. See `tools/test-scene-visibility-browser.cjs` under `dnd/vtt` for the
GM/two-player synthetic regression.

## September 26 shared terrain sandbox authority

`environment.set` is a GM-only sceneConfig command for revisioned terrain, wall/
portal/roof documents and exploration reset markers. It uses existing V2 delivery,
recovery and per-document stale-write checks. Packages/copies/checkpoint layout
planning retain this domain. `FlightHeight.php` resolves retained flying altitude
in canonical placement/movement transactions; event hydration carries flightHeight.
`visionOwners` is GM-assigned, roster-validated and independent of PC sheet linkage.
The local prototype consumes this authority; its renderer/assets are not promoted
into the ordinary runtime by this change. See docs/dungeon-alchemist-map-import.md
for test evidence, migration order and outstanding authoritative wall/polygon work.
Ctrl-drag damage currently follows accepted movement with awaited separate saves;
do not replay an uncertain collision or describe it as one atomic transaction.

### Teleport stair destinations (September 26, sandbox build 462)

Grounded teleports resolve the direct start-to-end stair crossing using the same
canonical entry/exit rules as shifts. A partial climb retains `_floorTraversal`;
exiting the linked landing changes floors. Descending behaves symmetrically.
Teleport waypoints are ignored, and movement intent remains `teleport` for
opportunity attacks and destination-only zone processing. Airborne tokens retain
the existing flight behavior. This is stair-route floor inference, not arbitrary
cross-floor teleport targeting. The sandbox retains low-step side entry and upper
step walk-under behavior. Tests cover canonical persistence/reopening and both
geometry implementations; no existing user tokens are moved for this check.

### Server wall movement authority � September 26 (sandbox build 463)

`WallMovement.php` validates saved `sceneConfig.environment.walls` inside both
`token.move` and position-changing `placement.batch` transactions. It ports the
client swept-footprint/height checks: strict touching permits wall sliding,
waypoints are checked in order, open doors/windows pass, directional movement
restrictions apply, and flight/floor/ramp elevations select intersecting walls.
Stair entry/exit and falling remain in `FloorGeometry`; this does not change floor
support authority. Imported floor plates are used only to match collision height,
not to replace the rectangular server falling calculation.

Preserved policies: GM walk/shift override, teleport skips intervening walls,
trusted movement undo retains its existing receipt behavior, and forced movement
collides for GM and players. A blocked command is rejected atomically; the server
never clips a requested destination, applies collision damage, or replays effects.
The existing Ctrl drag clips first, then runs confirmed zone and damage handling.
A door closing after that preview causes rejection before damage. A later blocked
member rolls back the entire placement batch. No client wall revision is trusted.
Maps without a shared wall document retain existing behavior; migrate their design
from the original GM browser before expecting enforcement. Arbitrary GM placement
patches default to forced intent, so position-changing automation must explicitly
supply teleport/walk/shift when those semantics are intended.

Verification: 809 tests passed, including server rejection/atomicity, current door
state, waypoint detours, flight, stair height, large footprints and reload.
500 generated geometry cases and 240 actual Elfsong cases across floors/heights
matched the client checker. `final-test/test-wall-authority.cjs` verified direct
player API rejection for walk/shift/forced and accepted teleport delivery to GM,
cal and sharon plus reload. An initial browser startup timeout passed on retry.
`test-forced-collision.cjs` retained clipping and confirmed damage to both tokens.
Browser tests removed their disposable tokens; native maps and user tokens were
not edited. Production deployment and polygon-floor support unification remain
separate work. The local updater installs WallMovement.php without rebuilding data.

### Personal fog, drag labels and forced flight - September 26 (build 464)

User decisions: personal explored areas stay in each player's browser and survive
refresh, not party-wide/server-shared. Teleport may pass through darkness/walls;
only destination support applies to falling. Floor deletion cleanup is deferred
at the user's request. Grounded forced-movement slope/slam threshold is pending:
emailed a same-scale comparison of arrow landmarks 1:1 green, 2:1 yellow, 4:1 red.
These colors interpolate and use the steepest local eighth-square sample. The
existing separate cliff check is 3:1, not the red landmark.

Drag ruler shows Move / Shift / Forced movement / Teleport while dragging. Keydown,
keyup and pointer modifiers use the same Alt > Ctrl > Shift priority as release;
the label changes with a stationary pointer too. Pure measurement stays unchanged.
Local updater applies patch-drag-label.py without removing terrain projection.

Personal fog uses a stable per-player mask across owned-token switches, with
compatible legacy per-token masks merged only for the same player, scene, map,
reset epoch and geometry key. Other-player masks never merge. Terrain/map geometry
changes still select another compatible mask; refresh alone does not. Periodic
saving no longer waits indefinitely for continuous painting to stop. Browser
storage deletion/new devices remain fresh exploration. Remembered silhouettes do
not remember enemy tokens or grant current line of sight.

Height tethers already include all visible tokens, regardless of ownership.
Added inert data-tether-placement-id for browser verification; explicit GM Hidden
continues to suppress the token and its line.

Forced airborne movement retains its altitude; rising terrain intersecting that
altitude blocks the server request and participates in Ctrl-drag clipping/damage.
This is distinct from the pending grounded slope threshold. Ordinary flight still
rises over terrain; teleport ignores intervening hills. Grounded steep-slope slams,
authoritative creature collisions and atomic collision damage remain unfinished.

Validation: 810 tests across 108 files passed. Browser checks passed actual modifier
labels/releases, a non-owner player's visible ally tether, hidden-token suppression,
legacy personal-memory migration, privacy, actual reload and reset. The fog browser
had an initial app startup timeout; retry passed. Browser fixtures used isolated
storage and disposable tokens; existing user tokens and native maps were preserved.

### Yellow terrain slams - September 26 (sandbox build 465)

The user selected yellow: forced grounded movement slams at an uphill grade of
2 or more vertical squares per horizontal grid step. Use Chebyshev grid distance
and eighth-square sampling, matching terrain-arrow grade units. Grade is measured
in the movement direction: downhill, cross-slope, and shallower uphill movement
remain passable. Sample only actual terrain support; terrain below a solid upper
floor or supported ramp is not an obstacle to its occupant.

forcedTerrainBlocked shares the existing Ctrl-drag wall/terrain stop search and
unused-distance + 2 solid-obstacle damage. WallMovement validates the same threshold
for canonical forced commands, including GM commands, without applying damage or
silently clipping requests. Ordinary walking/shifting and teleport remain unchanged;
forced flight keeps its separate retained-altitude terrain intersection rule.

Verification: 811 tests across 108 files passed; boundary 1.99/2/4, downhill,
cross-slope, floor isolation, stopping position and damage covered. 240 read-only
actual-map client/server comparisons passed. Real Ctrl-drag creature-collision
regression still stops correctly and saves damage to both creatures; its temporary
tokens were removed. No user tokens or map terrain were changed.

### Reliability pass - September 26 (sandbox build 466)

See [the reliability report](../vtt-reliability-pass-2026-09-26.md) for the three
repair areas, four validation passes, measurements and remaining boundaries.
Canonical forced endpoints now check creatures. Ctrl-drag collision outcomes use
per-target durable reservations with manual review after uncertain damage; this is
not atomic sheet damage and does not yet journal authored ability-picker damage.
Polygon footprint support is shared between server falling/checkpoint planning and
the local imported-map renderer. Shared map design activates rendering after image
URL changes. Checkpoint relocation and exact stair-top turnarounds have regressions.

Complete suite: 817 passing tests across 110 files. Separate GM/two-player browser
passes cover a newly imported/remapped Observatory, all three stairs in both
directions with walk/shift/teleport, actual collision damage, pending-damage reload
and GM review, environment sync, copy/checkpoint recovery, personal fog and tethers.
Elfsong performance was about 56 fps; Observatory about 57 fps with two tokens and
28 fps with 82 tokens. No production delivery/performance claim. User sandbox map
state and native sources were preserved; QA used a separate SQLite backup/runtime.
Do not run fixture/setup scripts against an existing user sandbox.

## September 27 map transport and movement updates

Shared environment now has GM-only `environment.portal.set` and
`environment.terrain.patch` commands, both retaining expected field revisions.
`environment.changed` emits one changed field; portal events replace one projected
segment and terrain events replace one sample rectangle. Recovery remains complete.
Oversized audience messages become `sync.recoveryRequired` notices. Never advance
the local cursor for a notice; recover the original projected events/snapshot over
authenticated HTTP. SQLite still retains full changed-field events for replay.
Secret-door projection runs for scene config, snapshots, imports/restores and events.
Closed secret doors are plain walls for players; open ones are ordinary doors.

Own editor save acknowledgments preserve undo. Local edits during a save queue a
new revision-checked draft; foreign edits still reject. Wall validation rejects
duplicate node pairs, and a malformed model cannot terminate the wall frame loop.
Floor deletion removes linked surfaces/ramps in the same scene transaction.
Missing plates on a particular floor use the legacy rectangle support rule.

Collision stopping and terrain slope contact are paired PHP/JS rules. Validated
collision intent permits the agreed 75%-step rounding/slight clipping; do not apply
an additional unsnapped endpoint rejection after validating that canonical plan.
Flight height is at least traversed ground height; gentle forced rises lift it.

Teleport `teleportChoice` carries the selected actual elevation and optional ability
range. The server verifies max-axis distance, selects a real supporting surface,
and owns `_supportSurfaceId`. Never trust that field in ordinary placement patches.
The UI displays actual elevation + 1 and commits only after confirmation. Roof
support is retained while the token remains on its polygon. Airborne grounded
arrivals create a fall review; fliers retain the chosen altitude. Legacy teleport
commands without a choice retain their existing direct stair inference.

Fall geometry is recorded transactionally in CollisionEffects under a namespaced
receipt associated with the accepted move. Only the actor gets an Apply/Dismiss
prompt; damage/Prone remain awaited, separately persisted effects. An uncertain
application stays needs_review and never replays. GM recovery is inspection/manual
resolution. No new authored ability JSON fields were added. Downward forced throws
remain manual; the fall-damage calculator supports Agility-zero but no vertical
movement control was introduced.

Terrain-to-floor reacquisition uses server-owned polygon contact in FloorGeometry
for token.move and position-only placement batches. A floor within 0.1 squares of
terrain contact can be acquired; genuine ceilings, holes and hidden floors cannot.
Acquired floor changes flow through the existing atomic placement/view projection,
movement receipts and undo. No new client-authoritative support field or snapshot
writer. See the 1.19.164 map runtime release notes for the validated scope.

Roof-only support is bounded by authored polygons rather than the legacy unmodeled
floor fallback. Accepted movement and flight landing use that shared support check;
player projection, movement/undo receipts and manual fall-review authority remain
unchanged. See 1.19.165 roof support validation in the map runtime release guide.

Confirmed movement projection also applies movementMode, flightHeight and
server-owned _supportSurfaceId before board visibility refresh (1.19.169).
Placement conflicts reconcile supplied authoritative snapshots even when semantic
retry is disabled. Explicit height edits use the existing field-safe bounded
retry for unrelated changes; concurrent edits to height are preserved and reported
to the user. No new write authority or retry of uncertain accepted effects.

Raised-room support (1.19.170) supersedes endpoint-only terrain contact: ordinary
movement follows nearly flush floor-edge contact along the accepted path and
persists the server-selected surface ID with the existing placement event.
The 0.1-square tolerance is symmetric and applies at entry, not to a remote
starting height. Client/server wall checks preserve that height across waypoints.
Retained support respects floor cutouts. Flight interruption and Ground mode
select the highest visible support below the previous airborne height in the
same placement transaction; linked viewer updates and durable fall review remain
on the existing authority paths. No client-supplied support IDs are accepted.

Base-level floor precedence (1.19.172): implicit level-0 participates in contact
lookup, but a shared level-0 label alone never assigns an overhead floor. Stair
completion selects the concrete destination plate ID using physical destination
height; the existing accepted movement event carries that ID. Near-flush ground
contact uses 0.125 square, separate from the 0.1-square edge-step tolerance.
Exact-height authored floor support wins over terrain. Teleport resolves the same
accessible surfaces as the client, preserves real underpasses and rejects holes
as support. No stored terrain or map data is rewritten to implement this policy.

Keyboard backlog (1.19.173) is bounded before canonical submission: a maximum of
12 pending inputs and a 3000 ms age limit, including time awaiting the prior move.
Selection/scene changes or failed outcomes clear pending input. The existing
serial acknowledgment guard, operation-ID retries, accepted movement receipts and
collision/fall authority remain intact. No timeout cancellation or semantic replay
is introduced; already-issued network work can outlast the local input deadline.


### Fall review wakeups (1.19.174)

Canonical movement and relevant placement callbacks wake a single-flight read
of the existing actor-owned collision ledger. Snapshot recovery and tab visibility
also wake it; the four-second fallback remains. Wakeups never create falls or
execute damage. The review no longer awaits the animation. Duplicate wakeups
cannot open parallel reviews, and duplicate action callbacks cannot claim twice.
Existing server start/finish receipts and uncertain-outcome no-replay are unchanged.


### Combat and solid wall templates (1.19.175)

Combat recovery restores the owning player's existing End Turn prompt without
replaying turn-start effects. Early End Round uses the existing confirmation.
Fresh average Victories is collected before combat.start; the server atomically
adds heroes + 1 at start and heroes + round number at each round advance.
Monster Malice cancellation refunds only the amount actually debited. Monster
power-roll tier_effect text survives both normalizers and appears in tray hover,
chat text and the stat block; previously stripped snapshots need replacement.

Each wall-template square is a solid one-square cube. Optional square elevation
is a nonnegative stacking offset above terrain, supported ramp or native floor.
Legacy squares default to zero. Stone, dirt, metal, ice and fire all block movement
and sight at their actual height. Their generated textures share projected faces
between the ordinary board and passive previews. Repeated clicks stack; projected
faces retain their canonical column/row, including the next-cube ghost. Click a
cube and Delete removes only that cube. Whole-template dragging retains elevations.

Cube barriers and support lids are derived from canonical templates at runtime,
never saved as duplicate native walls. Upsert/import/checkpoint boundaries validate
cube coordinates, elevations and duplicates. Player ownership and floor projection
remain unchanged. Teleport/explicit altitude cannot end inside cube volume; flying
above it remains valid. Same-height tops and touching lower tops support movement.
Existing fall receipts prevent replay. Removing an occupied support cube does not
start an extra physics transaction; support resolves on subsequent movement.

Validation: complete suite passes (865 tests across 119 files). Disposable GM,
Cal and Sharon browsers verify own-turn refresh, turn convergence, Malice
permissions/add/spend, fresh Victories, box/G groups, natural/early round advances,
five-cube stacking through shifted top faces, individual deletion/reload and all
five textures. Actual monster hover/chat/stat-block formatting is browser-checked.
Canonical campaign tokens are unchanged. These local checks do not establish live
Pusher latency or exhaustive coverage of every authored ability.


Movement latency maintenance (1.19.178): unchanged pending geometry paints once
before submission. Conflict reconciliation still repaints the intended retry; group
rejection restores confirmed bodies and clears pending entries. This changes only
local presentation, retaining server validation, operation IDs, receipt ownership
and canonical fog/vision. Floor-support indexes/topology are bounded request-local
pure caches with exact fallback rules; no new persisted movement fields exist.
My token camera centering is local; its existing floor-return command is unchanged.

Manual fog retirement preserves fogOfWar storage/event/package compatibility;
no shared migration or data deletion occurs. Its legacy display and interaction
mask is inactive at the user request. Automatic height/wall/floor vision remains
local presentation using confirmed state, guarded during map loading.

Automatic fog control (1.19.179) uses the existing GM-only fog.set command and
fog.replaced event. fogOfWar.automaticEnabled is an explicit boolean, default on,
retained by bootstrap normalization. UI state waits for accepted persistence;
legacy manual enabled/revealedCells remain inactive. Hidden token projection,
floor filtering and movement authority are unaffected by the display toggle.

Zero-damage ground fall auto-dismiss uses the existing actor-owned durable finish
receipt with no effect execution or new claim. Uncertain outcomes remain blocked
and read-only until authoritative recovery; consequences still require review.

GM height inspection (1.19.180) slices only local wall rendering/picking and floor
imagery. The complete canonical wall model remains collision/sight authority.
Height changes cancel local drafts without publishing environment or player view
changes. Only explicitly drawing a new wall can initialize its base at that height.


Session maintenance (1.19.184): idle recovery reads the world revision without
decoding scene geometry. Replay must cover every revision through the declared
cursor; gaps still recover an audience-projected snapshot. One decoded snapshot
may be reused within a store instance only while its revision and SQLite data
version remain unchanged. Own writes invalidate it. No shared domain writer,
receipt policy, event projection or command validation changes.

Failed fallback polling uses bounded backoff/Retry-After and cannot overlap an
explicit recovery. Healthy 500 ms delivery and explicit recovery remain unchanged.
Command retries keep the identical operation ID and existing attempt limit.
Durable receipt deletion is deliberately excluded: retention must prevent old
retries from becoming new effects or resource writes. See
../vtt-session-audit-2026-09-29.md for measured local results and live limits.


Floor-control follow-up (1.19.185): an actual grounded GM levelId-only change
reacquires target-floor native support and clears old stair traversal. Same-level
edits retain support, and normal position/mode/flight/teleport/undo paths are
unchanged. Manual floor selection creates no fall receipt; flight interruption
continues through its original fall path. New authority checks cover retries,
reopen and unrelated scenes. No client may supply protected support IDs.


## October 2 test-report corrections - 1.19.186

Recovery polling retains a 500 ms fallback and backs off failures as before. Only
an established private Pusher subscription permits a 2 s healthy cadence; subscription
errors or disconnects restore fallback. Reconnect recovery remains immediate.
Player snapshots/events share the narrow automationTraits/monsterTriggerHooks
projection. Enemy stat panels and shared defense arithmetic remain hidden.
Automated healing awaits accepted placement persistence before reporting success.
No queue, semantic retry, partial-conflict snapshot, or stamina-delta authority was
introduced. B5/B5b remain unresolved; see ../vtt-testing-review-2026-10-02.md.

## D&D reliability follow-up - 1.20.13, build 670

### Phase checklist

- [x] Capture placement revisions and change intent at submission. Recheck
  against confirmed state before dispatch and after one eligible revision clash.
- [x] Bound each command attempt, keep its receipt ID for transport retries and
  reconcile an uncertain result before the next queued token change.
- [x] Retain private prompt targets through failed or overtaken reads. Validate
  whole event intervals, prune stale entries and recover overflow by snapshot.
- [x] Check the same linked hero and primary token in the board, Table and
  authoritative projection. Verify renamed, hidden, duplicate and inactive copies.
- [x] Exercise equal hits, reordered sheet replies, temporary Stamina, stale
  movement, failed writes and reconnects with disposable data.
- [ ] Verify the production private channel with a Director and two players
  after deployment. The local suite uses simulated delivery and real polling.

### Decisions

A hit, heal or temporary grant keeps the amount locally. Recalculate against
the confirmed pool, maximum and applicable floor. The server still guards the
batch with entity revisions and operation receipts. No new server command,
second writer or blind whole-array retry is involved. Transport retries use
the same operation ID. A confirmed revision rejection can start one new
attempt with the refreshed baseline. Conflicting typed totals require review.
Independent overlay settings survive a retry. This addresses the Stamina
part of the earlier B5/B5b concerns. It does not change ready marks or make a
board write and a character-file write one transaction.

The linked sheet receives the confirmed change. Hold each hero's writes in
order. A different tab can still have a sheet write in flight, so recheck a
mismatch before mirroring an intermediate reply. First observation is
read-only. Prefer the players' scene, then the Director's, and respect the
projected association, including a null or hidden primary. Never use the
token's display label to authorize a write. A failed sheet-to-token mirror
can retry after fresh reads only if the same hero, scene, placement and both
sets of values still match. Changed values require Director review. Recheck
again after confirmation. Keep other scenes untouched. Do not replay a
timed-out sheet delta.

A moved starting point prompts for a new direct path to the original
destination. Preserve the wall choices, including Move Anyway. A label change
alone needs no prompt. Group Undo still restores positions as a unit and
preserves intervening non-movement edits.

Only viewer-specific recovery may cover a private test notice. Keep the
existing fallback polling cadence, subscription checks and failure backoff.
A slow save and an unconfirmed or refused write remain inspectable in both
board views. A successful retry clears its own warning only.

## Table reliability follow-up - 1.20.20, build 677

### Phase checklist

- [x] Compete for the same offer from a GM and player page. Keep independent
  offers through reload. Check delayed reductions, temporary Stamina, two
  simultaneous hits and a sheet save with its response withheld.
- [x] Rewind within and across turns. Exercise rejected payments, lost replies,
  stale History selections, interleaved hits, prior-round retention and reset
  balances on disposable sheets and databases.
- [x] Check monster and hero zones, retired scene records, a stalled chat
  send, burst delivery and foreground recovery with independent clients.
- [ ] Verify a real private-channel reconnect and the hosting write paths
  with a GM and two players after deployment. Local push events are simulated.

### Decisions

Sync V2 remains the only placement authority. An offer lives on its token. The
confirmed revision and offer ID decide which client may use it. A conflict can
recheck that specific ID once. A later hit has its own ID, source, trigger card,
damage split and undo group. A reaction uses an explicit cause. No timing
heuristic attaches it to a nearby action. Closing a hero reminder keeps the
offer in the tray. Distinct manual uses still require table judgment.

Journal actual sheet counter deltas under the sheet lock. Take that lock before
the world write transaction. Verify the encounter, current turn and History
stamp when supplied. A GM rewind requires an existing standing step and starts
at an action boundary. Ctrl+Z affects the actor's action with linked responses.
A retained hit or unrelated condition is replayed only when its inputs are
known. An uncertain balance, replaced pool or partial rollback aborts the
transaction. Prior unverifiable payments need review. Keep the current and
previous rounds, limited to 3,000 steps per scene, and trim complete groups.
Age out closed fights after three days and retire deleted scenes. While History
is open its stamp rides existing recovery reads, including sheet-only updates.

A single primary linked token can request `staminaHero` on an ordinary placement
batch. Confirm the route and both versions while locked. The accepted event
reports `sheetSettled` so a new client skips its second sheet write. Replays
return the original acknowledgement. Keep the older adapter for a response
without that flag. Sheet edits and Respite mirror only a matching primary
token. A divergent copy needs a GM choice against the displayed pair. Opening
another scene never reconciles by itself. The character JSON and the world
database remain separate files. The sheet receipt binds the actor, operation,
token, and change. If a hit or undo stops after the sheet is saved, a matching
retry can finish the board update only when the affected balances are still
the same. Recheck both stores after a host interruption or an expired receipt.

Treat hidden tabs and offline browsers separately from quiet foreground
players. Coalesce hints, recover on visibility and reconnect, and let a stalled
text send expire without wedging the queue. A text retry uses the same
sender-scoped ID. Uploads and dated actions have separate budgets. Deleting a
scene retires unresolved zone and collision records in its transaction.
Historical orphans cannot displace active cases from the review list. Media
deletion remains a separate owner-reviewed operation.


## Movement confirmation and vision - 1.20.26, build 683

### Phase checklist

- [x] Drag through a closed door and push through a breakable wall. Check
  the starting square during the prompt, cancellation and a single animation
  on approval, including the server's final landing.
- [x] Check both shared vision modes and Off in separate GM and player pages.
  Exercise delayed settings, scene changes and a player without a token.
- [x] Change the local inspection height over stacked floors. Break and mend
  an upper square and verify the lower floors are unchanged.

### Decisions

The 3D view draws confirmed placements after aiming. The existing movement
command still owns validation, payment and history. The Break filter only
changes which surfaces the GM can inspect and pick. Saving and undoing an
edit use the full wall model.

Keep the existing vision.php wire values. Explored shows unknown squares in
black and Grey shows all terrain outside sight in light gray. Old Black and
Dark settings read as Explored and Grey respectively. Only actual player
sight contributes to exploration. The Director's selection and player preview
cannot explore on behalf of the party. Changing modes never clears a scene.

## Slow saves and movement previews - 1.20.43, build 700

### Phase checklist

- [x] Compare work counts before and after moving one square. Recheck
  occupied landings, moved zones, changed walls and interrupted previews.
- [x] Drag a player up and down stairs on a disposable map and reload.
  Inspect the same stacked location with the GM at both heights.
- [x] Hold a SQLite write transaction open. A fresh reader must still see
  the last committed snapshot and replay. Check presence on the next poll.
- [x] Hold a broadcast after commit. A second GM save can commit while
  the first reply waits. Verify revision order and an idempotent retry.
- [x] Confirm an edit from the event stream while its response is delayed.
  Check a duplicate, a wrong scene, a rejected edit and an unrelated success.

### Decisions

The planner keeps physical steps across ordinary token changes and prices
them again on the reached floor when occupancy changes. A preview reads
revision numbers from the private confirmed store. Releasing a token still
checks the full proposal and uses the existing authoritative command.

The request holds the user lock through the write and preparation of both
authorized views. Delivery can finish later. SQLite still serializes all
world changes. Polls on initialized worlds avoid seed writes. If the writer
is busy, only an optional presence refresh may be deferred to the next read.
The existing five-second presence window and command lock timeout remain.

For a map edit, move or token batch, an applied matching event can finish
an outstanding POST. A matching local walk uses the original undo group
once. A confirmation after the command has failed can reconcile that notice
without replaying movement hooks. A redaction, snapshot cursor, or another
edit never counts as a receipt. Each pending save has its own 1.5-second
threshold. The client retains compact receipts for 32 settled requests plus
all active requests. This does not alter world state, saved history,
snapshots or the server operation ledger.

For a slow command, inspect the private capped command-times.log or the
Server-Timing header. Milliseconds in queue and dbwait are included in
store. They measure the user turn and SQLite transaction wait. Publish
measures the live notification call. Compare these timings with the
browser's elapsed time. A request can also wait before PHP starts or the
response can stall after PHP finishes measuring. Never log the payload,
account, scene or operation ID.
