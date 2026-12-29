import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chooseWalk,routeLine} from '../movement-options.mjs';
import {ledgeClimb} from '../ledge-climb.mjs';
import {resolveSupportSurfaces,walkFloorContact,withBrokenHoles,brokenFooting,floorFallers,viewFooting} from '../floor-support.js';
import {aimStack,attachedChains,changedFloorPieces,slopeContinuation} from '../../../../board3d/aim-stack.mjs';
import {wallsMet} from '../wall-properties.mjs';
import {traceSurfaceLeg,commandSurfaceEnding,routeLedgeDrop} from '../route-walker.mjs';
import {intersectsFloor} from '../floor-support.js';
function ring(x,y,a,b){return [{x,y},{x:a,y},{x:a,y:b},{x,y:b}]}
test('identical geometry uses only the connections supplied by each scene',()=>{
 const tile={id:'shared',kind:'floor',levelId:'ridge',height:7,points:ring(2,2,3,3)};
 const marked={...tile,walkGroup:'ridge-west',climbEdges:[{column:2,row:2,side:'west',base:0,kind:'rope'}]};
 const plain=Object.freeze({...tile});
 assert.deepEqual(resolveSupportSurfaces({roofs:[marked]}),[marked]);
 assert.deepEqual(resolveSupportSurfaces({roofs:[plain]}),[tile]);
 assert.equal(resolveSupportSurfaces({roofs:[plain]})[0].climbEdges,undefined);
 assert.equal(resolveSupportSurfaces({roofs:[plain]})[0].walkGroup,undefined);
 const broken=resolveSupportSurfaces({roofs:[{...marked,broken:['2,2']}]})[0];
 assert.deepEqual(broken.climbEdges,marked.climbEdges);
 assert.equal(broken.walkGroup,marked.walkGroup);
 assert.equal(broken.holes.length,1);
});
test('the retired module URL exposes no map data on copy-in-place deployments',async()=>{
 const {default:entries}=await import('../legacy-surface-links.mjs');
 assert.deepEqual(entries,[]);
});
function setup(single,cut){
 const mapLevels={levels:[]},surfaces=[];
 for(const [id,height,x,y,a,b] of [['lower',4,2,4,10,6],['upper',8,4,2,6,9],['island',12,5,4,9,8]]){
  const levelId=single?'level-0':id;
  if(!single)mapLevels.levels.push({id,elevationSquares:height,zIndex:height,cutouts:[],stairs:[]});
  const holes=cut.includes(id)?[ring(4,5,5,6)]:[];
  surfaces.push({id,kind:'floor',height,levelId,points:ring(x,y,a,b),holes});
 }
 const standing=p=>surfaces.find(s=>s.id===p._supportSurfaceId&&intersectsFloor(p,s,[]))?.height??mapLevels.levels.find(l=>p.levelId===l.id)?.elevationSquares??0;
 return {surfaces,mapLevels,standing,terrain:()=>0};
}


