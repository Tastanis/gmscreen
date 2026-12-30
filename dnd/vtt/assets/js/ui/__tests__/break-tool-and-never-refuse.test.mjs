import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { breakableThings, breakThingsAtHeight, thingAt, toggleBreak } from '../break-tool.mjs';

// A blocked walk stays a walk. Use the explicit teleport control to change
// elevations without a route. The Break tool remains independent of both.

const ring = (id, x, y, material, extra = {}) => {
  const nodes = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]].map(([a, b], i) => ({ id: `${id}:p${i}`, x: a, y: b }));
  const segments = nodes.map((n, i) => ({ id: `${id}:${i}`, a: n.id, b: nodes[(i + 1) % 4].id, material, object: id, ...extra }));
  return { nodes, segments };
};

test('breakable things: an object is one thing, a lone wall piece another; walls with no material are not listed', () => {
  const crate = ring('crate', 4, 4, 'wood'), rock = ring('rock', 8, 8, undefined);
  const model = { nodes: [...crate.nodes, ...rock.nodes, { id: 'w1', x: 0, y: 0 }, { id: 'w2', x: 2, y: 0 }],
    segments: [...crate.segments, ...rock.segments.map(({ material, ...e }) => e), { id: 'wall-a', a: 'w1', b: 'w2', material: 'stone' }] };
  const things = breakableThings(model);
  assert.deepEqual(things.map((t) => t.key).sort(), ['object:crate', 'wall:wall-a']);
  const crateThing = things.find((t) => t.key === 'object:crate');
  assert.equal(crateThing.edges.length, 4); assert.equal(crateThing.closed, true); assert.equal(crateThing.broken, false);
  assert.equal(thingAt(things, { x: 4.5, y: 4.5 })?.key, 'object:crate', 'a click inside the crate');
  assert.equal(thingAt(things, { x: 1, y: 0.2 })?.key, 'wall:wall-a', 'a click by the wall');
  assert.equal(thingAt(things, { x: 20, y: 20 }), null, 'nothing there');
});

test('Break shows and picks just the floors between Height (inclusive) and the board cutaway', () => {
  const points = [{x:1,y:1},{x:2,y:1},{x:2,y:2},{x:1,y:2}];
  const roofs = [-2, 0, 3, 6].map(height => ({kind:'floor', id:'floor'+height, material:'wood', height, points,
    broken: height === 0 ? ['1,1'] : []}));
  const all = breakableThings({roofs});
  const visible = breakThingsAtHeight(all, 3, undefined, 6);
  assert.deepEqual(visible.map(t => t.heights), [[3]], 'one line per flat edge at the exact threshold');
  assert.equal(thingAt(visible, {x:1.5,y:1.5,z:3}).plate, 'floor3');
  assert.deepEqual(breakThingsAtHeight(all, 3.01).map(t => t.height), [6]);
  assert.equal(breakThingsAtHeight(all, 7).length, 0);
  assert.equal(breakThingsAtHeight(all, -2).length, 4);
  assert.equal(breakThingsAtHeight(all, 0)[0].broken, true, 'lower repair targets come back when Height is lowered');
});

test('Break hides lower wall and cube edges without cutting up the saved object', () => {
  const crate = ring('crate', 1, 1, 'wood', {base:0, height:2, baseMode:'ground', topMode:'follow'});
  const wall = { id:'stack', type:'wall', wallColor:'gray', squares:[{column:3,row:1},{column:3,row:1,elevation:2,broken:true}] };
  const ground = () => 4, all = breakableThings(crate, [wall], {}, ground);
  const [visible, cube, hole] = breakThingsAtHeight(all, 5, ground);
  assert.deepEqual(visible.lines.map(line => line[2]), [[6],[6],[6],[6]]);
  assert.deepEqual(cube.heights, [5]);
  assert.deepEqual(hole.heights, [6]);
  assert.equal(breakThingsAtHeight(all, 6.1, ground).length, 0);
  assert.equal(toggleBreak(crate, visible), true);
  assert.ok(crate.segments.every(edge => edge.broken));
});

