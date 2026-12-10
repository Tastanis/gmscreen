// The short-cuts that made a push quick on a map of many plates and walls (Brandon, December 6, 2026: a forced move
// of ten squares "takes several seconds ... it basically freezes") must give the answers the slow way gave.
import test from 'node:test';
import assert from 'node:assert/strict';
import { intersectsFloor, floorSupported, platesNear, terrainFloorContact, walkFloorContact } from '../floor-support.js';
import { movementBlocked } from '../wall-properties.mjs';

// A fixed sequence of "random" numbers, so a failure can be run again.
function dice(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const box = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
// An L, a U with a hole, and plain rooms: the shapes a built map's plates have.
const L = [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 5 }, { x: 0, y: 5 }];
const U = [{ x: 10, y: 0 }, { x: 18, y: 0 }, { x: 18, y: 7 }, { x: 15, y: 7 }, { x: 15, y: 3 }, { x: 13, y: 3 }, { x: 13, y: 7 }, { x: 10, y: 7 }];
// A hole far outside a plate changes nothing about it, but its slanted sides send the question the long way round.
const farHole = [{ x: 900, y: 900 }, { x: 901, y: 900.5 }, { x: 900.5, y: 901 }];

test('a plate with sides along the grid answers as the strip test does, holes and all', () => {
  const roll = dice(7);
  const shapes = [
    { points: L }, { points: U, holes: [box(11, 1, 1, 1), box(16, 4, 1.5, 2)] }, { points: box(3, 3, 4, 2) },
    { points: box(20, 20, 1, 1), holes: [box(20, 20, 1, 1)] }, { points: U, holes: [box(10, 0, 8, 3)] },
  ];
  let yes = 0, no = 0;
  for (const shape of shapes) for (let i = 0; i < 4000; i++) {
    const size = roll() < .8 ? 1 : 2;
    const p = { column: Math.round((roll() * 26 - 3) * 8) / 8, row: Math.round((roll() * 14 - 3) * 8) / 8, width: size, height: size };
    const quick = intersectsFloor(p, shape), slow = intersectsFloor(p, { ...shape, holes: [...(shape.holes || []), farHole] });
    assert.equal(quick, slow, `square ${p.column},${p.row} size ${size} on ${JSON.stringify(shape.points)}`);
    if (quick) yes++; else no++;
  }
  assert.ok(yes > 1000 && no > 1000, 'both answers were met');
});

test('a floor of many cut-outs answers the same once its cut-outs have been laid out', () => {
  const roll = dice(11), cuts = [];
  for (let i = 0; i < 60; i++) cuts.push({ column: Math.floor(roll() * 30), row: Math.floor(roll() * 30), width: 1 + Math.floor(roll() * 3), height: 1 + Math.floor(roll() * 3) });
  const slanted = { points: [{ x: 0, y: 0 }, { x: 30, y: 1 }, { x: 29, y: 30 }, { x: 1, y: 29 }] }, plain = { points: box(0, 0, 30, 30) };
  for (const plate of [slanted, plain]) for (let i = 0; i < 3000; i++) {
    const p = { column: Math.round(roll() * 30 * 8) / 8, row: Math.round(roll() * 30 * 8) / 8, width: 1, height: 1 };
    // A list seen for the first time is read plainly; `cuts` itself has been seen before from the second square on.
    assert.equal(intersectsFloor(p, plate, cuts), intersectsFloor(p, plate, [...cuts]), `square ${p.column},${p.row}`);
  }
});

test('asking only the plates near a square gives what asking every plate gave', () => {
  const roll = dice(23), surfaces = [];
  for (let i = 0; i < 300; i++) {
    const w = 1 + Math.floor(roll() * 6), h = 1 + Math.floor(roll() * 6);
    surfaces.push({ id: 'p' + i, kind: roll() < .85 ? 'floor' : 'roof', levelId: roll() < .5 ? 'level-0' : 'up', height: Math.floor(roll() * 3) * 3, points: box(Math.floor(roll() * 60), Math.floor(roll() * 60), w, h) });
  }
  surfaces.push({ id: 'huge', kind: 'floor', levelId: 'up', height: 3, points: box(-5000, -5000, 10000, 10000), holes: [box(-4000, -4000, 8000, 8000)] });
  const mapLevels = { levels: [{ id: 'up', cutouts: [{ column: 5, row: 5, width: 2, height: 2 }] }] }, terrain = () => 0;
  platesNear(surfaces, { column: 0, row: 0 }); // seen once: from now on the list is laid out
  for (let i = 0; i < 1500; i++) {
    const p = { column: Math.round(roll() * 62 * 8) / 8 - 1, row: Math.round(roll() * 62 * 8) / 8 - 1, width: 1, height: 1, levelId: roll() < .5 ? 'level-0' : 'up' };
    const near = platesNear(surfaces, p);
    assert.deepEqual(near.filter((s) => intersectsFloor(p, s)).map((s) => s.id), surfaces.filter((s) => intersectsFloor(p, s)).map((s) => s.id));
    assert.equal(floorSupported(p, surfaces), floorSupported(p, [...surfaces]));
    assert.equal(terrainFloorContact(p, surfaces, mapLevels, 0)?.id, terrainFloorContact(p, [...surfaces], mapLevels, 0)?.id);
    if (i % 5 === 0) {
      const to = { ...p, column: p.column + Math.round(roll() * 20 - 10), row: p.row + Math.round(roll() * 20 - 10) };
      assert.equal(walkFloorContact(p, to, [], surfaces, mapLevels, terrain)?.id, walkFloorContact(p, to, [], [...surfaces], mapLevels, terrain)?.id);
    }
  }
});