const cell=(column,row=5)=>({column,row});
const creature=(s,p,size=1)=>({...p,width:size,height:size,levelId:s?.levelId||'level-0',_supportSurfaceId:s?.id||null,movementMode:'ground'});
function context(o,model={segments:[],nodes:[]}) {
 const terrain={levels:o.mapLevels,supports:o.surfaces,groundFor:o.standing,
  surfaceLeg:(actor,end)=>traceSurfaceLeg({...o,actor,end}),
  walkEnding(actor,points,inspect){
   let ghost=actor,legs=[];
   for(const end of points.slice(1)) {
    if(end.column===ghost.column&&end.row===ghost.row)continue;
    const leg=terrain.surfaceLeg(ghost,end);
    ghost=leg.placement;legs.push(leg);
   }
   const cmd=commandSurfaceEnding({...o,actor,points,kind:'walk'});
   const height=o.standing(ghost),events={};
   if(inspect){
    events.drop=routeLedgeDrop(actor,points,()=>legs.shift(),()=>false,events);
    events.interrupted=events.leftSupport&&!events.drop;
   }
   return {events,placement:ghost,height,canonicalCompatible:Math.abs(height-cmd.height)<.55};
  },
  pickedSurfaceReached:(end,target)=>Math.abs(end.height-target.surfaceElevation)<.55};
 const walls={model,question:()=>({kind:'none'}),climbSpan:(a,b,z,h)=>wallsMet(model,a,b,()=>z,()=>0,{tall:h-z})};
 const zones={stepMultiplier:()=>1,routeCost:path=>({cost:path.slice(1).reduce((n,p,i)=>n+
  Math.max(Math.abs(p.column-path[i].column),Math.abs(p.row-path[i].row)),0)})};
 return {terrain,walls,zones,planner:null,renderer:null,current:()=>true,ask:q=>q,kind:'walk'};
}
for(const single of [true,false]){
 test('walking keeps four elevations in one column, single display level '+single,()=>{
  const o=setup(single,[]);
  for(const [id,x,y,z] of [[null,6,5,0],[0,6,5,4],[1,5,6,8],[2,6,5,12]]){
   const actor=creature(o.surfaces[id],cell(x,y));
   const leg=traceSurfaceLeg({...o,actor,end:cell(5)});
   assert.ok(leg.samples.every(p=>p.height===z));
  }
 });
 test('first full unsupported footprint stops a long walk or shift, single display level '+single,async()=>{
  for(const [holes,size,expected,at] of [[[],1,8,4],[['upper'],1,4,4],[['upper','lower'],1,0,4],[[],2,8,3]]){
   const o=setup(single,holes),actor=creature(o.surfaces[2],cell(5),size);
   const ctx=context(o),points=[cell(5),cell(2)];
   for(const kind of ['walk','shift']){
    const menu=await chooseWalk({...ctx,actor,kind,target:{...cell(2),surfaceElevation:4},points});
    const fall=menu.actions.find(a=>a.id==='fall');
    assert.deepEqual(menu.actions.map(a=>a.id),['fall'],'no climb down empty air');
    assert.equal(fall.walkTarget.height,expected);assert.equal(fall.cost,5-at);
    assert.deepEqual(fall.points.at(-1),cell(at));assert.equal(fall.decision.drop.squares,12-expected);
    assert.deepEqual(points,[cell(5),cell(2)],'keep original goal for a detour');
   }
  }
 });
}
test('a broken tile under one corner does not swallow a larger base',()=>{
 const o=setup(true,[]);o.surfaces[2]=withBrokenHoles({...o.surfaces[2],broken:['5,5']});
 assert.equal(intersectsFloor(creature(o.surfaces[2],cell(5)),o.surfaces[2]),false);
 assert.equal(intersectsFloor(creature(o.surfaces[2],cell(5),2),o.surfaces[2]),true);
});
test('short and cut ropes, wrong edges, missing anchors, and a bridge in the shaft fail',()=>{
 const o=setup(false,[]),deck=o.surfaces[2],ctx=context(o);
 const up=(x,y,u,v)=>ledgeClimb(creature(null,cell(x,y)),{...cell(u,v),surfaceId:'island',surfaceElevation:12,levelId:'island'},'walk',{...ctx,onlyHere:true});
 assert.equal(up(9,7,8,7),null);
 const rope={kind:'rope',side:'east',column:8,row:7,base:0,from:'@terrain'};
 for(const bad of [{disabled:true},{base:3},{side:'north'},{row:6},{from:'lower'},{anchor:'gone'}]){
  deck.climbEdges=[{...rope,...bad}];assert.equal(up(9,7,8,7),null);
 }
 deck.climbEdges=[rope];
 assert.equal(up(9,7,8,7).cost,24);
 ctx.zones.paysForClimb=()=>false;
 assert.equal(up(9,7,8,7).cost,12);
 deck.climbEdges=[{...rope,column:5,row:5,side:'west'}];
 assert.equal(up(4,5,5,5),null);
});
test('a joined slope is local to a real unbroken grid seam',()=>{
 const a={id:'a',levelId:'level-0',kind:'floor',height:7,points:ring(0,0,1,1),walkGroup:'west'};
 const b={...a,id:'b',points:ring(1,0,2,1),height:8.4};
 const step=(s=b,actor=creature(a,cell(0,0)),map={levels:[]})=>
  walkFloorContact(actor,{...actor,...cell(1,0)},[],[a,s],map,()=>0);
 assert.equal(step()?.id,'b');assert.equal(step({...b,walkGroup:'other'}),null);
 assert.equal(step({...b,points:ring(1.01,0,2,1)}),null);
 assert.equal(step({...b,height:8.6}),null);
 assert.equal(step(b,creature(null,cell(0,0))),null);
 assert.equal(step(withBrokenHoles({...b,broken:['1,0']})),null);
 assert.equal(step({...b,holes:[ring(1,0,1.2,1)]}),null);
 assert.equal(step({...b,points:ring(.8,0,2,1)}),null);
});
test('a diagonal across a tiled incline needs a solid two-edge connection in the moving footprint',()=>{
 const panel=(id,x,y,height)=>({id,levelId:'level-0',kind:'floor',height,points:ring(x,y,x+1,y+1),walkGroup:'wing'});
 for(const dx of [-1,1])for(const dy of [-1,1]){
  const a=panel('a',3,3,9), b=panel('b',3+dx,3+dy,10);
  const left=panel('left',3,3+dy,10),right=panel('right',3+dx,3,9);
  const hole=s=>withBrokenHoles({...s,broken:[s.points[0].x+','+s.points[0].y]});
  const move=(via,dest=b,actor=creature(a,cell(3,3)))=>walkFloorContact(actor,
   {...actor,...cell(3+dx,3+dy)},[],[a,...via,dest],{levels:[]},()=>0)?.id;
  assert.equal(move([left,right]),'b');
  assert.equal(move([hole(left),right]),'b');
  assert.equal(move([left,hole(right)]),'b');
  assert.equal(move([hole(left),hole(right)]),undefined);
  assert.equal(move([]),undefined);
  assert.equal(move([{...left,levelId:'other'}]),undefined);
  assert.equal(move([{...right,walkGroup:'elsewhere'}]),undefined);
  assert.equal(move([{...left,height:12}]),undefined);
  assert.equal(move([left,right],{...b,height:10.51}),undefined);
  assert.equal(move([left,right],hole(b)),undefined);
  assert.equal(move([left,right],b,creature(null,cell(3,3))),undefined);
 }
});
test('a partial eave continues the confirmed slope without picking it from below',()=>{
 const levels=[{id:'r',cutouts:[]}];
 const a={id:'a',levelId:'r',kind:'floor',height:9.873,walkGroup:'slate',points:ring(2,2,3,3)};
 const b={...a,id:'b',height:9,points:ring(3,3,3.25,4)};
 const actor=creature(a,cell(2,2)),pt={x:3.5,y:3.5};
 const ok=t=>t.surfaceId==='b'&&t.z===9;
 const target=(p=actor,s=b,m=levels,can=ok)=>slopeContinuation(pt,p,9.873,[a,s],m,can);
 assert.equal(target()?.surfaceId,'b');
 assert.equal(target({...actor,_supportSurfaceId:null})?.surfaceId,'b');
 assert.equal(target({...actor,levelId:'level-0',_supportSurfaceId:null}),null);
 assert.equal(target({...actor,movementMode:'fly'}),null);
 assert.equal(target({...actor,width:2}),null);
 assert.equal(target({...actor,_floorTraversal:{stairId:'s'}}),null);
 assert.equal(target(actor,b,levels,()=>false),null);
 assert.equal(target(actor,{...b,walkGroup:'unrelated'}),null);
 assert.equal(target(actor,withBrokenHoles({...b,broken:['3,3']})),null);
 assert.equal(target(actor,b,[{id:'r',hidden:true}]),null);
 assert.equal(target(actor,b,[{id:'r',cutouts:[{...cell(3,3),width:1,height:1}]}]),null);
 const fresh={...actor,_supportSurfaceId:null};
 assert.equal(viewFooting(fresh,a.height,[a,b],levels)?.id,'a');
 assert.equal(viewFooting(fresh,a.height,[a,{...a,id:'another'}],levels),null);
 assert.equal(viewFooting(fresh,0,[a],levels),null);
});
test('explicit aim can find a thin eave in the same cell and cannot aim at broken or hidden floor',()=>{
 const deck={id:'roof',levelId:'upper',walkGroup:'east',kind:'floor',height:9,points:ring(2,5,2.25,6)};
 const levels=[{id:'upper'}],p=creature(null,cell(2));
 const aim=(s,l=levels)=>aimStack([],2.5,5.5,p,[s],l).map(a=>a.surfaceId);
 assert.deepEqual(aim(deck),['roof']);
 assert.deepEqual(aim(withBrokenHoles({...deck,broken:['2,5']})),[]);
 assert.deepEqual(aim(deck,[{id:'upper',hidden:true}]),[]);
 assert.deepEqual(aim(deck,[{id:'upper',cutouts:[{...cell(2),width:1,height:1}]}]),[]);
 assert.deepEqual(aim({...deck,points:ring(3,5,3.25,6)}),[]);
});
test('drawn chains leave with their anchoring rail or panel',()=>{
 const plate={id:'gallery',levelId:'up',kind:'floor',height:3,points:ring(2,5,3,6),
  climbEdges:[{...cell(2),side:'north',kind:'chain',draw:true,base:0,anchor:'rail'}]};
 const model={nodes:[{id:'a',x:2,y:5},{id:'b',x:3,y:5}],segments:[{id:'rail',a:'a',b:'b',baseMode:'fixed',base:3,height:1}]};
 const count=s=>attachedChains([s],model,[{id:'up'}]).length;
 assert.equal(count(plate),1);assert.equal(count(withBrokenHoles({...plate,broken:['2,5']})),0);
 model.segments[0].broken=true;assert.equal(count(plate),0);
});

