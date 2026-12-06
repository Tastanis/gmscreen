// Breakable map art (Brandon, November 8, 2026, plan part 4: "Breaking a square hides the intact piece and shows its
// rubble. Everything else stays."; asked for on Thornbriar November 10, 2026).
//
// A map's 3D art may come with a pieces file (assets/scenes/index.json "pieces"). It names each breakable thing as the
// map's labels do: a labelled object's id, else the group name its walls share, else a wall's own id. For each it gives
// index ranges [start, count] into the art's meshes (a mesh is named by its material):
//   hide    the thing's own triangles, drawn until it breaks;
//   rubble  the heap built for it, drawn once it has broken.
// The art stays the few merged meshes it was (no mesh per piece, so nothing more to draw while nothing is broken):
// a range is taken out by pointing its triangles at one vertex, which draws nothing, casts no shadow and is never
// picked, and put back from a kept copy. Which things are broken is read from the walls the map plays with, so a
// push, a fall, the Director's Broken box, Repair and Undo all show without anything here knowing about them.
// No three.js here: only index arrays, so the rules below are tested without a page.
//
// Doors that open (Brandon, December 6, 2026: "Each door needs to be drawn in an open, closed, and broken position ...
// all maps I make will be made with closed doors and then when we make the breakable stuff we will add in the open
// doors"). A door's piece may give two more sets of ranges:
//   closed  its leaf where it hangs shut, drawn while the door is shut and whole;
//   open    the same leaf swung open, drawn while the door is open and whole.
// `hide` is then what stays either way until the door breaks (its frame), and `rubble` what shows once it has. A door
// is open when the map's wall for it says so (its button, Undo), so every screen shows it alike. A piece with no
// `closed` or `open` is drawn as before, whatever its door does.

import { isBreakablePlate, plateSquares, plateSquareId } from '../assets/js/ui/break-tool.mjs';
import { resolveSupportSurfaces } from '../assets/js/ui/floor-support.js';

const OBJECT_WALL = /^obj:(.+):\d+$/;
// Breakable floor plates (plan part 4, November 11, 2026): each broken square of a plate is the piece
// "<plate id>@<col>,<row>". Players' copies keep `broken` (not the material), so any plate's broken squares count.

/** The names a wall's piece may go by, most exact first: its object, its group, itself. */
export function pieceKeysOf(edge) {
  const keys = [], made = OBJECT_WALL.exec(String(edge?.id ?? ''));
  if (typeof edge?.object === 'string' && edge.object) keys.push(edge.object);
  else if (made) keys.push(made[1]);
  if (typeof edge?.group === 'string' && edge.group) keys.push(edge.group);
  if (edge?.id !== undefined) keys.push(String(edge.id));
  return keys;
}

/** Whether the art has a piece for this wall: then its rubble shows it broken, and the board draws no broken marks. */
export function hasArtPiece(edge, pieces) {
  return pieceKeysOf(edge).some((name) => Object.hasOwn(pieces ?? {}, name));
}

/** The pieces of this art that are broken on the map: one for each broken wall that has a piece. */
export function brokenPieces(model, pieces) {
  const out = new Set();
  for (const edge of model?.segments ?? []) {
    if (edge?.broken !== true) continue;
    const key = pieceKeysOf(edge).find((name) => Object.hasOwn(pieces ?? {}, name));
    if (key) out.add(key);
  }
  for (const roof of model?.roofs ?? []) for (const square of roof?.broken ?? []) {
    const key = `${roof.id}@${square}`;
    if (Object.hasOwn(pieces ?? {}, key)) out.add(key);
  }
  return out;
}

/** The pieces of this art whose door stands open on the map (a broken door is broken, not open). */
export function openPieces(model, pieces) {
  const out = new Set();
  for (const edge of model?.segments ?? []) {
    if (edge?.open !== true || edge?.broken === true) continue;
    const key = pieceKeysOf(edge).find((name) => Object.hasOwn(pieces ?? {}, name));
    if (key) out.add(key);
  }
  return out;
}

/** Whether a part of a piece is drawn, for a thing that is broken or not, open or not. */
export function partDrawn(part, broken, open) {
  if (part === 'rubble') return broken;
  if (part === 'closed') return !broken && !open;
  if (part === 'open') return !broken && open;
  return !broken;   // hide
}

/** Breakable things on the map with no piece in the art, and pieces no breakable thing uses: for the load check. */
export function pieceMismatch(model, pieces) {
  const used = new Set(), missing = new Set();
  for (const edge of model?.segments ?? []) {
    if (typeof edge?.material !== 'string') continue;
    const key = pieceKeysOf(edge).find((name) => Object.hasOwn(pieces ?? {}, name));
    if (key) used.add(key); else missing.add(pieceKeysOf(edge)[0]);
  }
  const plates = (model?.roofs ?? []).filter(isBreakablePlate).map(({ broken, ...plate }) => plate);
  for (const plate of resolveSupportSurfaces({ nodes: model?.nodes, roofs: plates })) for (const [c, r] of plateSquares(plate)) {
    const key = plateSquareId(plate.id, c, r);
    if (Object.hasOwn(pieces ?? {}, key)) used.add(key); else missing.add(key);
  }
  return { missing: [...missing], unused: Object.keys(pieces ?? {}).filter((key) => !used.has(key)) };
}

/**
 * Ties a pieces file to the art's meshes. `meshes`: name -> { index: { array, count, needsUpdate } } (a three.js
 * BufferGeometry index is that shape). Returns { apply(brokenSet), sync(model), broken, problems }: apply redraws
 * the art for that set of broken pieces and says whether anything changed; sync reads the set from a walls design.
 */
export function attachPieces(meshes, file) {
  const pieces = file?.pieces ?? {}, problems = [], byMesh = new Map();
  for (const [key, piece] of Object.entries(pieces)) for (const part of ['hide', 'rubble', 'closed', 'open']) for (const [name, ranges] of Object.entries(piece?.[part] ?? {})) {
    const index = meshes.get(name)?.index;
    if (!index?.array) { problems.push(`${key}: the art has no mesh "${name}"`); continue; }
    for (const range of ranges ?? []) {
      const [start, count] = range ?? [];
      if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 1 || start % 3 || count % 3 || start + count > index.count) { problems.push(`${key}: a range of "${name}" is outside the mesh`); continue; }
      let entry = byMesh.get(name);
      if (!entry) byMesh.set(name, entry = { index, original: index.array.slice(), ranges: [] });
      entry.ranges.push({ key, part, start, count });
    }
  }
  let shown = null, opened = null;
  const api = {
    pieces, problems,
    get broken() { return new Set(shown === null ? [] : shown.split('\n').filter(Boolean)); },
    get open() { return new Set(opened === null ? [] : opened.split('\n').filter(Boolean)); },
    apply(broken = new Set(), open = new Set()) {
      const signature = [...broken].filter((key) => Object.hasOwn(pieces, key)).sort().join('\n');
      const openSignature = [...open].filter((key) => Object.hasOwn(pieces, key) && !broken.has(key)).sort().join('\n');
      if (signature === shown && openSignature === opened) return false;
      shown = signature; opened = openSignature;
      for (const { index, original, ranges } of byMesh.values()) {
        index.array.set(original);
        for (const { key, part, start, count } of ranges) if (!partDrawn(part, broken.has(key), open.has(key))) index.array.fill(0, start, start + count);
        index.needsUpdate = true;
      }
      return true;
    },
    sync(model) { return api.apply(brokenPieces(model, pieces), openPieces(model, pieces)); },
  };
  api.apply(new Set());
  return api;
}
