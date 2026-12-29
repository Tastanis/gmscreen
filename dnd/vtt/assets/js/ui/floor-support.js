import {rampHeight} from './imported-ramps.mjs';
import {floorElevations} from '../state/normalize/floor-elevation.js';
import {diagonalSheet,joinedSheet,linkedSurfaces} from './surface-links.mjs';
export const FLOOR_GROUND_CLEARANCE = .125;

// Shared by the power roll before a floor breaks and the confirmed drop
// afterwards. A creature must lose its entire footprint's support.
export function floorFallers(design, names, placements, levels = null) {
  const byPlate = new Map();
  for (const name of names) {
    const at = String(name).lastIndexOf('@');
    if (at < 1) continue;
    const plate = name.slice(0, at);
    if (!byPlate.has(plate)) byPlate.set(plate, new Set());
    byPlate.get(plate).add(name.slice(at + 1));
  }
  const result = [];
  for (const placement of placements) {
    // Use the same contact before a break and when the confirmed holes arrive.
    const lost = brokenFooting(placement, byPlate, design, levels);
    if (!lost || !Number.isFinite(lost.height)) continue;
    const plate = design.roofs.find(item => item.id === lost.id);
    const broken = [...new Set([...(plate.broken || []), ...byPlate.get(lost.id)])];
    result.push({ placement, height: lost.height, surfaceId: lost.id, holes: broken.map(key => {
      const [column, row] = key.split(',').map(Number);
      return { column, row, width: 1, height: 1 };
    }) });
  }
  return result;
}
const supportLevels=mapLevels=>new Map([{id:'level-0',cutouts:[]},...(mapLevels?.levels||[])].map(l=>[l.id,l]));
const surfaceBounds=s=>({left:Math.min(...s.points.map(p=>p.x)),right:Math.max(...s.points.map(p=>p.x)),top:Math.min(...s.points.map(p=>p.y)),bottom:Math.max(...s.points.map(p=>p.y))});
const touchingSurfaces=(first,second)=>{const a=surfaceBounds(first),b=surfaceBounds(second);return !(b.left>a.right+1e-7||a.left>b.right+1e-7||b.top>a.bottom+1e-7||a.top>b.bottom+1e-7);};
// Same positive-area polygon support contract as FloorSupport.php.
const bands=(ring,x)=>{const ys=[];for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a.x>x)!==(b.x>x))ys.push(a.y+(x-a.x)*(b.y-a.y)/(b.x-a.x));}ys.sort((a,b)=>a-b);const result=[];for(let i=0;i+1<ys.length;i+=2)result.push([ys[i],ys[i+1]]);return result;};
// A plate as rectangles [left,top,right,bottom] side by side, its holes left out, when every side of its outline and
// of its holes runs along x or y; null when one does not. Kept with the plate, and worked out again when a corner of
// its outline has moved or its holes are another list.
const boxLists=new WeakMap();
const alongGrid=ring=>ring.length>2&&ring.every((q,i)=>{const n=ring[(i+1)%ring.length];return Number.isFinite(q.x)&&Number.isFinite(q.y)&&(q.x===n.x||q.y===n.y);});
function plateBoxes(surface,outer){
 const holes=surface.holes||[],kept=boxLists.get(surface);
 if(kept&&kept.holes===surface.holes&&kept.count===holes.length&&kept.at.length===outer.length*2&&outer.every((q,i)=>q.x===kept.at[i*2]&&q.y===kept.at[i*2+1]))return kept;
 const at=[];for(const q of outer)at.push(q.x,q.y);
 let boxes=null;
 if(alongGrid(outer)&&holes.every(alongGrid)){
  boxes=[];const xs=[...new Set([outer,...holes].flatMap(ring=>ring.map(q=>q.x)))].sort((m,n)=>m-n);
  for(let i=1;i<xs.length;i++){
   const x=(xs[i-1]+xs[i])/2,blocked=holes.flatMap(h=>bands(h,x)).sort((m,n)=>m[0]-n[0]);
   for(const [top,bottom] of bands(outer,x)){let cursor=top;
    for(const [c,d] of blocked){if(d<=cursor)continue;if(c>=bottom)break;if(c>cursor)boxes.push([xs[i-1],cursor,xs[i],c]);cursor=Math.max(cursor,d);}
    if(bottom>cursor)boxes.push([xs[i-1],cursor,xs[i],bottom]);
   }
  }
 }
 const made={at,holes:surface.holes,count:holes.length,boxes,last:0};boxLists.set(surface,made);return made;
}
// A floor's cut-outs, laid out once for a list seen a second time: which are near a square, and the sides of all of
// them in order. A floor of 140 cut-outs had every one read twice for every square asked about.
const CUT_BLOCK=4,CUT_SPREAD=400,cutLists=new WeakMap();
function cutIndex(cuts){
 const kept=cutLists.get(cuts);
 if(kept===undefined){cutLists.set(cuts,null);return null;}
 if(kept&&kept.length===cuts.length)return kept.usable?kept:null;
 const blocks=new Map(),wide=[],edges=[];let usable=true;
 cuts.forEach((c,i)=>{
  const a=Math.floor(c.column/CUT_BLOCK),b=Math.floor((c.column+c.width)/CUT_BLOCK),d=Math.floor(c.row/CUT_BLOCK),e=Math.floor((c.row+c.height)/CUT_BLOCK);
  if(!Number.isFinite(a+b+d+e)){usable=false;return;}
  edges.push(c.column,c.column+c.width);
  if((b-a+1)*(e-d+1)>CUT_SPREAD){wide.push(i);return;}
  for(let x=a;x<=b;x++)for(let y=d;y<=e;y++){const key=x+','+y;let list=blocks.get(key);if(!list)blocks.set(key,list=[]);list.push(i);}
 });
 edges.sort((m,n)=>m-n);
 const index={length:cuts.length,usable,
  near(left,right,top,bottom){
   const a=Math.floor(left/CUT_BLOCK),b=Math.floor(right/CUT_BLOCK),d=Math.floor(top/CUT_BLOCK),e=Math.floor(bottom/CUT_BLOCK);
   const hit=c=>c.column<right&&c.column+c.width>left&&c.row<bottom&&c.row+c.height>top;
   if(!Number.isFinite(a+b+d+e)||(b-a+1)*(e-d+1)>CUT_SPREAD)return cuts.filter(hit);
   let picked;
   if(a===b&&d===e&&!wide.length)picked=blocks.get(a+','+d)||[];
   else{const all=new Set(wide);for(let x=a;x<=b;x++)for(let y=d;y<=e;y++)for(const i of blocks.get(x+','+y)||[])all.add(i);picked=[...all].sort((m,n)=>m-n);}
   const out=[];for(const i of picked)if(hit(cuts[i]))out.push(cuts[i]);return out;
  },
  // Every side of a cut-out that falls strictly between the square's sides, as the plain loop gives them.
  sides(left,right,into){let lo=0,hi=edges.length;while(lo<hi){const mid=(lo+hi)>>1;if(edges[mid]>left)hi=mid;else lo=mid+1;}for(let i=lo;i<edges.length&&edges[i]<right;i++)into.push(edges[i]);},
 };
 cutLists.set(cuts,index);return index.usable?index:null;
}
export function intersectsFloor(p,surface,cuts=[]){
 const left=p.column,right=left+(p.width||1),top=p.row,bottom=top+(p.height||1),outer=surface.points||[];
 if(outer.length<3)return false;
 // A square that does not overlap the outline's bounds by a positive area
 // cannot overlap the floor, which is what the strip test below answers too.
 let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 for(const q of outer){if(q.x<minX)minX=q.x;if(q.x>maxX)maxX=q.x;if(q.y<minY)minY=q.y;if(q.y>maxY)maxY=q.y;}
 if(Math.min(right,maxX)-Math.max(left,minX)<=1e-7||Math.min(bottom,maxY)-Math.max(top,minY)<=1e-7)return false;
 // Only a cut-out that reaches the token's own square can take floor from under it, so only those are laid out
 // as holes. A cut-out elsewhere used to do one thing here: its two sides, where they fall between the square's
 // sides, split the square into the strips it is judged in. They still do (FloorSupport::nearbyCuts keeps the same
 // two things apart). A floor with a hundred cut-outs was laying every one of them over every square asked about.
 const index=cuts.length>7?cutIndex(cuts):null;
 const near=index?index.near(left,right,top,bottom):cuts.filter(c=>c.column<right&&c.column+c.width>left&&c.row<bottom&&c.row+c.height>top);
 // A plate whose sides, and its holes' sides, all run along the grid's directions, with no cut-out at the square, is a
 // few rectangles side by side (plateBoxes): the square is on it when it overlaps one of them by a positive area,
 // which is what the strips below would find. Most plates of a built map are these, and a push asks this of the
 // plate under it at every eighth of a square (December 6, 2026).
 // The rectangle that answered last is tried first: a walk asks about one place after the next.
 if(!near.length){const kept=plateBoxes(surface,outer),boxes=kept.boxes;if(boxes){
  const on=box=>Math.min(right,box[2])-Math.max(left,box[0])>1e-7&&Math.min(bottom,box[3])-Math.max(top,box[1])>1e-7;
  if(kept.last<boxes.length&&on(boxes[kept.last]))return true;
  for(let i=0;i<boxes.length;i++)if(on(boxes[i])){kept.last=i;return true;}
  return false;}}
 const holes=[...(surface.holes||[]),...near.map(c=>[{x:c.column,y:c.row},{x:c.column+c.width,y:c.row},{x:c.column+c.width,y:c.row+c.height},{x:c.column,y:c.row+c.height}])];
 const xs=[left,right],edges=[];
 if(near.length<cuts.length){if(index)index.sides(left,right,xs);else for(const c of cuts){const a=c.column,b=c.column+c.width;if(a>left&&a<right)xs.push(a);if(b>left&&b<right)xs.push(b);}}
 for(const ring of [outer,...holes])for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];if(Math.max(a.x,b.x)>left&&Math.min(a.x,b.x)<right&&Math.max(a.y,b.y)>top&&Math.min(a.y,b.y)<bottom)edges.push([a,b]);if(a.x>left&&a.x<right)xs.push(a.x);
  for(const y of [top,bottom])if((a.y>y)!==(b.y>y)){const x=a.x+(y-a.y)*(b.x-a.x)/(b.y-a.y);if(x>left&&x<right)xs.push(x);}
 }
 for(let i=0;i<edges.length;i++)for(let j=i+1;j<edges.length;j++){
  const [a,b]=edges[i],[c,d]=edges[j],vx=b.x-a.x,vy=b.y-a.y,wx=d.x-c.x,wy=d.y-c.y,den=vx*wy-vy*wx;if(Math.abs(den)<1e-12)continue;
  const t=((c.x-a.x)*wy-(c.y-a.y)*wx)/den,u=((c.x-a.x)*vy-(c.y-a.y)*vx)/den;
  if(t>=0&&t<=1&&u>=0&&u<=1){const x=a.x+t*vx;if(x>left&&x<right)xs.push(x);}
 }
 xs.sort((a,b)=>a-b);
 for(let i=1;i<xs.length;i++){
  if(xs[i]-xs[i-1]<=1e-7)continue;const x=(xs[i]+xs[i-1])/2,blocked=holes.flatMap(h=>bands(h,x)).sort((a,b)=>a[0]-b[0]);
  for(const [a,b] of bands(outer,x)){let cursor=Math.max(top,a);const end=Math.min(bottom,b);if(end-cursor<=1e-7)continue;
   for(const [c,d] of blocked){if(d<=cursor)continue;if(c>cursor+1e-7)return true;cursor=Math.max(cursor,d);if(cursor>=end-1e-7)break;}if(end-cursor>1e-7)return true;
  }
 }
 return false;
}
// The plates that could lie under a square: those whose outline's bounds reach the block of squares it is in, in the
// order the list has them. A plate left out cannot overlap the square (intersectsFloor would say no at its bounds), so
// asking only these gives the answers asking all of them did. A manor of 489 floor plates was having every plate
// looked at for every eighth of a square of every push tried (Brandon, December 6, 2026: a push of ten squares "takes
// several seconds ... it basically freezes"). Kept for a list the second time it is seen, so a list made for one
// question costs nothing more; a list is a new one whenever the walls change (wall-prototype's activeModel).
const NEAR_BLOCK=4,NEAR_SPREAD=400,nearLists=new WeakMap();
function nearIndex(surfaces){
 const kept=nearLists.get(surfaces);
 if(kept===undefined){nearLists.set(surfaces,null);return null;}
 if(kept&&kept.length===surfaces.length)return kept;
 const blocks=new Map(),wide=[];
 surfaces.forEach((s,i)=>{
  const points=s?.points;if(!Array.isArray(points)||points.length<3)return;
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(const q of points){if(q.x<minX)minX=q.x;if(q.x>maxX)maxX=q.x;if(q.y<minY)minY=q.y;if(q.y>maxY)maxY=q.y;}
  const a=Math.floor(minX/NEAR_BLOCK),b=Math.floor(maxX/NEAR_BLOCK),c=Math.floor(minY/NEAR_BLOCK),d=Math.floor(maxY/NEAR_BLOCK);
  if(!Number.isFinite(a+b+c+d)||(b-a+1)*(d-c+1)>NEAR_SPREAD){wide.push(i);return;}
  for(let x=a;x<=b;x++)for(let y=c;y<=d;y++){const key=x+','+y;let list=blocks.get(key);if(!list)blocks.set(key,list=[]);list.push(i);}
 });
 const index={length:surfaces.length,blocks,wide,asked:new Map(),kinds:new Map()};nearLists.set(surfaces,index);return index;
}
/** The plates of `surfaces` that could overlap this token's square, in the list's own order. */
export function platesNear(surfaces,p){
 const index=nearIndex(surfaces);if(!index)return surfaces;
 const a=Math.floor(p.column/NEAR_BLOCK),b=Math.floor((p.column+(p.width||1))/NEAR_BLOCK),c=Math.floor(p.row/NEAR_BLOCK),d=Math.floor((p.row+(p.height||1))/NEAR_BLOCK);
 if(!Number.isFinite(a+b+c+d)||(b-a+1)*(d-c+1)>NEAR_SPREAD)return surfaces;
 const key=a+','+b+','+c+','+d;let near=index.asked.get(key);if(near)return near;
 const picked=new Set(index.wide);
 for(let x=a;x<=b;x++)for(let y=c;y<=d;y++)for(const i of index.blocks.get(x+','+y)||[])picked.add(i);
 near=[...picked].sort((m,n)=>m-n).map(i=>surfaces[i]);
 if(index.asked.size>4096)index.asked.clear();
 index.asked.set(key,near);return near;
}
// A freshly placed token can have an assigned level but no saved panel.
// Use only a unique real contact at its current height and on its own
// visible level. Do not use a display name to infer ground or a route.
export function viewFooting(actor,z,surfaces,levels) {
 if(!actor||!surfaces?.length||!Number.isFinite(z)||actor._floorTraversal||
    actor.movementMode==='fly'||actor.movementMode==='hover')return null;
 const id=actor.levelId||'level-0',level=levels?.find(l=>l.id===id);
 if(id!=='level-0'&&(!level||level.hidden||level.visible===false))return null;
 if(!actor._supportSurfaceId&&id==='level-0')return null;
 let result=null;
 for(const s of platesNear(surfaces,actor)){
  if(s.levelId!==id||s.kind!=='floor'||s.boxTop||s.templateCube||
     (actor._supportSurfaceId&&actor._supportSurfaceId!==s.id)||
     Math.abs(s.height-z)>.0001||!intersectsFloor(actor,s,level?.cutouts||[]))continue;
  if(result)return null;
  result=s;
 }
 return result;
}

