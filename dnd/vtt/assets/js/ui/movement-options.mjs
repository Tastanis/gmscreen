import {ledgeClimb} from './ledge-climb.mjs';
import {chooseRoute} from './route-choice.js';
import {climbSurcharge} from './terrain-math.mjs';
import {MOVEMENT_RULES} from './movement-rules.mjs';

const cell=p=>({column:p.column,row:p.row});
const count=n=>n+' square'+(n===1?'':'s');
const accessName=via=>({chain:'Chain',vine:'Vine',ladder:'Ladder',rope:'Rope',wall:'Wall',holds:'Handholds',slope:'Steep slope'}[via]||'Climb');
const same=(a,b)=>a.column===b.column&&a.row===b.row;
const portalText=(ids,walls)=>{
  const doors=(walls?.model?.segments||[]).filter(edge=>ids.includes(edge.id));
  if(ids.length===1)return doors[0]?.interaction==='window'?'Opens one window':'Opens one door';
  return 'Opens '+ids.length+(doors.some(e=>e.interaction==='window')?' doors or windows':' doors');
};

export {walkObstacles,reviewWalk} from './walk-resolution.mjs';
import {reviewWalk} from './walk-resolution.mjs';
import {findSqueeze,squeezeOptions,squeezeQuestion,squeezeRate} from './squeeze.mjs';

// A movement command can cross one flight. Where ramps connect several
// floors, offer an explicit stop on the first landing. Derive it from the
// actual ramp ends; a landing still has to pass the ordinary path search.
export function firstLandings(actor,target,terrain) {
  const start=actor.levelId||'level-0',end=target.levelId;
  if(!end||start===end||target.rampId)return [];
  const levels=new Map([['level-0',{}],...(terrain.levels?.levels||[]).filter(l=>!l.hidden).map(l=>[l.id,l])]);
  if(!levels.has(start)||!levels.has(end))return [];
  const links=new Map();
  const connect=(a,b,ramp,up)=>{
    if(!links.has(a))links.set(a,[]);
    links.get(a).push({to:b,ramp,up});
  };
  for(const r of terrain.design?.ramps||[]){
    if(!levels.has(r.fromLevel)||!levels.has(r.toLevel)||r.hidden)continue;
    connect(r.fromLevel,r.toLevel,r,true);
    connect(r.toLevel,r.fromLevel,r,false);
  }
  const remaining=new Map([[end,0]]),queue=[end];
  for(const id of queue)for(const {to} of links.get(id)||[]){
    if(remaining.has(to))continue;
    remaining.set(to,remaining.get(id)+1);
    queue.push(to);
  }
  const flights=remaining.get(start);
  if(!(flights>1))return [];
  const choices=[],w=actor.width||1,h=actor.height||1;
  for(const {to,ramp:r,up} of links.get(start)||[]){
    if(remaining.get(to)!==flights-1)continue;
    const alongX=r.direction==='east'||r.direction==='west';
    const forward=(r.direction==='east'||r.direction==='south')===up;
    const far=alongX?(forward?r.right:r.left-w):(forward?r.bottom:r.top-h);
    const from=alongX?r.top:r.left,through=alongX?r.bottom-h:r.right-w,z=up?r.height:r.base;
    if(![from,through,far,z].every(Number.isFinite))continue;
    for(let i=Math.ceil(from);i<=through&&i<from+64;i++){
      const next={column:alongX?far:i,row:alongX?i:far,levelId:to,surfaceElevation:z,rampId:null,surfaceId:null};
      choices.push({flights,next,name:levels.get(to).name||'next landing'});
    }
  }
  const distance=({next:p})=>Math.max(Math.abs(p.column-actor.column),Math.abs(p.row-actor.row));
  return choices.sort((a,b)=>distance(a)-distance(b));
}

