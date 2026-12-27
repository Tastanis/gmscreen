## Current map runtime authority — September 27, 2026

The deployable source is now checked in under `dnd/vtt/assets/js/ui/`, the Sync V2
API and `dnd/vtt/lib/`. Older references below to ignored prototype modules are
historical. Never copy those prototype modules over the repository version.
Read `docs/vtt-map-runtime-release.md` for packaging, migration and verification.
Read `docs/dungeon-alchemist-map-import.md` before map work. Preserve native files,
exported images and existing sandbox data; code updates never require scene setup.
The campaign vault's AGENTS.md and .claude/CLAUDE.md already point to that same guide.

# Claude Code Development Notes

## Dungeon Alchemist layered maps

Before creating, exporting, importing, or repairing Dungeon Alchemist maps,
read `docs/dungeon-alchemist-map-import.md` and the current `AGENTS.md`.
Follow the guide's source lookup, preservation rules, and validation passes.
Its prototype artifacts are local and Git-ignored; recover missing inputs rather
than inventing them. Never run rebuild/setup scripts as routine sandbox refreshes.
The campaign vault entry point is `Guides/Dungeon-Alchemist-Map-Import.md` under
`C:/Users/tasta/Desktop/Claude Work/Claude DND/Obsidian DND/Claude dnd`.
Keep technical instructions in the gmscreen guide; vault instructions link to it.

## Host load: repeated reads (November 24, 2026 incident)

The site is on shared hosting with a limit of 65 processes. During play the account hit that limit
again and again and the host answered 522. Anything a page asks for on a timer must follow these rules:

- **A read only reads.** A GET (or `chat_fetch`, `chat_test_state`, inventory `load`) never rewrites a
  data file. Clean-up of expired entries happens on the next real change (see `ping-api.php`).
- **A read lets go of the session.** PHP keeps the session file locked until the request ends, so one
  slow request queues every other request from that player. Repeated reads call `session_write_close()`
  as soon as they know who is asking: `vttSyncV2AuthContext()` for every `api/v2` GET, and the same
  line in `chat_handler.php`, `character_sheet/handler.php`, `inventory_handler.php` and the two campus
  map APIs. Requests that change something keep the session to their end; do not release it for those
  unless the change is guarded by its own file lock (the campus map APIs are).
- **A board change takes that person's turn, not the session** (Build 652). Every non-GET under `api/v2` lets go
  of the session too, then waits on `storage/turn-<sha1 of the user>.lock` (`vttSyncV2TakeChangeTurn`): one person's
  changes are still made one at a time, and their reads no longer queue behind a slow command. Session first, then
  the turn; never the other way round.
- **A change is one locked read, alter, write.** `withPingLock(true, ...)`, `withOverlayLock(...)`.
- **One read out at a time per feed, with back-off.** Campus map: `sharedFeed` in `map3d/index.php`.
  Table: `pollRead` in `table-apps.js`. Board: `recovery-polling.js`. A bare `setInterval(fetch)` is not
  allowed for a new feed. Build 652 closed the old ones that still were: vision (`sight-test.mjs`), the sheet's
  hero tokens (`character_sheet/app.js`), the Projects page's revision (`campaign.js`), and the heroes' Stamina,
  now read one sheet after another instead of all at once (`token-library.js` `readStaminaInTurn`).
- **"Seen here" is written once a second at most** (`SyncV2Store::touchPresence`). Who is here is still
  anyone seen in the last five seconds; do not raise `PRESENCE_REFRESH_MS` without re-checking that.

What the host's access log showed for that evening (read November 25): about 1,200 requests a minute at the peak
from six browsers, thirteen separate "has anything changed?" timers and no runaway loop. One request in flight is
two processes (Apache and PHP), so about 32 fit. The pile-ups were one browser's timers stacking up behind a
request of its own that held the session: up to 94 open from one browser, nearly all from feeds with no guard.
The slow holders were board commands (half over 0.75 s, the slowest 25 s) and chat requests.
Still open: the number of requests itself (every embedded page runs its own chat panel; the board's hero panel
asks `action=live` every 1.6 s) and deploying during play (the 9:02 pm deploy). The 241 MB of `sync-v2.sqlite`
(snapshots 114 MB, ledger 90 MB) stops growing with Build 653; the file only shrinks with a VACUUM.