// Two different native plates can both support a mover straddling a seam.
// Do not conflate object tops, stairs, holes, or close but distinct heights.
export function sameFloorContact(placement,a,b,cuts=[]){
 return !!a&&!!b&&a.levelId===b.levelId&&a.levelId===placement.levelId&&Math.abs(a.height-b.height)<.01
  &&[a,b].every(s=>s.kind==='floor'&&!s.boxTop&&!s.templateCube&&intersectsFloor(placement,s,cuts));
}
// A wide mover may straddle a gap in a ground-level floor. The ray can
// hit terrain in that gap while the footprint stands on a real floor.
export function groundSeamContact(p,picked,s,cuts=[]){
 return !!p && !p._floorTraversal && (p.width>1||p.height>1)
  && picked.levelId==='level-0' && !picked.rampId && !picked.surfaceId
  && !!s && s.kind==='floor' && !s.templateCube && !s.boxTop
  && s.id===p._supportSurfaceId && s.levelId===p.levelId
  && Math.abs(s.height-picked.surfaceElevation)<=FLOOR_GROUND_CLEARANCE
  && intersectsFloor(p,s,cuts);
}
export function floorSupported(p,surfaces,cuts=[]){
 // Which kind holds this floor up is asked of every plate; which plate is under the square, of the near ones.
 const level=p.levelId||'level-0',index=nearIndex(surfaces);
 if(index){
  let kind=index.kinds.get(level);
  if(kind===undefined){const own=surfaces.filter(s=>!s.templateCube&&!s.boxTop&&(s.levelId||'level-0')===level);kind=own.some(s=>s.kind==='floor')?'floor':own.some(s=>(s.kind||'roof')==='roof')?'roof':null;index.kinds.set(level,kind);}
  if(kind===null)return null;
  return platesNear(surfaces,p).some(s=>!s.templateCube&&!s.boxTop&&(s.levelId||'level-0')===level&&(kind==='floor'?s.kind==='floor':(s.kind||'roof')==='roof')&&intersectsFloor(p,s,cuts));
 }
 const matching=surfaces.filter(s=>!s.templateCube&&!s.boxTop&&(s.levelId||'level-0')===(p.levelId||'level-0'));
 let floors=matching.filter(s=>s.kind==='floor');
 if(!floors.length)floors=matching.filter(s=>(s.kind||'roof')==='roof');
 if(!floors.length)return null;
 return floors.some(s=>(s.levelId||'level-0')===(p.levelId||'level-0')&&intersectsFloor(p,s,cuts));
}

