import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseSurface } from '../../../../board3d/surface-choice.mjs';

// Medpilis, October 25, 2026 (the Map maker): with every floor shown, the pointer over the hall's south aisle met the
// gallery overhead (height 6) first, so a hero walking in from the yard was told "Can't walk there". And with the
// hall floor hidden by the Height control, a drop over the hall went to the chapel under it.
const gallery = { x: 22.5, y: 25.5, z: 6, levelId: 'upper', surfaceId: 'gallery', hidden: false };
const hallUnderGallery = { x: 22.5, y: 23.5, z: 3, levelId: 'ground', surfaceId: 'hall', hidden: false };
const chapel = { x: 22.5, y: 22.5, z: 0, levelId: 'level-0', surfaceId: null, hidden: false };
const reachOnly = (...ok) => (hit) => ok.includes(hit);

test('under an overhang the walker is put down on the floor his walk reaches, not the one above', () => {
  assert.equal(chooseSurface([gallery, hallUnderGallery, chapel], { reaches: reachOnly(hallUnderGallery) }), hallUnderGallery);
});

test('only a surface at or near his own level is taken instead: never a drop to a floor far below that he did not point at', () => {
  // On the gallery (6), pointing at a gallery square his straight walk does not reach: the hall floor (3) under the
  // ray is reachable by vaulting the rail, but it is not what he pointed at.
  const farGallery = { ...gallery, x: 30.5, y: 12.5 };
  const hallBelow = { ...hallUnderGallery, x: 29.5, y: 14.5 };
  assert.equal(chooseSurface([farGallery, hallBelow], { reaches: reachOnly(hallBelow), level: 6 }), farGallery);
  // In the yard (3) under the gallery: the floor at his level is.
  assert.equal(chooseSurface([gallery, hallUnderGallery, chapel], { reaches: reachOnly(hallUnderGallery, chapel), level: 3 }), hallUnderGallery);
});

test('the first surface shown is kept whenever his walk reaches it, or nothing can say', () => {
  assert.equal(chooseSurface([gallery, hallUnderGallery], { reaches: reachOnly(gallery, hallUnderGallery) }), gallery);
  assert.equal(chooseSurface([gallery, hallUnderGallery], { reaches: () => null }), gallery, 'a flier, or no design');
  assert.equal(chooseSurface([gallery, hallUnderGallery]), gallery, 'no walker');
});

test('when nothing under the pointer is reached the first shown stands, so the board can say why', () => {
  assert.equal(chooseSurface([gallery, hallUnderGallery], { reaches: () => false }), gallery);
});

test('a floor hidden by the Height control is taken only when his walk reaches it and the shown one is not', () => {
  const hiddenHall = { ...hallUnderGallery, x: 24.5, y: 17.5, hidden: true };
  const chapelBelow = { ...chapel, x: 24.5, y: 17.5 };
  assert.equal(chooseSurface([hiddenHall, chapelBelow], { reaches: reachOnly(hiddenHall) }), hiddenHall, 'from the yard: the hall floor');
  assert.equal(chooseSurface([hiddenHall, chapelBelow], { reaches: reachOnly(chapelBelow, hiddenHall) }), chapelBelow, 'in the chapel: the chapel, as shown');
  assert.equal(chooseSurface([hiddenHall, chapelBelow], { reaches: () => false }), chapelBelow, 'never a hidden floor by default');
  assert.equal(chooseSurface([hiddenHall], { reaches: () => false }), null);
  assert.equal(chooseSurface([]), null);
});

