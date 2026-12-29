// A detached walking camera has a one-cell stance, independent of the
// miniature's size. Its logical feet are never the interpolated eye position.
import {supportAt} from '../assets/js/ui/stacked-surfaces.mjs';
import {rampHeight} from '../assets/js/ui/imported-ramps.mjs';

export function cameraOrigin(x,y,z,actor,terrain) {
  const body={width:1,height:1,column:x-.5,row:y-.5,movementMode:'ground',
    levelId:actor?.levelId||'level-0',_supportSurfaceId:actor?._supportSurfaceId??null,
    _floorTraversal:actor?._floorTraversal??null};
  if(actor&&Math.abs(terrain.groundFor(body)-z)<.13)return {body,z};
  // Only the initial free view and leaving Fly acquire support by height.
  const hit=supportAt(terrain.supports||[],{x,y},z+.125);
  body._supportSurfaceId=hit?.id??null;
  body.levelId=hit?.levelId||'level-0';body._floorTraversal=null;
  const ramp=(terrain.design?.ramps||[]).find(r=>{
    const h=rampHeight(r,x,y);
    return h!==null&&Math.abs(h-z)<.125&&(!hit||h>hit.height+.125);
  });
  if(ramp){
    body.levelId=ramp.fromLevel||'level-0';body._supportSurfaceId=null;
    body._floorTraversal={stairId:ramp.id,entry:'red'};
  }
  return {body,z};
}

function advance(from,x,y,{terrain,walls,stepUp=.6}) {
  const dest={column:x-.5,row:y-.5};
  const obstacle=walls?.question?.(from.body,dest);
  if(obstacle&&obstacle.kind!=='none'&&obstacle.kind!=='step')return null;
  const leg=terrain.surfaceLeg(from.body,dest);
  let z=from.z;
  for(const sample of leg.samples){
    // Walk only over continuous support. A real ledge is a stop for a
    // camera, never implicit permission to fall or climb to another room.
    if(!Number.isFinite(sample.height)||Math.abs(sample.height-z)>stepUp+1e-5)return null;
    z=sample.height;
  }
  if(!Number.isFinite(leg.height)||Math.abs(leg.height-z)>stepUp+1e-5)return null;
  const {_trajectoryStairTransition,_viaStair,...body}=leg.placement;
  return {body,z:leg.height};
}

// Cap each sweep so a slow frame cannot tunnel across a doorway or the
// middle of a shaft. Wall slides use the same test on each component.
export function walkCamera(from,x,y,ctx) {
  const dx=x-(from.body.column+.5),dy=y-(from.body.row+.5);
  const distance=Math.hypot(dx,dy);
  if(!Number.isFinite(distance)||distance<1e-7)return from;
  const count=Math.ceil(distance/.32);
  let cursor=from;
  for(let n=0;n<Math.min(count,64);n++){
    const a=cursor.body.column+.5,b=cursor.body.row+.5;
    let next=advance(cursor,a+dx/count,b+dy/count,ctx);
    if(!next&&Math.abs(dx)>1e-7&&Math.abs(dy)>1e-7){
      const alongX=()=>advance(cursor,a+dx/count,b,ctx),alongY=()=>advance(cursor,a,b+dy/count,ctx);
      next=Math.abs(dx)>Math.abs(dy)?(alongX()||alongY()):(alongY()||alongX());
    }
    if(!next)break;
    cursor=next;
  }
  return cursor;
}