// Match FloorSupport::terrainContact: a nearly flush imported surface, not a stair.
// `below`: how far under the ground a plate may sit and still count. Walking passes a tenth of a
// square, so a walker standing level with a deck it overlaps is on it (paired with FloorSupport.php).
export function terrainFloorContact(p,surfaces,mapLevels,ground,below=0){
 const levels=supportLevels(mapLevels);let best=null;
 for(const surface of platesNear(surfaces,p)){const level=levels.get(surface.levelId),height=surface.height;
  if(surface.kind!=='floor'||!level||level.hidden||height<ground-below-1e-6||height>ground+FLOOR_GROUND_CLEARANCE+1e-6)continue;
  if(intersectsFloor(p,surface,level.cutouts||[])&&(!best||height>best.height))best=surface;
 }
 return best;
}

export function resolveSupportSurfaces(model={}){
 const surfaces=linkedSurfaces(model.roofs||[]);if(surfaces.every(s=>s.points&&!s.broken?.length))return surfaces;
 const nodes=new Map((model.nodes||[]).map(n=>[n.id,n]));
 return surfaces.map(s=>withBrokenHoles(s.points?s:{...s,points:(s.nodes||[]).map(id=>nodes.get(id)).filter(Boolean)}));
}
// Breakable floor plates (plan part 4, Brandon, November 8 and 11, 2026; FloorSupport.php): a plate's broken squares,
// "col,row", are holes in it for standing, walking and landing. The holed copy is kept per plate object.
export const SQUARE_KEY=/^-?\d{1,6},-?\d{1,6}$/;
const holed=new WeakMap();
export function withBrokenHoles(s){
 if(!Array.isArray(s?.broken)||!s.broken.length)return s;
 const kept=holed.get(s);if(kept?.broken===s.broken)return kept;
 const holes=[...(s.holes||[])];
 for(const key of s.broken)if(typeof key==='string'&&SQUARE_KEY.test(key)){const [c,r]=key.split(',').map(Number);holes.push([{x:c,y:r},{x:c+1,y:r},{x:c+1,y:r+1},{x:c,y:r+1}]);}
 const out={...s,holes};holed.set(s,out);return out;
}

