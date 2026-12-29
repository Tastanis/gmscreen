// Pure policy for the 3D board. A view height never grants movement.
export const walking = kind => kind==='walk'||kind==='shift';
export function inspectedLevel(levels, height) {
  if (!Number.isFinite(height)||!levels?.length) return -1;
  let out=0;
  for(let i=0;i<levels.length;i++) if(levels[i].height<=height+.5) out=i;
  return out;
}

// A cutaway can expose a lower part of the same height field. At an
// angle the pointer can enter a high bank, leave it and meet the basement.
// Keep only above-to-below crossings. Pan and zoom need just the first.
export function terrainCrossings(start,stop,above,all=false) {
  const hits=[];
  let prev=start,wasAbove=above(prev)>0;
  while(prev<stop){
    const t=Math.min(prev+.08,stop),outside=above(t)>0;
    if(wasAbove&&!outside){
      let lo=prev,hi=t;
      for(let i=0;i<14;i++){
        const mid=(lo+hi)/2;
        if(above(mid)>0)lo=mid;else hi=mid;
      }
      hits.push(hi);
      if(!all)break;
    }
    if(t===prev)break;
    prev=t;
    wasAbove=outside;
  }
  return hits;
}

// A GLB can put a deck and its terrain collision surface at the same
// height. When that deck is cut away, the invisible duplicate must not
// occlude a second, lower crossing. Uncovered hills still block the ray.
export function hiddenBacking(point,active,plates,contains,levelAt){
  if(active<0)return false;
  return plates.some(s=>s.kind==='floor'&&Math.abs(s.height-(point.y+.025))<.1&&
    (s.level??levelAt(s.height))>active&&contains(point.x,point.z,s));
}

// The depth-sorted ray answers "what did I point at?". Route finding is
// allowed to refuse that surface, never to substitute a different storey.
// The only tie is two meshes at one contact (e.g. stair meets landing).
export function followFooting(hits,{tracking,actor}={}){
  const face=hits.find(h=>!h.hidden);
  if(!face||face.decorativeRoof)return null;
  const stair=actor?._floorTraversal?.stairId||tracking;
  if(stair&&!face.rampId){
    const seam=hits.find(h=>!h.hidden&&h.rampId===stair&&
      Math.hypot(h.x-face.x,h.y-face.y,h.z-face.z)<.035);
    if(seam)return seam;
  }
  return face;
}

export function dragFooting({kind,airborne,airZ,preview,hit,source,aimed}) {
  const walk=walking(kind)&&!airborne&&!Number.isFinite(airZ);
  const endpoint=preview?.predictedLanding;
  const rejected=walk&&(!preview||preview.validSurface===false||
    endpoint?.canonicalCompatible===false||!!preview.blocked||!!preview.needsChoice);
  // The dragged miniature is just a cursor. Only valid footing, or an
  // explicit inspection, may drive a cutaway or a stair transition.
  const targetZ=Number.isFinite(preview?.surfaceElevation)?preview.surfaceElevation:hit.z;
  const z=airZ??(walk&&Number.isFinite(endpoint?.height)?endpoint.height:targetZ);
  return {rejected,z:rejected?targetZ:z,inspect:aimed?targetZ:rejected?null:z,targetZ};
}

// Keep the ruler on the legal grid even when the pointer moves inside one
// cell. A hover position is never an argument to the movement command.
export function heldPosition(hit,snapped,follow) {
  if(!follow||!Number.isFinite(hit?.x)||!Number.isFinite(hit?.y))return snapped;
  return {x:hit.x,y:hit.y,z:Number.isFinite(hit.z)?hit.z:snapped.z};
}

// Keep adjacent disjoint decks distinct even if their elevations coincide.
// A continuous deck may be split into one breakable piece per square.
export function exactAim(hits,aim,anchor) {
  const same=hits.find(h=>aim.rampId?h.rampId===aim.rampId:
    !h.rampId&&h.levelId===aim.levelId&&h.surfaceId===aim.surfaceId&&Math.abs(h.z-aim.z)<.56);
  if(same||anchor||aim.rampId)return same||null;
  return hits.find(h=>!h.rampId&&h.levelId===aim.levelId&&Math.abs(h.z-aim.z)<.3)||null;
}

// Hysteresis belongs to presentation, never to collision or line of sight.
export function onFlight(ramp,z,previous) {
  if(!ramp||!Number.isFinite(z)||!(ramp.height>ramp.base))return null;
  const fraction=(z-ramp.base)/(ramp.height-ramp.base);
  const upper=fraction>=(previous?.id===ramp.id&&previous.upper ? .4 : .6);
  return {id:ramp.id,upper,height:upper?ramp.height:ramp.base};
}

// Give a height cue only when it clarifies a choice. Never enumerate hidden
// levels, rooms, creatures or alternate targets on an ordinary walk.
export function heightCue({kind,hit,from,preview,inspection}) {
  const explicit=!!hit?.aimed,landing=preview?.predictedLanding;
  const z=explicit||kind==='teleport'?(preview?.surfaceElevation??hit?.z):landing?.height;
  if(!Number.isFinite(z)||!Number.isFinite(from)||kind==='forced')return null;
  const height='Height '+(Math.round(z*10)/10);
  const mode=kind==='teleport'?'Teleport':kind==='shift'?'Shift':'Walk';
  if(explicit)return mode+' · '+height+' · Z ↑  Shift+Z ↓';
  if(kind==='teleport')return mode+' · '+height;
  if(preview?.validSurface===false||preview?.blocked)return null;
  if((landing?.stairExit||landing?.placement?._floorTraversal)&&Math.abs(z-from)>.05){
    return (z>from?'Stairs up':'Stairs down')+' · '+height;
  }
  return Number.isFinite(inspection)&&Math.abs(inspection-z)>.55?mode+' · '+height:null;
}

// A move can start and finish at full size while the intervening steps
// pass through a one-cell hall. Draw the accepted lane until the exit.
// Monster models use an authored scale independent of the ordinary base.
export function drawnFootprint(token,walkingNow=false){
  if(!token)return null;
  const saved=token._squeeze;
  const last=walkingNow?token._movementUndo?.history?.at?.(-1):null;
  const travel=last&&walking(last.kind)&&last.to?.column===token.column&&last.to?.row===token.row
    ?last.travelBody:null;
  if(!travel&&!saved)return null;
  const width=travel?.width||token.width||1,height=travel?.height||token.height||1;
  const normal=Math.max(saved?.width||token.width||1,saved?.height||token.height||1);
  return {width,height,bodyScale:Math.min(1,Math.max(width,height)/normal)};
}
