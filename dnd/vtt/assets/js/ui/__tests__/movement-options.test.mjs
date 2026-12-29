import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseSurface, nextSurfaceDown, nextSurfaceUp } from '../../../../board3d/surface-choice.mjs';
import { groundSeamContact, sameFloorContact } from '../floor-support.js';
import { ledgeClimb } from '../ledge-climb.mjs';
import { walkChoices, chooseWalk, describeWalk, firstLandings, routeLine, walkObstacles } from '../movement-options.mjs';
import { wallsMet, wallQuestion, passThroughWall, firstWallMet } from '../wall-properties.mjs';
import { createTokenMotion } from '../../../../board3d/token-motion.mjs';
import { routeFrame } from '../../../../board3d/route-frame.mjs';
import { createRoutePlanner,detourLimit } from '../../../../board3d/route-planner.mjs';

const feet={column:3,row:4};
const actor={id:'pc',...feet,width:1,height:1,levelId:'level-0'};
const goal={column:3,row:2};
const target={...goal,levelId:'balcony',surfaceId:'deck',surfaceElevation:3};
const plate={id:'deck',levelId:'balcony',height:3,kind:'floor',
  climbEdges:[{kind:'ladder',side:'south',column:3,row:2,base:0}],
  points:[{x:0,y:0},{x:7,y:0},{x:7,y:3},{x:0,y:3}]};
const rail={id:'rail',a:'a',b:'b',baseMode:'fixed',base:3,height:1,movement:'block',interaction:'none'};
function fixture(edges=[rail],supports=[plate]) {
  const model={nodes:[{id:'a',x:0,y:3},{id:'b',x:7,y:3}],segments:edges};
  const walls={
    model,
    climbSpan:(a,b,z,h)=>wallsMet(model,a,b,()=>z,()=>0,{tall:h-z}),
    question:(a,b,m)=>wallQuestion(model,a,b,()=>0,()=>0,undefined,m)
  };
  const terrain={
    supports,levels:{levels:[{id:'balcony',elevationSquares:3}]},groundFor:()=>0,
    // Only the longer path through both stair corners reaches the deck.
    walkEnding:(a,path)=>({height:path.length===4?3:0,placement:{...a,...path.at(-1)},canonicalCompatible:true}),
    pickedSurfaceReached:end=>end.height===3,
    surfaceLeg:(a,b)=>({placement:{...a,...b},samples:[{...a,height:0},{...b,height:0}]})
  };
  const zones={stepMultiplier:()=>1,paysForClimb:()=>true,routeCost:points=>({cost:points.slice(1).reduce((d,p,i)=>
    d+Math.max(Math.abs(p.column-points[i].column),Math.abs(p.row-points[i].row)),0)})};
  const planner={alternative:async()=>({stairs:true,corners:[{column:3,row:8},{column:1,row:8}],doors:[]})};
  return {terrain,walls,zones,planner,actor,target,points:[feet,goal],kind:'walk',dropFor:()=>null,renderer:null,
    current:()=>true,ask:async params=>params};
}

test('a reachable stair exit takes priority over lower ground behind a roof, while a hole can lead down',()=>{
  const roof={z:10,surfaceId:'roof'},high={z:6,surfaceId:'balcony'},low={z:3,surfaceId:'ground'};
  const options={level:3,reaches:p=>p!==roof,connected:p=>p===high};
  assert.equal(chooseSurface([roof,high,low],options),high);
  assert.equal(chooseSurface([roof,low],{...options,level:6}),low);
  assert.equal(chooseSurface([roof,high,low],{...options,connected:()=>false}),low);
  assert.equal(chooseSurface([roof,{...low,hidden:true}],{...options,level:6}),roof);
  assert.equal(nextSurfaceUp([roof,high,low],{current:low}),high);
  assert.equal(nextSurfaceDown([roof,high,low],{current:high}),low);
  assert.equal(nextSurfaceDown([roof,high,low],{current:low}),roof);
  assert.equal(nextSurfaceDown([low],{current:low}),null);
});