// Stepping onto a floor plate (a walkway, a deck, a bridge). A walker with no plate under it is on
// a plate as soon as its square is over any of the plate and the plate's top is within PLATE_REACH
// of where the walker stands, up or down.
//
// It used to be within a tenth of a square, and only at the moment the two first touched. Where the
// walker stands is the ground under its centre: at a bridge head the bank a square to the side is
// often a quarter of a square lower than the deck, and a big token's centre is still on the stair
// below the landing. So a diagonal step onto a bridge, or a size 2 walker at the top of a stair,
// missed the plate and went on along the ground UNDER it, a drop of squares through what looked
// like a hair's gap. A plate less than a square above a walker's feet cannot be walked under, so
// within half a square the only true answer is "on it"; and a walker that somehow stands with a
// plate at its feet is put on it by its next step, not left under it for good.
// Once on a plate a walker keeps it while any of its square is still over it, as before.
// Template cubes keep their own rule (first touch, a tenth of a square, or a touching cube).
export const PLATE_REACH=.5;
// The top of a low box (low-boxes.mjs) is stepped up onto, and down off, from a square and a half away: a box a
// square high whose base is up to half a square above his feet (BOX_FOOT in wall-properties.mjs). Leaving a box he
// steps up onto a plate no further than onto any plate.
// `enter` false asks where a mover is while its move is still being judged: it is not up on a box until the
// box's walls have let it in, so it steps onto no box top that stands above it (one it starts on, it keeps).
export const BOX_REACH=1.5;
// A box set climbable (wall-properties.mjs) is of any height: it is stepped onto when its base is no more than this
// above his feet. Stepping off one that is taller than BOX_REACH is a drop, and the fall rule lands him.
export const BOX_FOOT=.5;
// A climbable thing is got up onto when its base is no higher above his feet than his body: once he has said yes he
// is on its top, never inside it. Paired with FloorSupport::CLIMB_FOOT.
export const CLIMB_FOOT=1;
// Paired with FloorSupport::walkContact.
export function createFloorContactWalker(from,surfaces,mapLevels,terrain,enter=true,catchStep=false){
 if(['fly','hover'].includes(from.movementMode)||from._floorTraversal)return null;
 const levels=supportLevels(mapLevels);
 // Which plates are floors of a level in play is the same for every walk over the same list while the same levels
 // are hidden: read once for a list seen before (a push starts a walk for every place it asks about).
 const shown=[...levels.values()].map(l=>l.id+(l.hidden?'!':'')).join('|'),known=nearIndex(surfaces);
 let picked=known?.walk;
 if(!picked||picked.shown!==shown){const all=surfaces.filter(s=>(s.kind==='floor'||s.templateCube)&&levels.has(s.levelId)&&!levels.get(s.levelId).hidden);picked={shown,floors:all,boxes:all.filter(s=>s.boxTop)};if(known)known.walk=picked;}
 const floors=picked.floors;
 if(!floors.length)return null;
 const overlap=(p,s)=>intersectsFloor(p,s,levels.get(s.levelId).cutouts||[]),boxes=picked.boxes;
 // The floors that could be under a square (platesNear): the same plates, in the same order, as `floors` has there.
 const isFloor=s=>(s.kind==='floor'||s.templateCube)&&levels.has(s.levelId)&&!levels.get(s.levelId).hidden;
 const floorsNear=p=>{const near=platesNear(surfaces,p);return near===surfaces?floors:near.filter(isFloor);};
 const under=floorsNear(from);
 let support=under.find(s=>from._supportSurfaceId&&from._supportSurfaceId===s.id&&overlap(from,s));
 if(!support&&(from.levelId||'level-0')!=='level-0'){
  const z=floorElevations(mapLevels).get(from.levelId)??0;
  let delta=Infinity;
  for(const s of under)if(!s.templateCube&&!s.boxTop&&s.kind==='floor'&&from.levelId===s.levelId&&
      Math.abs(s.height-z)<delta&&overlap(from,s)){support=s;delta=Math.abs(s.height-z);}
 }
 support??=terrainFloorContact(from,under,mapLevels,terrain(from),.1);
 let previous=from;
 return {
  step(p){
   const height=support?.height??terrain(previous);
   // A low box is stepped up onto from whatever he stands on, plate or ground: its walls have let him in.
   const box=enter&&boxes.length?boxes.find(s=>s!==support&&s.height>height+1e-6&&(s.climbable?s.base-height<=CLIMB_FOOT+1e-6:s.height-height<=BOX_REACH+1e-6)&&overlap(p,s)):null;
   if(box){support=box;previous=p;return support;}
   if(!support||!overlap(p,support)){
    const prior=support;
    support=null;
    // The same test as ever, cheapest part first: a plate at another height is ruled out by its
    // number before its outline is laid over the token's square. Paired with FloorSupport::walkContact.
    let ground=null;
    const near=floorsNear(p);
    if(prior?.walkGroup)for(const s of near){
     if(s.walkGroup!==prior.walkGroup||Math.abs(s.height-height)>BOX_REACH+1e-6||
        s.height<(ground??=terrain(p))-.1-1e-6||!overlap(p,s))continue;
     if(joinedSheet(prior,s,previous,p,overlap)||
        diagonalSheet(prior,s,previous,p,overlap,floorsNear,BOX_REACH)){support=s;break;}
    }
    if(!support)for(const s of near){
     const cube=Boolean(s.templateCube||prior?.templateCube);
     const down=BOX_REACH;
     if((s.boxTop?(s.height>height?(s.climbable?s.base-height>CLIMB_FOOT+1e-6:s.height-height>BOX_REACH+1e-6):height-s.height>down+1e-6):prior?.boxTop?s.height-height>PLATE_REACH+1e-6||height-s.height>down+1e-6:Math.abs(s.height-height)>(cube?.1:PLATE_REACH)+1e-6)||(support&&s.height<=support.height)||(!enter&&s.boxTop&&s.height>height+1e-6))continue;
     if(s.height<(ground??=terrain(p))-.1-1e-6||!overlap(p,s))continue;
     if(!cube||!overlap(previous,s)||(prior&&touchingSurfaces(prior,s)))support=s;
    }
    // A shallow step down can end on a real lower roof panel, including
    // one reached diagonally. This is a downward landing only. Never
    // borrow another storey or enlarge the normal reach upward.
    if(!support&&catchStep&&prior?.kind==='floor'&&!prior.templateCube&&
        height-(ground??=terrain(p))>BOX_REACH+1e-6){
     for(const s of near){
      if(s.height>height+1e-6||height-s.height>BOX_REACH+1e-6||s.height<ground-1e-6||
         (support&&s.height<=support.height)||!overlap(p,s))continue;
      support=s;
     }
    }
   }
   previous=p;return support;
  },
  get support(){return support;},
  // Where a walk stands, to go on from there another time (createLineWalk).
  get state(){return [support,previous];},
  restore(state){support=state[0];previous=state[1];},
 };
}
// One straight line out from `from`, walked once however many places along it are asked about. A push asks what the
// mover stands on at dozens of places along its line for every square it tries, and each asking used to walk the
// line again from its start (walkFloorContact): a size 3 creature on a manor's upper floor took 3.6 seconds to be
// offered the squares of a push of ten (Brandon, December 6, 2026: "isn't there a smarter way"). The line is walked
// in eighths of a square from the start and what the walker stood on at each is kept; a place asked about is the
// last kept eighth before it and one step more. `supportAt(at)` answers as walkFloorContact(from,at,[],...) does.
export function createLineWalk(from,surfaces,mapLevels,terrain,enter=true){
 let ray=null,walker=null,kept=null;
 return function supportAt(at){
  const dx=at.column-from.column,dy=at.row-from.row,run=Math.max(Math.abs(dx),Math.abs(dy));
  if(!(run>1e-9)||!Number.isFinite(run))return walkFloorContact(from,at,[],surfaces,mapLevels,terrain,enter);
  const ux=dx/run,uy=dy/run;
  if(!ray||Math.abs(ux-ray[0])>1e-9||Math.abs(uy-ray[1])>1e-9){ray=[ux,uy];walker=createFloorContactWalker(from,surfaces,mapLevels,terrain,enter);kept=walker?[walker.state]:null;}
  if(!walker)return null;
  const last=Math.min(8192,Math.floor(run*8+1e-9));
  if(kept.length<=last){walker.restore(kept[kept.length-1]);for(let i=kept.length;i<=last;i++){walker.step({...from,column:from.column+ux*i/8,row:from.row+uy*i/8});kept[i]=walker.state;}}
  walker.restore(kept[last]);
  if(run-last/8>1e-9)walker.step({...from,column:at.column,row:at.row});
  return walker.support;
 };
}
export function walkFloorContact(from,to,path,surfaces,mapLevels,terrain,enter=true,catchStep=false){
 const walker=createFloorContactWalker(from,surfaces,mapLevels,terrain,enter,catchStep);
 if(!walker)return null;
 let previous=from;
 for(const end of [...path,to]){
  const start=previous,dx=end.column-start.column,dy=end.row-start.row,steps=Math.max(1,Math.min(8192,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))*8)));
  for(let i=1;i<=steps;i++){
   const p={...from,column:start.column+dx*i/steps,row:start.row+dy*i/steps};
   walker.step(p);previous=p;
  }
 }
 return walker.support;
}

