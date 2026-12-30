import {wallCubeModel, wallTeam, passesWall} from './wall-cubes.js';import {withLowBoxes} from './low-boxes.mjs';
import {forcedTerrainBlocked} from './forced-flight-terrain.js';
import {travelPath} from './travel-height.mjs';
import {shareRoofImages} from './roof-images.mjs';
import {sharedField,saveShared,acknowledgedRevision} from './environment-sync.mjs';
import {rampAt,rampHeight,rampPick,rampGround,rampSupports,rampLanding} from './imported-ramps.mjs';
import './edit-tools.js';
import {connectedWallPath} from './wall-selection.mjs';
import {breakableThings,breakThingsAtHeight,thingAt,toggleBreak,syncHeldSquares,newlyBrokenSquares} from './break-tool.mjs';
import {properties,movementPathBlocked,movementBlocked,lowBarrierOnPath,firstWallMet,wallHeights,liveWalls,isBreakable,isBroken,wallQuestion,fitsHere,headRoomOnPath,wallsMet} from './wall-properties.mjs';
import {createWallEditor} from './wall-editor.mjs';
import {gmVision} from './gm-vision.js';
import {sliceWallModel,wallHeightIntervals,inspectionPlanePoint} from './wall-height-slice.mjs';

import {claimActiveTool,publishActiveTool} from './active-tool.js';
import {emptyWalls,copyWalls,validateWalls,connect,split,merge,removeSelection,nearestOnSegment,blocksSight} from './wall-geometry.mjs';
const $=s=>document.querySelector(s),ns='http://www.w3.org/2000/svg',uid=()=>crypto.randomUUID();
const board=$('#vtt-board-canvas'),surface=$('#vtt-map-surface'),transform=$('#vtt-map-transform');
const button=document.createElement('button');button.className='btn';button.type='button';button.textContent='Walls';button.dataset.action='terrain-walls';button.setAttribute('aria-expanded','false');$('[data-action="terrain-height"]').after(button);
const style=document.createElement('style');style.textContent=`
 [data-action="terrain-walls"]{grid-column:3;grid-row:4}.vtt-board__actions:has([data-action="terrain-walls"]:not([hidden])){width:21.3rem}
 #wall-panel{position:absolute;left:58px;top:12px;width:228px;padding:14px;z-index:90;border:1px solid #777;border-radius:8px;background:var(--panel-bg,#24252b);color:var(--text-color,#eee);box-shadow:0 6px 24px #0007}#wall-panel[hidden]{display:none}
 #wall-panel header{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}#wall-panel .wall-tools{display:grid;grid-template-columns:1fr 1fr;gap:6px}#wall-panel footer{display:flex;gap:6px;margin-top:12px}#wall-panel [aria-pressed=true]{outline:2px solid #d9ba6d;outline-offset:1px}
 `;document.head.append(style);
