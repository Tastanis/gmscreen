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
  // The pointer ray crosses a roof, a balcony, a hall and the ground beneath it.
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
    const cancel = page.match(/function cancelDrag\(\)\{([^{}]*)/)?.[1] ?? '';
    assert.match(cancel, /\baim=null;/, 'the next drag starts with no selected surface');
    assert.match(cancel, /\bopeningHit=null;/, 'Z cannot reuse an opening from the last drag');
    assert.match(page, /function explicitStack\(x,y,p\)\{\s*return aimStack\(view\.stackAt\(x,y\),x,y,p,window\.terrainPrototype\?\.supports,context\.levels\);/, 'Z starts with the hit column and checks standable edges in that cell');
    assert.match(page, /if\(aim\?\.id===p\.id\)[\s\S]*?exactAim\(explicitStack\(x,y,p\),aim,anchor\)/, 'Z is a specific vertical stack selection');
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

  test('the aim is shown at the picked height and explicit placement skips the second height question', () => {
    const page = read('../../../../board3d/integration.mjs');
    // Only the display follows a rejected route. Preserve the camera and permission checks.
    assert.match(page, /heldDecision=footing\.rejected/);
    assert.match(page, /heldPosition\(hit,to,follow\)/);
    assert.match(page, /inspect:footing\.inspect/);
    assert.match(page, /movementKind:movementKind\(e\),aimed:hit\.aimed===true,manual:!!\(intent\?\.manual\|\|e\.altKey\)\}\);/);
    const board = read('../board-interactions.js');
    // Only an internally revalidated step can occupy the second slot.
    // Explicit targeting still enters through the ordinary options object.
    assert.match(board, /rampId=null, aimed=false, manual=false, measured=false \} = \{\}, plannedLeg=null\) \{/);
    assert.match(board, /const valid=sameLeg\(leg,actor,[\s\S]{1,900}if\(!valid\)return[\s\S]{1,520}resolveCoordinateMove\(move,valid\)/);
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
    const finish=page.slice(page.indexOf('function finishDrag(e)'),page.indexOf("window.addEventListener('pointercancel'",page.indexOf('function finishDrag(e)')));
    assert.match(finish, /const intent=bridge\.captureMovementPreview\?\.\(\),p=find\(released\.id\);/);
    assert.match(finish,/const hit=released\.moved&&p\?\(frozen\?heldPick\.hit:dragHit\(e,p,released\.air\|\|null\)\):null;/);
    assert.ok(finish.indexOf('dragHit(')<finish.indexOf('cancelDrag()'));
    assert.match(finish,/if\(hit\)commit\(hit,p,e,intent\);/);
  });
}

import {targetKey} from '../walk-proposal.mjs';
test('one pixel on the gallery floor cannot invalidate the same landing',()=>{
  const t={column:32,row:33,levelId:'ground',surfaceId:'marble',rampId:null,surfaceElevation:6};
  for(const z of [5.999999999999998,6,6.000000000000002]){
    const picked={...t,surfaceElevation:z};
    assert.equal(targetKey(picked),targetKey(t));
    assert.equal(picked.surfaceElevation,z);
  }
  for(const different of [{column:31},{row:32},{levelId:'second'},{surfaceId:'other'},
    {rampId:'stair'},{surfaceElevation:undefined},{surfaceElevation:6.0001},{surfaceElevation:9}]){
    assert.notEqual(targetKey({...t,...different}),targetKey(t));
  }
  const r={...t,rampId:'flight'};
  assert.equal(targetKey(r),targetKey({...r,surfaceElevation:6.31}));
});
