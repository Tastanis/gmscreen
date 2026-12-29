import {climbAccess} from './surface-links.mjs';
import {squeezeRate} from './squeeze.mjs';
import {intersectsFloor} from './floor-support.js';
import {stepCost} from './terrain-math.mjs';
import {MOVEMENT_RULES as RULES} from './movement-rules.mjs';

const same = (a,b) => a.column === b.column && a.row === b.row;
const cell = p => ({column:p.column,row:p.row});
const distance = (a,b) => Math.max(Math.abs(a.column-b.column),Math.abs(a.row-b.row));
const EPS = 1e-6;

// A direct climb makes one ordinary approach, rises on the exposed side,
// then crosses the lip. It cannot create a stair through the floor above.
// Paired with LedgeClimb::resolve, which rechecks all geometry on commit.
export function ledgeClimb(actor, target, kind, {terrain, walls, zones, onlyHere=false, inside=()=>true, explain=()=>{}}) {
  if (!actor || !target.surfaceId || target.rampId || actor._floorTraversal ||
      !['walk','shift'].includes(kind) || ['fly','hover'].includes(actor.movementMode) ||
      !walls?.climbSpan || !terrain?.supports || !zones?.routeCost) return null;
  const blocked=message=>{explain(message);return null;};
  const surfaces=terrain.supports, levels=terrain.levels?.levels || [];
  const level=id=>levels.find(l=>l.id===id);
  const touches=(at,s)=>intersectsFloor(at,s,level(s.levelId)?.cutouts || []);
  const plate=surfaces.find(s=>s.id===target.surfaceId);
  if (!plate || plate.kind!=='floor' || (plate.boxTop && plate.climbable!==true) || plate.templateCube ||
      plate.levelId!==target.levelId || (plate.levelId!=='level-0' && !level(plate.levelId)) ||
      level(plate.levelId)?.hidden || !Number.isFinite(target.surfaceElevation) ||
      Math.abs(plate.height-target.surfaceElevation)>.01) return null;
  const w=actor.width||1,h=actor.height||1;
  if (![w,h].every(d=>Number.isInteger(d)&&d>=1&&d<=16)) return null;
  const goal=cell(target), start=cell(actor), landing={...actor,...goal,levelId:plate.levelId,_supportSurfaceId:plate.id};
  for(let x=0;x<w;x++)for(let y=0;y<h;y++){
    if(!touches({column:goal.column+x,row:goal.row+y,width:1,height:1},plate))return blocked('The landing is too small');
  }
  const approaches=[[w,0],[-w,0],[0,h],[0,-h]].map(([dx,dy])=>({column:goal.column+dx,row:goal.row+dy}))
    .sort((a,b)=>distance(a,start)-distance(b,start));
  let reason;
  for (const approach of approaches) {
    if(onlyHere&&!same(start,approach))continue;
    if (approach.column<0||approach.row<0||!inside(approach)||touches({...actor,...approach},plate)) continue;
    const walk=[start,approach], end=terrain.walkEnding(actor,walk);
    if (!end?.canonicalCompatible || end.stairExit || end.placement?._floorTraversal ||
        (end.placement?.levelId||'level-0')!==(actor.levelId||'level-0') ||
        !Number.isFinite(end.height) || plate.height-end.height<=RULES.stepUp+EPS) continue;
    const approachRoute=zones.routeCost(walk,{kind,actor});
    if(approachRoute.climbs?.length || walls.question(actor,approach)?.kind!=='none')continue;
    const leg=terrain.surfaceLeg(actor,approach), samples=leg.samples;
    if(samples.some((p,i)=>i&&samples[i-1].height-p.height>RULES.stepUp+EPS))continue;
    const feet=end.height, at=end.placement;
    const met=walls.climbSpan(at,landing,feet,plate.height+RULES.bodyHeight);
    const source=at._supportSurfaceId?surfaces.find(s=>s.id===at._supportSurfaceId&&touches(at,s)):null;
    const access=climbAccess(plate,at,landing,feet,met,walls.model,source,touches);
    if(!access){reason||='No climbable face or attached route here';continue;}
    // A railing sitting on a plate is crossed at its real top. A wall,
    // closed portal or hanging span cannot be lifted through.
    if (met.some(m=>m.kind==='door'||String(m.edge.id).startsWith('template-cube:')||
        m.top>plate.height+RULES.stepUp+EPS||m.base>plate.height+EPS||
        (m.base<plate.height-EPS && m.kind!=='climb' && m.kind!=='step' && !(access.kind==='wall'&&m.edge.id===access.anchor)))) {
      reason ||= 'A barrier blocks the climb';
      continue;
    }
    const crest=Math.max(plate.height,...met.map(m=>m.top)),head=crest+RULES.bodyHeight;
    if(walls.climbSpan(at,landing,crest,head).length || surfaces.some(s=>s.id!==plate.id&&s.height>feet+EPS&&s.height<head-EPS&&
        !level(s.levelId)?.hidden&&(touches(at,s)||(s.height>plate.height+EPS&&touches(landing,s))))){
      reason ||= 'Too little headroom to climb';
      continue;
    }
    const rise=Math.round(crest-feet),horizontal=distance(approach,goal);
    const multiplier=zones.stepMultiplier?.(landing,goal.column,goal.row,plate.height) || 1;
    const free=zones.paysForClimb?.(actor,kind)===false;
    const cost=approachRoute.cost+squeezeRate(actor,kind)*stepCost({horizontal,rise,multiplier,climb:true,free});
    const points=same(start,approach)?[start,goal]:[start,approach,goal];
    const choice={surfaceId:plate.id,levelId:plate.levelId,height:plate.height,crest,approach};
    return {points,cost,rise,crest,feet,choice,landing,free,via:access.kind};
  }
  return blocked(reason||'No clear path to the edge');
}