const panel=document.createElement('aside');panel.id='wall-panel';panel.hidden=true;panel.setAttribute('aria-label','Walls');panel.innerHTML='<header><strong>Walls</strong><button class="btn" type="button" aria-label="Close walls">×</button></header><footer><button class="btn" data-wall-delete disabled>Delete</button><button class="btn" data-wall-undo disabled>Undo</button></footer>';board.parentElement.append(panel);
const snapLabel=document.createElement('label');snapLabel.innerHTML='<input type="checkbox" data-wall-snap> Snap to grid';panel.insertBefore(snapLabel,panel.querySelector('footer'));
const snapInput=snapLabel.querySelector('input');snapInput.checked=localStorage.getItem('wall-half-grid-snap')==='true';snapInput.onchange=()=>localStorage.setItem('wall-half-grid-snap',String(snapInput.checked));
const snapPoint=p=>snapInput.checked?{x:Math.round(p.x*2)/2,y:Math.round(p.y*2)/2}:p;
const repairAll=document.createElement('button');repairAll.className='btn';repairAll.type='button';repairAll.dataset.wallRepairAll='';repairAll.textContent='Repair all broken walls';repairAll.style.cssText='margin-top:8px;width:100%';repairAll.hidden=true;panel.insertBefore(repairAll,panel.querySelector('footer'));
repairAll.onclick=()=>{if(!context?.isGM||!model.segments.some(isBroken))return;cancelDrag();const before=copyWalls(model);for(const edge of model.segments)if(isBroken(edge))delete edge.broken;change(before);};
const editor=createWallEditor({panel,transform,selected:()=>selectedEdges(),model:()=>model,revision:()=>revision,context:()=>context,projected,groundAt,change,render,copyWalls,isBreaking:()=>breaking});
let sharedRevision=-1,savingShared=false,dirtyWhileSaving=false;
let cubeSignature='',cubeInputs=null;
let revision=0;const selectedIds=new Set();let propertiesOpen=false,rangeStart=null,portalSignature='';
const selectedEdges=()=>{synchronizeInspectionHeight();return model.segments.filter(e=>selectedIds.has(e.id));};
let context=null,model=emptyWalls(),key='',history=[],selection=null,anchor=null,hover=null,drag=null,frameSignature='',lookSignature='',storedError=false;
// The GM's viewing height while one redraw is being made. Asking for it walks the board's state,
// and a redraw places some two thousand points, so it is read once for the whole redraw.
let drawHeight;
let inspectionHeight=null,sliceCache=null,sliceRevision=-1,sliceTerrainRevision=-1;
let breaking=false,breakHoverKey=null,breakMode='walls';
// The height the wall lines are drawn for. With the Walls panel open it is the GM's viewing height,
// exactly. With the panel closed the lines are only a faint guide, and the GM's height follows a
// selected token over every dip in the ground, so the lines keep the height they were drawn for
// until the GM's has moved an eighth of a square from it: a token crossing a floor redraws nothing.
const HEIGHT_HOLD=.125;
function heightToShow(){
 const next=context?.isGM?gmVision.height:null;
 return panel.hidden&&!breaking&&next!==null&&inspectionHeight!==null&&Math.abs(next-inspectionHeight)<HEIGHT_HOLD?inspectionHeight:next;
}
function synchronizeInspectionHeight(){
 const next=heightToShow();if(next===inspectionHeight)return false;
 inspectionHeight=next;
 if(drag){const old=drag;model=old.before;revision++;drag=null;if(board.hasPointerCapture(old.pointerId))board.releasePointerCapture(old.pointerId);}
 selectedIds.clear();selection=null;anchor=null;hover=null;rangeStart=null;propertiesOpen=false;sliceCache=null;
 return true;
}
function visibleSlice(){
 const terrainRevision=window.terrainPrototype?.revision||0;
 if(!sliceCache||sliceRevision!==revision||sliceTerrainRevision!==terrainRevision){sliceCache=sliceWallModel(model,inspectionHeight,groundAt);sliceRevision=revision;sliceTerrainRevision=terrainRevision;}
 return sliceCache;
}
const pointNode=id=>model.nodes.find(n=>n.id===id);
function storageKey(c){return JSON.stringify([c.state.boardState.activeSceneId,c.state.boardState.mapUrl]);}
function save(){
 if(storedError)return;if(savingShared){dirtyWhileSaving=true;return;}
 const savingKey=key,savingScene=context.state.boardState.activeSceneId,expected=Math.max(0,sharedRevision),draft=copyWalls(model);
 savingShared=true;dirtyWhileSaving=false;const drops=dropAfterSave;dropAfterSave=[];
 shareRoofImages(draft).then(value=>saveShared('walls',value,expected,savingScene)).then(result=>{
   if(key===savingKey)sharedRevision=acknowledgedRevision(result,'walls')??sharedRevision;
   // Creatures standing on floor squares this edit broke drop, once the map has the holes (board-interactions.js).
   if(drops.length){try{window.vttDropFromBrokenFloor?.(drops,savingScene);}catch(e){console.error(e);}}
 }).catch(e=>{if(key!==savingKey)return;storedError=true;console.error(e);alert('Map edit was not confirmed. Your draft is retained in this tab; reload to recover the shared map.');}).finally(()=>{
   savingShared=false;if(key===savingKey&&dirtyWhileSaving&&!storedError)save();
 });
}

// Breakable floor plates: an object that broke takes the squares it holds up with it, and a mended one puts them back
// (break-tool.mjs); squares broken by this edit drop whoever stands on them after the save.
let dropAfterSave=[];
function change(before){syncHeldSquares(before,model);if(JSON.stringify(before)===JSON.stringify(model))return;dropAfterSave.push(...newlyBrokenSquares(before,model));history.push(before);if(history.length>60)history.shift();save();render();}
// 3D board: walls are edited on the plane at the inspection height (the GM's Height), read from the 3D view.
const board3d=()=>window.vtt3d?.active?window.vtt3d:null;
function planePixel(event){const hit=board3d()?.clientToMap(event.clientX,event.clientY,{plane:context.isGM?(inspectionHeight??gmVision.height):0});return hit?{x:hit.x,y:hit.y}:{x:NaN,y:NaN};}
// Pick radii are in map pixels; on the 3D board they are a fixed share of a square.
function viewScale(){return board3d()?33/(context.view.gridSize||64):context.view.scale;}
function gridPoint(event){const v=context.view,p=planePixel(event);return {x:(p.x-(v.gridOffsets.left||0))/v.gridSize,y:(p.y-(v.gridOffsets.top||0))/v.gridSize};}
function projected(p){const v=context.view;return {x:(v.gridOffsets.left||0)+p.x*v.gridSize,y:(v.gridOffsets.top||0)+p.y*v.gridSize};}
function pointerPixel(event){return planePixel(event);}
function inside(p){const v=context.view,img=$('#vtt-map-image'),x=(v.gridOffsets.left||0)+p.x*v.gridSize,y=(v.gridOffsets.top||0)+p.y*v.gridSize;return x>=v.mapInsets.left&&y>=v.mapInsets.top&&x<=v.mapInsets.left+img.naturalWidth&&y<=v.mapInsets.top+img.naturalHeight;}
function hit(event,{excludeNodes=[],excludeEdges=[]}={}){
 if(synchronizeInspectionHeight())render(true);
 const slice=visibleSlice();
 const p=pointerPixel(event),radius=10/viewScale();let found=null,best=6/viewScale();
 for(const n of model.nodes){if(excludeNodes.includes(n.id)||!slice.nodeIds.has(n.id)&&n.id!==anchor)continue;const q=projected(n),d=Math.hypot(p.x-q.x,p.y-q.y);if(d<best){best=d;found={kind:'node',id:n.id,p:{x:n.x,y:n.y}};}}
 if(found)return found;best=radius;
 for(const {edge:e,a,b,intervals} of slice.segments){if(excludeEdges.includes(e.id))continue;
   for(const [lo,hi] of intervals){const previous=projected({x:a.x+(b.x-a.x)*lo,y:a.y+(b.y-a.y)*lo}),next=projected({x:a.x+(b.x-a.x)*hi,y:a.y+(b.y-a.y)*hi}),q=nearestOnSegment(p,previous,next),d=Math.hypot(q.x-p.x,q.y-p.y);if(d<best){best=d;const u=lo+(hi-lo)*q.t;found={kind:'segment',id:e.id,p:{x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u}};}}
 }
 return found;
}
function materialize(target,p){if(target?.kind==='node')return target.id;if(target?.kind==='segment')return split(model,target.id,target.p,uid(),uid());const id=uid();model.nodes.push({id,x:p.x,y:p.y});return id;}
function cancelDrag(){if(drag){model=drag.before;drag=null;render();}}
function setOpen(open){if(open&&!context?.isGM)return;propertiesOpen=false;rangeStart=null;cancelDrag();anchor=null;hover=null;selection=null;selectedIds.clear();panel.hidden=!open;button.setAttribute('aria-expanded',String(open));if(open){claimActiveTool('walls',()=>setOpen(false));publishActiveTool('walls','Walls');}else publishActiveTool('walls');render();}
button.onclick=()=>setOpen(panel.hidden);panel.querySelector('header button').onclick=()=>{if(propertiesOpen){propertiesOpen=false;render();}else setOpen(false);};