test('a token without a retained panel uses the nearest height on its own level in either export order',()=>{
 const o=setup(false,[]);
 o.surfaces[1].levelId='lower';
 const from={...creature(null,cell(4,4)),levelId:'lower'};
 for(const panels of [o.surfaces,o.surfaces.slice().reverse()]){
  const end=walkFloorContact(from,{...from,...cell(5,4)},[],panels,o.mapLevels,()=>0);
  assert.equal(end.id,'lower');
 }
});
test('the walk to an otherwise usable rope stops at the missing square',()=>{
 const o=setup(false,[]),deck=o.surfaces[1];
 deck.climbEdges=[{column:5,row:5,side:'east',kind:'rope',base:4,from:'lower'}];
 const from=creature(o.surfaces[0],cell(9));
 const goal={...cell(5),surfaceId:'upper',surfaceElevation:8,levelId:'upper'};
 const route=()=>ledgeClimb(from,goal,'walk',context(o));
 assert.ok(route());
 o.surfaces[0].holes=[ring(7,4,8,6)];
 assert.equal(route(),null);
});

test('normal stairs carry the actor, then a gap beyond the landing or a destroyed exit stops the move exactly there',async()=>{
 for(const broken of [false,true]){
  const o=setup(false,[]);o.surfaces=o.surfaces.slice(0,1);
  if(broken)o.surfaces[0]=withBrokenHoles({...o.surfaces[0],broken:['3,5']});
  const edges={},corners=[cell(2,6),cell(5,6),cell(5,9),cell(2,9)];
  for(let x=2;x<5;x++){edges[x+',6-'+(x+1)+',6']='green';edges[x+',9-'+(x+1)+',9']='red';}
  const stair={id:'rise',corners,edgeColors:edges};
  o.mapLevels.baseStairs=[{...stair,direction:'up',linkedLevelId:'lower'}];
  o.mapLevels.levels=o.mapLevels.levels.slice(0,1);
  o.mapLevels.levels[0].stairs=[{...stair,direction:'down',linkedLevelId:'level-0'}];
  const original=o.standing;
  o.standing=p=>p._floorTraversal?(8.5-p.row)*4/3:original(p);
  const actor=creature(null,cell(3,9)),ctx=context(o),points=[cell(3,9),cell(3,2)];
  const end=ctx.terrain.walkEnding(actor,points,true);
  assert.ok(end.events.first,'saw the broken or far edge');
  assert.equal(end.events.first.top,4);
  const menu=await chooseWalk({...ctx,actor,points,target:{...cell(3,2),surfaceElevation:0}});
  const fall=menu.actions.find(a=>a.id==='fall');
  assert.ok(fall);
  assert.equal(fall.walkTarget.edge.source,broken?'@stair:rise':'lower');
  assert.equal(fall.walkTarget.height,0);
  assert.deepEqual(fall.points.at(-1),cell(3,broken?5:3));
  assert.ok(!menu.actions.some(a=>a.id==='down'));
  if(!broken)assert.ok(!ctx.terrain.walkEnding(actor,[cell(3,9),cell(3,5)],true).events.first);
 }
});