// A retained cube can step down to a touching cube; terrain never grants a climb.
// Paired with FloorSupport::cubeStepDown; fall consequences remain server-owned.
/**
 * The height a creature coming down over this square from `altitude` would land at: the highest
 * surface under it that is not above it, on any floor a viewer may see, or `ground` when there is
 * none. Used to draw an offered square on the ledge or island a pushed creature would land on,
 * not on the ground far beneath it. Paired with the plates part of FloorSupport::landing.
 */
export function landingSurfaceHeight(p,surfaces,mapLevels,altitude,ground){
 const levels=supportLevels(mapLevels);let best=ground;
 for(const s of surfaces){
  const level=levels.get(s.levelId||'level-0');
  if(!level||level.hidden||!(s.height<=altitude+1e-6)||s.height<best-1e-6)continue;
  if(intersectsFloor(p,s,level.cutouts||[]))best=s.height;
 }
 return best;
}
export function cubeStepDown(from,to,surfaces,mapLevels){
 const levels=supportLevels(mapLevels),overlap=(p,s)=>intersectsFloor(p,s,levels.get(s.levelId)?.cutouts||[]);
 const old=surfaces.find(s=>s.id===from._supportSurfaceId&&s.templateCube&&overlap(from,s));
 if(!old||overlap({...from,...to},old))return null;
 let best=null;
 for(const s of surfaces){
  if(!s.templateCube||s.height>old.height+1e-7||!overlap({...from,...to},s))continue;
  if(!touchingSurfaces(old,s))continue;
  if(!best||s.height>best.height)best=s;
 }
 return best;
}