test('a wall far from a push is passed over, and one in its way still stops it', () => {
  const nodes = [], segments = [];
  const wall = (id, ax, ay, bx, by) => { nodes.push({ id: id + 'a', x: ax, y: ay }, { id: id + 'b', x: bx, y: by }); segments.push({ id, a: id + 'a', b: id + 'b' }); };
  wall('east', 5, -3, 5, 3); wall('far', 40, 40, 40, 44); wall('slant', -4, -1, -3, 4); wall('touch', 0, 1, 1, 1);
  const model = { nodes, segments }, from = { column: 0, row: 0, width: 1, height: 1 }, ground = () => 0;
  const blocked = (dx, dy) => movementBlocked(model, from, { ...from, column: dx, row: dy }, ground, ground);
  assert.equal(blocked(4, 0), false);   // up to the east wall
  assert.equal(blocked(5, 0), true);    // into it
  assert.equal(blocked(-2, 0), false);  // short of the slanted wall
  assert.equal(blocked(-4, 0), true);   // through it
  assert.equal(blocked(0, -6), false);  // nothing north
  assert.equal(blocked(0, 1), true);    // the wall along its own square's south side
  assert.equal(blocked(3, -9), false);  // north-east, short of the east wall
  assert.equal(blocked(8, 8), true);    // south-east: over the wall on its own square's south side
});

test('a line walked once ends on what walking to each place afresh ends on', async () => {
  const { createLineWalk } = await import('../floor-support.js');
  const roll = dice(31), surfaces = [];
  for (let i = 0; i < 120; i++) {
    const w = 2 + Math.floor(roll() * 6), h = 2 + Math.floor(roll() * 6);
    surfaces.push({ id: 'p' + i, kind: 'floor', levelId: roll() < .6 ? 'level-0' : 'up', height: Math.floor(roll() * 3) * 3, points: box(Math.floor(roll() * 40), Math.floor(roll() * 40), w, h) });
  }
  const mapLevels = { levels: [{ id: 'up', cutouts: [{ column: 8, row: 8, width: 2, height: 2 }] }] }, terrain = () => 0;
  let asked = 0, differ = 0;
  for (let n = 0; n < 60; n++) {
    const from = { id: 't', column: Math.floor(roll() * 40), row: Math.floor(roll() * 40), width: 1 + (n % 3 === 0), height: 1 + (n % 3 === 0), levelId: 'level-0' };
    const supportAt = createLineWalk(from, surfaces, mapLevels, terrain, false);
    for (let line = 0; line < 6; line++) {
      const dx = Math.round(roll() * 20 - 10), dy = Math.round(roll() * 20 - 10);
      // Out of order, as a search for where a push stops asks: far, near, between.
      for (const part of [1, .5, .75, .125, 1, .3371, .9]) {
        const at = { ...from, column: from.column + dx * part, row: from.row + dy * part };
        const afresh = walkFloorContact(from, at, [], surfaces, mapLevels, terrain, false)?.id ?? null, once = supportAt(at)?.id ?? null;
        const run = Math.max(Math.abs(dx), Math.abs(dy)) * part;
        // A place a whole number of eighths out is reached by the very same steps: the answer must be the same.
        if (Math.abs(run * 8 - Math.round(run * 8)) < 1e-9) assert.equal(once, afresh, `from ${from.column},${from.row} to ${at.column},${at.row}`);
        asked++; if (once !== afresh) differ++;
      }
    }
  }
  // Elsewhere the steps fall a hair apart, and a plate's edge may be met a step sooner or later: seldom.
  assert.ok(differ <= asked * .01, `${differ} of ${asked} places differ`);
});
