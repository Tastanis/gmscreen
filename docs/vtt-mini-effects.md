# 3D mini effects

## Connecting chains in The Table

Drag Clawthesis and any of the five prisoners from **Creatures** onto the same
map in any order. If **Place hidden** is on, reveal both ends. A hidden end
suppresses the chain for everyone, including the GM. A viewer also needs
sight of both ends. Moving either figure moves the chain. Rename a prisoner
to **Freed Child**, **Freed Man**, and so on to release that figure and keep
its mini. Restore the prisoner's original name to reconnect it.

These are visual effects. They change no placements, movement rules, abilities,
conditions or character sheets. They create no network traffic during animation.
Each viewer renders from the minis already visible on that board.

## Reuse a registered effect

Edit [minis.json](../dnd/vtt/board3d/assets/minis/minis.json). The top-level
`effects` keys are resolved model IDs, matching the GLB filename without its
extension. Model resolution still uses the placement, monster, name, hero
and variant mappings. This works for a player receiving only a model and scale.
For a variant set, configure each model that should participate.

1. Copy the holder binding from `clawthesis-chain-devil` to the desired
   model's array. Keep `id` set to `chains`. Choose a unique `group` for
   each independent set of holders and captives.
2. Copy a captive binding from `captive-man` to its new model and give it the
   same group. Multiple holders in a group use the closest visible one.
3. Adjust the anchors for the new models. Position vectors are in unscaled
   model coordinates in X, Y, Z order with Y up. The renderer applies the
   mini's position, rotation, scale and base.
4. To disable a binding, set `"enabled": false` on that entry, or remove
   the entry. Removing the last holder disables the entire group. Preserve
   the model's other assignments. Refresh The Table after publishing a
   versioned configuration change.

A captive binding can be copied as a single entry in a model's array.

```json
{
  "id": "chains",
  "group": "clawthesis",
  "role": "captive",
  "excludeNamePrefixes": ["freed "],
  "params": {
    "hand": "right",
    "center": [0.023, 0.4425, 0.1658],
    "axis": [0.1395, 0.0799, 0.987],
    "radius": 0.0627,
    "body": { "x": 0.0033, "z": 0.0321, "radius": 0.1017, "top": 0.395 }
  }
}
```

- The holder has `hands.left` and `hands.right`. Each `at` vector puts the
  grip in the fist and `along` spaces multiple chains in the same fist.
  `slack` adds spare squares, `spare` adds a fraction of the distance,
  `fixed` optionally sets a minimum length in squares and `size` scales links.
- The captive's `hand` is the starting preference. A chain can switch hands
  as the captive crosses sides. The collar uses `center`, `axis` and `radius`.
  The optional `body` cylinder keeps slack outside each figure.
- `excludeNamePrefixes` is case-insensitive and applies to the token's current
  display name. The trailing space in `"freed "` is intentional.

## Smoke Bomb and one-shot effects

Vesper's current ability automatically finds nearby allies. Use Smoke Bomb
to see the 3×3 burst where Vesper stood, even if she then shifts or hides.
Canceling before committing the maneuver creates no smoke.
Everyone viewing that scene who can see the caster gets the same visual.
It adds no saved zone, cover or visibility rule. The caster's browser
starts immediately. Other browsers use the usual board connection and
skip elapsed animation time. A slow or disconnected viewer can miss the
puff without interrupting the ability.

One transient ping sends only the source placement ID and effect slot
within the model's array. Each viewer uses their own visible miniature
and the local configuration. No location, name, artwork or script is
transmitted in the cue. The server checks the source and scene. Its
bounded event history supports catch-up, and no visual enters saved
map pings, character data or undo history. Rendering requires no polling
of its own. An expired cue cannot restart the burst.

Copy this entry to another model's effects array to reuse it. Match the
ability's display name and set the radius in squares. Use `"enabled": false`
or remove the entry to turn it off.

```json
{
  "id": "smoke",
  "on": "committed",
  "ability": "Smoke Bomb",
  "params": { "seconds": 5, "radius": 1.5, "color": "#18171c" }
}
```

The runner emits `ability-automation:committed` once at the first committed
choice or effect, before a shift can move the caster. The event carries
only the source placement ID and action name. The manager ignores hidden
casters. A one-shot module exports
`createEffect(parent, position, params)`. Its `update(ageSeconds)` returns
false to end the effect. Its `dispose()` frees the graphics resources.

## Register a new group effect

[mini-effects.mjs](../dnd/vtt/board3d/mini-effects.mjs) owns the registry.
JSON can only select a registered ID and supply data. Unknown IDs have no
loader. Register a new implementation in JavaScript with its required role
names and a fixed dynamic import. The module exports
`createEffect(parent, {groundAt})` returning these methods.

- `sync(members, groundChanged)` receives a Map keyed by placement ID. Each
  member supplies its current `mini`, `record`, `role` and `params`. Rebuild
  anchors when a participant changes. Only visible group members are supplied.
- `update(dt, camera)` returns `{redraw, awake}`. Set `awake` to false when
  settled. Participant, camera and terrain changes can wake the group.
- `dispose()` removes the group's objects from the scene and frees materials,
  meshes, buffers and any cached per-link state. Scene changes and losing a
  required role both dispose the instance. A late import cannot attach it.

## Verification

Run the physics and lifecycle tests and the separate Chrome test from the
repository root. The latter creates its own temporary site, casts and maps.

```powershell
node --test dnd/vtt/assets/js/ui/__tests__/captive-chains.test.mjs dnd/vtt/assets/js/ui/__tests__/effect-pings.test.mjs
$env:VTT_TEST_MINI_EFFECTS='1'
node --test --test-name-pattern="3D mini effects" dnd/vtt/assets/js/ui/__tests__/pages-start.test.mjs
Remove-Item Env:VTT_TEST_MINI_EFFECTS
```

Release the complete build together, including the ability runner, board
scripts, sync reducer, effect modules, JSON configuration and the PHP
changes in `SyncV2Store.php` and `api/v2/_common.php`. The existing
models are unchanged. Refresh open Tables after deployment.