// A newly placed creature may not have taken its first step yet. Recover
// the old plate only at the actual height of its own level. A creature
// under a damaged bridge, on stairs, or still on solid flooring stays put.
// The editor and the confirmed update can arrive in either order.
export function brokenFooting(actor,byPlate,model,levels){
 if(!actor||actor._floorTraversal||['fly','hover'].includes(actor.movementMode))return null;
 const held=actor._supportSurfaceId,level=actor.levelId||'level-0';
 if(held&&!byPlate.has(held)||!held&&level==='level-0')return null;
 const config=(levels?.levels||[]).find(l=>l.id===level);
 if(config?.hidden)return null;
 const z=held?null:floorElevations(levels).get(level);
 if(!held&&!Number.isFinite(z))return null;
 const l=actor.column,t=actor.row,w=actor.width||1,h=actor.height||1;
 for(const [id,squares] of byPlate){
  if(held&&held!==id)continue;
  const plate=model.roofs?.find(s=>s.id===id&&(s.kind==='floor'||(held&&!s.kind)));
  if(!plate||(!held&&(level!==plate.levelId||Math.abs(plate.height-z)>.125001)))continue;
  let affected=false;
  for(let r=Math.floor(t+1e-7);r<Math.ceil(t+h-1e-7)&&!affected;r++)
   for(let c=Math.floor(l+1e-7);c<Math.ceil(l+w-1e-7);c++)
    if(squares.has(c+','+r)){affected=true;break;}
  if(!affected)continue;
  const old=(plate.broken||[]).filter(key=>!squares.has(key));
  const forState=broken=>resolveSupportSurfaces({nodes:model.nodes,roofs:[{...plate,broken}]})[0];
  const cuts=(levels?.levels||[]).find(f=>f.id===plate.levelId)?.cutouts||[];
  if(!intersectsFloor(actor,forState(old),cuts)||intersectsFloor(actor,forState([...old,...squares]),cuts))continue;
  // If the retained panel vanished, let the server acquire any neighboring
  // support at the same elevation before resolving damage.
  return {id,height:plate.height};
 }
 return null;
}

