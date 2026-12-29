import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createRoutePlanner } from '../../../../board3d/route-planner.mjs';

// Use the real cost/occupancy key and step multiplier, with no accounts,
// network, renderer or game data. Count work instead of timing the CPU.
async function board(t) {
  const dom = new JSDOM('<main></main>');
  const win = dom.window;
  const frames = [], idle = [];
  const globals = {
    window: win, document: win.document,
    requestAnimationFrame: fn => frames.push(fn),
    cancelAnimationFrame: () => {},
    requestIdleCallback: fn => idle.push(fn),
  };
  win.requestIdleCallback = globals.requestIdleCallback;
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, globalThis[key]]));
  Object.assign(globalThis, globals);
  t.after(() => {
    dom.window.close();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  });
  const actor = { id: 'actor', column: 20, row: 20, levelId: 'level-0', width: 1, height: 1, team: 'ally' };
  const other = { id: 'other', column: 55, row: 50, levelId: 'level-0', team: 'enemy', _entityRevision: 1 };
  let snapshot;
  function commit() {
    snapshot = { activeSceneId: 'map', sceneState: { map: {} }, placements: { map: [structuredClone(actor), structuredClone(other)] } };
  }
  commit();
  win.terrainContext = () => ({ state: { boardState: snapshot } });
  win.vttEnemySquares = mover => new Set(other.hidden || other.levelId !== mover.levelId || other.team === mover.team
    ? [] : [other.column + ',' + other.row]);
  win.terrainPrototype = {
    revision: 1, key: 'ground', design: {}, groundFor: () => 0, heightAt: () => 0, climbFace: () => false,
    route() { throw new Error('This route should stay on the ground'); },
    walkEnding(mover, points) { return { placement: { ...mover, ...points.at(-1) }, height: 0 }; },
    pickedSurfaceReached(end, target) { return target.levelId === end.placement.levelId && target.surfaceElevation === end.height; },
  };
  win.wallPrototype = { revision: 1, model: {}, key: 'walls' };
  const interval = globalThis.setInterval;
  try {
    globalThis.setInterval = () => 0;
    await import('../terrain-zones-overlay.js?planner=' + encodeURIComponent(t.name));
  } finally { globalThis.setInterval = interval; }
  const planner = createRoutePlanner({ context: () => ({ view: { gridSize: 1, mapPixelSize: { width: 64, height: 64 } } }) });
  function warm() {
    const before = planner.stats().evaluated;
    planner.warm(actor);
    while (idle.length) idle.shift()({ timeRemaining: () => 8 });
    return planner.stats().evaluated - before;
  }
  function plan(target) {
    for (let i = 0; i < 100; i++) {
      const answer = planner.plan(actor, target);
      if (answer.status !== 'pending') return answer;
      frames.shift()?.();
    }
    assert.fail('search did not settle');
  }
  return { win, planner, warm, plan, actor, other, commit, frames };
}

test('moving one square only warms the new fringe and a cosmetic change does no work', async t => {
  const { warm, actor, other, commit, win } = await board(t);
  const initial = warm();
  assert.equal(initial, 4232);
  actor.column++;
  commit();
  assert.equal(warm(), 184);
  const before = win.terrainZones.movementKey();
  other._entityRevision++;
  commit();
  assert.equal(warm(), 0);
  assert.notEqual(win.terrainZones.movementKey(), before, 'a pending proposal still checks revisions');
  win.wallPrototype.revision++;
  assert.equal(warm(), initial);
  win.terrainPrototype.revision++;
  assert.equal(warm(), initial);
});

test('a cached crossing reprices an enemy, changed team, hidden foe and relocated ability terrain', async t => {
  const { plan, planner, other, commit } = await board(t);
  const target = { column: 21, row: 20 };
  assert.equal(plan(target).cost, 1);
  Object.assign(other, target);
  commit();
  assert.equal(plan(target).cost, 2);
  assert.ok(planner.stats().repriced > 0);
  other.team = 'ally'; commit();
  assert.equal(plan(target).cost, 1);
  other.team = 'enemy'; other.hidden = true; commit();
  assert.equal(plan(target).cost, 1);
  other.persistentZones = [{ id: 'patch', squares: [target], terrainCost: 3 }];
  commit();
  assert.equal(plan(target).cost, 3);
  other.persistentZones[0].squares = [{ column: 10, row: 10 }];
  commit();
  assert.equal(plan(target).cost, 1);
});

test('a flight of stairs retains the selected landing and reprices occupancy on the upper floor', async t => {
  const { win, actor, other, plan, commit } = await board(t);
  const target = { column: 21, row: 20, levelId: 'upper', surfaceElevation: 4 };
  const tp = win.terrainPrototype;
  tp.design = { ramps: [{ left: 20, right: 22, top: 20, bottom: 21 }] };
  tp.route = (from, to, { carry }) => {
    if (from.column !== 20 || from.row !== 20 || to.column !== 21 || to.row !== 20) return null;
    carry.ghost = { ...actor, ...to, levelId: 'upper', _trajectoryStairTransition: true };
    const multiplier = win.terrainZones.stepMultiplier(carry.ghost, to.column, to.row, 4);
    return { points: [{ rawHeight: 0 }, { rawHeight: 4, multiplier }], cost: multiplier };
  };
  tp.walkEnding = () => ({ height: 4, placement: { ...target } });
  assert.equal(plan(target).cost, 1);
  Object.assign(other, target, { levelId: 'level-0' });
  commit();
  assert.equal(plan(target).cost, 1, 'enemy underneath is irrelevant');
  other.levelId = 'upper'; commit();
  assert.equal(plan(target).cost, 2, 'the last step lands beside the upper-floor enemy');
  assert.equal(plan({ ...target, levelId: 'level-0', surfaceElevation: 0 }).status, 'unreachable');
});

test('straight walks lead the search toward the cursor and cancelled or impossible detours do no work', async t => {
  const { planner, actor, plan } = await board(t);
  const target = { column: 40, row: 20 };
  assert.equal(plan(target).cost, 20);
  const before = planner.stats();
  assert.ok(before.expanded <= 22, 'a twenty-square unobstructed path should not explore the entire room');
  assert.equal(await planner.alternative(actor, target, 'walk', () => true), null);
  assert.equal(await planner.alternative(actor, target, 'walk', () => false, 19), null);
  assert.deepEqual(planner.stats(), before);
});
