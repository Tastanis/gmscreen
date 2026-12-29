import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hiddenBacking,terrainCrossings,drawnFootprint,dragFooting,heldPosition,followFooting,exactAim,onFlight} from '../../../../board3d/walk-intent.mjs';
import {compactAnchors,findSqueeze,squeezeOptions,priceSqueeze,squeezeRate} from '../squeeze.mjs';
import {reviewWalk,planStep,sameStep,stepAnchor} from '../walk-resolution.mjs';
import {wallQuestion,fitsHere} from '../wall-properties.mjs';
import {chooseWalk} from '../movement-options.mjs';

const basement={z:0,levelId:'level-0'},upper={z:6,levelId:'ground',surfaceId:'deck'};
test('a visible roof wins even when the reachable floor is three storeys lower',()=>{
  const opt={actor:basement,level:0,reaches:h=>h===basement,otherwise:()=>basement};
  assert.equal(followFooting([upper,basement],opt),upper);
  assert.equal(followFooting([{...upper,hidden:true},basement],opt),basement);
  assert.equal(followFooting([{...upper,hidden:true}],opt),null);
  assert.equal(followFooting([{...upper,decorativeRoof:true},basement],opt),null);
});
test('an oblique ray stops at the visible bank, even when the deeper hallway is reachable',()=>{
  const above=t=>13-t-((30-t*.5>25?6:0)-.025);
  const crossings=terrainCrossings(0,15,above,true);
  assert.deepEqual(crossings.map(t=>+t.toFixed(3)),[7.025,13.025]);
  assert.deepEqual(terrainCrossings(0,15,above),crossings.slice(0,1));
  // Beginning inside terrain does not select its underside.
  assert.deepEqual(terrainCrossings(8,15,above,true).map(t=>+t.toFixed(3)),[13.025]);
  const hits=crossings.map(t=>({levelId:'level-0',z:13-t,y:30-t*.5}));
  const pick=followFooting(hits,{actor:basement,level:0,reaches:()=>true,connected:()=>false,otherwise:()=>hits[0]});
  assert.equal(pick,hits[0]);
  assert.ok(Math.abs(pick.z-6)<.03);
  assert.equal(followFooting(hits,{actor:upper,level:6,reaches:()=>true,connected:()=>false,otherwise:()=>hits[0]}),hits[0]);
  assert.deepEqual(terrainCrossings(0,12,above,true),crossings.slice(0,1),'cannot invent ground in a gap');
});
test('a cutaway removes its duplicate terrain backing but leaves uncovered banks intact',()=>{
  const high={x:29.75,y:5.975,z:26.99},plate={height:6,kind:'floor',level:1};
  const blocked=(p,level=0,s=plate)=>hiddenBacking(p,level,[s],(x,y)=>x<32&&y>26,()=>1);
  assert.ok(blocked(high));
  assert.ok(blocked(high,0,{...plate,level:undefined}));
  assert.equal(blocked(high,-1),false);
  assert.equal(blocked(high,1),false);
  assert.equal(blocked({...high,x:34}),false);
  assert.equal(blocked({...high,y:4}),false);
  assert.equal(blocked(high,0,{...plate,kind:'roof'}),false);
  const visible=followFooting([{...upper,hidden:true},{z:high.y,hidden:blocked(high)},basement]);
  assert.equal(visible,basement);
});
test('a stair can win a coplanar seam, never an overlying floor or a hidden landing',()=>{
  const tread={...upper,rampId:'west',x:5,y:3},upperFloor={...upper,x:5,y:3};
  const opts={actor:basement,tracking:'west'};
  assert.equal(followFooting([{...upper,hidden:true},basement],opts),basement);
  assert.equal(followFooting([upperFloor,tread],opts),tread);
  assert.equal(followFooting([upperFloor,{...tread,z:4}],opts),upperFloor);
  assert.equal(followFooting([upperFloor,{...tread,hidden:true}],opts),upperFloor);
});
test('a pending decision follows the visible pointer without changing the inspected floor',()=>{
  const input={kind:'walk',airborne:false,source:basement,hit:upper,airZ:null};
  for(const preview of [{blocked:'Wall',validSurface:true,predictedLanding:{height:6}},
     {validSurface:false,predictedLanding:{height:0}},{needsChoice:true},{predictedLanding:{canonicalCompatible:false,height:6}}]){
    const actual=dragFooting({...input,preview});
    assert.equal(actual.rejected,true);assert.equal(actual.z,6);assert.equal(actual.inspect,null);
    assert.equal(dragFooting({...input,preview,aimed:true}).inspect,6);
  }
  assert.equal(dragFooting({...input,preview:{validSurface:true,predictedLanding:{height:6}}}).z,6);
  assert.equal(dragFooting({...input,kind:'teleport',preview:{}}).z,6);
  assert.equal(dragFooting({...input,airborne:true,airZ:11,preview:{}}).z,11);
});
test('the explicit surface stays selected if the view changes and disappears safely if destroyed',()=>{
  const same={...upper,surfaceId:'another'};
  assert.equal(exactAim([same,upper,basement],upper,true),upper);
  assert.equal(exactAim([same,basement],upper,true),null);
  assert.equal(exactAim([same,basement],upper,false),same);
  assert.equal(exactAim([basement],upper,false),null);
});
test('stair cutaway has a dead band in both directions',()=>{
  const ramp={id:'west',base:6,height:9};
  let prev=null;
  assert.deepEqual([6,7.5,8,7.4,7].map(z=>(prev=onFlight(ramp,z,prev)).height),[6,6,9,9,6]);
});
function passage(wide,door=false){
  const nodes=[],segments=[];
  function edge(x,y,X,Y,id,interaction='none'){
    nodes.push({id:id+'a',x,y},{id:id+'b',x:X,y:Y});
    segments.push({a:id+'a',b:id+'b',id,interaction,base:0,baseMode:'fixed',height:3,movement:'block'});
  }
  edge(4,3,12,3,'N');edge(4,3+wide,12,3+wide,'S');
  if(door)edge(5,3,5,3+wide,'portal','door');
  const model={nodes,segments};
  const actor={id:'giant',column:0,row:2,width:3,height:3,levelId:'level-0'};
  const target={column:7,row:2,surfaceElevation:0,levelId:'level-0'};
  const walls={model,question:(a,b,m)=>wallQuestion(model,a,b,()=>0,()=>0,undefined,m)};
  const terrain={design:model,groundFor:()=>0,pickedSurfaceReached:()=>true,
    walkEnding:(a,p)=>({height:0,canonicalCompatible:true,placement:{...a,...p.at(-1)},events:{drop:null}})};
  return {actor,target,points:[{column:0,row:2},{column:7,row:2}],walls,terrain,kind:'walk',
    zones:{routeCost:()=>({cost:7})},planner:null,renderer:null,ask:async props=>props};
}
test('3x3 uses a centred two-wide or one-wide lane with one confirmation',async()=>{
  for(const width of [2,1]){
    const q=passage(width),before=JSON.stringify(q);
    const menu=await chooseWalk(q),s=menu.actions[0];
    assert.equal(menu.title,'Squeeze through?');assert.equal(s.id,'squeeze');
    assert.equal(s.travel.width,width);assert.equal(s.travel.row,3);
    assert.equal(s.cost,7);assert.equal(s.points.at(-1).row,3);
    assert.deepEqual(menu.actions.filter(a=>a.squeeze).map(a=>[a.cost,a.squeeze.costMultiplier]),[[7,1],[14,2]]);
    assert.match(menu.subtitle,/double movement/i);
    assert.deepEqual(menu.actions[1].points,s.points);
    assert.equal(JSON.stringify(q),before);
  }
});
test('a low rail can be stepped over but cannot pass through the final squeeze',()=>{
  const q=passage(1);
  q.walls.model.segments[0].height=1;
  q.walls.fitsHere=(body,z)=>fitsHere(q.walls.model,body,z,()=>0);
  assert.equal(q.walls.fitsHere({column:6,row:2,width:2,height:2},0),false);
  assert.equal(q.walls.fitsHere({column:6,row:3,width:1,height:1},0),true);
  assert.equal(q.walls.fitsHere({column:6,row:2,width:2,height:2},4),true);
  assert.equal(findSqueeze(q).travel.width,1);
});
test('squeeze cannot erase a door, wall, support loss or ability restriction',()=>{
  const q=passage(1,true);
  assert.equal(findSqueeze(q),null);
  q.walls.model.segments[2].interaction='none';assert.equal(findSqueeze(q),null);
  q.walls.model.segments.pop();q.actor.canSqueeze=false;assert.equal(findSqueeze(q),null);
  q.actor.canSqueeze=true;q.terrain.walkEnding=()=>({height:0,events:{drop:{squares:3}}});
  assert.equal(findSqueeze(q),null);
  for(const kind of ['forced','teleport'])assert.equal(findSqueeze({...q,kind}),null);
  assert.deepEqual(compactAnchors(3,3,1),[{x:1,y:1}]);
});
test('wall wins over a contradictory drop, an actual open ledge still prompts',()=>{
  const q=passage(1),drop={squares:7};
  q.terrain.walkEnding=()=>({height:0,events:{drop}});
  assert.equal(reviewWalk(q).drop,null);assert.match(reviewWalk(q).blocked,/Wall/);
  q.walls.question=()=>({kind:'none'});assert.equal(reviewWalk(q).drop,drop);
  q.terrain.walkEnding=()=>({height:0,events:{interrupted:true}});
  assert.equal(reviewWalk(q).reached,false);
});