// Resolve only the route. The caller still submits the ordinary move and
// applies the usual turn, wall, door, fall, undo and occupancy handling.
export function walkChoices({actor,target,points,kind,manual,group,left,current,inside,dropFor,review,
    terrain=window.terrainPrototype,walls=window.wallPrototype,zones=window.terrainZones,
    planner=window.vtt3dPlanner,renderer=window.vtt3dRenderer,ask=chooseRoute}) {
  const goal=cell(target),start=cell(actor);
  const decision=review??reviewWalk({actor,target,points,terrain,walls,dropFor,group});
  const {end,reached,question,doors,solid,locked,climb,drop}=decision;
  const measure=path=>zones?.routeCost?.(path,{actor,kind}) || {};
  const stop=decision.stop?.claim&&reached?decision.stop:null;
  const route=measure(stop?.points||points);
  const walk={id:'walk',points:stop?.points||points,cost:route.cost,decision,
    ...(stop?{intermediate:stop.target,walkTarget:stop.claim}:{})};
  if(reached && (group || (!solid&&!doors.length&&!drop&&!climb)))return {direct:walk};
  // A ray can hit the floor under a table. The actual walked surface
  // determines the climb prompt and the preview's endpoint.
  const landing=stop?.target||(reached&&Number.isFinite(end?.height)?{...target,surfaceElevation:end.height}:target);
  const diff=Math.round(landing.surfaceElevation-terrain.groundFor(actor));
  const destination=diff===0?'Same height':count(Math.abs(diff))+(diff>0?' up':' down');
  const actions=[];
  const squeeze=!stop&&!group&&(solid||doors.length)&&findSqueeze({actor,target,points,kind,terrain,walls,zones,dropFor,inside});
  if(squeeze)actions.push(...squeezeOptions(squeeze));
  let title='Choose a route',subtitle=destination,offerWalk=!manual&&!group&&!!planner?.alternative;
  if(!reached){
    title=diff>0?'Reach the upper floor':diff<0?'Reach the lower floor':'Choose a landing';
    if(group)subtitle+=' · Group move';
    let reason='No clear direct approach';
    const direct=diff>0&&!manual&&!group&&ledgeClimb(actor,target,kind,{terrain,walls,zones,inside,explain:text=>{reason=text;}});
    if(direct){
      const rail=Math.round(direct.crest-target.surfaceElevation);
      actions.push({id:'climb',label:'Climb up',points:direct.points,cost:direct.cost,ledgeClimb:direct.choice,
        note:accessName(direct.via)+' · '+(rail>0?'Includes a '+rail+'-square rail':count(direct.rise)+' of climbing')});
    } else if(!group)subtitle+=' · '+(manual?'The drawn route stops short':reason);
  }else if(stop&&!drop){
    title='Obstacle before the ledge';
    subtitle='Resolve the obstruction before stepping off the edge.';
  }else if(solid||locked){
    title=solid?'Wall in the way':'Door locked';
    subtitle+=' · The direct route is blocked';
  }else if(doors.length){
    title=doors.length>1?doors.length+' closed doors or windows':doors[0].interaction==='window'?'Window shut':'Door shut';
    actions.push({...walk,id:'open',label:'Open and go',doors:doors.map(d=>d.id),note:doors.length>1?portalText(doors.map(d=>d.id),walls):''});
    offerWalk=false;
  }else if(climb){
    title=question.onto?'Climb onto the object':'Climb over the barrier';
    const rise=Math.round(question.rise||0);
    const already=route.climbs?.length>0;
    const extra=already?0:Math.max(0,rise-1)+(zones?.paysForClimb?.(actor,kind)===false?0:climbSurcharge(rise));
    actions.push({...walk,id:'over',label:question.onto?'Climb onto it':'Climb over',cost:walk.cost+extra*squeezeRate(actor,kind),note:count(rise)+' high'});
  }else if(drop){
    title='Drop of '+count(drop.squares);
    if(stop){
      const z=Number(stop.target.surfaceElevation.toFixed(2));
      subtitle=(stop.shortened?'Stop at the first landing · ':'Landing · ')+(stop.target.rampId?'Stairs · ':'')+'Height '+z;
    }
    const extra=zones?.paysForClimb?.(actor,kind)===false?0:climbSurcharge(drop.squares);
    const reverse=stop&&!stop.target.rampId?reverseClimb(stop,kind,{terrain,walls,zones,inside}):null;
    if(!stop||reverse)actions.push({...walk,id:'down',label:'Climb down',cost:walk.cost+extra*squeezeRate(actor,kind),
      note:(reverse?accessName(reverse.via):'Full descent')+' · Choose how far next'});
    actions.push({...walk,id:'fall',label:'Fall',note:stop?.target.surfaceId
      ?'First impact only. A breakable surface may give way.':'Apply normal falling rules'});
  }
  const stops=offerWalk&&(!reached||drop)?firstLandings(actor,target,terrain):[];
  if(squeeze){
    title='Squeeze through?';
    subtitle=squeezeQuestion(squeeze,destination);
  }
  if(stops.length&&!squeeze&&!stop)subtitle=destination+' · '+stops[0].flights+' flights by stairs';
  const search=offerWalk?async cancelled=>{
    const deadline=performance.now()+8000;
    const stop=()=>cancelled()||performance.now()>deadline;
    for(const {next,name} of stops.length?stops:[{next:target}]){
      if(stop())break;
      const found=await planner.alternative(actor,next,kind,stop);
      if(!found||stop()||(stops.length&&!found.stairs))continue;
      const path=[start,...found.corners,cell(next)];
      if((path.length===points.length&&path.every((p,i)=>same(p,points[i])))||dropFor(actor,path))continue;
      const detour=reviewWalk({actor,target:next,points:path,terrain,walls,dropFor});
      if(!detour.reached||detour.stop||detour.solid||detour.locked||detour.drop||detour.climb)continue;
      const result=measure(path);
      if(result.climbs?.length)continue;
      const doorNote=found.doors?.length?portalText(found.doors,walls):'';
      return {id:'route',decision:detour,label:stops.length?'Walk to '+name:found.stairs?'Walk via stairs':'Walk around',points:path,
        cost:result.cost,doors:found.doors,note:stops.length?['Stop at the first landing',doorNote].filter(Boolean).join(' · '):doorNote,
        ...(stops.length?{intermediate:next}:{})};
    }
    return null;
  }:null;
  const preview=option=>renderer?.previewChoice?.(option&&{actor:option.travel||actor,target:option.squeezeTarget||option.intermediate||landing,option});
  return {title,subtitle,actions,search,left,preview,current,ask};
}