test('one approach step, three squares of rise and a one-square rail use the normal climb rules',()=>{
  const f=fixture(),climb=ledgeClimb(actor,target,'walk',f);
  assert.equal(climb.cost,9);
  assert.equal(climb.crest,4);
  assert.deepEqual(climb.choice.approach,{column:3,row:3});
  f.zones.paysForClimb=()=>false;
  assert.equal(ledgeClimb(actor,target,'walk',f).cost,5);
  f.zones.stepMultiplier=()=>2;
  assert.equal(ledgeClimb(actor,target,'shift',f).cost,6);
  const line=routeLine(actor,climb.points,f.terrain,climb.choice);
  assert.deepEqual(line.map(p=>p.z),[0,0,4,4,3]);
  assert.equal(line[1].y,line[2].y);
  const motion=createTokenMotion();
  motion.see([{...line[0],id:'pc'}],()=>null,1);
  const [move]=motion.see([{...line.at(-1),id:'pc'}],()=>({kind:'walk',key:'1',line:()=>line,climbed:true}),100);
  assert.ok(move.plan.at(move.plan.seconds*.7).z>3);
});

test('solid, shut, overhanging and tall barriers block a climb, but a broken rail no longer adds cost',()=>{
  for(const edge of [{base:0,height:4},{interaction:'door'},{height:2},{base:3.5,height:.25},{id:'template-cube:1'}]){
    assert.equal(ledgeClimb(actor,target,'walk',fixture([{...rail,...edge}])),null,JSON.stringify(edge));
  }
  assert.equal(ledgeClimb(actor,target,'walk',fixture([rail,{...rail,id:'lintel',base:4.1,height:2}])),null);
  assert.equal(ledgeClimb(actor,target,'walk',fixture([{...rail,broken:true}])).cost,7);
  assert.equal(ledgeClimb(actor,target,'walk',fixture([rail],[plate,{...plate,id:'roof',height:4.5}])),null);
  const covered={...plate,points:plate.points.map(p=>({...p,y:p.y===3?6:p.y}))};
  assert.equal(ledgeClimb(actor,target,'walk',fixture([],[covered])),null);
});

test('no climb into a cutout, hidden floor, missing support or through an irrelevant movement kind',()=>{
  const f=fixture();
  for(const k of ['forced','teleport'])assert.equal(ledgeClimb(actor,target,k,f),null);
  for(const k of ['fly','hover'])assert.equal(ledgeClimb({...actor,movementMode:k},target,'walk',f),null);
  assert.equal(ledgeClimb(actor,{...target,surfaceId:'missing'},'walk',f),null);
  f.terrain.levels.levels[0].hidden=true;
  assert.equal(ledgeClimb(actor,target,'walk',f),null);
  f.terrain.levels.levels[0]={id:'balcony',cutouts:[{column:3,row:2,width:1,height:1}]};
  assert.equal(ledgeClimb(actor,target,'walk',f),null);
});

test('a longer walk and a direct climb are routes and never include teleport',async()=>{
  const f=fixture(),offer=await chooseWalk(f);
  assert.deepEqual(offer.actions.map(a=>a.id),['climb']);
  assert.equal(offer.actions[0].cost,9);
  const walk=await offer.search(()=>false);
  assert.equal(walk.label,'Walk via stairs');
  assert.equal(walk.cost,12);
  const notes=[];
  await describeWalk(f,s=>notes.push(s),()=>false);
  assert.match(notes.at(-1),/Walk via stairs 12.*Climb up 9/);
  assert.equal(await offer.search(()=>true),null);
  assert.equal(await chooseWalk({...f,ask:()=>null}),null);
  for(const options of [{manual:true},{group:true}]){
    const restricted=walkChoices({...f,...options});
    assert.equal(restricted.search,null);
    assert.deepEqual(restricted.actions,[]);
    assert.equal(await chooseWalk({...f,...options,ask:()=>assert.fail('no menu for a blocked move')}),null);
  }
  f.terrain.pickedSurfaceReached=()=>true;
  assert.equal((await chooseWalk(f)).id,'walk');
  const drop=await chooseWalk({...f,dropFor:()=>({squares:3})});
  assert.deepEqual(drop.actions.map(a=>[a.id,a.cost]),[['down',5],['fall',2]]);
});

test('a locked or secret portal never becomes an auto-open option, and every closed portal is collected',async()=>{
  const door={...rail,base:0,height:3,interaction:'door'};
  const f=fixture([door,{...door,id:'second'}]);
  f.terrain.pickedSurfaceReached=()=>true;
  const menu=await chooseWalk(f);
  assert.deepEqual(menu.actions.map(a=>a.id),['open']);
  assert.deepEqual(menu.actions[0].doors,['rail','second']);
  f.walls.model.segments[1].locked=true;
  assert.deepEqual(walkChoices(f).actions,[]);
  assert.equal(await chooseWalk({...f,planner:null}),null);
  f.walls.model.segments[1].secret=true;
  assert.equal(walkObstacles(f.walls,actor,f.points).solid,true);
  assert.equal(walkChoices(f).title,'Wall in the way');
  assert.deepEqual(walkChoices(f).actions,[]);
});