test('fresh placements and retained decks lose only the last occupied square, in either update order',()=>{
 const o=setup(false,[]),upper=o.surfaces[1],model={roofs:o.surfaces};
 const at=creature(upper,cell(4)),small={...at,_supportSurfaceId:null};
 const lost=(p,cells=['4,5'])=>brokenFooting(p,new Map([['upper',new Set(cells)]]),model,o.mapLevels);
 for(const broken of [[],['4,5']]){
  upper.broken=broken;
  for(const p of [at,small]) {
   assert.deepEqual(lost(p),{id:'upper',height:8});
   // The ability's pre-break roll and the confirmed GM drop see the same people.
   const targets=[p,{...p,width:2,height:2},{...p,_floorTraversal:{stairId:'flight'}},
     {...p,movementMode:'fly'},{...p,_supportSurfaceId:null,levelId:'lower'}];
   const predicted=floorFallers(model,['upper@4,5'],targets,o.mapLevels);
   assert.deepEqual(predicted.map(f=>f.placement),[p]);
   assert.equal(predicted[0].surfaceId,'upper');
   assert.equal(predicted[0].height,8);
   const big={...p,width:2,height:2};
   assert.equal(lost(big),null);
   assert.deepEqual(lost(big,['4,5','4,6','5,5','5,6']),{id:'upper',height:8});
   assert.equal(lost({...p,_floorTraversal:{stairId:'flight'}}),null);
   assert.equal(lost({...p,movementMode:'fly'}),null);
  }
  assert.equal(lost({...small,levelId:'level-0'}),null);
  assert.equal(lost({...small,levelId:'lower'}),null);
  assert.equal(lost({...small,_supportSurfaceId:'other'}),null);
 }
 o.mapLevels.levels[1].cutouts=[{...cell(4),width:1,height:1}];
 assert.equal(lost(small),null);
});