function remove(){if(!context?.isGM)return;if(synchronizeInspectionHeight()){render(true);return;}if(!selection&&!selectedIds.size)return;cancelDrag();const before=copyWalls(model);if(selectedIds.size){for(const id of selectedIds)removeSelection(model,{kind:'segment',id});}else removeSelection(model,selection);selectedIds.clear();selection=null;anchor=null;change(before);}
function undo(){if(!context?.isGM)return;propertiesOpen=false;rangeStart=null;cancelDrag();if(!history.length)return;model=history.pop();selectedIds.clear();selection=null;anchor=null;hover=null;save();render();}
panel.querySelector('[data-wall-delete]').onclick=remove;panel.querySelector('[data-wall-undo]').onclick=undo;
function consume(e){e.preventDefault();e.stopImmediatePropagation();}
board.addEventListener('pointerdown',event=>{
 if(panel.hidden||!context?.isGM||storedError)return;
 if(synchronizeInspectionHeight())render(true);
 if(event.button===2){if(anchor){anchor=null;hover=null;render();}return;}
 if(event.button!==0)return;
 consume(event);const p=snapPoint(gridPoint(event)),target=hit(event);if(!inside(p)&&!target)return;
 // An unfinished segment takes priority over selection. Ctrl bypasses linking.
 if(anchor||!target||event.ctrlKey){
  propertiesOpen=false;selectedIds.clear();rangeStart=null;const before=copyWalls(model),snap=!event.ctrlKey&&target?.kind==='node'?target:null,id=materialize(snap,p);
  if(anchor){if(id===anchor)return;const edgeId=uid();connect(model,anchor,id,edgeId);const edge=model.segments.find(e=>e.id===edgeId);
   // A new wall must occupy the plane being edited. Existing edges are untouched.
   if(edge&&!wallHeightIntervals(edge,pointNode(edge.a),pointNode(edge.b),inspectionHeight,groundAt).length)Object.assign(edge,{baseMode:'fixed',base:inspectionHeight});
   anchor=event.shiftKey?id:null;}else anchor=id;
  selection=anchor?{kind:'node',id}:null;hover=null;change(before);render();return;
 }
 selection={kind:target.kind,id:target.id};
 if(target.kind==='segment'){
  if(event.shiftKey){if(!rangeStart)rangeStart=[...selectedIds][0]||target.id;selectedIds.add(target.id);}
  else if(!selectedIds.has(target.id)){selectedIds.clear();selectedIds.add(target.id);rangeStart=target.id;propertiesOpen=false;}
 }else{selectedIds.clear();rangeStart=null;propertiesOpen=false;}
 const ids=selection.kind==='node'?[selection.id]:[...new Set(selectedEdges().flatMap(e=>[e.a,e.b]))];
 drag={before:copyWalls(model),start:p,ids,pointerId:event.pointerId,moved:false};board.setPointerCapture(event.pointerId);render();
},true);
board.addEventListener('pointermove',event=>{
 if(panel.hidden||!context?.isGM||(event.buttons&2))return;
 if(synchronizeInspectionHeight()){render(true);return;}
 if(drag){consume(event);const p=gridPoint(event),dx=p.x-drag.start.x,dy=p.y-drag.start.y;
  if(!drag.moved&&Math.hypot(dx,dy)*context.view.gridSize*viewScale()<3)return;
  drag.moved=true;const moved=drag.ids.map(id=>{const old=drag.before.nodes.find(n=>n.id===id);return {id,...(selection.kind==='node'?snapPoint({x:old.x+dx,y:old.y+dy}):{x:old.x+dx,y:old.y+dy})};});if(moved.some(p=>!inside(p)))return;
  for(const n of moved)Object.assign(pointNode(n.id),n);
  const near=!event.ctrlKey&&selection.kind==='node'?hit(event,{excludeNodes:drag.ids,excludeEdges:model.segments.map(e=>e.id)}):null;hover=near?.kind==='node'?near:null;render();
 }else if(anchor){const near=!event.ctrlKey?hit(event):null;hover=near?.kind==='node'?near:{p:snapPoint(gridPoint(event))};render();}
},true);
board.addEventListener('pointerup',event=>{
 if(synchronizeInspectionHeight()){render(true);return;}
 if(event.button!==0||!drag)return;consume(event);const completed=drag;
 if(completed.moved&&selection.kind==='node'&&!event.ctrlKey){const near=hit(event,{excludeNodes:drag.ids,excludeEdges:model.segments.map(e=>e.id)});if(near?.kind==='node'){merge(model,selection.id,near.id);selection={kind:'node',id:near.id};}}
 drag=null;hover=null;if(board.hasPointerCapture(event.pointerId))board.releasePointerCapture(event.pointerId);change(completed.before);render();
},true);
board.addEventListener('dblclick',event=>{
 if(panel.hidden||!context?.isGM||storedError||event.button!==0)return;const target=hit(event);if(target?.kind!=='segment')return;consume(event);anchor=null;hover=null;
 if(event.shiftKey){const first=rangeStart||[...selectedIds][0],visible=new Set(visibleSlice().segments.map(s=>s.edge.id));for(const id of connectedWallPath(model,first,target.id))if(visible.has(id))selectedIds.add(id);}
 else{if(!selectedIds.has(target.id)){selectedIds.clear();selectedIds.add(target.id);}propertiesOpen=true;}
 selection={kind:'segment',id:target.id};render();
},true);
board.addEventListener('pointercancel',cancelDrag,true);board.addEventListener('lostpointercapture',cancelDrag,true);window.addEventListener('blur',cancelDrag);
board.addEventListener('contextmenu',e=>{if(!panel.hidden)consume(e);},true);
document.addEventListener('keydown',e=>{
 // Keys typed into a field belong to the field. One exception: Ctrl+Z in a tick box or a list of this
 // panel. Nothing is typed there, so it undoes the wall edit, as it does anywhere else on the board.
 const field=e.target?.closest?.('input,textarea,select,[contenteditable=true]'),undoKey=(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z';
 if(panel.hidden||!context?.isGM||(field&&!(undoKey&&panel.contains(field)&&(field.type==='checkbox'||field.tagName==='SELECT'))))return;
 if(synchronizeInspectionHeight())render(true);
 if(e.key==='Shift'&&!e.repeat&&!drag&&!anchor&&selection?.kind==='node'){consume(e);anchor=selection.id;hover={p:{...pointNode(anchor)}};propertiesOpen=false;render();return;}
 if(e.key==='Escape'){consume(e);if(propertiesOpen){propertiesOpen=false;render();}else if(drag)cancelDrag();else if(anchor){anchor=null;hover=null;render();}else setOpen(false);}
 else if(e.key==='Delete'||e.key==='Backspace'){consume(e);remove();}
 else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){consume(e);undo();}
},true);
// `lookOnly`: the walls are the same and only the way they are looked at changed (the zoom, or the
// height the GM views from). The lines are drawn again, but the walls' revision stays, so sight,
// movement and the summoned-wall model are not all worked out again for walls that did not change.
function render(lookOnly=false){try{draw(lookOnly);}finally{drawHeight=undefined;}}
// The 3D board built a scene (its art and pieces may have come in): the marks are drawn again, the walls unchanged.
document.addEventListener('vtt3d:scene-built',()=>{try{render(true);}catch(error){console.warn('[walls] redraw after the 3D scene',error);}});
function draw(lookOnly){
 synchronizeInspectionHeight();
 if(!lookOnly)revision++;
 if(!context)return;drawHeight=context.isGM?inspectionHeight:undefined;
 const strokes3d=[],at3d=q=>({x:q.x,y:q.y,z:Number.isFinite(drawHeight)?drawHeight:0}),line3d=(a,b)=>{const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)*4)),pts=[];for(let i=0;i<=n;i++)pts.push(at3d({x:a.x+(b.x-a.x)*i/n,y:a.y+(b.y-a.y)*i/n}));return pts;};
 const slice=visibleSlice(),visibleIds=new Set(slice.segments.map(s=>s.edge.id));
 for(const id of selectedIds)if(!visibleIds.has(id))selectedIds.delete(id);
 if(selection&&(selection.kind==='segment'?!visibleIds.has(selection.id):!slice.nodeIds.has(selection.id)&&selection.id!==anchor))selection=null;
 // Break draws its own filtered outlines. The passive wall guides and diamonds
 // would otherwise still mark walls in Floors mode.
 if(!breaking)for(const {edge:e,a,b,intervals} of slice.segments){
  const portions=intervals.map(([lo,hi])=>[{x:a.x+(b.x-a.x)*lo,y:a.y+(b.y-a.y)*lo},{x:a.x+(b.x-a.x)*hi,y:a.y+(b.y-a.y)*hi}]);
  // A broken wall whose rubble the map's 3D art shows gets no broken marks on the 3D board: the rubble is the mark
  // (Brandon, November 13, 2026: "when things break they often have these white circles in a line").
  const rubble=isBroken(e)&&board3d()?.hasArtPiece?.(e);
  // An object's own walls (a pillar's ring) are not drawn faintly through a deck or hill in front of them.
  const through=!(typeof e.object==='string'&&e.object||/^obj:/.test(String(e.id)));
  if(context.isGM&&!rubble)for(const [pa,pb] of portions)strokes3d.push({kind:'line',points:line3d(pa,pb),color:selectedIds.has(e.id)?'#ffeeb5':editor.color(e),opacity:panel.hidden?.45:.95,through,dash:properties(e).sight==='pass'||e.open||isBroken(e)?(isBroken(e)?[.06,.16]:[.22,.14]):null});
  // Only the GM has this overlay. A breakable wall carries one small diamond; nothing is shown to players.
  if(isBreakable(e)&&portions.length){const [p0,p1]=portions[Math.floor(portions.length/2)];
   const mid3d={x:(p0.x+p1.x)/2,y:(p0.y+p1.y)/2};if(!rubble)strokes3d.push({kind:'dot',...at3d(mid3d),r:.09,color:isBroken(e)?'#1b1b1b':editor.materialColor(e.material),opacity:panel.hidden?.6:1,through});}}
 if(!panel.hidden){
   if(anchor&&pointNode(anchor)&&hover){strokes3d.push({kind:'line',points:line3d(pointNode(anchor),hover.p),color:'#fff0ba',opacity:1,dash:[.18,.14]});}
   for(const n of model.nodes){if(!slice.nodeIds.has(n.id)&&n.id!==anchor)continue;
    const big=selection?.id===n.id||hover?.id===n.id;strokes3d.push({kind:'dot',...at3d(n),r:big?.13:.085,color:big?'#ffeeb5':'#27241e',stroke:'#e7ca88',opacity:1});}
 }
 editor.refresh(propertiesOpen);if(board3d())board3d().setWallOverlay?.(context.isGM?strokes3d:[]);{const broken=model.segments.filter(isBroken).length;repairAll.hidden=!broken;repairAll.textContent=broken===1?'Repair the broken wall':`Repair all ${broken} broken walls`;}panel.querySelector('[data-wall-delete]').disabled=!selection&&!selectedIds.size;panel.querySelector('[data-wall-undo]').disabled=!history.length;
 editor.portals();drawBreak();
}
function tick(){
 try {
 const c=window.terrainContext?.();if(c?.view.mapLoaded){
   const nextKey=storageKey(c);if(nextKey!==key){cancelDrag();context=c;key=nextKey;sharedRevision=-1;history=[];propertiesOpen=false;rangeStart=null;selectedIds.clear();selection=null;anchor=null;hover=null;storedError=false;model=emptyWalls();render();}else context=c;
   const shared=sharedField('walls');if(!savingShared&&!drag&&!anchor&&!storedError&&shared&&shared.revision!==sharedRevision){model=validateWalls(shared.value);sharedRevision=shared.revision;history=[];render();}
   button.hidden=!c.isGM;button.disabled=storedError;if(!c.isGM&&!panel.hidden)setOpen(false);
   if(!c.isGM&&breaking)setBreaking(false);
   const cubeScene=c.state.boardState.activeSceneId,cubeTemplates=c.state.boardState.templates?.[cubeScene],cubeLevels=c.state.boardState.sceneState?.[cubeScene]?.mapLevels;
   // Store snapshots retain references until a mutation; serialize large floor cutouts only then.
   if(!cubeInputs||cubeInputs.scene!==cubeScene||cubeInputs.templates!==cubeTemplates||cubeInputs.levels!==cubeLevels){
     cubeInputs={scene:cubeScene,templates:cubeTemplates,levels:cubeLevels};
     const cubeKey=JSON.stringify([cubeScene,cubeTemplates||[],cubeLevels]);if(cubeKey!==cubeSignature){cubeSignature=cubeKey;revision++;if(breaking)drawBreak();}
   }
   // What the walls stand on (the grid, the map's size, the ground) against how they are looked at.
   const frame=JSON.stringify([c.isGM,c.view.gridSize,c.view.gridOffsets,c.view.mapPixelSize,terrainPrototype?.revision||0]),look=JSON.stringify([heightToShow(),c.view.scale,breaking?breakCeiling():null]);
   if(frame!==frameSignature){frameSignature=frame;lookSignature=look;render();}else if(look!==lookSignature){lookSignature=look;render(true);}
 }else {button.disabled=true;}
 const ps=JSON.stringify([panel.hidden,!!board3d(),revision,context?.isGM]);if(ps!==portalSignature){portalSignature=ps;editor.portals();}
 } catch(error) {
   if(!storedError){console.error('Shared wall rendering failed',error);if(context?.isGM)alert('Shared walls could not be loaded. Editing is disabled; the last valid walls are retained.');}
   storedError=true;button.disabled=true;
 } finally { requestAnimationFrame(tick); }
}
window.addEventListener('storage',e=>{if(e.key===key){cancelDrag();key='';}});
let cubeModelRevision=-1,cachedCubeModel=null;
// Movement, sight, fog, roofs and the ruler all read walls from here, so a broken wall is left
// out in this one place. The editor keeps reading `model`, which still holds it for repair.
const travelModels=new Map();
let permeable=[];
function activeModel(mover=null){
 if(!context)return liveWalls(model);
 const state=context.state.boardState,scene=state.activeSceneId,templates=state.templates?.[scene]||[];
 if(cubeModelRevision!==revision){
  cachedCubeModel=wallCubeModel(withLowBoxes(liveWalls(model)),templates,state.sceneState?.[scene]||{},groundAt);
  permeable=Object.values(templates).filter(t=>t?.type==='wall'&&t.wallRule?.passAllies);
  travelModels.clear();cubeModelRevision=revision;
 }
 // Sight, editing and rendering still use the complete model. Only travel sees the openings.
 if(!mover||!permeable.length)return cachedCubeModel;
 const actor=mover.id&&!wallTeam(mover)?(state.placements?.[scene]||[]).find(p=>p.id===mover.id)||mover:mover;
 const key=permeable.filter(t=>passesWall(t,actor)).map(t=>t.id);
 if(!key.length)return cachedCubeModel;
 const stamp=JSON.stringify(key);
 if(!travelModels.has(stamp))travelModels.set(stamp,wallCubeModel(withLowBoxes(liveWalls(model)),templates,state.sceneState?.[scene]||{},groundAt,actor));
 return travelModels.get(stamp);
}
function groundAt(x,y){const v=context.view;return terrainPrototype.heightAt((v.gridOffsets.left||0)+x*v.gridSize,(v.gridOffsets.top||0)+y*v.gridSize);}
// The 3D board exposes every floor at once. Test the actor's native footing
// against the world walls even while the 2D viewer follows another floor.
window.wallPrototype={refreshPortals:()=>editor.portals(),get selectedTopHeight(){
 if(!context?.isGM||panel.hidden||selection?.kind!=='segment')return null;
 const edge=model.segments.find(e=>e.id===selection.id);if(!edge)return null;
 const a=pointNode(edge.a),b=pointNode(edge.b);
 return wallHeights(edge,a,b,{x:(a.x+b.x)/2,y:(a.y+b.y)/2},groundAt).top;
},forcedBlockedMove:(from,to)=>!!context&&(forcedTerrainBlocked(from,to,groundAt,t=>moverHeight(from,t,'forced',true))||pathFor(from,'forced').slams(to)||movementBlocked(activeModel(from),from,to,(t,origin)=>moverHeight(origin,t,'forced'),groundAt)),moverHeight:(from,at,kind='forced')=>moverHeight(from,at,kind),blockedMove:(from,to)=>!!context&&!context.isGM&&(window.vtt3dActive||(from.levelId||'level-0')===(context.levelId||'level-0'))&&movementPathBlocked(activeModel(from),from,to,(t,origin)=>moverHeight(origin,t,'walk'),groundAt,(a,b)=>terrainPrototype.movementPlacement(a,b)),
// The wall piece this walk meets first ({a,b,base,top} in squares), for showing a refused walker which it was. Null when none.
wallMet:(from,to)=>!context?null:firstWallMet(activeModel(from),from,to,(t,origin)=>moverHeight(origin,t,'walk'),groundAt,(a,b)=>terrainPrototype.walkWaypoint(a,b)),
// When low barriers (a rail, a fence) are all that stop this walk: {rise}, how high the tallest stands above the walker's feet. Null otherwise.
// What a walk meets, to ask (wall-properties wallQuestion), and head room, to warn: for the Director too (Brandon,
// November 8, 2026: the same rules for everyone). On the 2D board only on the viewer's own floor, as the walls drawn are.
climbSpan:(from,to,feet,top)=>wallsMet(activeModel(from),from,to,()=>feet,groundAt,{tall:top-feet}),
fitsHere:(body,z)=>!!context&&fitsHere(activeModel(body),body,z,groundAt),
question:(from,to,details=null)=>!context||(!window.vtt3dActive&&(from.levelId||'level-0')!==(context.levelId||'level-0'))?{kind:'none',rise:0,edge:null,locked:false}:wallQuestion(activeModel(from),from,to,(t,origin)=>moverHeight(origin,t,'walk'),groundAt,(a,b)=>terrainPrototype.walkWaypoint(a,b),details),
headRoom:(from,to)=>!context||(!window.vtt3dActive&&(from.levelId||'level-0')!==(context.levelId||'level-0'))?null:headRoomOnPath(activeModel(from),from,to,(t,origin)=>moverHeight(origin,t,'walk'),groundAt,(a,b)=>terrainPrototype.walkWaypoint(a,b)),
lowBarrier:(from,to)=>!context||context.isGM||(!window.vtt3dActive&&(from.levelId||'level-0')!==(context.levelId||'level-0'))?null:lowBarrierOnPath(activeModel(from),from,to,(t,origin)=>moverHeight(origin,t,'walk'),groundAt,(a,b)=>terrainPrototype.walkWaypoint(a,b)),get saving(){return savingShared;},get revision(){return revision;},modelFor:activeModel,get model(){return activeModel();},get key(){return key;},blocksSight:(a,b)=>blocksSight(activeModel(),a,b)};
// The height a mover is at part-way through a move (travel-height.mjs): the height of its footing
// while it has one, and the height it left from once it has gone over an edge. Walls, slopes and
// other creatures are tested against this, so what stands on the ground far below a push is not in
// its way. `plain` reads the footing without looking for a plate to step onto on the way.
function moverHeight(from,at,kind,plain=false){
 if(kind==='walk'||kind==='shift'){
  const height=terrainPrototype.stairFooting?.(from,at);
  if(Number.isFinite(height))return height;
 }
 const own=moverFor(from,kind);return own.path.heightAt(at,plain?undefined:own.stepped(at));}