test('a click breaks a standing thing whole and mends a broken one', () => {
  const crate = ring('crate', 4, 4, 'wood'), model = { nodes: crate.nodes, segments: crate.segments };
  assert.equal(toggleBreak(model, breakableThings(model)[0]), true);
  assert.ok(model.segments.every((e) => e.broken === true));
  assert.equal(toggleBreak(model, breakableThings(model)[0]), false);
  assert.ok(model.segments.every((e) => !('broken' in e)));
  model.segments[0].broken = true; // one piece broken by a push: the click breaks the rest
  assert.equal(toggleBreak(model, breakableThings(model)[0]), true);
  assert.ok(model.segments.every((e) => e.broken === true));
});

test('the Break picker includes standing and broken wall cubes, preserving their template and elevation', () => {
  const wall = { id: 'practice-stone', type: 'wall', wallColor: 'gray', squares: [
    {column: 13, row: 7}, {column: 13, row: 7, elevation: 2, broken: true}, {column: 13, row: 8}
  ] };
  const fire = { ...wall, id: 'fire', wallColor: 'red' };
  const things = breakableThings({}, [wall, fire], {}, () => 4);
  assert.equal(things.length, 3);
  assert.equal(thingAt(things, {x: 13.5, y: 7.5, z: 5}).cubeKey, '13,7,0');
  const damaged = thingAt(things, {x: 13.5, y: 7.5, z: 6});
  assert.equal(damaged.templateId, wall.id);
  assert.equal(damaged.cubeKey, '13,7,2');
  assert.equal(damaged.broken, true);
  assert.equal(thingAt(things, {x: 13.5, y: 8, z: 5}).cubeKey, '13,8,0');
});

test('Walls targets the current story on both sides of a tile seam, including repair', () => {
  const points = [{x:0,y:0},{x:2,y:0},{x:2,y:1},{x:0,y:1}];
  const story = (id, base) => ({ id, group: id, a: id+'a', b: id+'b', material:'stone', baseMode:'fixed', base, height:3 });
  const segments = [story('lower', 0), story('current', 3), story('upper', 6)];
  const model = { segments, nodes:segments.flatMap(e => [{id:e.a,x:1,y:0},{id:e.b,x:1,y:1}]),
    roofs:[0,3,6].map(height => ({ id:'tile'+height, kind:'floor', height, points, material:'wood' })) };
  const targets = (mode, z=3) => breakThingsAtHeight(breakableThings(model), z, undefined, 6, mode);
  for (const x of [.94, 1, 1.06]) {
    const p = {x, y:.5, z:3};
    assert.equal(thingAt(targets('walls'), p).key, 'group:current');
    assert.equal(thingAt(targets('floors'), p).key, 'square:tile3@'+Math.floor(x)+',0');
  }
  assert.deepEqual(targets('walls').map(t=>t.key), ['group:current']);
  assert.deepEqual(targets('floors').map(t=>t.plate), ['tile3','tile3']);
  assert.equal(targets('floors',4).length, 0);
  assert.equal(targets('walls',4)[0].key, 'group:current');
  const original = structuredClone(model);
  toggleBreak(model, targets('walls')[0]);
  assert.equal(segments[1].broken,true);
  assert.ok(!segments[0].broken && !segments[2].broken);
  assert.ok(targets('floors').every(t => !t.broken));
  toggleBreak(model, targets('walls')[0]);
  assert.deepEqual(model, original);
});