test('a short diagonal descent keeps the actual slate height without creating a reverse climb',()=>{
 const mapLevels={levels:[{id:'roofs',elevationSquares:15,zIndex:1,cutouts:[],stairs:[]}]};
 const tile=(id,height,x)=>({kind:'floor',levelId:'roofs',id,height,points:ring(x,x,x+1,x+1),holes:[]});
 const upper=tile('upper',16.56,1),lower=tile('lower',15.52,2),surfaces=[upper,lower];
 const standing=p=>surfaces.find(s=>s.id===p._supportSurfaceId)?.height??(p.levelId==='roofs'?15:0);
 const o={mapLevels,surfaces,standing,terrain:()=>0},actor=creature(upper,cell(1,1)),points=[cell(1,1),cell(2,2)];
 for(const kind of ['walk','shift']){
   const end=commandSurfaceEnding({...o,points,actor,kind});
   assert.equal(end.placement._supportSurfaceId,'lower');
   assert.equal(end.height,15.52);
   const leg=traceSurfaceLeg({...o,actor,end:points[1]});
   assert.equal(leg.height,end.height);
   assert.equal(routeLedgeDrop(actor,points,()=>leg),null);
   const reverse=commandSurfaceEnding({...o,points:[...points].reverse(),actor:creature(lower,points[1]),kind});
   assert.notEqual(reverse.placement._supportSurfaceId,'upper');
 }
});

test('a short rise and return over a terrain triangle does not invent a fall',()=>{
 const a=creature(null,cell(1,2)),to=cell(2,3),heights=[3,3.75,4.5,5.25,6,4.5,3,3,3];
 const samples=heights.map((height,i)=>({height,placement:{...a,column:1+i/8,row:2+i/8}}));
 assert.equal(routeLedgeDrop(a,[a,to],()=>({samples,placement:to,height:3})),null);
 const leg=()=>({placement:to,height:1,samples:[{placement:a,height:3},{placement:to,height:1}]});
 assert.equal(routeLedgeDrop(a,[a,to],leg,()=>true).squares,2);
 assert.equal(routeLedgeDrop(a,[a,to],leg,()=>true,null,()=>true),null);
});
test('a partial eave over the final grid cell prevents offering an impossible first landing',async()=>{
 const {firstStop}=await import('../walk-resolution.mjs');
 const actor=creature({id:'upper',levelId:'high'},cell(1,1)),end=cell(2,2);
 const landed=creature({id:'deck',levelId:'mid'},end),points=[cell(1,1),end];
 const first={from:actor,top:9,landing:landed,bottom:3,point:{column:1.25,row:1.25},legIndex:1,points};
 const full={events:{first},placement:landed,height:3};
 const terrain={levels:{levels:[{id:'mid'},{id:'high'}]},supports:[
  {kind:'floor',id:'deck',height:3,levelId:'mid',points:ring(1,1,3,3),holes:[]}]};
 assert.equal(firstStop(actor,points,full,terrain).claim.surfaceId,'deck');
 terrain.supports=[...terrain.supports,{kind:'floor',id:'eave',height:6,levelId:'high',points:ring(2.8,2.8,3,3),holes:[]}];
 assert.equal(firstStop(actor,points,full,terrain).unsafe,true);
});

test('the ruler warns on short free edges without offering an impossible climb down',async()=>{
 const {reviewWalk}=await import('../walk-resolution.mjs');
 const ground=()=>0;
 for(const z of [.86,1,1.5]){
  const top={id:'rock',kind:'floor',boxTop:true,base:0,levelId:'level-0',height:z,holes:[],points:ring(1,1,2,2)};
  const actor=creature(top,cell(1,1)),p=cell(2,1),points=[cell(1,1),p];
  const o={surfaces:[top],terrain:ground,standing:q=>q._supportSurfaceId?z:0,mapLevels:{levels:[]}};
  const d=reviewWalk({...context(o),actor,target:{...p,surfaceElevation:0},points});
  assert.equal(d.blocked,null);
  assert.equal(d.lowFall?.squares,z<1?undefined:Math.round(z));
  assert.equal(d.drop,null);
 }
});
test('terrain face samples distinguish a low cliff, a slope and a marked safe step',()=>{
 const a=creature(null,cell(1,1)),end=cell(2,1);
 for(const [terrain,marked,expected] of [
  [p=>p.column<1.5?1.1:0,false,true],[p=>p.column<1.5?1.1:0,true,false],
  [p=>Math.max(0,Math.min(1.1,(2-p.column)*1.1)),false,false]
 ]){
  const leg=traceSurfaceLeg({actor:a,end,terrain,standing:terrain}),events={};
  assert.equal(routeLedgeDrop(a,[a,end],()=>leg,()=>marked,events),null);
  assert.equal(!!events.lowFall,expected);
 }
});
test('a low rim rock crossed in one move uses the island lip, a move from its top uses the rock',()=>{
 const o=setup(true,[]),base={id:'landing',kind:'floor',levelId:'level-0',height:12,points:ring(5,1,9,2),holes:[]};
 const rock={...base,id:'pebble',boxTop:true,base:12,height:12.57,points:ring(5,1,6,2)};
 o.surfaces.splice(0,o.surfaces.length,base,rock);
 for(const [x,s,expected] of [[6,base,12],[5,rock,13]]){
  const actor=creature(s,cell(x,1)),events={},end=cell(4,1);
  const d=routeLedgeDrop(actor,[cell(x,1),end],(actor,end)=>traceSurfaceLeg({...o,actor,end}),null,events);
  assert.equal(d.squares,expected);
  assert.equal(events.first.squares,expected);
 }
});