test('the short search goes around a solid obstacle, while an optional search is cancellable',async t=>{
  const prior=globalThis.window;
  t.after(()=>{if(prior===undefined)delete globalThis.window;else globalThis.window=prior;});
  const f=fixture([{...rail,base:0,height:3}]);
  f.walls.model.nodes[0].x=3;f.walls.model.nodes[1].x=4;
  const terrain={...f.terrain,design:{},heightAt:()=>0,climbFace:()=>false,route:()=>null,pickedSurfaceReached:()=>true};
  globalThis.window={wallPrototype:f.walls,terrainPrototype:terrain,terrainZones:f.zones};
  const planner=createRoutePlanner({context:()=>({view:{gridSize:64,mapPixelSize:{width:640,height:640}}})});
  assert.equal(detourLimit(2),4);
  const alt=await planner.alternative(actor,goal);
  assert.equal(alt.status,'found');
  assert.ok(alt.corners.length);
  assert.equal(f.walls.question(actor,{...goal,path:alt.corners}).kind,'none');
  assert.equal(await planner.alternative(actor,{column:7,row:8},'walk',()=>true),null);
  assert.equal(await planner.alternative(actor,goal,'forced'),null);
});

test('a wall-passing effect skips a detour on the same floor only while active',t=>{
  const prior=globalThis.window;
  t.after(()=>{if(prior===undefined)delete globalThis.window;else globalThis.window=prior;});
  const {walls,terrain,zones}=fixture([{...rail,base:0,height:3}]);
  walls.wallMet=(a,b)=>firstWallMet(walls.model,a,b,()=>0,()=>0);
  terrain.pickedSurfaceReached=(end,goal)=>end.height===goal.surfaceElevation;
  terrain.route=()=>null;
  const rules={moveThroughWalls:true},flat={...goal,surfaceElevation:0};
  globalThis.window={wallPrototype:walls,terrainPrototype:terrain,terrainZones:zones,vttMovementRulesFor:()=>rules};
  const planner=createRoutePlanner({context:()=>({view:{gridSize:64,mapPixelSize:{width:640,height:640}}})});
  assert.deepEqual(planner.plan(actor,flat),{status:'through',corners:[]});
  const passes=(to,kind='walk')=>passThroughWall(actor,to,kind,rules,walls,terrain);
  assert.equal(passes(flat,'shift'),true);
  assert.equal(passes(flat,'forced'),false);
  assert.equal(passes(target),false);
  assert.equal(passes({...flat,row:5}),false);
  rules.moveThroughWalls=false;
  assert.equal(passes(flat),false);
});

test('two adjacent plates under a wide footprint agree only with actual support at the same height',()=>{
  const other={...plate,id:'extension',points:plate.points.map(p=>({...p,y:p.y+3}))};
  const wide={...goal,width:2,height:2,levelId:'balcony'};
  assert.equal(sameFloorContact(wide,plate,other),true);
  assert.equal(sameFloorContact({...wide,height:1},plate,other),false);
  assert.equal(sameFloorContact(wide,plate,{...other,levelId:'different'}),false);
  assert.equal(sameFloorContact(wide,plate,{...other,height:3.25}),false);
  assert.equal(sameFloorContact(wide,plate,{...other,boxTop:true}),false);
  assert.equal(sameFloorContact(wide,plate,other,[{column:3,row:3,width:2,height:1}]),false);
});

test('a gap under a wide footprint can match terrain, never another height, hole, prop or ramp',()=>{
  const wide={...goal,width:2,height:2,levelId:plate.levelId,_supportSurfaceId:plate.id};
  const ground={levelId:'level-0',surfaceElevation:2.96};
  assert.equal(groundSeamContact(wide,ground,plate),true);
  for(const change of [{height:3.25},{kind:'roof'},{boxTop:true},{templateCube:true},{id:'other'}])
    assert.equal(groundSeamContact(wide,ground,{...plate,...change}),false);
  assert.equal(groundSeamContact({...wide,width:1,height:1},ground,plate),false);
  assert.equal(groundSeamContact({...wide,_floorTraversal:{}},ground,plate),false);
  assert.equal(groundSeamContact(wide,{...ground,surfaceId:'other'},plate),false);
  assert.equal(groundSeamContact(wide,ground,plate,[{column:3,row:2,width:2,height:1}]),false);
});

