import {passThroughWall} from '../assets/js/ui/wall-properties.mjs';
import {routeSteps,climbSurcharge} from '../assets/js/ui/terrain-math.mjs';
import {MOVEMENT_RULES} from '../assets/js/ui/movement-rules.mjs';

// Walking route planner for the 3D board. It searches square by square over the states the
// native walker can be in (square, floor, plate, stair progress) and returns
// corners for the existing ruler and move command. Every leg it returns is
// straight along a row, column or true diagonal, so the drawn line passes
// through square centres and the ruler counts the squares that are drawn.
// The native walker, wall test and cost rules decide every step; the final
// route is checked once more with the whole-command endpoint rule.
// Nothing here writes scene state; the server still accepts or refuses.
const DIRS=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
// A short walk can win over a drop by up to detourLimit squares. A
// separate bounded search can compare the safe path with the predicted
// damage and movement cost of the actual character before release.
const DROP_WEIGHT=MOVEMENT_RULES.detourLimit+.5;
const SLICE_MS=6,SYNC_MS=8,MAX_NODES=8000,MAX_SEARCHES=16,MAX_STEPS=120000;
// A route may be at most half as long again as the straight distance, and never less than two squares more
// (Brandon, October 16, 2026: "when moving x squares, it shouldnt search past like 1/2 x squares away ... I want it
// to search for best paths, but not making me go backward 20 squares"). Beyond that the move goes as drawn.
const DETOUR_SHARE=.5,DETOUR_MIN=2;
export function detourLimit(straight){const d=Math.max(0,Math.round(Number(straight)||0));return d+Math.max(DETOUR_MIN,Math.ceil(d*DETOUR_SHARE));}
// The walker's own fields; sheets, images and history are not carried in each searched square.
const WALK_FIELDS=['id','column','row','width','height','size','levelId','movementMode','flightHeight','team','combatTeam','_floorTraversal','_supportSurfaceId','_trajectoryStairTransition'];
const slim=a=>{const g={};for(const k of WALK_FIELDS)if(a[k]!==undefined)g[k]=a[k];return g;};

class Heap{
 constructor(){this.items=[];}
 get size(){return this.items.length;}
 push(item){const a=this.items;a.push(item);let i=a.length-1;while(i>0){const p=(i-1)>>1;if(a[p].key<=item.key)break;a[i]=a[p];i=p;}a[i]=item;}
 pop(){const a=this.items,top=a[0],last=a.pop();if(a.length){let i=0;for(;;){const l=i*2+1,r=l+1;let m=i;const at=j=>j===i?last:a[j];if(l<a.length&&a[l].key<at(m).key)m=l;if(r<a.length&&a[r].key<at(m).key)m=r;if(m===i)break;a[i]=a[m];i=m;}a[i]=last;}return top;}
}

