import test from 'node:test';
import assert from 'node:assert/strict';
import {exteriorCut, exteriorMinimum, throughOpening} from '../../../../board3d/floor-inspection.mjs';
import {withBrokenHoles} from '../floor-support.js';

const rules = {guardOpenings:true, exterior:{height:2, cover:5, bounds:[3,4,9,11]}};
const levels = [0,5,8].map(height => ({height}));

test('a covered approach keeps its deck while a lower inspection and open sky remain available', () => {
  assert.equal(exteriorCut(rules, levels, 2, 0), 1);
  assert.equal(exteriorCut(rules, levels, 2, -1), -1);
  assert.equal(exteriorCut(rules, levels, 0, 0), 0);
  assert.equal(exteriorCut(null, levels, 2, 0), 0);
  const actor = {column:4, row:7};
  assert.equal(exteriorMinimum(rules, actor, 2), 2);
  assert.equal(exteriorMinimum(rules, actor, 0), null);
  assert.equal(exteriorMinimum(rules, {...actor, row:12}, 2), null);
});

test('a ray through an opening needs deliberate lower aim and allows stair traversal', () => {
  const plates = [{kind:'floor', height:8, holes:[[{x:1,y:2},{x:3,y:2},{x:3,y:4},{x:1,y:4}]]}];
  const project = z => ({x:2, y:z-5});
  const hit = {z:5};
  assert.equal(throughOpening(rules, plates, hit, 8, project), true);
  assert.equal(throughOpening(rules, plates, hit, 5, project), false);
  assert.equal(throughOpening(rules, plates, {...hit, aimed:true}, 8, project), false);
  assert.equal(throughOpening(rules, plates, {...hit, rampId:'r'}, 8, project), false);
  assert.equal(throughOpening(null, plates, hit, 8, project), false);
  assert.equal(throughOpening(rules, plates, hit, 8, () => ({x:3.1,y:3})), false);
});

test('a new revision with a broken square guards that square until repair', () => {
  const intact = [{kind:'floor', height:8, holes:[]}];
  const damaged = [withBrokenHoles({...intact[0], broken:['3,4']})];
  const blocked = plates => throughOpening(rules, plates, {z:5}, 8, () => ({x:3.5,y:4.5}));
  assert.equal(blocked(intact), false);
  assert.equal(blocked(damaged), true);
  assert.equal(blocked([{...intact[0]}]), false);
});
