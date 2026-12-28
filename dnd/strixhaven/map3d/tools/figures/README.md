# From a full sculpt to a figure on the map

The people and creatures under the campus (the Archive, the labyrinth, the ghoul city, the Underloft) were sculpted in full,
some out of five million faces, and then cut down to a few thousand. The page never runs these scripts; it only reads
`models/figures-<place>-1.bin` through `figures.js`.

**The full sculpts are not in this repository** (13 GB). They are on Brandon's PC in `D:/strixhaven-figure-masters`:
`clay/` the sculpts, `sculpt/` the scripts that made them, `small*/` the cut and painted light models, `viewer/` a page that
shows a figures file without the map. Do not delete that folder: the figures cannot be changed without it.

## The steps
1. `python slot.py python fig.py <place>_specs.py <figure>...` closes the sculpt's surface (`hull.py`), cuts it down in Blender
   (`cut.py`, `charts.py`), lays out its picture (`pack.py`) and paints colour, shine, glow and fine shape onto it (`paint.py`).
   20 to 60 seconds a figure. `KEEP=1` keeps surfaces already closed. `slot.py` lets three such jobs run at once.
2. `python <place>.py <out.bin>` gives each figure its bones and writes one file for the place (`bind.py`).
   `archive.py` (with `golems.py`), `labyrinth.py`, `loft.py` (the Underloft), `loft_deep.py` (its deep part: spider, brute, drinker; `SMALL=D:/strixhaven-figure-masters/small-loft-deep`), `city.py`.
3. A changed file gets a new number in its name, because the host keeps files for hours; change the name in the place's module and in `UNDER_FOLK`.

`CLAY_OUT` and `SMALL` point somewhere else than the folders above; `BLENDER` names Blender 5.2's program.
The first steps of a place: `labyrinth_hang.py` (the labyrinth), `city_strip.py` and `city_crumbs.py` (the city), `loft_face.py` (the Underloft).

Lord Droxen (`droxen_specs.py`, `droxen.py`, `SMALL=D:/strixhaven-figure-masters/small-droxen`; sculpt in `sculpt/droxen`): run its `light.py`, then `fig.py`, then `python droxen.py cloth`, then `python droxen.py <out.bin>` (`sculpt/droxen/build.sh` does the last three). Without `cloth` the folds of the cloak shine green, as if seen from behind. `light.py` makes his cloak straight from the cloth, because a thin sheet tears when it is cut down; his salt crystals are added by `droxen.py`.

The crew of the pit at the Sanguine Sluice (`sluice_specs.py`, `sluice.py`, `SMALL=D:/strixhaven-figure-masters/small-sluice`; sculpts in `sculpt/sluice`: hauler, digger, corpse and six tools; worker, skeleton and townsman are the city's own):
sculpt with `Q=1.2 bash run.sh hauler flesh shirt breeches all_` (digger: `flesh coat cowl all_`; corpse: `flesh sheet_ all_`; `Q=.7 python props.py`), then `bash cut.sh hauler digger corpse props`, then `python sluice.py <out.bin>`. `AGAIN=h-flesh` makes a kept piece again.
`sluice.py` hangs the corpse's jaw on a bone of its own and keeps heads, hands and feet round in the far models (`held`); the hauler's moss is made light by the sculpt itself (`blades` in `common.py`), because thin strands turn to splinters when they are cut down.
They are the only ones that walk about on the campus itself: `models/figures-sluice-1.bin` is not in `UNDER_FOLK`, `sluice-crew.js` asks for it once the map stands. The tools are one figure, `props`: the right fist at the origin, the working end along +y.

## What was learned
- Someone who stands or sits: cut the posed sculpt itself and move it only a little about that pose. Someone who walks needs a sculpt with straight limbs.
- `faces` 4000 to 5500 for a person, 2500 to 3500 in a crowd; `room` gives faces and hands more of the picture.
- Clothes in layers need `k=48, push=.016`, or the under side's colour comes through.
- `far=` is the lighter model for a distance: the same corners and the same picture, so the change from one to the other cannot be seen.
- Up to about 5 MB a file and 24 MB of pictures on the card (`tests/figures.test.mjs` holds the limits). Picture sides divide by 4.