export function createRoutePlanner({context,onProgress=()=>{}}){
 const tp=()=>window.terrainPrototype,wp=()=>window.wallPrototype,zones=()=>window.terrainZones;
 let geometry=null,timer=0;
 const stats={searches:0,expanded:0,nativeSteps:0,wallChecks:0,evaluated:0,repriced:0,lastMs:0,fallbacks:0,lastResult:null};

 // Walking across a room changes occupancy, not the walls, ramps or
 // terrain. Only edits to the map or zones replace the physical index.
 function geometryKey(){return [tp()?.revision,wp()?.revision,wp()?.key,tp()?.key,zones()?.terrainKey?.()].join('|');}
 function buildGeometry(){
  const key=geometryKey();if(geometry?.key===key)return geometry;
  const c=context(),v=c.view||{},g=v.gridSize||64,o=v.gridOffsets||{};
  const columns=Math.max(1,Math.round(((v.mapPixelSize?.width||0)-(o.left||0)-(o.right||0))/g)),rows=Math.max(1,Math.round(((v.mapPixelSize?.height||0)-(o.top||0)-(o.bottom||0))/g));
  const design=tp()?.design||{},model=wp()?.model||{};
  // Squares near a plate, ramp or climbable box need the full native walker.
  // Elsewhere a walker on the ground sees only the terrain height.
  const special=new Uint8Array(columns*rows),mark=(l,t,r,b,pad)=>{for(let y=Math.max(0,Math.floor(t-pad));y<=Math.min(rows-1,Math.ceil(b+pad));y++)for(let x=Math.max(0,Math.floor(l-pad));x<=Math.min(columns-1,Math.ceil(r+pad));x++)special[y*columns+x]=1;};
  for(const s of design.roofs||[]){const pts=s.points||[];if(pts.length)mark(Math.min(...pts.map(p=>p.x)),Math.min(...pts.map(p=>p.y)),Math.max(...pts.map(p=>p.x)),Math.max(...pts.map(p=>p.y)),2);}
  for(const r of design.ramps||[])mark(r.left,r.top,r.right,r.bottom,2);
  // Wall index: each square lists the wall pieces whose bounds touch it.
  const nodes=new Map((model.nodes||[]).map(n=>[n.id,n])),buckets=new Map();
  for(const s of model.segments||[]){
   const a=nodes.get(s.a),b=nodes.get(s.b);if(!a||!b||s.movement==='pass')continue;
   const seg={x1:a.x,y1:a.y,x2:b.x,y2:b.y};
   if(s.boxWall||s.climbable)mark(Math.min(a.x,b.x),Math.min(a.y,b.y),Math.max(a.x,b.x),Math.max(a.y,b.y),1);
   for(let y=Math.floor(Math.min(a.y,b.y));y<=Math.floor(Math.max(a.y,b.y));y++)for(let x=Math.floor(Math.min(a.x,b.x));x<=Math.floor(Math.max(a.x,b.x));x++){const k=x+','+y;if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(seg);}
  }
  for(const level of c.levels||[])for(const stair of level.stairs||[])for(const p of stair.corners||[])mark(p.column??p.x,p.row??p.y,p.column??p.x,p.row??p.y,2);
  for(const stair of c.mapLevels?.baseStairs||[])for(const p of stair.corners||[])mark(p.column??p.x,p.row??p.y,p.column??p.x,p.row??p.y,2);
  searches.clear();
  geometry={key,columns,rows,special,buckets,grid:g,left:o.left||0,top:o.top||0,edgeCache:new Map()};
  return geometry;
 }
 // Liang-Barsky: does a wall piece cross this rectangle?
 function crosses(seg,l,t,r,b){
  let t0=0,t1=1;const dx=seg.x2-seg.x1,dy=seg.y2-seg.y1;
  for(const [p,q] of [[-dx,seg.x1-l],[dx,r-seg.x1],[-dy,seg.y1-t],[dy,b-seg.y1]]){if(Math.abs(p)<1e-12){if(q<0)return false;continue;}const k=q/p;if(p<0){if(k>t1)return false;if(k>t0)t0=k;}else{if(k<t0)return false;if(k<t1)t1=k;}}
  return true;
 }
 function wallNear(geo,a,b,w,h){
  const l=Math.min(a.column,b.column)-.02,t=Math.min(a.row,b.row)-.02,r=Math.max(a.column,b.column)+w+.02,bt=Math.max(a.row,b.row)+h+.02;
  for(let y=Math.floor(t);y<=Math.floor(bt);y++)for(let x=Math.floor(l);x<=Math.floor(r);x++)for(const seg of geo.buckets.get(x+','+y)||[])if(crosses(seg,l,t,r,bt))return true;
  return false;
 }
 const plain=g=>(g.levelId||'level-0')==='level-0'&&!g._supportSurfaceId&&!g._floorTraversal;
 const stateKey=(g,hops)=>[g.column,g.row,g.levelId||'level-0',g._supportSurfaceId||'',g._floorTraversal?JSON.stringify(g._floorTraversal):'',g._trajectoryStairTransition?1:0,hops].join(',');
 function terrainHeight(geo,p,w,h){return tp().heightAt(geo.left+(p.column+w/2)*geo.grid,geo.top+(p.row+h/2)*geo.grid);}
 // One square of walking from a ghost: where he stands after it and what it costs, or null.
 function step(s,ghost,dx,dy){
  const geo=s.geometry,actor=s.actor,w=actor.width||1,h=actor.height||1;
  const to={column:ghost.column+dx,row:ghost.row+dy};
  if(to.column<0||to.row<0||to.column>geo.columns-w||to.row>geo.rows-h)return null;
  // Steps depend on the walker's size and kind, not on where the move began.
  const cacheKey=s.actorKey+'|'+stateKey(ghost,0)+'>'+dx+','+dy;
  if(geo.edgeCache.size>MAX_STEPS)geo.edgeCache.clear();
  let edge=geo.edgeCache.get(cacheKey);
  if(edge && edge.prices!==s.prices){
   // An enemy entering a square changes its multiplier but cannot
   // change the underlying landing. Use the floor we actually reached,
   // including a stair exit. A custom walker without prices is re-run.
   const z=zones();
   if(Number.isFinite(edge.multiplier)&&z?.stepMultiplier){
    const levelId=edge.ghost.levelId??actor.levelId;
    const mover=levelId===actor.levelId?actor:{...actor,levelId};
    const raw=Number(z.stepMultiplier(mover,to.column,to.row,edge.height));
    const multiplier=Number.isFinite(raw)&&raw>1?Math.floor(raw):1;
    edge={...edge,cost:edge.cost-edge.multiplier+multiplier,multiplier,prices:s.prices};
    geo.edgeCache.set(cacheKey,edge);stats.repriced++;
   }else edge=undefined;
  }
  if(edge===undefined){
   edge=evaluate(geo,actor,ghost,to,w,h);
   if(edge)edge.prices=s.prices;
   geo.edgeCache.set(cacheKey,edge);stats.evaluated++;
  }
  return edge;
 }
 function evaluate(geo,actor,ghost,to,w,h){
  const from={column:ghost.column,row:ghost.row};let next,cost,fromHeight,toHeight,multiplier,obstacle=null;
  let needsNative=!plain(ghost);
  if(!needsNative)for(let y=Math.min(from.row,to.row);y<Math.max(from.row,to.row)+h&&!needsNative;y++)for(let x=Math.min(from.column,to.column);x<Math.max(from.column,to.column)+w;x++)if(geo.special[y*geo.columns+x]){needsNative=true;break;}
  if(needsNative){
   stats.nativeSteps++;const carry={ghost:{...ghost}};
   const walked=tp().route(from,to,{actor,carry,climbFree:zones()?.paysForClimb?.(actor)===false});
   if(!walked?.points?.length)return null;
   next={...carry.ghost,column:to.column,row:to.row};cost=walked.cost;fromHeight=walked.points[0].rawHeight;toHeight=walked.points.at(-1).rawHeight;
   multiplier=walked.points.at(-1).multiplier;
  }else{
   const z=zones(),height=(c,r)=>terrainHeight(geo,{column:c,row:r},w,h);
   const walked=routeSteps(from,to,height,z?.stepMultiplier?(c,r,raw)=>z.stepMultiplier(actor,c,r,raw):null,(a,b)=>tp().climbFace(actor,a,b));
   next={...ghost,column:to.column,row:to.row};cost=walked.cost;fromHeight=walked.points[0].rawHeight;toHeight=walked.points.at(-1).rawHeight;
   multiplier=walked.points.at(-1).multiplier;
  }
  if(!Number.isFinite(cost)||!Number.isFinite(toHeight))return null;
  // A fall is a candidate for a short walk. Safe alternatives cannot
  // cross one, even when its landing would be cheaper.
  // Going down a stair or vine while it carries him is walking, and so is the
  // step on which it delivers him to its other floor (the native walker marks
  // that transition). Stepping off its side is a fall like any other edge.
  const delivered=!ghost._trajectoryStairTransition&&next._trajectoryStairTransition===true;
  const onStair=!!next._floorTraversal||delivered;
  // Ground the map marks no-climb is walked both ways: a step down out of it, under a cliff's height, is no drop.
  const walkedDown=(!ghost._supportSurfaceId&&fromHeight-toHeight<MOVEMENT_RULES.climbGrade-1e-6&&zones()?.noClimb?.(from.column,from.row,ghost.levelId||'level-0')===true)||
    zones()?.stairStep?.(ghost,next,fromHeight-toHeight)===true;
  const drop=!onStair&&!walkedDown&&Number.isFinite(fromHeight)&&fromHeight-toHeight>MOVEMENT_RULES.stepUp+1e-6;
  // What is in the way, as the walk itself will be asked (wall-properties wallQuestion): a wall is gone round; a shut
  // door is walked through (the door question opens it); a climbable face is climbed, at a climb's price.
  if(wallNear(geo,from,to,w,h)){stats.wallChecks++;const ask=wp()?.question;
   if(typeof ask==='function'){const q=ask(ghost,{column:to.column,row:to.row,path:[]});if(q?.kind==='wall'||(q?.kind==='door'&&q.edge?.secret===true&&q.edge?.open!==true))return null;
    if(q?.kind==='door'&&(q.locked||q.edge?.locked))return null;
    obstacle=q?.kind;
    if(q?.kind==='climb'&&!(actor.movementMode==='fly'||actor.movementMode==='hover')){const r=Math.round(q.rise||0);cost+=Math.max(1,r)-1+(zones()?.paysForClimb?.(actor)===false?0:climbSurcharge(r));}}
   else if(wp()?.wallMet?.(ghost,{column:to.column,row:to.row,path:[]}))return null;}
  delete next._viaStair; // Kept: _trajectoryStairTransition, which limits a command to one stair as the server does.
  // Prefer gentle ground: a steep drop on bare terrain is allowed but costs
  // a little in the search order so routes follow slopes when they can.
  // Break ties in favour of the floor beside furniture. Stepping onto a
  // low object stays legal and costs exactly the ordinary square.
  const box=String(next._supportSurfaceId||'').startsWith('box-top:');
  const steep=onStair?0:Math.max(0,fromHeight-toHeight-1)+(box ? .25 : 0);
  const changedFloor=(next.levelId||'level-0')!==(ghost.levelId||'level-0');
  // Only a stair counts toward the server's one stair a command: stepping between a floor plate and the ground level
  // with it (a hall floor over a cellar beside its stair) is walking, not a change of floor (FloorGeometry::move).
  return {ghost:next,cost,multiplier,obstacle,height:toHeight,changedFloor,stairHop:changedFloor&&(onStair||!!ghost._floorTraversal),steep,drop};
 }
 // The origin belongs to a whole search. Each cached step already
 // carries its own coordinates, support, stair state and direction.
 function actorKey(a,kind){return JSON.stringify([a.id,a.width||1,a.height||1,a.size,a.levelId||'level-0',a.movementMode||'ground',a.team,a.combatTeam,zones()?.actorMovementKey?.(a),kind]);}
 function inputs(actor,kind){
  const key=actorKey(actor,kind),prices=zones()?.movementKey?.(actor);
  return {actorKey:key,prices,origin:JSON.stringify([key,stateKey(actor,0),prices])};
 }
 function current(s){
  return s.geometry===geometry&&geometryKey()===geometry.key&&inputs(s.actor,s.kind).origin===s.origin;
 }
 const targetKey=t=>JSON.stringify([t.column,t.row,Number.isFinite(t.surfaceElevation)?Math.round(t.surfaceElevation*20)/20:null,t.levelId||null,t.surfaceId||null,t.rampId||null]);
 const searches=new Map(); // recent searches, newest last
 // A* toward one target square. Chebyshev distance never overstates the cost
 // (every square costs at least 1), so the first goal taken is the cheapest.
 // Equal costs prefer fewer steep drops (slopes over cliff faces), then
 // squares nearer the goal, then fewer turns.
 const order=(n,h)=>(n.cost+(n.drops||0)*DROP_WEIGHT)*1e7+Math.min(9999,Math.round(n.steep*100))*1e3+h*10+Math.min(9,n.turns);
 function start(actor,target,kind,extended=false,budget=null){
  buildGeometry();const scope=inputs(actor,kind),key=scope.origin+'#'+targetKey(target)+'#'+extended+'#'+budget;
  let s=searches.get(key);if(s){searches.delete(key);searches.set(key,s);return s;}
  const ghost=slim(actor),root={ghost,cost:0,height:tp().groundFor(actor),hops:0,parent:null,key:stateKey(ghost,0),turns:0,steep:0,squares:0,drops:0};
  s={key,actor,target,kind,extended,geometry,...scope,open:new Heap(),closed:new Set(),best:new Map([[root.key,root]]),done:false,goal:null,expanded:0,limit:detourLimit(heuristic(ghost,target))};
  if(extended){
   s.limit=Math.min(120,Math.max(48,heuristic(ghost,target)*2+28));
   if(Number.isFinite(budget)){
    // A pending comparison must never search an entire building just
    // because the cliff has no nearby stairs. A square costs at least 1.
    s.budget=budget;
    s.limit=Math.min(s.limit,Math.floor(budget));
   }else s.gates=stairGates(ghost,target,tp()?.design?.ramps||[]);
  }
  s.open.push({key:order(root,heuristic(root.ghost,target)),node:root});stats.searches++;
  searches.set(key,s);while(searches.size>MAX_SEARCHES)searches.delete(searches.keys().next().value);
  return s;
 }
 const heuristic=(g,t)=>Math.max(Math.abs(g.column-t.column),Math.abs(g.row-t.row));
 // Rank an optional walk by the distance to the entry, along the flight
 // and on to the destination. The walker still has to make every step.
 function stairGates(actor,target,ramps){
  const gates=[];
  for(const r of ramps){
   const up=r.fromLevel===actor.levelId&&r.toLevel===target.levelId;
   if(!up&&!(r.toLevel===actor.levelId&&r.fromLevel===target.levelId))continue;
   const horizontal=r.direction==='east'||r.direction==='west';
   const forward=(r.direction==='east'||r.direction==='south')===up;
   const low=horizontal?r.left:r.top,high=horizontal?r.right:r.bottom;
   const start=forward?low-1:high,end=forward?high:low-1;
   const a=horizontal?r.top:r.left,b=horizontal?r.bottom:r.right;
   if(![a,b,start,end].every(Number.isFinite))continue;
   const point=(d,i)=>horizontal?{column:d,row:i}:{column:i,row:d};
   for(let i=Math.floor(a);i<b&&i<a+128;i++){
    const entry=point(start,i),exit=point(end,i);
    gates.push({entry,exit,span:heuristic(entry,exit),after:heuristic(exit,target)});
   }
  }
  return gates;
 }
 function estimate(s,n,h){
  if(!s.gates?.length||n.hops)return h;
  let best=Infinity;
  for(const g of s.gates)best=Math.min(best,(n.ghost._floorTraversal?heuristic(n.ghost,g.exit):heuristic(n.ghost,g.entry)+g.span)+g.after);
  return Math.max(h,best);
 }
 function fits(n,target){
  if(n.ghost.column!==target.column||n.ghost.row!==target.row)return false;
  if(!Number.isFinite(target.surfaceElevation)&&!target.rampId)return true;
  const stairExit=n.hops>0&&!n.ghost._floorTraversal;
  return tp().pickedSurfaceReached({height:n.height,placement:n.ghost,canonicalCompatible:true,stairExit},target);
 }
 function expand(s,deadline){
  while(s.open.size&&performance.now()<deadline){
   const {node}=s.open.pop();if(s.closed.has(node.key))continue;s.closed.add(node.key);s.expanded++;stats.expanded++;
   if(fits(node,s.target)){s.goal=node;s.done=true;return;}
   if(s.expanded>=MAX_NODES){s.done=true;return;}
   for(const [dx,dy] of DIRS){
    // Even a diagonal costs at least one square. Reject impossible
    // detours before running the surface walker and wall checks.
    const h=Math.max(Math.abs(node.ghost.column+dx-s.target.column),Math.abs(node.ghost.row+dy-s.target.row));
    if(node.squares+1+h>s.limit||Number.isFinite(s.budget)&&node.cost+1+h>s.budget+1e-6)continue;
    const edge=step(s,node.ghost,dx,dy);if(!edge)continue;
    if(s.extended&&(edge.drop||edge.obstacle==='climb'))continue;
    const hops=node.hops+(edge.stairHop?1:0);if(hops>1)continue; // The server takes one stair per command.
    const dir=dx+','+dy,child={ghost:edge.ghost,cost:node.cost+edge.cost,height:edge.height,hops,parent:node,dir,turns:node.turns+(node.dir&&node.dir!==dir?1:0),steep:node.steep+edge.steep,squares:(node.squares||0)+1,drops:(node.drops||0)+(edge.drop?1:0),key:stateKey(edge.ghost,hops)};
    if(s.closed.has(child.key))continue;const prior=s.best.get(child.key);
    if(Number.isFinite(s.budget)&&(edge.obstacle==='door'||child.cost+h>s.budget+1e-6))continue;
    if(child.squares+h>s.limit)continue; // a detour longer than the limit is not looked for
    if(prior&&order(prior,h)<=order(child,h))continue;
    // Count the remaining distance in the same units as the cost.
    // As a tie breaker alone it made a straight walk flood the room.
    const priority=order(child,h)+(s.extended?estimate(s,child,h):h)*1e7;
    s.best.set(child.key,child);s.open.push({key:priority,node:child});
   }
  }
  if(!s.open.size)s.done=true;
 }
 function cellsOf(node){const cells=[];for(let n=node;n;n=n.parent)cells.push(n);return cells.reverse();}
 // Corners where a straight leg changes direction. Legs stay on rows,
 // columns or true diagonals, so every square on a leg is a drawn square.
 function corners(path){
  const out=[];for(let i=1;i<path.length-1;i++){const a=path[i-1].ghost,b=path[i].ghost,c=path[i+1].ghost;if(b.column-a.column!==c.column-b.column||b.row-a.row!==c.row-b.row)out.push({column:b.column,row:b.row});}
  return out;
 }
 // Straighten zig-zags: replace the stretch between two kept corners with one
 // diagonal leg and one straight leg when that walks the same squares' worth
 // of cost, floor and footing. Each candidate is walked with the same steps.
 function straighten(path,search){
  if(path.length<3)return path;
  const walk=(from,to,diagFirst)=>{
   const dx=to.ghost.column-from.ghost.column,dy=to.ghost.row-from.ghost.row,diag=Math.min(Math.abs(dx),Math.abs(dy)),sx=Math.sign(dx),sy=Math.sign(dy);
   const moves=[];const straight=Math.abs(dx)>Math.abs(dy)?[sx,0]:[0,sy],rest=Math.max(Math.abs(dx),Math.abs(dy))-diag;
   const d=Array(diag).fill([sx,sy]),st=Array(rest).fill(straight);moves.push(...(diagFirst?[...d,...st]:[...st,...d]));
   let node=from,list=[];
   for(const [mx,my] of moves){const edge=step(search,node.ghost,mx,my);if(!edge)return null;const hops=node.hops+(edge.stairHop?1:0);if(hops>1)return null;node={ghost:edge.ghost,cost:node.cost+edge.cost,height:edge.height,hops,parent:node,steep:(node.steep||0)+edge.steep,drops:(node.drops||0)+(edge.drop?1:0)};list.push(node);}
   const end=list.at(-1);if(!end||end.cost>to.cost+1e-9||end.steep>(to.steep||0)+1e-9||(end.drops||0)>(to.drops||0)||stateKey(end.ghost,end.hops)!==stateKey(to.ghost,to.hops))return null;
   return list;
  };
  const out=[path[0]];let i=0;
  while(i<path.length-1){
   let advanced=false;
   for(let j=Math.min(path.length-1,i+48);j>i+1;j--){
    for(const diagFirst of [true,false]){const list=walk(out.at(-1),path[j],diagFirst);if(list){out.push(...list);i=j;advanced=true;break;}}
    if(advanced)break;
   }
   if(!advanced){const next=path[i+1];out.push({...next,cost:out.at(-1).cost+(next.cost-path[i].cost)});i++;}
  }
  return out;
 }
 function finish(s,target,node){
  let path=s.extended?cellsOf(node):straighten(cellsOf(node),s);
  let points=corners(path);
  const actor=s.actor,tpi=tp(),all=[{column:actor.column,row:actor.row},...points,{column:target.column,row:target.row}];
  // The whole route must end where the move command will put him.
  const ending=tpi.walkEnding(actor,all),picked=Number.isFinite(target.surfaceElevation)||target.rampId?target:null;
  const ok=ending?.canonicalCompatible!==false&&(!picked||tpi.pickedSurfaceReached(ending,picked));
  if(!ok){
   // The extended search already used the original squares.
   if(s.extended){stats.fallbacks++;return {status:'mismatch',corners:null,cost:node.cost};}
   // Try the unstraightened squares before giving up.
   path=cellsOf(node);points=corners(path);
   const again=tpi.walkEnding(actor,[{column:actor.column,row:actor.row},...points,{column:target.column,row:target.row}]);
   if(again?.canonicalCompatible===false||(picked&&!tpi.pickedSurfaceReached(again,picked))){stats.fallbacks++;return {status:'mismatch',corners:null,cost:node.cost};}
  }
  if(points.length>120){stats.fallbacks++;return {status:'too-long',corners:null,cost:node.cost};}
  return {status:'found',corners:points,cost:node.cost,squares:path.map(n=>({column:n.ghost.column,row:n.ghost.row,height:n.height}))};
 }
 let pending=null;
 function schedule(s){
  pending=s;if(timer)return;
  timer=requestAnimationFrame(()=>{
   timer=0;const t=pending;pending=null;
   if(!t||t.done||!current(t))return;
   expand(t,performance.now()+SLICE_MS);
   if(t.done)onProgress();else schedule(t);
  });
 }
 /** Corners for a walk to `target` ({column,row,surfaceElevation,levelId,surfaceId,rampId}). */
 function plan(actor,target,kind='walk'){
  const begin=performance.now();
  if(!actor||!tp()?.route||!['walk','shift'].includes(kind)||['fly','hover'].includes(actor.movementMode))return {status:'unsupported',corners:null};
  if(actor.column===target.column&&actor.row===target.row&&!target.rampId&&!Number.isFinite(target.surfaceElevation))return {status:'found',corners:[],cost:0};
  if(passThroughWall(actor,target,kind,window.vttMovementRulesFor?.(actor),wp(),tp()))return {status:'through',corners:[]};
  const s=start(actor,target,kind);
  if(!s.done)expand(s,begin+SYNC_MS);
  let result;
  if(s.goal)result=s.result||(s.result=finish(s,target,s.goal));
  else if(s.done)result={status:'unreachable',corners:null};
  else{schedule(s);result={status:'pending',corners:null};}
  stats.lastMs=performance.now()-begin;stats.lastResult=result.status;return result;
 }
 // A limited comparison excludes doors and drops. The longer search
 // remains available for an unreachable destination or explicit options.
 async function alternative(actor,target,kind='walk',cancelled=()=>false,budget=null){
  if(!actor||!tp()?.route||!['walk','shift'].includes(kind)||['fly','hover'].includes(actor.movementMode))return null;
  if(cancelled()||Number.isFinite(budget)&&heuristic(actor,target)>budget)return null;
  const s=start(actor,target,kind,true,budget);
  const end=performance.now()+8000;
  while(!s.done){
   if(cancelled()||!current(s)||performance.now()>end)return null;
   expand(s,performance.now()+SLICE_MS);
   if(!s.done)await new Promise(resolve=>setTimeout(resolve,0));
  }
  if(!s.goal||cancelled())return null;
  const result=s.result||(s.result=finish(s,target,s.goal));
  if(result.status!=='found')return null;
  const details=[],q=wp()?.question?.(actor,{...target,path:result.corners},details);
  if(q?.kind==='wall'||q?.kind==='climb'||q?.locked||details.some(m=>m.kind==='climb'||m.edge.secret||m.edge.locked))return null;
  const doors=[...new Set(details.filter(m=>m.kind==='door').map(m=>m.edge.id))];
  return {...result,doors,stairs:s.goal.hops>0};
 }
 // Warm the step cache around a token in idle time (cheapest squares first),
 // so the first drag after picking it up rarely waits for the search.
 let warming=null;
 const idle=window.requestIdleCallback?fn=>requestIdleCallback(fn,{timeout:250}):fn=>setTimeout(()=>fn({timeRemaining:()=>8}),30);
 function warm(actor,radius=12,kind='walk'){
  if(!actor||!tp()?.route||['fly','hover'].includes(actor.movementMode))return;
  buildGeometry();const scope=inputs(actor,kind),key=scope.origin+'#'+radius;
  if(warming?.geometry===geometry&&warming.key===key)return;
  const root={ghost:slim(actor),cost:0,hops:0};warming={key,actor,kind,geometry,...scope,open:new Heap(),seen:new Set([stateKey(root.ghost,0)])};warming.open.push({key:0,node:root});
  const job=warming;
  const run=deadline=>{
   if(warming!==job||!current(job))return;
   if(pending){idle(run);return;}
   const until=performance.now()+Math.min(4,Math.max(1,deadline.timeRemaining()));
   while(job.open.size&&performance.now()<until){const {node}=job.open.pop();if(node.cost>=radius)continue;
    for(const [dx,dy] of DIRS){const edge=step(job,node.ghost,dx,dy);if(!edge)continue;const hops=node.hops+(edge.stairHop?1:0);if(hops>1)continue;const k=stateKey(edge.ghost,hops);if(job.seen.has(k))continue;job.seen.add(k);const child={ghost:edge.ghost,cost:node.cost+edge.cost,hops};job.open.push({key:child.cost,node:child});}}
   if(job.open.size)idle(run);};
  idle(run);
 }
 // A preview may contain multiple waypoints. Cancel at the start of
 // a new preview, never between the legs of the same preview.
 function cancelPreview(){pending=null;if(timer)cancelAnimationFrame(timer);timer=0;}
 function reset(){searches.clear();warming=null;geometry=null;cancelPreview();}
 return {plan,alternative,warm,cancelPreview,reset,stats:()=>{const last=[...searches.values()].at(-1);return {...stats,cachedSteps:geometry?.edgeCache.size||0,expandedThisSearch:last?.expanded||0,searchDone:!!last?.done};}};
}