test('doors, windows, rails, open groups and summoned cubes stay with walls, roof tiles stay with floors', () => {
  const nodes = Array.from({length:7}, (_,i)=>({ id:'p'+i, x:i, y:2 }));
  const segments = ['door','window','rail','fence','fence','fence'].map((name,i)=>({
    id:'side'+i, a:nodes[i].id, b:nodes[i+1].id, material:'wood', group:name,
    interaction:i<2?name:'none', height:i<2?2:1,
  }));
  const roofs = [{ id:'roof', kind:'floor', height:2, material:'stone', broken:['0,0'],
    points:[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}] }];
  const spell = { id:'spell', type:'wall', wallColor:'gray', squares:[{column:3,row:0},{column:4,row:0,broken:true}] };
  const all=breakableThings({segments,nodes,roofs},[spell],{},()=>0);
  const walls=breakThingsAtHeight(all,0,undefined,3,'walls');
  assert.deepEqual(walls.map(t=>t.key), ['group:door','group:window','group:rail','group:fence','template-cube:spell:3,0,0','template-cube:spell:4,0,0']);
  assert.deepEqual(breakThingsAtHeight(all,0,undefined,3,'floors').map(t=>t.key), ['square:roof@0,0']);
});

test('an object larger than a tile and a legacy grouped crate can be broken and repaired in either mode', () => {
  const table=ring('table',1,1,'wood'), crate=ring('crate',4,1,'stone');
  table.nodes.forEach(n=>{ if(n.x===2)n.x=3; });
  for(const edge of crate.segments){edge.group='crate';delete edge.object;}
  const model={nodes:[...table.nodes,...crate.nodes],segments:[...table.segments,...crate.segments],
    roofs:[{id:'deck',kind:'floor',height:0,material:'wood',points:[{x:0,y:0},{x:6,y:0},{x:6,y:3},{x:0,y:3}]}]};
  const targets=mode=>breakThingsAtHeight(breakableThings(model),0,undefined,3,mode);
  for(const mode of ['floors','walls']){
    for(const [x,key] of [[2.5,'object:table'],[4.5,'group:crate']]){
      const at=()=>thingAt(targets(mode),{x,y:1.5,z:0});
      assert.equal(at()?.key,key);
      assert.equal(toggleBreak(model,at()),true);
      assert.equal(at()?.broken,true);
      assert.equal(toggleBreak(model,at()),false);
      assert.equal(model.roofs[0].broken,undefined);
    }
  }
});

test('the Director’s Break tool uses the Edits panel and the 3D overlay', () => {
  const walls = readFileSync(new URL('../wall-prototype.js', import.meta.url), 'utf8');
  assert.match(walls, /breakButton\.dataset\.action='map-break'/);
  assert.match(walls, /board3d\(\)\?\.setOverlay\?\.\('break',list\);/);
  assert.match(walls, /if\(!breaking\|\|!context\?\.isGM\|\|storedError\|\|event\.button!==0\)return;consume\(event\);/);
  assert.match(walls, /toggleBreak\(model,thing\);change\(before\);/, 'saved like any wall edit, so Undo takes it back');
  assert.match(walls, /editor\.portals\(\);drawBreak\(\);/);
  const panel = readFileSync(new URL('../edit-tools.js', import.meta.url), 'utf8');
  assert.match(panel, /const breakTool=\$\('\[data-action="map-break"\]'\);if\(breakTool\)\{breakTool\.hidden=false;tools\.append\(breakTool\);/);
});

test('the 3D walk flow has no placement override and keeps deliberate Teleport separate for both roles', () => {
  const ui = file => readFileSync(new URL('../'+file, import.meta.url), 'utf8');
  const board = ui('board-interactions.js');
  const options = ui('movement-options.mjs');
  const integration = ui('../../../board3d/integration.mjs');
  assert.doesNotMatch(options, /id:'place'|Place anyway|id:'anyway'|isGmUser/);
  assert.doesNotMatch(board, /if\(action\.id==='place'\)|movementKind='teleport';\s*aimed=true;/);
  assert.match(board, /if\(movementKind==='teleport'&&Number\.isFinite\(surfaceElevation\)\).*pickedSurface/);
  assert.match(board, /blocked=passThrough\?null:decision\.blocked/);
  assert.match(integration, /e\.key==='Tab'/);
  assert.doesNotMatch([ui('walk-resolution.mjs'),options,board,integration].join('\n'),
    /O for options|press O during the drag|Release for options|routeOptions/);
});
