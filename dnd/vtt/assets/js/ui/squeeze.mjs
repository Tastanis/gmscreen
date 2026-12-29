// Width changes are opt-in, limited to ground walks and shifts. These
// proposals have no effects. PHP checks the actual compact body and path.
import {reviewWalk} from './walk-resolution.mjs';

export function compactAnchors(width,height,size) {
  const dx=(width-Math.min(width,size))/2,dy=(height-Math.min(height,size))/2;
  // Even and odd sizes have different half-cell centres. Only the closest
  // one or two integral anchors per axis are legal, never a lateral jump.
  const near=n=>Array.from(new Set([Math.floor(n),Math.ceil(n)]));
  return near(dx).flatMap(x=>near(dy).map(y=>({x,y})));
}

// Charge movement points once. Real squares, sight, triggers and hazards
// keep using the original distance. The rate belongs to this tight passage.
export function squeezeRate(actor,kind='walk'){
  return (kind==='walk'||kind==='shift')&&!['fly','hover'].includes(actor?.movementMode)
    &&actor?._squeeze?.costMultiplier===2?2:1;
}
export function priceSqueeze(summary,actor,kind){
  const rate=squeezeRate(actor,kind);
  if(rate===1)return summary;
  const cost=summary.cost*rate;
  return {...summary,cost,extra:cost-summary.distance,climbExtra:(summary.climbExtra||0)*rate,squeezeRate:rate};
}
export function squeezeOptions(fit){
  const rate=fit.travel._squeeze?.costMultiplier===2?2:1;
  const prior=!!fit.travel._squeeze;
  return (prior?[rate]:[1,2]).map(costMultiplier=>({
    ...fit,
    label:prior?'Squeeze further':costMultiplier===2?'Double cost':'Normal cost',
    note:prior?(costMultiplier===2?'Double cost':'Normal cost')+' · expands when clear':'',
    squeeze:{...fit.squeeze,costMultiplier},
    cost:Number.isFinite(fit.cost)?fit.cost*costMultiplier:undefined,
  }));
}
export function squeezeQuestion(fit,at=''){
  const {width,height,_squeeze}=fit.travel;
  return width+' × '+height+' footprint'+(at?' · '+at:'')+'. '+
    (_squeeze?'Keep the current rate until clear.':'Charge double movement until there’s room to expand?');
}
const shifted=(p,v)=>({column:p.column+v.x,row:p.row+v.y});
export function findSqueeze({actor,target,points,kind,terrain,walls,zones,dropFor}) {
  const w=actor.width||1,h=actor.height||1,max=Math.max(w,h);
  if(max<=1||actor.canSqueeze===false||actor.movementRules?.canSqueeze===false||
    !['walk','shift'].includes(kind)||['fly','hover'].includes(actor.movementMode)||
    !terrain?.design||!walls?.question||points.length<2||points.length>128)return null;
  const startHeight=terrain.groundFor(actor);
  if(!Number.isFinite(startHeight))return null;
  // Try the least restrictive fit first. The final lane must be continuous
  // and supported for the whole route, including every manual waypoint.
  for(const size of new Set([max-1,Math.min(max-1,3),Math.min(max-1,2),1])){
    const width=Math.min(w,size),height=Math.min(h,size);
    for(const delta of compactAnchors(w,h,size)){
      const path=points.map(p=>shifted(p,delta));
      const travel={...actor,...path[0],width,height};
      if(Math.abs(terrain.groundFor(travel)-startHeight)>.55)continue;
      const goal={...target,...path.at(-1)};
      if(goal.rampId){
        const z=terrain.rampTargetHeight?.(goal.rampId,{...travel,...path.at(-1)});
        if(!Number.isFinite(z))continue;
        goal.surfaceElevation=z;
      }
      const decision=reviewWalk({actor:travel,target:goal,points:path,terrain,walls,dropFor});
      if(!decision.reached||decision.solid||decision.locked||decision.climb||
          decision.doors.length||decision.rawDrop||decision.interrupted)continue;
      if(walls.fitsHere&&!walls.fitsHere({...travel,...path.at(-1)},decision.end.expectedHeight??decision.end.height))continue;
      // A second bottleneck can require going from 2x2 to 1x1. Price
      // the lane before the multiplier so doubling can never become x4.
      const route=zones?.routeCost?.(path,{actor:travel._squeeze?{...travel,_squeeze:null}:travel,kind})||{};
      if(route.climbs?.length)continue;
      return {id:'squeeze',label:'Squeeze through',note:width+' × '+height+' footprint · expands when clear',
        travel,squeeze:{size,dx:delta.x,dy:delta.y},squeezeTarget:goal,
        decision,cost:route.cost,points:path};
    }
  }
  return null;
}