import {heightCue} from '../../../../board3d/walk-intent.mjs';
import {cameraOrigin,walkCamera} from '../../../../board3d/camera-footing.mjs';
import {moveOriginChanged} from '../../sync-v2/movement-review.js';
import {normalMovementDetail} from '../../sync-v2/confirmed-movement.js';
import {entryGaps} from '../object-tokens.mjs';
import {movementAdjacencyChanges} from '../movement-adjacency.js';
import {squaresWalked} from '../teleport-cost.js';

test('the displayed height describes the destination independently of the current cut',()=>{
 const q={kind:'walk',hit:{z:9},from:6,preview:{predictedLanding:{height:6}}};
 assert.equal(heightCue(q),null);
 assert.equal(heightCue({...q,inspection:9}),'Walk · Height 6');
 assert.equal(heightCue({...q,kind:'teleport'}),'Teleport · Height 9');
 assert.match(heightCue({...q,hit:{z:9,aimed:true}}),/Height 9.*Shift/);
 assert.equal(heightCue({...q,kind:'forced',hit:{z:9,aimed:true}}),null);
 assert.equal(heightCue({...q,preview:{predictedLanding:{height:8.625,stairExit:true}}}),'Stairs up · Height 8.6');
});

test('camera respects walls and stops at a gap even during a long frame',()=>{
 const terrain={design:{},supports:[],groundFor:()=>6,
   surfaceLeg:(a,b)=>{const height=b.column>3&&b.column<4.2?0:6;
    return {samples:[{height:6},{height}],height,placement:{...a,...b}}}};
 const ctx={terrain,walls:{question:(a,b)=>({kind:b.row>1?'door':'none'})}};
 const start=cameraOrigin(.5,.5,6,{levelId:'lower'},terrain);
 const end=walkCamera(start,12,.5,ctx);
 assert.ok(end.body.column<=3&&end.body.column>2.6);assert.equal(end.z,6);
 assert.ok(walkCamera(start,.5,8,ctx).body.row<=1);
 const slide=walkCamera(start,2.5,2.5,ctx);
 assert.ok(slide.body.row<1.1);assert.ok(slide.body.column>1.9);
 assert.equal(start.body.column,0);assert.equal(start.body.row,0);
});

