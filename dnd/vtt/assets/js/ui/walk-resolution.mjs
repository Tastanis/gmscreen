import {rampCatch} from './floor-support.js';
import {MOVEMENT_RULES} from './movement-rules.mjs';
import {surfaceBelow} from './route-walker.mjs';
const cell=({column,row})=>({column,row});
// One decision for hover, route menu and release. The server separately
// validates the selected route against current geometry before publishing it.
export function walkObstacles(walls,actor,points) {
  const details=[];
  const question=walls?.question?.(actor,{...cell(points.at(-1)),path:points.slice(1,-1)},details);
  const doors=[...new Map(details.filter(m=>m.kind==='door').map(m=>[m.edge.id,m.edge])).values()];
  if(!doors.length&&question?.kind==='door'&&question.edge)doors.push(question.edge);
  const solid=question?.kind==='wall'||doors.some(d=>d.secret&&!d.open);
  const locked=doors.some(d=>d.locked);
  const climb=question?.kind==='climb'||details.some(m=>m.kind==='climb');
  return {question,doors,solid,locked,climb};
}


export function reviewWalk({actor,target,points,terrain,walls,dropFor,group=false}) {
  const full=terrain.walkEnding(actor,points,true);
  const event=full?.events?.first;
  // A deliberate uphill target can still be approached from the side.
  const first=event&&!(target?.surfaceElevation>event.top+.5)
    ?firstStop(actor,points,full,terrain):null;
  const stop=!target?.rampId||first?.target?.rampId===target.rampId?first:null;
  const end=stop?.end||full;
  if(stop?.points&&!group)points=stop.points;
  const obstacle=walkObstacles(walls,actor,points);
  const {solid,locked,doors,climb}=obstacle;
  const compatible=end?.canonicalCompatible!==false;
  const interrupted=!!(stop?.unsafe||group&&event||(!stop&&end?.events?.interrupted));
  const reached=compatible&&!interrupted&&(!!stop?.claim||terrain.pickedSurfaceReached(end,target));
  const rawDrop=reached&&!group?(stop?.drop||(end.events?end.events.drop:dropFor?.(actor,points))):null;
  const obstruction=solid||locked||!!doors.length||climb;
  const drop=obstruction?null:rawDrop;
  let blocked='';
  if(solid)blocked='Wall in the way.';
  else if(locked)blocked='Door locked.';
  else if(doors.length)blocked='Closed door or window.';
  else if(!compatible)blocked='The path leaves the selected floor.';
  else if(interrupted)blocked='There is a gap in the route.';
  else if(!reached)blocked='No direct path to this floor.';
  else if(climb)blocked='Climb required.';
  else if(drop)blocked='Drop of '+drop.squares+' squares.';
  const lowFall=reached&&!blocked&&!group?end?.events?.lowFall:null;
  return {...obstacle,end,reached,drop,rawDrop,lowFall,interrupted,stop,blocked:blocked||null};
}

export function checkedTarget(ending) {
  const ghost=ending.commandPlacement||ending.placement;
  return {height:ending.expectedHeight??ending.height,levelId:ghost.levelId||'level-0',
    rampId:ghost._floorTraversal?.stairId??null,surfaceId:ghost._floorTraversal?null:ghost._supportSurfaceId??null};
}

// Keyboard input can get ahead of a network round trip. A pending step is
// a visible intention only. It never moves the vision origin or the token.
export function stepAnchor(p){
  return p&&JSON.stringify([p.id,p.column,p.row,p.width||1,p.height||1,p.levelId||'level-0',
    p._floorTraversal?.stairId??null,p._floorTraversal?.entry??null,
    p.movementMode||'ground',p._squeeze?.costMultiplier||1]);
}