// The same active stair run as FloorSupport::rampCatch. A painted
// stair, disabled level or climb-only ladder provides no horizontal tread.
export function rampCatch(p,ramps,map,altitude,below) {
 if(!ramps?.length)return null;
 const levels=new Map([['level-0',{stairs:map?.baseStairs||[]}],...(map?.levels||[]).map(l=>[l.id,l])]);
 const x=p.column+(p.width||1)/2,y=p.row+(p.height||1)/2;
 let hit=null;
 for(const r of ramps){
   const a=levels.get(r.fromLevel),b=levels.get(r.toLevel);
   if(!a||!b||a===b||a.hidden||b.hidden||!r.id)continue;
   if(x<=r.left+1e-7||x>=r.right-1e-7||y<=r.top+1e-7||y>=r.bottom-1e-7)continue;
   const run=r.direction==='east'||r.direction==='west'?r.right-r.left:r.bottom-r.top;
   if(!(run>0&&r.height>r.base&&(r.height-r.base)/run<1.5-1e-6))continue;
   const z=rampHeight(r,x,y);
   if(!Number.isFinite(z)||z>altitude+1e-6||z<=below+1e-6)continue;
   if(!a.stairs?.some(s=>s.id===r.id&&s.direction==='up'&&s.linkedLevelId===r.toLevel)||
      !b.stairs?.some(s=>s.id===r.id&&s.direction==='down'&&s.linkedLevelId===r.fromLevel))continue;
   hit={levelId:r.fromLevel,rampId:r.id,height:z,traversal:{stairId:r.id,entry:'red'}};
   below=z;
 }
 return hit;
}