test('a real stair between an edge and the lower floor is the first impact',async()=>{
 const {rampCatch}=await import('../floor-support.js');
 const {reviewWalk,checkedTarget}=await import('../walk-resolution.mjs');
 const o=setup(false,[]);
 o.surfaces[0].points=ring(6,4,10,6);
 const r={id:'steps',left:2,right:6,top:4,bottom:6,direction:'east',base:0,height:4,fromLevel:'level-0',toLevel:'lower'};
 o.mapLevels.baseStairs=[{id:r.id,direction:'up',linkedLevelId:'lower',corners:[],edgeColors:{}}];
 o.mapLevels.levels[0].stairs=[{id:r.id,direction:'down',linkedLevelId:'level-0',corners:[],edgeColors:{}}];
 const ctx=context(o);
 ctx.terrain.design={ramps:[r]};
 const actor=creature(o.surfaces[1],cell(4,5)),p=cell(3,5),points=[cell(4,5),p];
 const target={...p,surfaceElevation:1.5,levelId:'level-0',rampId:r.id};
 const d=reviewWalk({...ctx,actor,points,target});
 assert.equal(d.drop.top,8);
 assert.equal(d.drop.bottom,1.5);
 assert.equal(d.drop.squares,7);
 assert.equal(d.stop.claim.rampId,'steps');
 assert.equal(d.stop.landing._floorTraversal.entry,'red');
 assert.deepEqual(checkedTarget(d.end),{height:1.5,levelId:'level-0',rampId:r.id,surfaceId:null});
 const menu=await chooseWalk({...ctx,actor,points,target});
 assert.deepEqual(menu.actions.map(a=>a.id),['fall']);
 assert.equal(menu.actions[0].walkTarget.rampId,'steps');
 assert.equal(rampCatch(p,[r],o.mapLevels,1,0),null);
 assert.equal(rampCatch(p,[r],o.mapLevels,8,2),null);
 assert.equal(rampCatch(p,[{...r,height:6}],o.mapLevels,8,0),null);
 o.mapLevels.levels[0].hidden=true;
 assert.equal(rampCatch(p,[r],o.mapLevels,8,0),null);
});

test('a sloping lip uses the original grid center and rounds a 2.5-square fall consistently',()=>{
 const a=creature(null,cell(9,6)),b=cell(8,5);
 const heights=[5.5,5.375,5.25,5.125,5,4.5,4,3.5,3.000000000000001];
 const samples=heights.map((height,i)=>({height,placement:{...a,column:9-i/8,row:6-i/8}}));
 const d=routeLedgeDrop(a,[a,b],()=>({samples,height:heights.at(-1),placement:b}));
 assert.equal(d.top,5.5);
 assert.equal(d.squares,3);
});

test('broken floors and repairs can refresh in place, layout changes cannot',()=>{
 const plate={id:'landing',kind:'floor',height:9,levelId:'upper',points:ring(1,1,5,5),holes:[ring(3,3,4,4)]};
 const scene=p=>({levels:[{id:'upper',height:9}],ramps:[],walls:{roofs:[p]}});
 const a=scene(plate),b=scene(withBrokenHoles({...plate,broken:['1,2','2,2']}));
 assert.deepEqual(changedFloorPieces(a,b),[0]);
 assert.deepEqual(changedFloorPieces(b,a),[0]);
 assert.deepEqual(changedFloorPieces(a,{...a,chains:[]}),[]);
 assert.equal(changedFloorPieces(a,scene({...plate,height:8})),null);
 assert.equal(changedFloorPieces(a,scene({...plate,holes:[]})),null);
 assert.equal(changedFloorPieces(a,scene({...plate,broken:['1,2']})),null);
 assert.equal(changedFloorPieces(a,scene({...plate,id:'other'})),null);
 assert.equal(changedFloorPieces(a,scene({...plate,points:ring(0,1,5,5)})),null);
 assert.equal(changedFloorPieces(b,{...a,levels:[]}),null);
 assert.equal(changedFloorPieces(b,{...a,ramps:[{id:'new stairs'}]}),null);
});

import {proposeWalk,drawProposal,rankProposals,sameLeg} from '../walk-proposal.mjs';
import {landingState,fallDamage} from '../fall-review.js';