test('camera retains the last connected ramp at fractional heights and clears command-only flags',()=>{
 const terrain={design:{},groundFor:()=>4,supports:[],surfaceLeg:(a,b)=>{
  const height=4+b.column*.6;
  return {samples:[{height}],height,placement:{...a,...b,_floorTraversal:{stairId:'flight'},_trajectoryStairTransition:true,_viaStair:true}};
 }};
 const p=walkCamera(cameraOrigin(.5,.5,4,{levelId:'low'},terrain),3.5,.5,{terrain});
 assert.ok(Math.abs(p.z-5.8)<1e-8);assert.equal(p.body._floorTraversal.stairId,'flight');assert.ok(!('_viaStair' in p.body));
 assert.ok(!('_trajectoryStairTransition' in p.body));
});

test('an edit to size, support mode, stair entry or stair identity invalidates a pending preview',()=>{
 const p={id:'west',column:1,row:2,levelId:'floor',width:3,height:3,_floorTraversal:{stairId:'stairs',entry:'green'}};
 assert.equal(moveOriginChanged(p,{...p,name:'New name'}),false);
 for(const patch of [{width:2},{movementMode:'fly'},{_floorTraversal:null},{_floorTraversal:{stairId:'stairs',entry:'red'}}])
   assert.equal(moveOriginChanged(p,{...p,...patch}),true);
});

test('shrink and reopen anchors add no travel or spurious reaction at full width',()=>{
 const from={column:0,row:2,width:3,height:3,levelId:'level-0'};
 const to={...from,column:9},body={column:1,row:3,width:1,height:1};
 const receipt={operationId:'held',from,to,travelBody:body,path:[body,{column:10,row:3}]};
 const ctx={source:'acknowledgement',event:{type:'placement.batchApplied',operationId:'held',payload:{movementKind:'walk'}}};
 const d=normalMovementDetail('m','g',from,{...to,_movementUndo:{history:[receipt]}},ctx);
 assert.equal(squaresWalked(d.travel).length,10);
 assert.equal(d.from.width,3);assert.equal(d.to.width,3);
 const watcher={column:5,row:1,width:1,height:1};
 assert.deepEqual(movementAdjacencyChanges(d.from,d.to,watcher,{},d.path,d.travel),{leaves:false,enters:false});
 assert.equal(entryGaps(watcher,d.from,d.path,d.to,d.travel).nearestGap,1);
 assert.equal(entryGaps({...watcher,row:3},d.from,d.path,d.to,d.travel).nearestGap,-1);
});