// Walking never changes the movement mode. Explicit teleport targeting
// remains separate. A blocked route has no menu until a real path exists.
export function noWalkMessage(menu){
  return menu?.title==='Door locked'?'Door locked. No walking route found.':'No walking route found.';
}

export async function chooseWalk(input){
  const {direct,ask,...menu}=walkChoices(input);
  if(direct)return direct;
  if(menu.actions.length)return ask(menu);
  const stale=()=>menu.current?.()===false;
  if(stale())return null;
  const route=await menu.search?.(stale);
  if(stale())return null;
  if(!route){input.onBlocked?.(noWalkMessage(menu));return null;}
  // Opening doors or stopping short of the requested destination still
  // requires explicit consent, even if there is only one reachable path.
  if(route.doors?.length||route.intermediate)return ask({...menu,actions:[route],search:null});
  return route;
}

// Warm the same optional search while the pointer rests on a decision.
// Neither the search nor these summaries submit moves or open doors.
export async function describeWalk(input,show,cancelled) {
  const short=a=>a.label+(Number.isFinite(a.cost)?' '+Math.round(a.cost*10)/10:'');
  const {direct,subtitle,actions,search}=walkChoices(input);
  if(direct)return;
  if(cancelled())return;
  const fits=actions.filter(a=>a.id==='squeeze');
  const options=actions.filter(a=>a.id!=='squeeze').map(short);
  if(fits.length)options.unshift('Squeeze through · '+fits.map(a=>a.cost).join(' or ')+' movement');
  const say=labels=>show(labels.length?(actions.some(a=>a.walkTarget?.edge)?subtitle+' · ':'')+labels.join(' · '):subtitle);
  say(options);
  if(search){
    const route=await search(cancelled);
    if(!cancelled()&&route)say([short(route),...options]);
  }
}