Tests: `dnd/vtt/api/v2/tests/hosting-load.test.php`, `dnd/strixhaven/map3d/tests/shared-feeds.test.mjs` and
`dnd/vtt/assets/js/ui/__tests__/one-read-at-a-time.test.mjs`.

## What a board command costs, and what is cleaned up (Build 653)

From the host's log and a copy of the live database (November 25, 2026): a board command took about half a second
with nothing in its way, whatever its kind (a 460-byte ping as long as a token change). The cost is fixed: every
command reads the whole world, 5.8 MB of JSON then, and writes the 1.8 MB light row back.

- **Design parts come ready-unpacked** (`lib/SyncV2CompiledParts.php`, used by `SyncV2Layout::unpackPart`). Each
  large part (ground, walls) is also kept as a PHP file in `storage/compiled-parts/`, named for its text, and
  loaded from opcache instead of being unpacked. It returns exactly what `json_decode` returned; where opcache is
  off, or does not keep files between requests, it switches itself off and the text is unpacked as before. One file
  is written or compiled per request, at its end. The folder may be deleted at any time.
  Before a release that touches it, run `php dnd/vtt/tools/check-compiled-parts.php <copy of sync-v2.sqlite>`.
- **Every answered command writes down where its time went**: `storage/command-times.log` (kind and milliseconds
  for `store`, `publish` and `total`, and how many large parts came ready-unpacked; the newest quarter megabyte,
  `includes/capped-log.php`) and a `Server-Timing` header. Read it after a session before choosing the next step.
  Checked on a copy of the live database (November 25): all 19 parts identical; unpacking them took 58 ms on a
  desktop against 15 ms for the light row, so on the host the parts are perhaps a quarter of a command's 490 ms.
- **Still to do if commands must be faster**, in the order the log should decide: the call to Pusher that a command
  waits for before it answers (answer first, publish after); and the light row (`vtt_state_main`), which holds
  every scene's tokens and is unpacked, packed, written and unpacked again by every command (keeping each scene's
  tokens in a row of their own changes the layout, so it needs a carry-over like the split had).
- **The command ledger is trimmed** (`SyncV2Store::pruneOperations`): the newest `operation_retention` rows (5,000)
  are kept, older ones go 300 at a time when a snapshot is taken. Never fewer than `event_retention`. The numbering
  of the rows is used and no row is opened: do not replace it with a count or a scan, which would read the table.
- **Also capped**: session backups of monsters, templates and dashboard characters (two, as their comments always
  said); the schedule's three logs (`schedule/log-line.php`, a quarter megabyte); dated `before-split` database
  copies (three).
- **Left alone on purpose**: uploaded pictures and maps, the builder's saved characters (they are the user's own),
  `vtt_snapshots` (20, never read by the site, about 6 MB each), and the two small tables that record collision
  damage and zone entries (a few rows a session; deleting them would let an old claim be made twice).

Tests: `api/v2/tests/compiled-parts.test.php`, `operation-ledger.test.php`, `growing-files.test.php`, and the
timings line in `hosting-load.test.php`.

## Table fixes after the November 24, 2026 session (Build 651)

Brandon's list of sixteen. Where each one lives, for whoever touches it next:

- **Pings show in the dark.** A ping's beam is drawn in the board's signal pass (`scene-view.mjs` `signalScene`),
  after vision has blacked out what the heroes cannot see. Anything else that must show through vision goes there.
  Alt + click on a token pings the token's own square (`bridge.pingToken`; 3D tokens are not inside the map surface).
- **A body.** `placement.dead` (Director only, token settings "Dead or unconscious"): a skull on the token
  (`paintDeadMark`) and a red ring at its base (`layers/token-footprints.mjs`, `TOKEN_LOOKS.body`).
- **Universal actions.** One file, `dnd/character_sheet/ability-automation/universal-actions.json`, added to every
  hero's tray and (those marked for monsters) every monster's by `assets/js/ui/universal-actions.js`. Nothing is
  written into sheets or stat blocks. Anything that spends a Recovery is `"for": ["heroes"]`.
- **Chat.** Every line the board writes goes through `sendBoardChat` and is shown under "Table"
  (`speaker` in `chat_handler.php`); `user` still records whose page sent it. Do not call
  `window.dashboardChat.sendMessage` from `board-interactions.js`.
- **Measure tool (hold M).** Right click drops a corner; Z + wheel drops a corner and raises the end a square a
  notch (`drag-ruler.js` `addMeasureToolNode`, `nudgeMeasureHeight`). Z + wheel also lifts a held token.