test('preview joins a fall and the remaining walk at the same first landing',()=>{
 const o=setup(false,['upper']),ctx=context(o);
 const actor=creature(o.surfaces[2],cell(5));
 const target={...cell(2),surfaceElevation:4,surfaceId:'lower',levelId:'lower'};
 const input={...ctx,actor,target,points:[cell(5),cell(2)]};
 const proposal=proposeWalk(input);
 const plan=proposal.plans[0];
 assert.deepEqual(plan.legs.map(l=>l.action.id),['fall','walk']);
 assert.deepEqual(plan.legs.map(l=>l.target.column),[4,2]);
 assert.equal(plan.cost,3);
 for(const leg of plan.legs)assert.ok(sameLeg(leg,leg.actor,input));
 const pic=drawProposal(plan,null,ctx.terrain),pieces=pic.route.pieces;
 assert.equal(pieces.length,3);
 const [top,bottom]=pieces[1].points;
 assert.deepEqual(top,{x:4.5,y:5.5,z:12});
 assert.deepEqual(bottom,{x:4.5,y:5.5,z:4});
 assert.deepEqual(pieces[2].points[0],bottom);
 assert.deepEqual(pieces[2].points.at(-1),{x:2.5,y:5.5,z:4});
 assert.equal(sameLeg(plan.legs[1],{...plan.legs[1].actor,column:3},input),null);
 ctx.walls.question=()=>({kind:'wall'});
 assert.equal(sameLeg(plan.legs[1],plan.legs[1].actor,input),null);
 assert.ok(!proposeWalk(input).plans.length);
});
test('two successive safe or dangerous drops remain separate physical impacts',()=>{
 const o=setup(false,[]),ctx=context(o),actor=creature(o.surfaces[2],cell(5));
 const target={...cell(2),surfaceElevation:4,surfaceId:'lower',levelId:'lower'};
 const p=proposeWalk({...ctx,actor,target,points:[cell(5),cell(2)]});
 assert.deepEqual(p.plans[0].legs.map(l=>[l.target.column,l.target.surfaceElevation]),[[4,8],[3,4],[2,4]]);
});
test('a valid first contact never licenses a walk to a different elevation',()=>{
 const o=setup(false,[]),ctx=context(o),actor=creature(o.surfaces[2],cell(5));
 for(const x of [2,4]){
   const target={...cell(x),surfaceElevation:6,surfaceId:'missing'};
   assert.equal(proposeWalk({...ctx,actor,target,points:[cell(5),cell(x)]}).plans.length,0);
 }
});
test('a wall, a locked room, or a place-anyway choice is never an automatic route',()=>{
 const o=setup(false,[]),ctx=context(o),actor=creature(o.surfaces[2],cell(5));
 const target={...cell(7),surfaceElevation:12,surfaceId:'island'};
 const input={...ctx,actor,target,points:[cell(5),cell(7)]};
 for(const q of [{kind:'wall'},{kind:'door',edge:{id:'A',locked:true}},{kind:'door',edge:{id:'B',secret:true}}]){
   ctx.walls.question=()=>q;
   assert.equal(proposeWalk(input).plans.length,0);
 }
 ctx.walls.question=()=>({kind:'door',edge:{id:'unlocked'}});
 const main=proposeWalk(input).plans[0];
 assert.ok(main.requiresChoice);
 assert.equal(main.legs[0].action.id,'open');
});
test('stairs, fall and climb are ranked against the actual character and budget without changing their costs',()=>{
 const make=(id,cost)=>({key:id,cost,requiresChoice:false,legs:[{action:{id,decision:{drop:{squares:4}}}}]});
 const drop=make('fall',4),walk=make('walk',5),far=make('walk',15),down=make('down',8);
 const rank=(routes,agility=2,left=null)=>rankProposals(routes,n=>({damage:fallDamage(n,agility)}),left);
 assert.equal(rank([drop,walk])[0].key,'walk');
 assert.equal(rank([far,drop])[0].key,'fall');
 assert.equal(rank([drop,down],0)[0].key,'down');
 assert.equal(rank([drop,down],2)[0].key,'fall');
 assert.equal(rank([drop,walk],2,4)[0].key,'fall');
 assert.equal(rank([drop,walk],0,4)[0].key,'walk');
 assert.equal(rank([drop],0)[0].damage,8);
 assert.deepEqual(rank([down,drop,drop]).map(p=>p.cost),[4,8]);
});
test('landing resolution uses the exact operation, scene and target only',()=>{
 const receipt={kind:'fall',sceneId:'house',targetId:'mover',operationId:'push:fall:mover',status:'pending'};
 const state=rows=>landingState(rows,'house','mover','push');
 assert.equal(state([{...receipt,operationId:'other:fall:mover'},{...receipt,sceneId:'x'},{...receipt,targetId:'x'}]),'clear');
 for(const status of ['pending','executing'])assert.equal(state([{...receipt,status}]),'waiting');
 for(const status of ['completed','dismissed'])assert.equal(state([{...receipt,status}]),'clear');
 assert.equal(state([{...receipt,status:'completed',details:{needsPlacementReview:true}}]),'placement');
 assert.equal(state([{...receipt,status:'needs_review'}]),'uncertain');
 assert.equal(state(null),'uncertain');
});

