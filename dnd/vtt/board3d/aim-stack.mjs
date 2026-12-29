import {intersectsFloor,platesNear,viewFooting} from '../assets/js/ui/floor-support.js';
import {anchorUsable} from '../assets/js/ui/surface-links.mjs';

// Explicit height targeting includes partial squares, even when aiming
// from elsewhere. Keep the chosen column and respect cuts and damage.
export function aimStack(hits,x,y,actor,surfaces,levels) {
  const byId=new Map([['level-0',{index:0}],...(levels||[]).map((l,i)=>[l.id,{...l,index:i+1}])]);
  const stack=hits.filter(hit=>!hit.levelId||!byId.get(hit.levelId)?.hidden);
  if(!actor||actor.width>1||actor.height>1||!surfaces?.length)return stack;
  const cell={column:Math.floor(x),row:Math.floor(y),width:1,height:1};
  for(const s of platesNear(surfaces,cell)){
    if(s.kind!=='floor'||(!s.walkGroup&&!s.climbEdges?.length)||s.boxTop||s.templateCube||
       stack.some(hit=>hit.surfaceId===s.id))continue;
    const level=byId.get(s.levelId);
    if(!level||level.hidden||!intersectsFloor(cell,s,level.cutouts||[]))continue;
    // An irregular balcony may fill many rooms. Only add a thin portion if
    // it is a joined panel or this particular cell owns a marked approach.
    if(!s.walkGroup&&!s.climbEdges?.some(e=>!e.disabled&&e.column===cell.column&&e.row===cell.row))continue;
    stack.push({x,y,z:s.height,level:level.index,levelId:s.levelId,surfaceId:s.id,
      rampId:null,partial:true,hidden:true});
  }
  return stack;
}

// The centre of a grid cell can miss the final quarter of an eave.
// A walker already on that slope may continue across a real join. This
// only replaces a lower ray hit after the ordinary walk proves the exact
// panel. It never gives a walker below a bridge access to the deck.
export function slopeContinuation(point,actor,feet,surfaces,levels,reaches) {
  if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y)||
     (actor?.width||1)!==1||(actor?.height||1)!==1)return null;
  const source=viewFooting(actor,feet,surfaces,levels);
  if(!source?.walkGroup)return null;
  const x=point.x,y=point.y,cell={column:Math.floor(x),row:Math.floor(y),width:1,height:1};
  if(cell.column<0||cell.row<0||(cell.column===actor.column&&cell.row===actor.row))return null;
  const i=levels?.findIndex(l=>l.id===source.levelId)??-1;
  for(const s of platesNear(surfaces,cell)){
    if(s.walkGroup!==source.walkGroup||s.levelId!==source.levelId||s.kind!=='floor'||
       s.boxTop||s.templateCube||Math.abs(s.height-feet)>1.500001||
       !intersectsFloor(cell,s,levels?.[i]?.cutouts||[]))continue;
    const candidate={x,y,z:s.height,level:i+1,levelId:s.levelId,surfaceId:s.id,
      rampId:null,partial:true,hidden:false};
    if(reaches(candidate)===true)return candidate;
  }
  return null;
}

export function attachedChains(plates,model,levels){
  const out=[];
  for(const s of plates)for(const e of s.climbEdges||[]){
    if(e.kind!=='chain'||!e.draw||e.disabled||out.length>=128)continue;
    const level=levels?.find(l=>l.id===s.levelId);
    const target={column:e.column,row:e.row,width:1,height:1};
    if(level?.hidden||!intersectsFloor(target,s,level?.cutouts||[])||!anchorUsable(e,model,s,target))continue;
    const anchor=model.segments?.find(w=>w.id===e.anchor);
    const dx=e.side==='west'?-1:e.side==='east'?1:0,dy=e.side==='north'?-1:e.side==='south'?1:0;
    const node=anchor&&model.nodes?.find(n=>n.id===anchor.a);
    const x=e.column+.5+dx*.59,y=e.row+.5+dy*.59;
    const reach=node?Math.abs(dx?x-node.x:y-node.y):.09;
    out.push({x,y,dx,dy,reach,levelId:s.levelId,seat:s.height,
      bottom:e.base,top:s.height+Math.min(1,Math.max(0,(anchor?.base??s.height)+(anchor?.height??0)-s.height))});
  }
  return out;
}

// A GLB already owns the visible floor pieces. A break or repair should update
// their invisible pick surfaces in place. A real edit to the layout, the ramps,
// level order or any authored opening still requires the normal scene rebuild.
function originalPlate(s) {
  const {broken,holes,...plate}=s;
  const count=Array.isArray(broken)?broken.length:0;
  if(count){
    if(!Array.isArray(holes)||holes.length<count)return null;
    for(let i=0;i<count;i++){
      const points=holes[holes.length-count+i];
      if(!Array.isArray(points)||points.length!==4||broken[i]!==points[0]?.x+','+points[0]?.y)return null;
      const {x,y}=points[0];
      if(points[1]?.x!==x+1||points[1]?.y!==y||points[2]?.x!==x+1||points[2]?.y!==y+1||
          points[3]?.x!==x||points[3]?.y!==y+1)return null;
    }
  }
  return JSON.stringify([plate,(holes||[]).slice(0,(holes?.length||0)-count)]);
}
export function changedFloorPieces(previous,current){
  const a=previous?.walls?.roofs,b=current?.walls?.roofs;
  if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length||
      JSON.stringify(previous.levels)!==JSON.stringify(current.levels)||
      JSON.stringify(previous.ramps)!==JSON.stringify(current.ramps))return null;
  const changed=[];
  for(let i=0;i<a.length;i++){
    const before=a[i],after=b[i];
    if(!before?.id||before.id!==after?.id)return null;
    if(JSON.stringify(before)===JSON.stringify(after))continue;
    const shape=originalPlate(before);
    if(!shape||shape!==originalPlate(after))return null;
    changed.push(i);
  }
  return changed;
}