- **Turn buttons** follow `--vtt-free-right` (`board-free-area.js` fires `vtt:free-area`). **Turn indicator**:
  `data-turn-side` on `[data-turn-indicator]`, green for the heroes.
- **A creature in plain view stayed hidden.** Three causes closed: a dropped token takes the floor it was dropped on;
  the players' Height cut goes by where a creature on foot stands (`standingLevel`); the sight check's kept answers
  name the wall model, and with vision on it is looked at again every 3 seconds.
- **An area's time is up.** Asked of whoever runs the turn's hero: `endDue.askUserId` (`zoneEndAsker`), the
  Director after 25 seconds unanswered.
- **Pushing.** A player may force-move (Ctrl) a creature that is not theirs and nothing else
  (`mayMoveAs`, `SyncV2Store::playerMayPushPlacement`). The ruler says the squares really moved and the damage.
- **Move counter**: a page label beside the held token (`placeRouteLabel`), not a sprite under it.
- **Ability tray**: a failed re-read of the hero already shown leaves the tray up.
- **Weakness**: the larger of the same type counts and both stay listed. That was already so; `"stacks": true`
  on an effect is the only thing that adds.

Tests: `assets/js/ui/__tests__/table-fixes-2026-11-25.test.mjs`, `api/v2/tests/table-fixes-2026-11-25.test.php`,
`character_sheet/ability-automation/__tests__/universal-actions.test.mjs`.

## Strixhaven 3D map: how it is kept light (December 2026)

The picture must stay the same; these pieces only make it cheaper. All in `dnd/strixhaven/map3d/`.

- `lean.js`: still things are not worked out again, lights that add nothing are skipped, one smoothed buffer, a depth-only shadow map,
  shapes leave the page's memory once they are on the card (asking for `.array` again reads them back, slowly), the frame pace follows the screen.
- `join.js`: pieces that share a surface are drawn together. `?apart` on the address turns it off, to compare.
- `bc7.js`: pictures are packed on the card, each one measured first and left alone if the difference could be seen. `?pictures` lists the results.
- `quick-shapes.js`: the engine's shape sums, bit for bit the same, on plain arrays.
- `shadow-region.js`: a walking or flying creature recasts only its own shadow.
- **A detailed model that replaces a simple one asks `arrivals3d.ready(detailed, simple)` first** (`gently` in `lean.js`) and changes over only when
  that says yes. Without it the simple one goes before the detailed one can be drawn, and there is a hole.
- A finished canvas picture that is never drawn on again: set `texture.userData.still = true`.
- Compare speed only between openings of the same kind: a first visit builds the shaders and takes seconds longer than a second one.

Tried and left out: simpler triangle lists for far models (saved under 1.5 ms, cost 30 MB and changed pixels).
Tests: `map3d/tests/lean.test.mjs`.

## Strixhaven 3D map: the land, the plants and Silverquill's buildings (December 2026)

All in `dnd/strixhaven/map3d/`. How the files were made is in `tools/README.md`.