test('authored monster models keep the compact body through a passage until the exit',()=>{
  const full={column:8,row:1,width:3,height:3},lane={width:1,height:1};
  const receipt={kind:'walk',to:{column:8,row:1},travelBody:lane};
  const p={...full,_movementUndo:{history:[receipt]}};
  assert.equal(drawnFootprint(full),null);
  assert.deepEqual(drawnFootprint({...full,...lane,_squeeze:{width:3,height:3}}),{...lane,bodyScale:1/3});
  assert.deepEqual(drawnFootprint(p,true),{...lane,bodyScale:1/3});
  assert.equal(drawnFootprint(p,false),null);
  assert.equal(drawnFootprint({...p,column:9},true),null);
  receipt.kind='teleport';assert.equal(drawnFootprint(p,true),null);
});

test('double squeeze doubles only the price, including ordinary terrain cost, and never stacks',()=>{
  const a={width:2,height:2,_squeeze:{width:3,height:3,costMultiplier:2}};
  const cost={cost:7,distance:5,extra:2,climbExtra:1,difficult:[],shiftInDifficult:false};
  for(const kind of ['walk','shift']){
    const priced=priceSqueeze(cost,a,kind);
    assert.equal(priced.cost,14);assert.equal(priced.distance,5);assert.equal(priced.extra,9);
    assert.equal(priced.shiftInDifficult,false);assert.equal(priced.climbExtra,2);
  }
  for(const kind of ['forced','teleport'])assert.equal(priceSqueeze(cost,a,kind),cost);
  assert.equal(squeezeRate({...a,movementMode:'fly'}),1);
  assert.equal(squeezeRate({...a,_squeeze:null}),1);
  assert.equal(priceSqueeze(cost,{...a,_squeeze:{costMultiplier:1}},'walk'),cost);
  const tight=passage(1);
  Object.assign(tight.actor,a);
  tight.zones.routeCost=(points,{actor,kind})=>priceSqueeze(cost,actor,kind);
  const offers=squeezeOptions(findSqueeze(tight));
  assert.deepEqual(offers.map(o=>[o.cost,o.squeeze.costMultiplier]),[[14,2]]);
  assert.equal(cost.cost,7);
});

test('queued arrows prove the same landing and fail closed when its flight, support or mover changes',()=>{
 const actor={id:'hero',column:4,row:2,width:1,height:1,levelId:'ground'};
 const move={column:3,row:2};
 const placement={...actor,...move,_floorTraversal:{stairId:'A',entry:'red'}};
 const end={placement,commandPlacement:placement,height:6.375,canonicalCompatible:true,events:{}};
 const walls={question:()=>({kind:'none'})};
 const step=planStep(actor,move,end,walls);
 assert.equal(step.from,stepAnchor(actor));
 assert.equal(step.to._floorTraversal.entry,'red');assert.equal(step.to.column,3);
 assert.equal(sameStep(step,actor,end),true);
 assert.equal(sameStep(step,{...actor,width:2},end),false);
 assert.equal(sameStep(step,{...actor,column:6},end),false);
 assert.equal(sameStep(step,actor,{...end,height:4}),false);
 assert.equal(sameStep(step,actor,{...end,commandPlacement:{...placement,_floorTraversal:null}}),false);
 assert.equal(planStep(actor,move,{...end,events:{drop:{squares:3}}},walls),null);
 assert.equal(planStep(actor,move,end,{question:()=>({kind:'door',edge:{id:'shut'}})}),null);
 assert.equal(planStep(actor,move,end,{question:()=>({kind:'wall'})}),null);
 assert.equal(planStep(actor,move,end,walls,{routeCost:()=>({climbs:[1]})}),null);
 assert.equal(planStep(actor,{...move,column:1},end,walls),null);
 assert.ok(!('_floorTraversal' in actor));
});

test('the drag can cross a closed door and move inside a square while the grid keeps its own target',()=>{
  const snapped={x:31.5,y:28.5,z:9},hit={x:31.18,y:28.81,z:9};
  assert.deepEqual(heldPosition(hit,snapped,true),hit);
  assert.deepEqual(heldPosition({...hit,x:31.23},snapped,true),{...hit,x:31.23});
  assert.deepEqual(heldPosition(hit,snapped,false),snapped);
  assert.deepEqual(snapped,{x:31.5,y:28.5,z:9});
});