// One path per mover for as long as the board cannot change under it: until this turn of the page's
// work is over. A push looking for where it stops asks about the same line some forty times.
// With the path go the footings already read along it, by place (TravelPath has the same): the same
// place has the same footing however often it is asked about, and reading the footing a mover has
// stepped to means walking its path again from the start. Without this a push that stopped against
// something on a map of many plates and rocks held the page for seconds at every move of the pointer.
let travelPaths=null;
const place=v=>Math.round(v*1e9);
function remembered(read){const seen=new Map();return at=>{const key=place(at.column)+','+place(at.row);let z=seen.get(key);if(z===undefined){z=read(at);seen.set(key,z);}return z;};}
function moverFor(from,kind){
 if(!travelPaths){travelPaths=[];queueMicrotask(()=>{travelPaths=null;});}
 let hit=travelPaths.find(p=>p.from===from&&p.kind===kind);
 if(!hit){hit={from,kind,path:travelPath(from,remembered(t=>terrainPrototype.groundFor(t)),{kind}),stepped:remembered(terrainPrototype.movementGroundAlong(from))};travelPaths.push(hit);}
 return hit;
}
function pathFor(from,kind){return moverFor(from,kind).path;}
// ---- The Break tool (break-tool.mjs; Brandon, November 10, 2026). In the Edits panel, the Director only. While on, each
// visible breakable thing at or above Height is outlined in its material's colour (a broken one grey and dashed) and the one under the pointer in
// white; a click breaks it, or mends it when it is broken. Saved like any wall edit, and Undo in the Walls panel takes
// it back. Esc or the button again turns it off.
const breakButton=document.createElement('button');breakButton.className='btn';breakButton.type='button';breakButton.textContent='Break';breakButton.dataset.action='map-break';breakButton.setAttribute('aria-pressed','false');breakButton.title='Show breakable surfaces at or above Height. Click one to break it, or a broken one to mend it.';breakButton.hidden=true;document.body.append(breakButton);
const breakModes=document.createElement('div');
breakModes.hidden=true;
breakModes.dataset.breakModes='';
breakModes.setAttribute('role','group');
breakModes.setAttribute('aria-label','Break targets');
breakModes.innerHTML='<button type="button" class="btn" data-break-mode="walls" aria-pressed="true">Walls</button><button type="button" class="btn" data-break-mode="floors" aria-pressed="false">Floors</button><small>Objects in both modes</small>';
breakButton.after(breakModes);
for(const choice of breakModes.querySelectorAll('button')){
 choice.onclick=()=>{
  if(!context?.isGM||choice.dataset.breakMode===breakMode)return;
  breakMode=choice.dataset.breakMode;
  for(const b of breakModes.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===choice));
  if(breaking){showBreakMode();drawBreak();}
 };
}
function showBreakMode(){
 publishActiveTool('break',`Break · ${breakMode==='walls'?'Walls':'Floors'} and objects · At or above Height (Esc to stop)`);
}
const breakColors={glass:'#9fd8e8',wood:'#d39a55',stone:'#d0d0d0',metal:'#8fb3e2'};
let breakCache=null,breakCacheRevision=-1,breakView=null;
const breakCeiling=()=>board3d()?.helpers?.cutawayHeight??Infinity;
function breakList(){
 if(breakCacheRevision!==revision||!breakCache){
  const state=context.state.boardState, scene=state.activeSceneId;
  breakCache=breakableThings(model,state.templates?.[scene]||[],state.sceneState?.[scene],groundAt);
  breakCacheRevision=revision;breakView=null;
 }
 const ceiling=breakCeiling();
 if(!breakView||breakView.height!==inspectionHeight||breakView.ceiling!==ceiling||breakView.mode!==breakMode){
  const things=breakThingsAtHeight(breakCache,inspectionHeight,groundAt,ceiling,breakMode);
  // A covered exterior can share the level above it for the Show players
  // control. Never project a pointer onto a story above the GM's Height.
  const level=board3d()?.helpers?.levelHeight?.(gmVision.playerFloorId);
  const story=Number.isFinite(level)?Math.min(level,inspectionHeight):-Infinity;
  breakView={height:inspectionHeight,ceiling,mode:breakMode,things,story,repairs:[],segments:[],tiles:new Map(),strokes:[],indices:new Map()};
  breakHoverKey=null;board.style.cursor='';
  // Two adjacent squares share a stroke. Keep both sets of hover indices.
  const shared=new Map();
  for(const thing of things){
   // Index just the displayed targets once. Pointer movement need not search
   // every intact floor square or recompute the map's wall groups.
   if(thing.broken&&Number.isFinite(thing.height))breakView.repairs.push(thing);
   if(thing.plate){
    if(!breakView.tiles.has(thing.square))breakView.tiles.set(thing.square,[]);
    breakView.tiles.get(thing.square).push(thing);
   }else if(!thing.templateId)breakView.segments.push(thing);
   const color=thing.broken?'#8a8a8a':(breakColors[thing.material]||'#d9b363'),indices=[];
   for(const [a,b,heights=thing.heights] of thing.lines)for(const z of heights){
    const key=thing.plate&&[z,Math.min(a.x,b.x),Math.min(a.y,b.y),a.x===b.x,color,thing.broken].join(':');
    if(key&&shared.has(key)){indices.push(shared.get(key));continue;}
    const index=breakView.strokes.length;
    if(key)shared.set(key,index);
    indices.push(index);
    breakView.strokes.push({kind:'line',points:[{x:a.x,y:a.y,z:z+.02},{x:b.x,y:b.y,z:z+.02}],color,opacity:1,dash:thing.broken?[.12,.12]:null});
   }
   breakView.indices.set(thing.key,indices);
  }
 }
 return breakView.things;
}
function setBreaking(on){
 if(on&&!context?.isGM)return;breaking=on;breakHoverKey=null;breakButton.setAttribute('aria-pressed',String(on));board.style.cursor='';
 if(on){claimActiveTool('break',()=>setBreaking(false));showBreakMode();}
 else{publishActiveTool('break');breakView=null;breakCache=null;}
 render(true);
}
breakButton.onclick=()=>setBreaking(!breaking);
function drawBreak(){
 if(!breaking||!context?.isGM){board3d()?.setOverlay?.('break',[]);return;}
 breakList();
 const list=breakView.strokes.slice();
 for(const i of breakView.indices.get(breakHoverKey)||[])list[i]={...list[i],color:'#ffffff'};
 board3d()?.setOverlay?.('break',list);
}
function breakThingAt(event){
 if(synchronizeInspectionHeight()||breakView?.ceiling!==breakCeiling())render(true);
 const things=breakList(),{clientX,clientY}=event;
 const cube=breakMode==='walls'&&window.vtt3dLayers?.templates?.cubeAt?.(clientX,clientY);
 if(cube){
  const visible=things.find(t=>t.templateId===cube.templateId&&t.cubeKey===cube.key);
  if(visible)return visible;
 }
 const view=board3d(),hit=view?.clientToMap(clientX,clientY);
 // Broken elevated squares have a visible outline but no solid surface for the ray to hit.
 const planes=new Map();
 const onPlane=z=>{
  if(!planes.has(z))planes.set(z,view?.clientToMap(clientX,clientY,{plane:z})?.squares);
  return planes.get(z);
 };
 let repair=null;
 for(const t of breakView.repairs){
  if(t.height<(hit?.height??-Infinity)-.05||(repair&&t.height<=repair.height))continue;
  const p=onPlane(t.height);
  if(p&&p.x>=t.box.left&&p.x<t.box.right&&p.y>=t.box.top&&p.y<t.box.bottom)repair=t;
 }
 if(repair?.templateId)return repair;
 // A ray through a hole hits a different square downstairs. Aim at walls and
 // objects on the inspected story instead. Never invent a hit on a solid tile.
 const projectToStory=hit?.height<breakView.story-.05;
 const z=repair?.height??(projectToStory?breakView.story:hit?.height);
 const p=(repair||projectToStory)?onPlane(z):hit?.squares;
 if(!p)return null;
 const {segments,tiles}=breakView;
 const stack=tiles.get(`${Math.floor(p.x)},${Math.floor(p.y)}`);
 const plates=repair?[repair]:stack?.filter(t=>Math.abs(t.height-hit?.height)<.05);
 return thingAt(plates?.length?[...segments,...plates]:segments,{...p,z});
}
board.addEventListener('pointermove',event=>{if(!breaking||!context?.isGM)return;const key=breakThingAt(event)?.key??null;if(key!==breakHoverKey){breakHoverKey=key;board.style.cursor=key?'pointer':'';drawBreak();}},true);
board.addEventListener('pointerdown',event=>{
 if(!breaking||!context?.isGM||storedError||event.button!==0)return;consume(event);
 const thing=breakThingAt(event);if(!thing)return;
 if(thing.templateId){
  window.vtt3dTemplateTool?.setCubeBroken(context.state.boardState.activeSceneId,thing.templateId,thing.cubeKey,!thing.broken);
  return;
 }
 cancelDrag();const before=copyWalls(model);toggleBreak(model,thing);change(before);
},true);
for(const type of ['pointerup','click','dblclick'])board.addEventListener(type,event=>{if(breaking&&context?.isGM&&event.button===0)consume(event);},true);
document.addEventListener('keydown',e=>{if(breaking&&e.key==='Escape'){consume(e);setBreaking(false);}},true);

requestAnimationFrame(tick);
