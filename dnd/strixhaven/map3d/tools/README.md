# How the grown land and the painted plants were made

These scripts are only needed to make the files again. The page never runs them, and nothing in `terrain/` or `images/`
should be written by hand.

| Makes | With |
|---|---|
| `terrain/lorehold-canyons-1.bin.gz` | `canyons/`: `keep.py`, `keep2.py` (what must stay still) → `grow.mjs` (uplift against rivers) → `finish.py`, `bridges.py` |
| `terrain/campus-land-1.bin.gz` | `land/`: `keep.py` → `grow2.py` (Central's hills, Witherbloom's channels) |
| `terrain/silverquill-land-1.bin.gz` | `land/silver.py` (Silverquill's flat dry scrubland: one shallow wash and a little blown sand) |
| `images/woods-1.webp` | `land/paint.py` |
| `models/mage-sharon.glb`, `models/mage-willow.glb` | `land/face-shape.py`, `land/face-picture.py` (Blender; the full sculpts are not in this repository, `SCULPTS` names their folder) |
| `models/city-works-1.bin.gz` | `city-works/`: `node make.mjs <file>` (the dragon yard, the stitch works and the blood baths under the Sanguine Sluice, carved, lit and packed in about ten seconds; `look.mjs` draws a picture of any of them without a browser) |
| `models/figures-archive-1.bin`, `figures-labyrinth-1.bin`, `figures-city-1.bin`, `figures-underloft-1.bin` | `figures/` (its own `README.md`; the full sculpts are not in this repository) |

They read a dump of the ready-made ground (`h.f32`, `h.json`), where things stand (`feet.json`), and the roads and the ways
creatures walk (`lines.json`), taken from the open map. Each writes the *difference* from the ready-made ground, so that ground's
own pack stays good. A new file gets a new number in its name, because the host keeps files for hours.
