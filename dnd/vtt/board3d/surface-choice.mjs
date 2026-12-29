// Which surface under the pointer a dragged walker is put down on. Pure: no board, no page.
//
// The board used to take the first surface the pointer's ray met. Under an overhang that is the floor above: with
// every floor shown, pointing at the hall's south aisle on Medpilis picked the gallery over it (height 6), so a hero
// walking in from the yard was told "Can't walk there". And a floor the Height control hides is not met at all, so
// a drop over the hall with the hall floor hidden went to the chapel under it (the Map maker, October 25, 2026).
//
// `hits` are the surfaces on the ray, nearest first (scene-view pickAll); `hidden` marks a floor the Height control
// hides. `reaches(hit)` says whether the walker's own walk ends on that surface: true, false, or null when it cannot
// say. `level` is the height the walker stands at. The first surface shown is kept when the walk reaches it or cannot
// say (as before). Otherwise the first surface along the ray that the walk reaches and that is at or near his own
// level (NEAR_LEVEL) is taken, shown or hidden: the floor he walks on under the overhang, never a drop to a floor far
// below him that he did not point at. When there is none, the first shown stands, and the board says why it cannot go
// there, as it did. A floor that is hidden is never taken unless reached.
export const NEAR_LEVEL = 1.5;
export function chooseSurface(hits, { reaches = null, level = null, connected = null } = {}) {
  const list = Array.isArray(hits) ? hits.filter(Boolean) : [];
  const top = list.find((hit) => !hit.hidden) ?? null;
  if (typeof reaches !== 'function' || !list.length) return top;
  if (top && reaches(top) !== false) return top;
  const near = (hit) => !Number.isFinite(level) || !Number.isFinite(hit.z) || Math.abs(hit.z - level) <= NEAR_LEVEL + 1e-6;
  // A roof can be first along the ray even while walking straight up a
  // flight. A proven stair exit takes precedence over the room below it.
  if (connected) for (const hit of list) if (hit !== top && connected(hit) && reaches(hit) === true) return hit;
  for (const hit of list) if (hit !== top && near(hit) && reaches(hit) === true) return hit;
  // Only infer a drop when an overhead storey obscures a genuine gap
  // at our feet. Pointing at our own gallery must never select the drop.
  if (Number.isFinite(level) && top?.z > level + NEAR_LEVEL && !list.some(near)) {
    const below = list.find(hit => !hit.hidden && hit.surfaceId && hit.z < level && reaches(hit) === true);
    if (below) return below;
  }
  return top;
}

// Z tapped while a token is held aims it at the next surface up under the pointer (Brandon, December 8, 2026:
// "sometimes I want to be able to go under a balcony. Let's make tapping z aim at the next highest thing ... if you
// point to something above it and tap z, it will cycle up. If there is a second walkable space above the first then it
// will put it on that one. And if there is an unwalkable space above it can move up to that one"). So what the board
// picks by itself stays as it is, and the player says when he means the floor above.
//
// SAME_FLOOR: two surfaces this close in height are one rung (a floor and the ground it lies on). AIM_NEAR: an aim is
// kept as a height, and a surface within this much of it under the pointer is the one meant, so the aim holds along a
// balcony and lets go where the balcony ends.
export const SAME_FLOOR = 0.3, AIM_NEAR = 1;

/**
 * The surfaces under the pointer as rungs, lowest first. A floor that is hidden is a rung like any other: while a
 * token is held the board itself hides every floor above it, so a ladder of shown floors only could never go up
 * (Brandon, December 9, 2026, trying the first build: "the z switches the path to get there but isnt bringing me up
 * at all"). Bare ground (no floor of its own) far below where he stands (`level`) is a rung only when his walk reaches
 * it (`reaches(hit) === true`): the earth dug out under a manor's floor is not somewhere a tap should send him. A
 * floor below him stays a rung, so from a balcony he can still aim under it. Of two at one height the one nearer the
 * eye is kept.
 */
export function surfaceLadder(hits, { reaches = null, level = null } = {}) {
  const rungs = [], reached = (hit) => typeof reaches === 'function' && reaches(hit) === true;
  for (const hit of Array.isArray(hits) ? hits : []) {
    if (!hit || !Number.isFinite(hit.z)) continue;
    if (Number.isFinite(level) && !hit.surfaceId && !hit.rampId && hit.z < level - NEAR_LEVEL - 1e-6 && !reached(hit)) continue;
    if (rungs.some((rung) => Math.abs(rung.z - hit.z) < SAME_FLOOR)) continue;
    rungs.push(hit);
  }
  return rungs.sort((a, b) => a.z - b.z);
}

/** The rung an aim at height `z` means here, or null when nothing under the pointer is near that height. */
export function aimedSurface(hits, { reaches = null, z = null, level = null } = {}) {
  if (!Number.isFinite(z)) return null;
  let best = null;
  for (const rung of surfaceLadder(hits, { reaches, level })) if (Math.abs(rung.z - z) <= AIM_NEAR + 1e-6 && (!best || Math.abs(rung.z - z) < Math.abs(best.z - z))) best = rung;
  return best;
}

/**
 * The rung a tap of Z goes to from `current` (the surface the token is over now): the next one up, and from the top
 * round to the lowest, so every surface under the pointer can be had, the one under an overhang too. Null when there
 * is no other.
 */
export function nextSurfaceUp(hits, { reaches = null, current = null, level = null } = {}) {
  const rungs = surfaceLadder(hits, { reaches, level });
  if (rungs.length < 2) return null;
  const at = Number.isFinite(current?.z) ? current.z : -Infinity;
  const higher = rungs.find((rung) => rung.z > at + SAME_FLOOR - 1e-6);
  if (higher) return higher;
  return Math.abs(rungs[0].z - at) < SAME_FLOOR ? null : rungs[0];
}

/** Shift+Z descends through the same deduplicated set of surfaces as Z. */
export function nextSurfaceDown(hits, { reaches = null, current = null, level = null } = {}) {
  const rungs = surfaceLadder(hits, { reaches, level });
  if (rungs.length < 2) return null;
  const at = Number.isFinite(current?.z) ? current.z : Infinity;
  return rungs.reverse().find(rung => rung.z < at - SAME_FLOOR + 1e-6)
    ?? (Math.abs(rungs[0].z - at) < SAME_FLOOR ? null : rungs[0]);
}