// Brandon, December 8, 2026: "sometimes I want to be able to go under a balcony. Let's make tapping z aim at the next
// highest thing ... if you point to something above it and tap z, it will cycle up. If there is a second walkable
// space above the first then it will put it on that one. And if there is an unwalkable space above it can move up to
// that one."
{
  const { surfaceLadder, aimedSurface, nextSurfaceUp } = await import('../../../../board3d/surface-choice.mjs');
  const { readFileSync } = await import('node:fs');
  // Ashgrave from the yard: the pointer's ray meets the roof, the balcony, the manor floor and the ground it lies on.
  const roof = { z: 12, surfaceId: 'roof' }, balcony = { z: 9, surfaceId: 'floor2' }, hall = { z: 6, surfaceId: 'hall' }, ground = { z: 6.05 };
  const cellar = { z: 3, surfaceId: 'cellar', hidden: true };
  const ray = [roof, balcony, hall, ground, cellar];
  const never = () => false, onlyHall = (hit) => hit === hall, cellarToo = (hit) => hit === hall || hit === cellar;

  test('Z goes up a surface at a time from the one the token is over, walkable or not, then round to the lowest', () => {
    assert.deepEqual(surfaceLadder(ray, { reaches: onlyHall }).map((s) => s.z), [3, 6, 9, 12], 'lowest first; the ground under the floor is the same rung');
    assert.equal(nextSurfaceUp(ray, { reaches: onlyHall, current: hall }), balcony, 'the walk does not reach the balcony: it is aimed there all the same');
    assert.equal(nextSurfaceUp(ray, { reaches: onlyHall, current: balcony }), roof, 'a second space above the first');
    assert.equal(nextSurfaceUp([roof, balcony, hall, ground], { reaches: onlyHall, current: roof }), hall, 'from the top, round to the lowest: under the balcony again');
    assert.equal(nextSurfaceUp([roof, balcony, hall, ground], { reaches: never, current: null }), hall, 'over nothing yet: the lowest');
  });

  test('where the board picked the balcony by itself, Z still gets under it', () => {
    // He stands on the balcony's own floor, so his walk reaches it and it is what the board takes; one tap is the roof,
    // the next is the hall under the balcony.
    const reaches = (hit) => hit === balcony;
    assert.equal(nextSurfaceUp(ray, { reaches, current: balcony }), roof);
    assert.equal(nextSurfaceUp([roof, balcony, hall, ground], { reaches, current: roof }), hall);
  });

  test('one surface under the pointer: there is no other to aim at', () => {
    assert.equal(nextSurfaceUp([ground], { current: ground }), null);
    assert.equal(nextSurfaceUp([hall, ground], { current: hall }), null, 'a floor and the ground it lies on are one');
    assert.equal(nextSurfaceUp([], { current: null }), null);
  });

  // While a token is held the board hides every floor above it, so a hidden floor has to be a rung (December 9, 2026:
  // "the z switches the path to get there but isnt bringing me up at all").
  test('a hidden floor is a rung like any other, so Z goes up into floors the board has hidden over a held token', () => {
    const hiddenBalcony = { z: 9, surfaceId: 'floor2', hidden: true }, hiddenRoof = { z: 12, surfaceId: 'roof', hidden: true };
    const held = [hiddenRoof, hiddenBalcony, hall, ground];
    assert.equal(nextSurfaceUp(held, { reaches: onlyHall, current: hall, level: 6 }), hiddenBalcony);
    assert.equal(nextSurfaceUp(held, { reaches: onlyHall, current: hiddenBalcony, level: 6 }), hiddenRoof);
    assert.equal(nextSurfaceUp(held, { reaches: onlyHall, current: hiddenRoof, level: 6 }), hall);
    assert.equal(nextSurfaceUp(ray, { reaches: onlyHall, current: roof }), cellar, 'and round to a hidden cellar floor under him');
  });

  test('the aim is a height: it holds along the balcony and lets go where there is none', () => {
    assert.equal(aimedSurface(ray, { reaches: onlyHall, z: 9 }), balcony);
    assert.equal(aimedSurface([{ z: 9.5, surfaceId: 'balcony-step' }, hall], { z: 9 }).surfaceId, 'balcony-step', 'a step up on the same floor is still it');
    assert.equal(aimedSurface([roof, hall, ground], { reaches: onlyHall, z: 9 }), null, 'past the end of the balcony the board picks as usual');
    assert.equal(aimedSurface([{ z: 9.8 }, { z: 8.6 }], { z: 9 }).z, 8.6, 'of two near it, the nearer in height');
    assert.equal(aimedSurface(ray, { z: null }), null);
  });

  test('the board: a tap of Z aims, a hold still lifts, and the aim ends when the token is put down', () => {
    const page = readFileSync(new URL('../../../../board3d/integration.mjs', import.meta.url), 'utf8');
    assert.match(page, /const Z_TAP=220;let zTap=null;/);
    assert.match(page, /if\(zTap\)\{clearTimeout\(zTap\);zTap=null;aimHigher\(\);\}else if\(lift\?\.from\)endLift\(true,true\);/, 'let go quickly: aim; held: the lift ends as before');
    assert.match(page, /zTap=setTimeout\(beginHeldLift,Z_TAP\)/, 'the lift waits to see that it is not a tap');
    assert.match(page, /if\(zHeld&&zTap\)beginHeldLift\(\);/, 'the wheel with Z down lifts at once');
    assert.match(page, /function cancelDrag\(\)\{aim=null;/, 'put down or let go: the next drag starts fresh');
    assert.match(page, /if\(p&&!airborne\(p\)&&aim\?\.id===p\.id&&view\?\.pickAll\)\{const meant=aimedSurface\(/, 'the aim is asked before the usual choice, for a walk, a push or a teleport');
    assert.match(page, /if\(airborne\(p\)\)\{sayHeld\('A flier keeps its own height/);
    assert.match(page, /sayHeld\('Nothing else above or below here\.',e\)/);
  });
}

// Brandon, December 9, 2026, trying it: "im aiming at the balcony but it just walks me inside on the ground floor.
// the z switches the path to get there but isnt bringing me up at all".
{
  const { surfaceLadder, nextSurfaceUp } = await import('../../../../board3d/surface-choice.mjs');
  const { readFileSync } = await import('node:fs');
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

  test('an aimed surface the walk does not reach is shown there, and the drop goes there without asking the height', () => {
    const page = read('../../../../board3d/integration.mjs');
    assert.match(page, /const putThere=hit\.aimed&&preview\?\.validSurface===false&&airZ===null;/);
    assert.match(page, /if\(putThere\)\{view\.setMovementRoute\(null\);view\.setPath\(\[source,\{x:dest\.column\+\(p\.width\|\|1\)\/2,y:dest\.row\+\(p\.height\|\|1\)\/2,z:hit\.z\}\]\);\}/, 'a straight line up to it, not a walk underneath');
    assert.match(page, /putThere\?hit\.z:displayHeight\);held=/, 'the held token stands on the aimed surface');
    assert.match(page, /movementKind:movementKind\(e\),aimed:hit\.aimed===true\}\);/, 'the drop says it was aimed');
    const board = read('../board-interactions.js');
    assert.match(board, /rampId=null, aimed=false \} = \{\}\) \{/);
    assert.match(board, /surfaceId:typeof surfaceId==='string'\?surfaceId:null,direct:aimed===true\};/);
    const ask = read('../teleport-choice.js');
    assert.match(ask, /if\(picked&&preferredSurface\?\.direct\)return Promise\.resolve\(\{height:picked\.height,range,\.\.\.\(range===null\?\{\}:\{allowOutOfRange:true\}\)\}\);/, 'only when the aimed surface is a landing there; otherwise the choices are shown');
  });

  test('a tap never sends him to ground far below that his walk does not reach', () => {
    // Inside the manor (height 6) the ray also meets the ground dug out under its floor (height 0).
    const roof = { z: 12, surfaceId: 'roof' }, balcony = { z: 9, surfaceId: 'floor2' }, hall = { z: 6, surfaceId: 'hall' }, dug = { z: 0 };
    const ray = [roof, balcony, hall, dug], onlyHall = (hit) => hit === hall;
    assert.deepEqual(surfaceLadder(ray, { reaches: onlyHall, level: 6 }).map((s) => s.z), [6, 9, 12]);
    assert.equal(nextSurfaceUp(ray, { reaches: onlyHall, current: roof, level: 6 }), hall, 'from the top round to his own floor, not under it');
    assert.equal(nextSurfaceUp(ray, { reaches: (hit) => hit === hall || hit === dug, current: roof, level: 6 }), dug, 'a cellar his walk reaches is still a rung');
    assert.deepEqual(surfaceLadder(ray, { reaches: () => false, level: 9 }).map((s) => s.z), [6, 9, 12], 'from the balcony the hall under it is a floor: still a rung');
    assert.deepEqual(surfaceLadder([balcony, { z: 8 }], { level: 9 }).map((s) => s.z), [8, 9], 'ground a step down is not far below');
  });
}

{
  const { readFileSync } = await import('node:fs');
  test('the drop itself lands on the aimed surface: the aim is still there when the drop reads the pointer', () => {
    const page = readFileSync(new URL('../../../../board3d/integration.mjs', import.meta.url), 'utf8');
    assert.match(page, /const intent=bridge\.captureMovementPreview\?\.\(\);const aimed=aim;cancelDrag\(\);/);
    assert.match(page, /if\(released\.moved\)\{aim=aimed;const hit=dragHit\(e,find\(released\.id\),released\.air\|\|null\);aim=null;if\(hit\)commit\(hit,find\(released\.id\),e,intent\);\}/);
  });
}
