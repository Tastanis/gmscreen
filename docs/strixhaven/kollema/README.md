# Kollema Hall and Effigy Row

The C++17 source builds both levels of detail for the Strixhaven map. The GM Screen serves the four finished GLB files. Neither the compiler nor a Node installation is needed by players.

Run these commands from this directory using a C++17 compiler and Node on a little-endian host. To keep the intermediate files outside the checkout, copy the four files here, including `effigies.inc`, into a temporary working directory first and pass an absolute output path to the packer.

```sh
npm install --prefix . --no-save --no-package-lock meshoptimizer@0.23.0
c++ -O2 -std=c++17 -o kollema kollema.cpp
./kollema
node pack.cjs ../../../dnd/strixhaven/map3d/models/halls
```

Ship `kollema-citadel.glb`, `kollema-citadel-lo.glb`, `effigy-row.glb` and `effigy-row-lo.glb` together. Keep `.raw` files, compiler output and `node_modules` local.

For the hall, the origin is the bridge deck at Kollema’s gate. Local +Z points along Effigy Row. The GLBs share that origin, the same material names and the same light anchors. The renderer in `kollema.js` reads baked blue and amber light from the two texture coordinates on masonry. For glass those coordinates describe the interior of each pane. The model uses 64 quantization steps per world unit. Change the shader decoding if this scale changes.

The six bridge sculptures are stored as separate meshes, in the same order as the C++ poses. The seventh mesh is their common plinth. Each portrait is authored with the soles at the height of the plinth. In `effigy-row.js`, the base stays aligned with the pier while the portrait can turn toward the road. The Pillardrop view uses the same distant meshes at a smaller scale. The gate keepers and globe-bearer are baked into the hall, using the same carving routines.

The GM Screen painting informed the placement of the gate, processional stairs, summit dome and globe. The public [Lorehold Campus illustration](https://www.originalmagicart.store/products/lorehold-campus-print) and [Planeswalker’s Guide](https://magic.wizards.com/en/news/feature/planeswalkers-guide-strixhaven-2021-04-01) were visual references. The geometry is generated locally.