import {createRoutePlanner} from '../../../../board3d/route-planner.mjs';
function cliff(stairRow=2){
 const height=p=>{
   const x=Math.floor(p.column+.5),y=Math.floor(p.row+.5);
   if(x===0)return 4;
   return y===stairRow?Math.max(0,4-x):0;
 };
 const o={standing:height,terrain:height,surfaces:[],mapLevels:{levels:[]}};
 const ctx=context(o);
 Object.assign(ctx.terrain,{route:()=>{},design:{},heightAt:(x,y)=>height(cell(x-.5,y-.5)),climbFace:()=>false});
 const actor=creature(null,cell(0,0)),target={...cell(4,0),levelId:'level-0',surfaceElevation:0};
 return {...ctx,actor,target,points:[cell(0,0),cell(4,0)]};
}
test('a bare cliff lands at the foot of the drop, not after the remaining walk',()=>{
 const input=cliff(),proposal=proposeWalk(input);
 const fall=proposal.plans.find(p=>p.legs[0].action.id==='fall');
 assert.deepEqual(fall.legs.map(l=>[l.action.id,l.target.column]),[['fall',1],['walk',4]]);
 assert.equal(fall.legs[0].action.walkTarget,undefined);
 assert.equal(fall.legs[0].action.decision.drop.squares,4);
 assert.equal(fall.cost,4);
 for(const leg of fall.legs)assert.ok(sameLeg(leg,leg.actor,input));
 const picture=drawProposal(fall,null,input.terrain);
 assert.deepEqual(picture.route.pieces[1].points.at(-1),{x:1.5,y:.5,z:0});
 assert.deepEqual(picture.route.pieces[2].points.at(-1),{x:4.5,y:.5,z:0});
});
test('the real bounded planner prefers nearby steps over a short drop and rejects a distant detour',async()=>{
 const prev=globalThis.window;
 try{
  for(const y of [2,7]){
   const input=cliff(y);
   globalThis.window={terrainPrototype:input.terrain,terrainZones:input.zones,wallPrototype:input.walls};
   const planner=createRoutePlanner({context:()=>({view:{gridSize:1,mapPixelSize:{width:6,height:10}}})});
   const plan=proposeWalk({...input,planner});
   assert.equal(await plan.nearby(()=>true),null);
   const safe=await plan.nearby(()=>false);
   const ranked=rankProposals([...plan.plans,safe],()=>({damage:0}));
   if(y===2){
     assert.ok(safe);
     assert.equal(safe.cost,6);
     assert.match(drawProposal(safe,null,input.terrain).note,/Walk around/);
     assert.ok(safe.legs.every(l=>sameLeg(l,l.actor,input)));
     assert.equal(ranked[0].legs[0].action.id,'walk');
     assert.equal(rankProposals([...plan.plans,safe],()=>({damage:0}),4)[0].legs[0].action.id,'fall');
     assert.equal(rankProposals([...plan.plans,safe],()=>({damage:8}),4)[0].legs[0].action.id,'walk');
   }else{
     assert.equal(safe,null);
     assert.equal(ranked[0].legs[0].action.id,'fall');
   }
   assert.equal(proposeWalk({...input,manual:true,planner}).nearby,null);
  }
 }finally{if(prev===undefined)delete globalThis.window;else globalThis.window=prev;}
});

test('a visible walk joins sloping panel centers without changing samples or interpolating across a drop',()=>{
 const actor={column:0,row:0,levelId:'roof',_supportSurfaceId:'a'};
 function draw(rise=1,levelId='roof',mid='a',display=true){
  const samples=Array.from({length:9},(_,i)=>({
   column:i/8,row:0,height:i<=4?9:9+rise,
   placement:{levelId:i<5?'roof':levelId,_supportSurfaceId:i===4?mid:i<4?'a':'b'}
  }));
  const terrain={groundFor:()=>9,surfaceLeg:()=>({samples,placement:samples[8].placement})};
  const action={id:'walk',points:[actor,{column:1,row:0}],cost:1};
  const drawn=display?drawProposal({legs:[{actor,action,target:{column:1,row:0,surfaceElevation:9+rise}}],cost:1},null,terrain).route.pieces[0].points:
    routeLine(actor,action.points,terrain);
  assert.equal(samples[4].height,9);
  return drawn.map(p=>p.z);
 }
 assert.deepEqual(draw(),[9,9.5,10]);
 assert.deepEqual(draw(1,'roof','a',false),[9,9,10]);
 assert.deepEqual(draw(1,'upper'),[9,9,10]);
 assert.deepEqual(draw(1,'roof',null),[9,9,10]);
 assert.deepEqual(draw(3),[9,9,12]);
});