export function planStep(actor,move,end,walls,zones){
  if(!end?.canonicalCompatible||end.events?.interrupted||end.events?.drop||
    !Number.isFinite(end.height)||!end.placement)return null;
  const points=[{column:actor.column,row:actor.row},{column:move.column,row:move.row}];
  if(Math.max(Math.abs(move.column-actor.column),Math.abs(move.row-actor.row))!==1)return null;
  const obstruction=walkObstacles(walls,actor,points);
  if(obstruction.solid||obstruction.doors.length||obstruction.locked||obstruction.climb)return null;
  if(zones?.routeCost?.(points,{actor,kind:'walk'})?.climbs?.length)return null;
  const to=end.commandPlacement||end.placement;
  return {from:stepAnchor(actor),to:{...actor,...points[1],levelId:to.levelId||'level-0',
    _supportSurfaceId:to._supportSurfaceId??null,_floorTraversal:to._floorTraversal??null},
    target:checkedTarget(end)};
}

export function sameStep(plan,actor,end){
  if(!plan||plan.from!==stepAnchor(actor)||!end?.canonicalCompatible||
    end.events?.interrupted||end.events?.drop)return false;
  const now=checkedTarget(end),aim=plan.target;
  return now.levelId===aim.levelId&&now.rampId===aim.rampId&&now.surfaceId===aim.surfaceId&&
    Math.abs(now.height-aim.height)<.126;
}

// A walk ends at the first fall. Verify the snapped cell with the same
// trajectory, including the nearer wall and the actor's effective size.
// The far end remains available as the goal for an alternative route.
export function firstStop(actor,points,full,terrain) {
  const event=full?.events?.first;
  if(!event)return null;
  const to=event.points.at(-1);
  const shortened=event.legIndex<points.length-1 || to.column!==points.at(-1).column || to.row!==points.at(-1).row;
  const end=shortened?terrain.walkEnding(actor,event.points,true):full;
  const step=end?.events?.first;
  if(!step||step.from._supportSurfaceId!==event.from._supportSurfaceId||
     step.landing._supportSurfaceId!==event.landing._supportSurfaceId||
     Math.abs(step.bottom-event.bottom)>.126||Math.abs(step.top-event.top)>.0001||
     end.placement?._floorTraversal||Math.abs(end.height-step.bottom)>.126||
     (end.placement?._supportSurfaceId??null)!==(step.landing._supportSurfaceId??null)||
     Math.max(Math.abs(to.column-step.point.column),Math.abs(to.row-step.point.row))>=1-1e-6)return {unsafe:true};
  const landing={...end.placement,...to};
  // The unsupported sliver can be over open air while the final full
  // square overlaps an eave. Never offer a fall through that eave.
  // Match LedgeClimb::walkLanding on the actual snapped footprint.
  if(terrain.supports?.length){
    const first=surfaceBelow(landing,terrain.supports,terrain.levels,step.top,step.bottom);
    if(first&&(first.id!==(landing._supportSurfaceId??null)||Math.abs(first.height-step.bottom)>.126))return {unsafe:true};
  }
  // The snapped footprint can hit a sloping tread before the plate
  // below it. Give the landing an ordinary stair entry for the next step.
  const tread=rampCatch(landing,terrain.design?.ramps,terrain.levels,step.top,end.height);
  if(tread)Object.assign(landing,{levelId:tread.levelId,_supportSurfaceId:null,_floorTraversal:tread.traversal});
  const z=tread?.height??end.height;
  const target={...to,levelId:landing.levelId||'level-0',surfaceId:landing._supportSurfaceId??null,
    rampId:tread?.rampId??null,surfaceElevation:z};
  const claim={height:z,surfaceId:target.surfaceId,levelId:target.levelId,rampId:target.rampId,
    edge:{source:step.from._supportSurfaceId,top:step.top}};
  const loss=step.top-z;
  const fall={top:step.top,bottom:z,squares:Math.round(loss+1e-6)};
  const drop=loss>MOVEMENT_RULES.stepUp+1e-6?fall:null;
  const events={...end.events,drop,lowFall:!drop&&loss>=1-1e-6?fall:null};
  return {shortened,legIndex:event.legIndex,points:shortened?event.points:points,target,claim,drop,from:step.from,landing,
    end:{...end,events,height:z,placement:landing,expectedHeight:z,commandPlacement:landing,canonicalCompatible:true}};
}