test('a failed climb offers a useful reason without revealing a hidden portal',async()=>{
  const f=fixture([{...rail,interaction:'door',secret:true}]);
  assert.match(walkChoices(f).subtitle,/barrier blocks/);
  const notes=[];
  await describeWalk({...f,planner:null},s=>notes.push(s),()=>false);
  assert.match(notes.at(-1),/barrier blocks/);
  const roof={...plate,id:'roof',height:4.5};
  assert.match(walkChoices(fixture([rail],[plate,roof])).subtitle,/headroom/);
  assert.match(walkChoices({...f,actor:{...actor,width:2,height:2}}).subtitle,/too small/);
});

test('multiple flights offer a named, verified intermediate stop and do not change the requested placement',async()=>{
  const f=fixture();
  const high={...target,levelId:'tower',surfaceElevation:6};
  f.terrain.levels.levels[0].name='Gallery';
  f.terrain.levels.levels.push({id:'tower',name:'Tower'});
  f.terrain.design={ramps:[
    {fromLevel:'level-0',toLevel:'balcony',direction:'west',left:3,right:7,top:1,bottom:3,base:0,height:3},
    {fromLevel:'balcony',toLevel:'tower',direction:'south',left:3,right:5,top:3,bottom:7,base:3,height:6}
  ]};
  const offer=walkChoices({...f,target:high});
  assert.match(offer.subtitle,/2 flights/);
  assert.deepEqual(offer.actions,[]);
  const actual=await chooseWalk({...f,target:high});
  assert.deepEqual(actual.actions.map(a=>a.id),['route']);
  assert.equal(actual.actions[0].intermediate.levelId,'balcony');
  const stop=await offer.search(()=>false);
  assert.equal(stop.label,'Walk to Gallery');
  assert.equal(stop.intermediate.levelId,'balcony');
  assert.deepEqual(stop.points.at(-1),{column:2,row:2});
  assert.equal(high.levelId,'tower');
  assert.deepEqual(firstLandings(actor,target,f.terrain),[]);
  const desc=firstLandings({...actor,levelId:'tower'},{...high,levelId:'level-0'},f.terrain);
  assert.equal(desc[0].next.row,2);
  assert.equal(desc[0].next.surfaceElevation,3);
  f.terrain.levels.levels[0].hidden=true;
  assert.deepEqual(firstLandings(actor,high,f.terrain),[]);
});

test('a long stair preview fits beside or above the menu, and a visible short route retains the camera',()=>{
  const camera={width:1160,height:640,fov:38,distance:15,maxDistance:150};
  const points=[{x:0,y:-3,z:0},{x:-4,y:12,z:3},{x:4,y:11,z:1},{x:2,y:2,z:3}];
  assert.equal(routeFrame([points[0]],camera),null);
  for(const [side,below] of [[324,0],[0,322]]){
    const frame=routeFrame(points,{...camera,side,below});
    assert.ok(frame.distance>camera.distance);
    for(const p of points){
      const k=camera.height/(2*Math.tan(camera.fov*Math.PI/360)*(frame.distance-p.z));
      const x=camera.width/2+(p.x-frame.x)*k,y=camera.height/2-(p.y-frame.y)*k;
      assert.ok(x>=35&&x<=camera.width-side-35&&y>=41&&y<=camera.height-below-37);
    }
  }
});

test('unreachable walk and shift have no menu or fake route before or after a failed search',async()=>{
  for(const kind of ['walk','shift']){
    const f=fixture([],[{...plate,climbEdges:[]}]),messages=[],hints=[];
    const input={...f,kind,planner:{alternative:async()=>null},onBlocked:x=>messages.push(x),
      ask:()=>assert.fail('empty options shown')};
    assert.equal(await chooseWalk(input),null);
    assert.deepEqual(messages,['No walking route found.']);
    await describeWalk(input,x=>hints.push(x),()=>false);
    assert.ok(hints.length>0);
    assert.doesNotMatch(hints.join(' '),/options|teleport|Tab|place anyway/i);
  }
});

test('a real late detour works, a stale one cancels and doors still require deliberate approval',async()=>{
  const f=fixture([],[{...plate,climbEdges:[]}]);
  assert.equal((await chooseWalk(f)).id,'route');
  let live=true;
  const stale=await chooseWalk({...f,current:()=>live,planner:{alternative:async()=>{live=false;return f.planner.alternative()}}});
  assert.equal(stale,null);
  const closed=await chooseWalk({...f,planner:{alternative:async()=>({...await f.planner.alternative(),doors:['gate']})}});
  assert.deepEqual(closed.actions.map(a=>a.doors),[['gate']]);
  assert.equal(closed.search,null);
});