// The preview and the accepted animation use the same sampled support.
// Keep bends, stair gradients and the vertical part of a climb intact.
// Each square of a sloping sheet has one rules height at its center.
// Eight samples span a square. At a panel seam the physical sampler still
// reports the lower center, which can bury the line in the rendered slope.
// Interpolate that visual seam only. Keep centers, turns and drops exact.
function panelSeam(samples,i){
  const here=samples[i];
  if(i%8!==4||i+4>=samples.length)return here.height;
  const left=samples[i-4],right=samples[i+4],a=left.placement,b=right.placement;
  if(!a?._supportSurfaceId||!b?._supportSurfaceId||a._supportSurfaceId===b._supportSurfaceId||
      a.levelId!==b.levelId||a._floorTraversal||b._floorTraversal||
      Math.abs(left.height-right.height)>MOVEMENT_RULES.stepUp)return here.height;
  if(here.height!==Math.min(left.height,right.height))return here.height;
  const mid=here.placement?._supportSurfaceId;
  return mid===a._supportSurfaceId||mid===b._supportSurfaceId?(left.height+right.height)/2:here.height;
}
export function routeLine(actor,points,terrain,climb=null,joinPanels=false) {
  const at=(p,z)=>({x:p.column+(actor.width||1)/2,y:p.row+(actor.height||1)/2,z});
  let ghost=actor;
  const line=[at(actor,terrain.groundFor(actor))];
  for(const dest of points.slice(1,climb?-1:undefined)){
    if(same(dest,ghost))continue;
    const leg=terrain.surfaceLeg(ghost,dest);
    for(let i=1;i<leg.samples.length;i++){
      const p=leg.samples[i];
      if(i%4===0||i===leg.samples.length-1)line.push(at(p,joinPanels?panelSeam(leg.samples,i):p.height));
    }
    ghost=leg.placement;
  }
  if(climb)line.push(at(climb.approach,climb.crest),at(points.at(-1),climb.crest),at(points.at(-1),climb.height));
  return line;
}

// A checked support loss is one vertical impact at the snapped contact.
// Keep approach bends and the previous roof slope for both the line and
// remote playback. Only the last command of this leg can drop off a sheet.
export function landingLine(line,at,top=null){
  let edge=-1;
  for(let i=line.length-1;i>0;i--){
    if(line[i-1].z-line[i].z>1.500001){edge=i;break;}
  }
  // A recording from an older client may contain a drop followed by
  // more walking in one command. Never move that drop to the far end.
  if(top===null&&(edge<0||Math.max(Math.abs(line[edge].x-at.x),Math.abs(line[edge].y-at.y))>=1-1e-6))return line;
  if(edge<0)edge=Math.max(1,line.length-1);
  const high={...at,z:top??line[edge-1].z};
  return [...line.slice(0,edge),high,at];
}

// Climbing down uses the exact reverse access. A railing alone cannot
// suspend a walker in open air. A closed portal or a ceiling still wins.
export function reverseClimb(stop,kind,ctx){
  const base=stop.landing,from=stop.from,w=base.width||1,h=base.height||1;
  for(const [dx,dy] of [[w,0],[-w,0],[0,h],[0,-h]]){
    const target={column:base.column+dx,row:base.row+dy,surfaceId:from._supportSurfaceId,
      surfaceElevation:stop.drop.top,levelId:from.levelId||'level-0'};
    if(target.column<0||target.row<0||ctx.inside?.(target)===false)continue;
    const up=ledgeClimb(base,target,kind,{...ctx,onlyHere:true});
    if(up&&same(up.choice.approach,base))return up;
  }
  return null;
}