- **The ready-made ground is never rebuilt for a change of shape.** `gradeDistrict` in `index.php` adds a *difference* to it: `lorehold-canyons.js`
  (canyons, mesas and arches, with `lorehold-mesas.js`), `campus-land.js` (Central's hills, Witherbloom's channels) and `silver-land.js` (Silverquill's shallow wash and blown sand).
  Do not edit the sculpting parts of `index.php` that the ground's fingerprint covers; every visitor would then have to build it.
- **Every place, road, river and walking path is held still** in those files (their difference is nought). A new place on moved ground needs the file made again.
  Inside Silverquill's wall use `inWard` from `civic-plan.js`, never a circle.
- `share(college, x, z)` and `clear(x, z)` in `campus-land.js` say whose land a spot is and how far it is from anything that must stay clear.
- `woods.js` draws every tree, `cover.js` the grass, reeds, cattails and lily pads, `quandrix-stones.js` the stone gardens.
- **Silverquill's land is a flat dry scrubland** (`silver-land.js`; Brandon said yes on December 25, 2026).
  Brandon turned down two versions before it: one split into a dark and a light side (that split belongs only inside the city wall) and a green one (meadow, ponds, birches).
  What stays: a big, flat, open, dry tan scrubland, the city all paved, the dark wood, and the desert to the south. The scrubland only adds to that, as he picked: scrub
  (sagebrush, thorn, dry grass, stones, cracked earth, tumbleweeds), a little sand blown into the south of the wood, and one shallow dry wash, kept faint. `wild` in `silver-land.js` takes out
  the few trees that stood in the wash; `dressSilver` plants the scrub, thick or thin by the `scrub` layer in the land file.
- `silver-crowns.js` sets the missing parts on six Silverquill buildings (Arbitration Steps, Ashgrave Mannor, Whispertube Tenements, Rose Stage,
  Dramatorium, Meterworks Stage). Nothing there replaces a model, and a crown shows only once its building does.
- The heads of `mage-sharon`, `mage-willow` and `mage-asti` were cut again with most of the picture given to the face. Bone names must not change.
- Nobody is part of a hall's model. The few students at the Biblioplex's open doors are ordinary campus students (`library-steps.js` says where, `campus-students.js` places them).
- `node --check file.js` misses errors in these modules. Use `node --input-type=module --check < file.js`.
- One module, one `?v=` tag everywhere it is imported; two tags load it twice.

Tests: `map3d/tests/campus-land.test.mjs` and `silver-land.test.mjs`.

## Strixhaven 3D map: underground (December 2026)

All in `dnd/strixhaven/map3d/`. Going below must stay quick (the place gone to opens in one or two seconds) and nothing may pop in.

- **A place is made in slices and shown whole.** Every builder below is a generator: put a `yield` after each piece of work longer than a few milliseconds.
  `finishUnderArea` in `index.php` runs the slices, bakes the soft dark at the foot of the walls (`foot-shade.js`), and shows the place only when `arrivals3d.whole`
  (`lean.js`) says its pictures, shaders and shapes are on the card. The worlds behind the Pillardrop's doors go the same way (`buildWorld`, `worldOf`, `wakeWorld`).
- **Order:** the place gone to, then the rock between the places (`under-rock.js`), then the other places, nearest first. The rock comes up out of the black in under three
  seconds; a pit is filled with dark (`hood` in `deep-scene.js`) until its place is ready.
- `onlyBelow` keeps the campus above out of every drawing while underground. `patientCompile` replaces the engine's wait for shaders, which never ended if a surface was thrown away meanwhile.
- `dead-city.js` holds the throne, the arena, the people and the ghost-lights of the city under the Sanguine Sluice.
- `underloft-trade.js` holds the floating market and the ratfolk toll gate on the Underloft's trunk sewer; `tradePlan` picks the spots, and `underways.js` keeps its pipes and arches off them.
- `verge` in `medpilis.js` joins the house's square of ground to the hills around it.
- The sky up the Pillardrop (`openSky` in `deep-scene.js`) and the light, beams and haze it sends down (`skyShine`) follow `night` and `twilight` from `campus-craft.js`, also when the hour changes while you are below.
- `UNDER_FLOOR` in `index.php` must name a place's floor height for it to get the soft dark; the Archive has no flat floor and is left out.

- **The labyrinth** (`labyrinth.js`, under the Hedgemaze) is one still mesh and one moving mesh whose parts are placed from a small table, with its light baked into 3D textures.
  Every movement is worked out from `t % 60` alone, so a new event must end where it began. `levelAt` and `ROOMS` hold the plan. It has no single floor and is left out of `UNDER_FLOOR`.
- The page draws a bare wall along every pit's outline: anything built at the rim stands a little inside it, or the two flicker.
- **The Archive** is `archive-descent.js` (the way down, the ground, bridges and pools), `archive-chambers.js`, `lich-chambers.js`, `prism-doors.js`, `golems.js`, `spell-circle.js` and `archive-kit.js`.
  Move the way only in `WAY`, then run its test: it must never climb, and must leave room under each crossing.
- **The dragon yard, stitch works and blood baths** in the city under the Sanguine Sluice are `city-works.js`, drawn from one ready-made file (`models/city-works-1.bin.gz`). To change them, edit
  `tools/city-works/` and run its `node make.mjs <file>`. `LOTS` says where they stand; `hush` in the city's builder keeps tombs off them without changing the rest of the city.
- Do not use a `flat varying` in a shader: through Direct3D it cost about 3 ms a frame here. And a glow that also covers what is behind it must cover no more than it shines, or it has a dark box round it.
- **The people and creatures** of the Archive, the labyrinth, the ghoul city and the Underloft are light models cut from full sculpts, drawn by `figures.js` (`Cast`: one kind of figure, any number of
  times, one drawing near and one far). One file holds all of a place's figures (`models/figures-<place>-1.bin`); `UNDER_FOLK` in `index.php` names it, and `goUnder` asks for it at the click. A builder that
  waits for its file says `yield 'wait'`, so the page does not spin. Call `cast.split()` once a frame: it chooses near or far and lets one fade into the other; `split(true)` changes the whole kind together.
  `city-folk.js` holds how the dead move and `city-crew.js` who does what in the works. The Pillardrop's own people are the old ones on purpose (Brandon: "this isnt needed for the pillardrop").
  The scripts are in `tools/figures/`; the full sculpts are only on Brandon's PC (`D:/strixhaven-figure-masters`, 18 GB; do not delete it).
- **Never add a light to a place below that can come into view later.** One lamp more or less in the scene and every lit surface is built anew, which stood the map still for one to six seconds (the dig's
  blast did this). Lamps go into `UNDER_SPOTS` and borrow one of the pool's twelve; `first: true` is for a flash that must have one.
- **The prism is woken only by the GM's button** (`#prismToggle`, below ground). It posts `set_scene` to `player-path-api.php`, which refuses anyone else, and every page hears of it
  through the route's own feed (`scene.prism`, `setPrism` in `index.php`, `UNDER.prism(on, now)`). Asleep it shows no colour, and nothing may mark one of the seven doors out from the others:
  only the GM knows which is right, so do not write the answer anywhere a player's page can read it.

Tests: `map3d/tests/underground.test.mjs`, `figures.test.mjs`, `labyrinth.test.mjs`, `archive-descent.test.mjs`, `city-works.test.mjs` and `prism-switch.test.mjs`.

## Version System

### Overview
A centralized version tracking system has been implemented to help track changes and ensure browser cache updates.

### Files
- `/dnd/version.php` - Core version management system
- Version display appears in bottom-right corner of all pages that include it

### Usage

#### Including Version System
```php
// Include at top of PHP files
define('VERSION_SYSTEM_INTERNAL', true);
require_once '../version.php';

// Display version in HTML
<div class="version-footer">
    <span class="version-info"><?php echo Version::displayVersion(); ?></span>
    <span class="version-updated">Updated: <?php echo Version::getLastUpdated(); ?></span>
</div>
```

#### Version Management
```php
// Get current version
$version = Version::get();

// Increment version
Version::increment('patch');  // 1.0.0 -> 1.0.1
Version::increment('minor');  // 1.0.1 -> 1.1.0
Version::increment('major');  // 1.1.0 -> 2.0.0

// Get build number
$build = Version::getBuildNumber();
```

### Auto-Increment
The system automatically increments the patch version whenever the version.php file is included (unless called from within the version system itself).

### Developer Guidelines
- **Always update version after making changes** - The system will auto-increment, but manually increment for major/minor changes
- **Test with hard refresh** - After changes, use Ctrl+F5 to bypass browser cache
- **Check version display** - Verify version number updates in bottom-right corner

## Import Button Troubleshooting

### Issue Resolution Steps
1. **Check Debug Info** - Look for the debug info box that shows:
   - User status
   - GM status
   - Session information
   - Button visibility logic

2. **Browser Developer Tools**:
   - Open F12 console
   - Look for "Import button clicked!" message when clicking
   - Check Elements tab for button styling
   - Verify no CSS conflicts

3. **Common Issues**:
   - Not logged in as GM (password: 'harms')
   - Browser cache (use Ctrl+F5)
   - CSS conflicts with button styles
   - JavaScript errors preventing display

### Testing Commands
```javascript
// In browser console
console.log('Is GM:', window.isGM);
console.log('Button element:', document.getElementById('import-character-btn'));
```

## Development Workflow

### After Making Changes
1. Check version number updated in bottom-right corner
2. Test functionality with hard refresh (Ctrl+F5)
3. Verify changes work as expected
4. Document significant changes in this file

### Debugging
- Enable debug info boxes for troubleshooting
- Use console.log statements for JavaScript debugging
- Check browser Network tab for failed requests
- Verify file paths and permissions

## Notes
- Version system tracks: version number, build number, last updated timestamp
- Debug info should be removed before production
- Import button requires GM login (user: 'GM', password: 'harms')
