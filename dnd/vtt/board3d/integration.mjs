import {exteriorCut,exteriorMinimum,throughOpening} from './floor-inspection.mjs';
import {drawnFootprint,walking,followFooting,dragFooting,heldPosition,exactAim,inspectedLevel,onFlight,heightCue} from './walk-intent.mjs';
import {routeLine,landingLine} from '../assets/js/ui/movement-options.mjs';
import {portalAnchorVisible,parsePortalSpan,directorSeesPortal,portalFloorDrawn} from '../assets/js/ui/portal-visibility.mjs';
import {createCameraCover} from './camera-cover.mjs';
import {playerViewpoints} from '../assets/js/ui/vision-ownership.js';
import {createTokenCoverTest,tokenCameraOrder} from './token-camera.mjs';
import {teleportCostBands,teleportCost,teleportCostLabel} from '../assets/js/ui/teleport-cost.js';
import {createSceneView} from './scene-view.mjs';
import {bindCameraInput} from './camera-controls.mjs';
import {wheelNotches} from './wheel-notches.mjs';
import {dragMovementKind,getCurrentMeasurementPresentation,addExternalMeasurementNode,addMeasureToolNode,nudgeMeasureHeight,isMeasureToolMeasuring} from '../assets/js/ui/drag-ruler.js';
import {createEffectOverlays} from './effect-overlays.mjs';
import {createMinis} from './minis.mjs';
import {sceneArtFor,loadSceneArt} from './scene-art.mjs';
import {routeFrame} from './route-frame.mjs';
import {createRoutePlanner} from './route-planner.mjs';
import {tetherSupport} from '../assets/js/ui/height-tethers.mjs';
import {roofSurfaces} from '../assets/js/ui/roof-geometry.mjs';
import {rampHeight} from '../assets/js/ui/imported-ramps.mjs';
import {createWallOverlayLayer} from './wall-overlay.mjs';
import {createTerrainBrushLayer} from './terrain-brush.mjs';
import {buildAreaVolume} from './area-volume.mjs';
import {chooseSurface,aimedSurface,nextSurfaceUp,nextSurfaceDown} from './surface-choice.mjs';
import {withBrokenHoles} from '../assets/js/ui/floor-support.js';
import {aimStack,attachedChains,changedFloorPieces,slopeContinuation} from './aim-stack.mjs';
import {addAccessChains} from './access-chains.mjs';
import {hasArtPiece} from './breakable-art.mjs';
import {tokenLookSettings,tokenScreenMetrics} from './token-looks.mjs';
import {createTokenMotion} from './token-motion.mjs';
import {createMoveFx} from './move-fx.mjs';
import {playMoveSound} from './move-sounds.mjs';

// The 3D board. It draws the scene and the tokens; every rule, command and
// panel stays the VTT's own. The input surface routes each tool's pointer to
// the same 3D ray cast and canonical map coordinates.
const waitFor=async predicate=>{for(let i=0;i<240;i++){const result=predicate();if(result)return result;await new Promise(r=>setTimeout(r,100));}throw Error('The VTT controller did not become ready.');};
const loadJson=file=>fetch(new URL(file,import.meta.url),{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null);

async function mount(){
 const bridge=await waitFor(()=>window.vtt3dBridge),board=document.querySelector('#vtt-board-canvas'),tokenLayer=document.querySelector('#vtt-token-layer'),mapTransform=document.querySelector('#vtt-map-transform'),mapSurface=document.querySelector('#vtt-map-surface');
 if(!board||!tokenLayer||!mapSurface)throw Error('The VTT board is missing.');
 const host=document.createElement('section');host.id='vtt-board3d';host.setAttribute('aria-hidden','true');board.prepend(host);
 const tokenHost=document.createElement('div');tokenHost.id='vtt-board3d-token-host';board.append(tokenHost);tokenHost.append(tokenLayer);
 const overlayHost=document.createElement('div');overlayHost.id='vtt-board3d-overlay-host';board.append(overlayHost);
 window.vtt3dActive=true;document.documentElement.classList.add('vtt3d-on');

 // Prepared 3D art (Gravity Orchard). Any other scene is its map picture on the ground.
 // Prepared 3D art (scene.json: Gravity Orchard) is used on any scene that is that map,
 // whatever the scene is called: its height grid has the same size and it has the
 // art's own floating floors. Sculpting heights or editing walls keeps the art.
 const artData=await loadJson('scene.json');
 const art=artData?.field?{n:artData.field.n,m:artData.field.m,roofs:new Set((artData.walls?.roofs||[]).map(r=>r.id)),data:artData}:null;
 function isArtScene(){
  if(!art||!art.roofs.size)return false;const terrain=context.environment?.terrain?.value,roofs=context.environment?.walls?.value?.roofs||[];
  if(terrain?.n!==art.n||terrain?.m!==art.m)return false;if(!context.environment?.walls)return null; // undecided until the floors arrive
  let found=0;for(const r of roofs)if(art.roofs.has(r.id))found++;return found>=art.roofs.size*.8;
 }

 let floorView=null,openingHit=null;
 let sceneArtParts=[],sceneArtPieces=null,piecesAt='',clearChains=null;
 let minis=null,miniIds='',profiles=new Map(),profilesFor=null;
 // Tokens are shown moving, not set down at once (token-motion.mjs; Brandon, December 3, 2026). `motion` says where a
 // moving token is drawn; `moveFx` draws the void of a teleport and the puff of a push that struck something.
 let moveFx=null,motionFor=null;
 const motion=createTokenMotion({heightAt:(id,x,y)=>{const p=find(id);if(!p||['fly','hover'].includes(p.movementMode))return null;
  const z=window.terrainPrototype?.groundFor?.({...p,column:x-(p.width||1)/2,row:y-(p.height||1)/2,_supportSurfaceId:null,_floorTraversal:null});return Number.isFinite(z)?z:null;}});
 // What is known of a token's newest move: the server's note on its receipt (MovementUndo::note), or, for a push or a
 // teleport this page has only just made, the page's own word for it (globalThis.vttMoveHint).
 // Reconstruct from the accepted origin and path, never the new floor
 // projected backwards. Fall back to ordinary animation on older receipts.
 function walkLine(actor,path,climb,before,after,travel=null){
  const terrain=window.terrainPrototype;
  if(!terrain?.surfaceLeg||!terrain?.design||airborne(actor))return null;
  const first=path[0],last=path.at(-1);
  if(travel)actor={...actor,...travel};
  const parity=travel ? .51 : .01;
  if(!first||first.column!==actor.column||first.row!==actor.row||
     Math.abs(last.column+(actor.width||1)/2-after.x)>parity||Math.abs(last.row+(actor.height||1)/2-after.y)>parity)return null;
  // An arbitrary remote path must not cause unbounded geometry work.
  let length=0;
  for(let i=1;i<path.length;i++)length+=Math.max(Math.abs(path[i].column-path[i-1].column),Math.abs(path[i].row-path[i-1].row));
  if(!Number.isFinite(length)||length>256)return null;
  const line=routeLine(actor,path,terrain,climb);
  if(after.clinging&&after.z<before.z)for(const p of line)p.z=Math.max(p.z,after.z);
  if(line.length<2||Math.abs(line.at(-1).z-after.z)>.55)return null;
  line[0]={x:before.x,y:before.y,z:before.z};line[line.length-1]={x:after.x,y:after.y,z:after.z};
  return !climb&&!after.clinging&&(actor._supportSurfaceId||before.z-after.z>1.500001)
    ?landingLine(line,line.at(-1)):line;
 }
 // Draw only the locally checked leg. This never changes game coordinates,
 // sets a level, reveals fog or invokes a movement rule. The server still
 // authenticates the move and supplies the receipt to the other viewers.
 function playSubmittedWalk(sceneId,actor,move,choice,doorDistance){
  if(!view||document.hidden||sceneId!==context.sceneId||!actor||!walking(move.movementKind)||
     airborne(actor)||choice?.id==='place'||!choice)return null;
  const id=actor.id,current=find(id);
  if(!current||current.column!==actor.column||current.row!==actor.row)return null;
  const from=world(current),travel=choice.travel,body=travel||actor;
  const down=move.ledgeDescent;
  const z=down?Math.max(down.bottom,down.top-down.squares):move.ledgeClimb?.height??
    move.walkTarget?.height??choice.decision?.stop?.target?.surfaceElevation??choice.decision?.end?.height;
  const to={x:move.column+(body.width||1)/2,y:move.row+(body.height||1)/2,z,
    clinging:down&&z>down.bottom+.001};
  const path=move.path?.length?move.path:choice.points;
  if(!Array.isArray(path)||path.length<2)return null;
  if(!Number.isFinite(to.z))to.z=window.terrainPrototype?.walkEnding?.(body,path,true)?.height;
  if(!Number.isFinite(to.z))return null;
  const line=walkLine(actor,path,move.ledgeClimb,from,to,travel);
  if(!line)return null;
  const normal=actor._squeeze||actor;
  const compact=travel?{width:travel.width,height:travel.height,
    bodyScale:Math.min(1,Math.max(travel.width,travel.height)/Math.max(normal.width||1,normal.height||1))}:drawnFootprint(actor);
  return motion.startWalk(id,{kind:move.movementKind,points:line,body:compact,doorDistance},performance.now());
 }
 function moveOf(id){const p=find(id);if(!p)return null;const hint=globalThis.vttMoveHint,list=p._movementUndo?.history,entry=Array.isArray(list)&&list.length?list[list.length-1]:null;
  const landed=entry&&Number(entry.to?.column)===Number(p.column)&&Number(entry.to?.row)===Number(p.row);
  if(!landed&&hint&&hint.id===id&&performance.now()-hint.at<1500){const verb=String(p.lastForcedMove?.verb||'').toLowerCase();
   return {key:'hint:'+hint.at,kind:hint.kind==='slide'?(verb.includes('pull')?'pull':verb.includes('push')?'push':'slide'):hint.kind,path:[],hit:false};}
  if(!entry)return null;
  return {key:String(entry.operationId||JSON.stringify([entry.from?.column,entry.from?.row,entry.to?.column,entry.to?.row])),kind:landed&&entry.kind?entry.kind:null,hit:landed&&entry.hit===true,broke:landed&&Array.isArray(entry.broke)?entry.broke:[],
   climbed:!!entry.ledgeClimb||!!entry.to?.clinging,
   line:landed&&['walk','shift'].includes(entry.kind)&&entry.from&&(entry.path?.length||entry.from?._floorTraversal||entry.to?._floorTraversal)?
    (before,after)=>walkLine({...p,...entry.from},entry.path?.length?entry.path:[entry.from,entry.to],entry.ledgeClimb,before,{...after,clinging:!!entry.to?.clinging},entry.travelBody):null,
   path:landed&&Array.isArray(entry.path)?entry.path.map(c=>({x:Number(c.column)+(entry.travelBody?.width||p.width||1)/2,y:Number(c.row)+(entry.travelBody?.height||p.height||1)/2})):[]};}
 // What the walls a push broke were made of, for the sound of each. A page that is not told (a player's copy of a
 // plate keeps no material) hears stone.
 function brokenMaterials(ids){const design=context.environment?.walls?.value,wanted=new Set(ids||[]),found=new Set();
  for(const edge of design?.segments||[])if(wanted.has(edge.id))found.add(['glass','wood','stone','metal'].includes(edge.material)?edge.material:'stone');
  return found.size?[...found]:['stone'];}
 function sayMoments(now,begun){
  for(const m of motion.moments(now)){const size=Math.max(find(m.id)?.width||1,find(m.id)?.height||1);
   if(m.event==='step')playMoveSound('step',{seconds:m.plan.seconds,squares:m.plan.length},now);
   else if(m.event==='draw')playMoveSound('draw',{},now);
   else if(m.event==='fling')playMoveSound('fling',{seconds:m.plan.fling},now);
   // Through a wall: what it was made of is heard breaking, and its dust is seen (Brandon, December 7, 2026).
   else if(m.event==='break'){playMoveSound('break',{materials:brokenMaterials(m.plan.broke)},now);moveFx?.burst('puff',m.point,size);}
   else if(m.event==='land'){if(m.plan.hit){playMoveSound('hit',{},now);moveFx?.burst('puff',m.plan.to,size);}}
   else if(m.event==='vanish'){playMoveSound('vanish',{},now);moveFx?.burst('vanish',m.plan.from,size);}
   else if(m.event==='appear'){playMoveSound('appear',{},now);moveFx?.burst('appear',m.plan.to,size);}}
  for(const b of begun||[])if(b.late){playMoveSound('hit',{},now);moveFx?.burst('puff',b.plan.to,Math.max(find(b.id)?.width||1,find(b.id)?.height||1));}}
 let context=bridge.getContext(),view=null,data=null,effects=null,canvas=null,builtKey='',building=null;
 let guideHeld=null,guideRoute=null,choiceRoute=null,choiceHeight=null;
 let savedView=null;
 function frameChoice(points){
  const {camera,controls}=view,rect=canvas.getBoundingClientRect();
  const panel=document.querySelector('dialog.vtt-route-choice[open]')?.getBoundingClientRect();
  const narrow=panel&&panel.width>rect.width*.65;
  const side=panel&&!narrow?Math.max(0,rect.right-panel.left):0;
  const below=narrow?Math.max(0,rect.bottom-panel.top):0;
  const axis=(x,y,z)=>camera.position.clone().set(x,y,z).applyQuaternion(camera.quaternion);
  const right=axis(1,0,0),up=axis(0,1,0),back=axis(0,0,1);
  const local=points.map(p=>{
   const a=camera.position.clone().set(p.x,p.z,p.y).sub(controls.target);
   return {x:a.dot(right),y:a.dot(up),z:a.dot(back)};
  });
  const fit=routeFrame(local,{width:rect.width,height:rect.height,fov:camera.fov,
   distance:camera.position.distanceTo(controls.target),maxDistance:controls.maxDistance,side,below});
  if(!fit)return;
  savedView={view,camera:keptCamera(view)};
  controls.target.addScaledVector(right,fit.x).addScaledVector(up,fit.y);
  camera.position.copy(controls.target).addScaledVector(back,fit.distance);
  controls.update();
 }
 function previewChoice(choice){
  // Every option starts at the original zoom. Closing, cancelling or
  // selecting a route restores the same framing the player was using.
  if(savedView&&savedView.view===view)restoreCamera(view,savedView.camera);
  savedView=null;
  choiceRoute=null;choiceHeight=null;
  if(!view)return;
  if(!choice){clearGuides();return;}
  const {actor,target,option}=choice,z=target.surfaceElevation;
  const at={x:target.column+(actor.width||1)/2,y:target.row+(actor.height||1)/2,z};
  const points=routeLine(actor,option.points,window.terrainPrototype,option.ledgeClimb);
  choiceHeight=z;
  const color=option.id==='fall'?'#f59e54':option.id==='climb'?'#f6cc68':'#56dfc4';
  const total=Number.isFinite(option.cost)?{text:String(option.cost),at:{...at,z:z+1.4}}:null;
  choiceRoute={pieces:[{points,color}],total};
  if(!window.gmVision?.pinned)frameChoice(total?[...points,total.at]:points);
  const cells=[];
  for(let x=0;x<(actor.width||1);x++)for(let y=0;y<(actor.height||1);y++)
   cells.push({x:target.column+x+.5,y:target.row+y+.5,z,level:-1});
  reachSignature='';view.setReachable(cells);
  view.setPath([]);
 }
 let clickMoveTokenId=null,hoverPointer=null,held=null,drag=null,lastTime=performance.now(),lastTokenSignature='',hoverSignature='',reachSignature='',shownLevel=null,tokenLevel=null;

 function pictureRect(){
  // Only the scene's own picture: just after a switch the map image still holds the old scene's until the new one loads.
  if((context.mapUrl??null)!==(context.view?.activeMapUrl??null)||!context.view?.mapLoaded)return null;
  const v=context.view||{},g=v.gridSize||64,off=v.gridOffsets||{},insets=v.mapInsets||{},image=document.querySelector('#vtt-map-image');
  const width=image?.naturalWidth||0,height=image?.naturalHeight||0;if(!width||!height)return null;
  return {url:image.currentSrc||image.src,left:((insets.left||0)-(off.left||0))/g,top:((insets.top||0)-(off.top||0))/g,width:width/g,height:height/g};
 }
 function boardSize(){const v=context.view||{},g=v.gridSize||64,o=v.gridOffsets||{};return {columns:Math.max(1,Math.round(((v.mapPixelSize?.width||0)-(o.left||0)-(o.right||0))/g)),rows:Math.max(1,Math.round(((v.mapPixelSize?.height||0)-(o.top||0)-(o.bottom||0))/g))};}
 // A scene with no prepared art: its picture laid flat on the ground.
 function pictureScene(){
  const {columns,rows}=boardSize();
  const levels=[{value:0,id:'level-0',height:0,name:context.baseName||'Ground'},...(context.levels||[]).map((l,i)=>({value:i+1,id:l.id,height:Number(l.elevationSquares)||i+1,name:l.name||''}))];
  return {format:'gmscreen-picture/v1',name:'',width:columns,height:rows,field:{n:2,m:2,h:[0,0,0,0]},walls:{nodes:[],segments:[],roofs:[]},floors:[],props:[],ramps:[],water:{triangles:[],pools:[]},
   levels,levelHeights:levels.map(l=>l.height),spots:[]};
 }
 // Floating floors and ramps come from the live map, so edits to them show in 3D.
 let structure={key:undefined,revision:undefined,roofs:[],ramps:[],hash:''};
 function liveStructure(){
  // Remembered per scene: two scenes can be at the same walls revision, and must never share floors or ramps.
  const walls=context.environment?.walls,revision=walls?.revision??null,key=(context.sceneId||'')+'|'+revision;if(key===structure.key)return structure;
  const v=walls?.value||{},nodes=new Map((v.nodes||[]).map(n=>[n.id,n]));
  // A breakable plate's broken squares are holes in its drawn and picked floor (floor-support.js).
  const roofs=(v.roofs||[]).filter(r=>!r.boxTop).map(r=>withBrokenHoles({...r,points:r.points||(r.nodes||[]).map(id=>nodes.get(id)).filter(Boolean)})).filter(r=>r.points.length>=3&&Number.isFinite(r.height));
  const chains=attachedChains(roofs,v,context.levels);
  const ramps=(v.ramps||[]).map(r=>({...r})),text=JSON.stringify([roofs,ramps,chains]);let hash=5381;for(let i=0;i<text.length;i++)hash=(hash*33^text.charCodeAt(i))>>>0;
  structure={key,revision,roofs,ramps,chains,hash:hash.toString(36)};return structure;
 }
 function withStructure(sceneData){
  const live=liveStructure(),index=id=>Math.max(0,(sceneData.levels||[]).findIndex(l=>l.id===id));
  const roofs=live.roofs.map(r=>({...r,level:index(r.levelId)})),ramps=live.ramps.map(r=>({...r,fromLevelIndex:index(r.fromLevel),toLevelIndex:index(r.toLevel),kind:r.kind||(String(r.id).includes('-vine-')?'vine':'arch')}));
  return {...sceneData,walls:{...sceneData.walls,roofs,ramps},ramps,chains:live.chains};
 }
 function sceneKey(){
  if(!context.sceneId||!context.view?.mapLoaded)return '';
  const hash=liveStructure().hash;
  // Prepared art waits for the map's own floors to arrive, so it is built once, with them.
  const artScene=isArtScene();if(artScene===null)return '';if(artScene)return 'art:'+context.sceneId+':'+hash;
  const picture=pictureRect();return picture?JSON.stringify(['picture',context.sceneId,picture,boardSize(),hash]):'';
 }
 // Where the token whose turn it is stood when the turn began: a faint copy of it stays there once it has moved (Brandon,
 // October 2026). Ctrl+Z on that turn takes it back there (token-movement-controller.js). Noted by each page when it
 // sees the turn begin; a page opened mid-turn notes where the token stands then.
 let turnStart=null,turnGhost=null;
 function syncTurnStart(){const t=context.turn,key=t&&context.sceneId?`${context.sceneId}:${t.round}:${t.combatantId}`:'';
  if(!key){turnStart=null;return;}if(turnStart?.key===key)return;const p=find(t.combatantId);if(!p)return;const w=world(p);
  turnStart={key,id:p.id,x:w.x,y:w.y,z:w.z,width:Math.max(w.width,w.height),level:w.level,image:typeof p.imageUrl==='string'?p.imageUrl:'',hidden:!!p.hidden};}
 // The ruler's total ("Move 4 · Cost 5", "Forced movement 3 · Stops at a wall") as words on the page, beside the token
 // it is for. Drawn in the 3D picture it stood straight over the square the token was being put on, and the held
 // token's own picture covered it (Brandon, November 25, 2026: "the move counter appears mostly under the token so I
 // can't read the numbers"). Beside the token, on its right, or on its left at the right edge of the board; with no
 // token there (the Measure tool on bare ground) just above and beside the end of the line.
 let routeLabel=null;
 function placeRouteLabel(total,recordById,canvasRect,hostRect){
  const q=total?.text&&canvasRect&&hostRect&&total.at?view.project(total.at):null;
  if(!q?.visible){routeLabel?.remove();routeLabel=null;return;}
  if(!routeLabel){routeLabel=document.createElement('div');routeLabel.className='vtt3d-route-total';routeLabel.setAttribute('role','status');overlayHost.append(routeLabel);}
  if(routeLabel.textContent!==total.text)routeLabel.textContent=total.text;
  // The token standing where the line ends (the held one is there already in recordById).
  let near=null,nearest=Infinity;for(const p of recordById.values()){const d=Math.hypot(p.x-total.at.x,p.y-total.at.y);if(d<=Math.max(p.width||1,p.height||1)/2+.3&&d<nearest){near=p;nearest=d;}}
  const node=near?bridge.getTokenElement?.(near.id):null,px=name=>Number.parseFloat(node?.style.getPropertyValue(name));
  const ox=canvasRect.left-hostRect.left,oy=canvasRect.top-hostRect.top,wide=total.text.length*8.4+26,room=hostRect.width;
  let left,top,side='right';
  if(node&&Number.isFinite(px('--vtt3d-x'))&&Number.isFinite(px('--vtt3d-size'))){
   const x=px('--vtt3d-x'),y=px('--vtt3d-y'),size=px('--vtt3d-size'),tall=Number.isFinite(px('--vtt3d-height'))?px('--vtt3d-height'):size;
   left=x+size+10;top=y+tall/2;if(left+wide>room-6){left=x-10;side='left';}
  }else{left=ox+q.x+16;top=oy+q.y-30;if(left+wide>room-6){left=ox+q.x-16;side='left';}}
  routeLabel.dataset.side=side;routeLabel.style.left=`${Math.round(left)}px`;routeLabel.style.top=`${Math.round(top)}px`;
 }
 function placeTurnGhost(recordById,canvasRect,hostRect){
  const p=turnStart&&recordById.get(turnStart.id),moved=p&&(Math.abs(p.x-turnStart.x)>.01||Math.abs(p.y-turnStart.y)>.01||Math.abs(p.z-turnStart.z)>.3);
  const shown=moved&&canvasRect&&hostRect&&(!turnStart.hidden||context.isGM)&&(tokenLevel===null||tokenLevel<0||turnStart.level<=tokenLevel);
  const foot=shown?view.project(turnStart):null;
  if(!foot?.visible){turnGhost?.remove();turnGhost=null;return;}
  if(!turnGhost){turnGhost=document.createElement('div');turnGhost.className='vtt3d-turn-ghost';turnGhost.setAttribute('aria-hidden','true');overlayHost.append(turnGhost);}
  const across=view.project({...turnStart,x:turnStart.x+turnStart.width*.5}),size=tokenScreenMetrics(Math.hypot(across.x-foot.x,across.y-foot.y)*2,Math.max(turnStart.width||1,turnStart.height||1),tokenLookSettings().tokenScreen).size; // per square, like the token (November 10, 2026)
  const image=turnStart.image?`url(${JSON.stringify(turnStart.image)})`:'none';if(turnGhost.dataset.image!==image){turnGhost.dataset.image=image;turnGhost.style.backgroundImage=image;}
  turnGhost.style.width=turnGhost.style.height=`${size}px`;turnGhost.style.left=`${canvasRect.left-hostRect.left+foot.x-size/2}px`;turnGhost.style.top=`${canvasRect.top-hostRect.top+foot.y-size*.85}px`;}
 let buildTimer=0,buildGeneration=0,builtSceneId=null,loadingNote=null;
 // Opening another scene unloads this one first (Brandon, October 2026): the old view, its art, layers, minis and
 // overlays go at once, tokens are not drawn, and the board says it is loading until the new scene is built. A build
 // or a load still under way for the old scene is dropped when it finishes (buildGeneration).
 function clearBoard(){
  buildGeneration++;clearTimeout(buildTimer);cancelDrag();
  if(view){stopLayers();effects?.dispose?.();effects=null;minis?.dispose();minis=null;for(const part of sceneArtParts)view.removeLevelArt(part);sceneArtParts=[];view.dispose();canvas?.remove();}
  cover?.dispose();cover=null;coverView=null;coverOn=false;testCover=null;coveredTokens.clear();
  savedView=null;view=null;canvas=null;data=null;builtKey='';builtSceneId=null;lastTokenSignature='';recordsCache=null;lastPlaceKey='';lastAnchorKey='';miniIds='';held=null;
  showLoading(true);
  // No scene at all (the open one was deleted): said so, not left loading.
  if(!context.sceneId&&loadingNote)loadingNote.textContent='No scene open. Open one from Scenes.';}
 function showLoading(on){// display, not visibility: each token sets its own visibility, which would show through.
  tokenHost.style.display=on?'none':'';overlayHost.style.display=on?'none':'';
  if(on&&!loadingNote){loadingNote=document.createElement('div');loadingNote.className='vtt3d-loading';host.append(loadingNote);}
  if(on&&loadingNote)loadingNote.textContent='Loading scene…';
  // Shown again: place tokens and pinned controls afresh (they were measured against a hidden layer).
  if(!on){lastPlaceKey='';lastAnchorKey='';}
  if(!on&&loadingNote){loadingNote.remove();loadingNote=null;}}
 function updatePieceDamage(key){
  if(!view||building||!sceneArtPieces||builtSceneId!==context.sceneId||
     !builtKey.startsWith('["picture",')||!key.startsWith('["picture",')||
     builtKey.slice(0,builtKey.lastIndexOf(','))!==key.slice(0,key.lastIndexOf(',')))return false;
  const next=withStructure(pictureScene());
  const changed=changedFloorPieces(data,next);
  if(!changed||!view.updateFloorDamage(next.walls.roofs,changed))return false;
  const chainsChanged=JSON.stringify(data.chains)!==JSON.stringify(next.chains);
  if(chainsChanged){
   clearChains?.();
   data.chains=next.chains;
   clearChains=addAccessChains(view,data.chains,data.levels);
  }
  if(held||drag||aim)cancelDrag();
  sceneArtPieces.sync(context.environment.walls.value);
  piecesAt='';builtKey=key;lastTokenSignature='';openSkyKey='';lastAnchorKey='';coverCut='';
  view.renderer.shadowMap.needsUpdate=true;
  return true;
 }
 function scheduleBuild(){
  const key=sceneKey();if(!key||key===builtKey)return;
  if(updatePieceDamage(key)){clearTimeout(buildTimer);return;}
  const sameScene=builtKey&&key.split(':').slice(0,2).join(':')===builtKey.split(':').slice(0,2).join(':')&&key.startsWith('art:');
  clearTimeout(buildTimer);buildTimer=setTimeout(buildScene,sameScene?600:0);
 }
 async function buildScene(){
  const key=sceneKey();if(!key||key===builtKey||building)return;
  building=key;const generation=buildGeneration,sceneId=context.sceneId;
  // Still the scene being shown, and not cleared meanwhile.
  const current=()=>generation===buildGeneration&&context.sceneId===sceneId;
  try{
   const useArt=key.startsWith('art:'),nextData=withStructure(useArt?art.data:pictureScene()),nextCanvas=document.createElement('canvas');nextCanvas.tabIndex=-1;
   const nextView=await createSceneView({canvas:nextCanvas,sceneData:nextData,groundPicture:useArt?null:pictureRect(),tokenCovered:id=>coveredTokens.has(id),isCurrent:current});
   if(!nextView||!current()){nextView?.dispose();return;}
   // Built again for the same scene (a floor edited, a square broken or mended, Ctrl+Z): the camera stays where it was
   // (Brandon, November 12, 2026: "after each break it pops me out to the farthest map view").
   const kept=view&&builtSceneId===sceneId?(savedView?.view===view?savedView.camera:keptCamera(view)):null;
   if(view){cancelDrag();stopLayers();effects?.dispose?.();minis?.dispose();minis=null;for(const part of sceneArtParts)view.removeLevelArt(part);sceneArtParts=[];view.dispose();canvas?.remove();}
   host.append(nextCanvas);canvas=nextCanvas;view=nextView;data=nextData;builtKey=key;builtSceneId=sceneId;shownLevel=null;tokenLevel=null;lastTokenSignature='';fieldShown=-1;fieldAt=0;
   view.setTokenBodiesVisible(false);view.setLevel(-1);view.setVision([],false);view.resize();
   effects=createEffectOverlays({scene:view.scene,heightFor:id=>bridge.heightFor(id)});startLayers();
   minis?.dispose();minis=createMinis(view.scene,{
    groundAt:helpers.groundAt,groundVersion:()=>window.terrainPrototype?.fieldVersion,
    canSee(r){
     if(!context.isGM&&coveredTokens.has(r.id))return false;
     const sight=window.vttSightSees?.(r.x,r.y);
     return window.vttSightTest?.on?sight===true:sight!==false;
    },
   });miniIds='';moveFx?.dispose();moveFx=createMoveFx(view.scene);motion.forget();motionFor=null;
   // A map with its own 3D art (scene-art.mjs) draws that art in place of its picture.
   sceneArtPieces=null;floorView=null;openingHit=null;
   if(!useArt){const entry=await sceneArtFor(context);if(entry&&view===nextView){const art=await loadSceneArt(entry).catch(error=>{console.warn('[3D board] map art not loaded',error);return null;});
    if(art&&view===nextView){art.userData.parts??=[...art.children];view.useArtModel();
     // Where the art paints a ground zone itself (its water), the zone's coloured fill is left off (layers/terrain-zones.mjs).
     // Its breakable pieces follow the map's broken walls (breakable-art.mjs).
     floorView=entry.floorView??null;
     view.terrainZoneFills=entry.terrainZoneFills||null;sceneArtPieces=art.userData.pieces||null;piecesAt='';
     // Each art part belongs to the floor at its height (a scene copy renames its floors, so names cannot be used).
     for(const part of art.userData.parts){const height=Number(entry.levels?.[part.name]),index=Number.isFinite(height)?Math.max(0,(data?.levels||[]).findIndex(l=>Math.abs(l.height-height)<.1)):0;view.addLevelArt(part,index,{always:index===0});sceneArtParts.push(part);}}}}
   if(!current()||view!==nextView)return;
   // "Loading scene…" stays until the scene's own 3D art is in, so its plain floor shapes are never shown first.
   window.gmVision?.syncNavigation?.();
   showLoading(false);
   clearChains=addAccessChains(view,data.chains,data.levels);
   // Group movement does not identify a player's own hero on first load.
   const heroes=kept?[]:playerViewpoints(context);
   const own=!kept&&!context.isGM&&(heroes.find(p=>p.primaryPc)||heroes[0]
    ||context.placements?.find(p=>p.visionOwners?.includes(String(context.user?.name||'').toLowerCase()))
    ||context.placements?.find(p=>p.canMove));
   if(kept)restoreCamera(view,kept);else if(own)focus(own.id);else view.home();
   document.dispatchEvent(new CustomEvent('vtt3d:scene-built',{detail:{sceneId:context.sceneId,art:useArt}}));
  }catch(error){reportBoardError(error);}
  finally{building=null;if(sceneKey()!==builtKey)buildScene();}
 }
 function keptCamera(v){return {position:v.camera.position.clone(),target:v.controls.target.clone(),fov:v.camera.fov};}
 function restoreCamera(v,kept){v.camera.position.copy(kept.position);v.controls.target.copy(kept.target);if(v.camera.fov!==kept.fov){v.camera.fov=kept.fov;v.camera.updateProjectionMatrix();}v.controls.update();}

 // Where a pointer lands: map pixels, with the height and floor it lands on.
 // `plane` asks for a horizontal plane at that height instead of the surfaces.
 function clientToMap(clientX,clientY,{plane=null,tokens=false}={}){
  if(!view)return null;const v=context.view||{},g=v.gridSize||64,o=v.gridOffsets||{};
  let hit=null;
  if(Number.isFinite(plane)){const p=view.pointOnPlane(clientX,clientY,plane);if(p)hit={x:p.x,y:p.y,z:plane,levelId:null,surfaceId:null,rampId:null};}
  else hit=view.pick({clientX,clientY},{tokens});
  if(!hit||!Number.isFinite(hit.x)||!Number.isFinite(hit.y))return null;
  return {x:(o.left||0)+hit.x*g,y:(o.top||0)+hit.y*g,height:hit.z,levelId:hit.levelId??null,surfaceId:hit.surfaceId??null,rampId:hit.rampId??null,column:Math.floor(hit.x),row:Math.floor(hit.y),squares:{x:hit.x,y:hit.y},tokenId:hit.tokenId??null};
 }
 // Board layers: each 3D layer (drawings, templates, zones, ...) is a factory
 // `({view,scene,guideScene,signalScene,overlayHost,bridge,helpers}) => ({update(context,dt), dispose()})`.
 // Layers are rebuilt with the scene. Map pixels <-> squares and heights come
 // from `helpers`, so every layer measures the same way.
 const layerFactories=new Map(),layers=new Map();
 const helpers={
  inspectionTitle(z){const b=floorView?.exterior;return b&&Number.isFinite(z)&&Math.abs(z-b.height)<.125?b.name:'';},
  minimumInspection(own){return floorView&&own?exteriorMinimum(floorView,find(own.id),own.height):null;},
  inspectionFloor(z){const b=floorView?.exterior;return b&&z>=b.height&&z<b.cover?context.levels?.find(l=>l.elevationSquares===b.cover)?.id:null;},
  toSquares(x,y){const v=context.view||{},g=v.gridSize||64,o=v.gridOffsets||{};return {x:(x-(o.left||0))/g,y:(y-(o.top||0))/g};},
  toMap(x,y){const v=context.view||{},g=v.gridSize||64,o=v.gridOffsets||{};return {x:(o.left||0)+x*g,y:(o.top||0)+y*g};},
  get gridSize(){return context.view?.gridSize||64;},
  // Ground height (squares) at a point in squares, as the VTT's own terrain reads it.
  groundAt(x,y){const tp=window.terrainPrototype,p=helpers.toMap(x,y);return tp?.heightAt?tp.heightAt(p.x,p.y):0;},
  // Floor height of a level id (VTT floorElevations); null when unknown.
  levelHeight(levelId){if(!levelId||levelId==='level-0')return 0;const l=(context.levels||[]).find(l=>l.id===levelId);const h=Number(l?.elevationSquares);return Number.isFinite(h)?h:null;},
  project(point){return view?.project(point)??null;},
  get shownLevel(){return shownLevel;},levelIndex:id=>levelIndex(id),
  // Break outlines share the board's upper storey cut. An uncut view has no ceiling.
  get cutawayHeight(){return shownLevel>=0&&shownLevel!=null?data?.levels?.[shownLevel+1]?.height??Infinity:Infinity;},
  // The ramps and vines of the scene as built (live from the map), in squares; the same list until it is rebuilt.
  get ramps(){return data?.ramps||null;},
  get context(){return context;},
 };
 function startLayers(){for(const [name,factory] of layerFactories){try{layers.set(name,factory({view,scene:view.scene,guideScene:view.guideScene,signalScene:view.signalScene,overlayHost,bridge,helpers}));}catch(error){console.error('[VTT 3D] layer',name,error);}}}
 function stopLayers(){clearChains?.();clearChains=null;for(const [name,layer] of layers){try{layer?.dispose?.();}catch(error){console.error('[VTT 3D] layer',name,error);}}layers.clear();}
 function addLayer(name,factory){layerFactories.set(name,factory);if(layers.has(name)){layers.get(name)?.dispose?.();layers.delete(name);}if(view){try{layers.set(name,factory({view,scene:view.scene,guideScene:view.guideScene,signalScene:view.signalScene,overlayHost,bridge,helpers}));}catch(error){console.error('[VTT 3D] layer',name,error);}}}
 // Grid directions for the arrow keys: up is away from the viewer, right is to
 // the viewer's right, each snapped to the nearest row or column direction.
 function gridDirections(){if(!view)return null;const f=view.controls.target.clone().sub(view.camera.position);f.y=0;if(f.lengthSq()<1e-8)return null;
  const up=Math.abs(f.x)>Math.abs(f.z)?{x:Math.sign(f.x),y:0}:{x:0,y:Math.sign(f.z)};return {up,right:{x:-up.y,y:up.x}};}
 // Bring tokens into view (Find token, My token): the camera keeps its angle and comes in close (about 26 squares off
 // at most, Brandon October 2026: from far out it only looked like a ping), or backs off far enough for all of them. Returns their map points for the pulses.
 function focusTokens(ids){if(!view)return [];const wanted=new Set(ids||[]);
  const shown=(context.placements||[]).filter(p=>wanted.has(p.id)&&(context.isGM||!p.hidden)).map(world).filter(p=>tokenLevel===null||tokenLevel<0||p.level<=tokenLevel);
  if(!shown.length)return [];
  const mid={x:shown.reduce((a,p)=>a+p.x,0)/shown.length,y:shown.reduce((a,p)=>a+p.y,0)/shown.length,z:shown.reduce((a,p)=>a+p.z,0)/shown.length};
  const span=Math.max(...shown.map(p=>Math.hypot(p.x-mid.x,p.y-mid.y)),0);
  const offset=view.camera.position.clone().sub(view.controls.target),distance=Math.max(12+span*2.2,Math.min(offset.length(),26));
  view.focus(mid);view.camera.position.copy(view.controls.target).add(offset.setLength(distance));view.controls.update();
  return shown.map(p=>({...helpers.toMap(p.x,p.y),z:p.z}));}
 // Line-and-dot overlays drawn by the 3D overlay layer (wall-overlay.mjs), by name: 'walls', 'stairs', ...
 const overlays=new Map();
 let overlaysVersion=0;
 const overlaySignatures=new Map();
 const setOverlay=(name,list)=>{const next=Array.isArray(list)&&list.length?list:null,signature=next?JSON.stringify(next):'';if((overlaySignatures.get(name)||'')===signature)return;overlaySignatures.set(name,signature);if(next)overlays.set(name,next);else overlays.delete(name);overlaysVersion++;};
 // A refused walk's wall piece, outlined in red for a moment (wall-flash.mjs WALL_FLASH_MS).
 let flashTimer=0;
 function flashWall(met){if(!met?.a||!met?.b)return false;const base=Number.isFinite(met.base)?met.base:0,top=Number.isFinite(met.top)?met.top:base+2,colour='#ff5a4f';
  setOverlay('wall-flash',[{kind:'line',points:[{x:met.a.x,y:met.a.y,z:base},{x:met.b.x,y:met.b.y,z:base}],color:colour,opacity:1},{kind:'line',points:[{x:met.a.x,y:met.a.y,z:top},{x:met.b.x,y:met.b.y,z:top}],color:colour,opacity:1},
   {kind:'line',points:[{x:met.a.x,y:met.a.y,z:base},{x:met.a.x,y:met.a.y,z:top}],color:colour,opacity:1},{kind:'line',points:[{x:met.b.x,y:met.b.y,z:base},{x:met.b.x,y:met.b.y,z:top}],color:colour,opacity:1}]);
  clearTimeout(flashTimer);flashTimer=setTimeout(()=>setOverlay('wall-flash',[]),1800);return true;}
 window.vtt3d={get active(){return !!view;},flashWall,get overlays(){return overlays;},get overlaysVersion(){return overlaysVersion;},setOverlay,get wallOverlay(){return overlays.get('walls')||[];},setWallOverlay(list){setOverlay('walls',list);},hasArtPiece:edge=>!!sceneArtPieces&&hasArtPiece(edge,sceneArtPieces.pieces),clientToMap,gridDirections,focusTokens,get view(){return view;},addLayer,helpers,overlayHost};

 const planner=createRoutePlanner({context:()=>bridge.getContext(),onProgress:()=>{if(!routeLocked)refreshHeld(true);}});window.vtt3dPlanner=planner;
 const holding=()=>drag?.moved?drag.pointer:clickMoveTokenId?hoverPointer:null;
 function refreshHeld(preserve=false){
  const pointer=holding(),id=drag?.id??clickMoveTokenId;
  if(!pointer||!view||lift)return;
  const actor=find(id);
  hoverSignature='';
  // A completed path search can repaint the line. Only new pointer or
  // camera input picks a new surface. Never aim through a cut just made.
  if(preserve&&actor&&heldPick?.id===id&&!context.busy&&!context.targetMode)
   showMovementHover(pointer,actor,heldPick.hit);
  else showHover(pointer,actor);
 }

 function find(id){return context.placements?.find(p=>p.id===id);}
 function stackOrderOf(id){const value=Number(find(id)?.stackOrder);return Number.isFinite(value)?value:0;}
 function selected(){return find(context.selectedIds?.[0]);}
 function levelIndex(levelId){return Math.max(0,data?.levels?.findIndex(l=>l.id===levelId)??0);}
 // The floor a token counts as on for the Height cut (players are cut at the floor their own hero stands on). A
 // creature on foot that stands well below the floor it is filed under counts as on the floor its feet are at: one
 // dropped on the ground while the Director's Height was on an upper floor stood on the ground in plain view, and
 // every player below that floor had it cut away until it was moved (Brandon, November 25, 2026).
 function standingLevel(p,z){let i=levelIndex(p.levelId);const heights=data?.levelHeights;
  if(i<=0||!Number.isFinite(z)||!Array.isArray(heights)||['fly','hover'].includes(p.movementMode)||p._floorTraversal)return i;
  while(i>0&&Number.isFinite(heights[i])&&z<heights[i]-.6)i--;return i;}
 function world(p){const z=bridge.heightFor(p.id);return {id:p.id,x:p.column+(p.width||1)/2,y:p.row+(p.height||1)/2,z:Number.isFinite(z)?z:0,width:p.width||1,height:p.height||1,...drawnFootprint(p),color:p.color||p.borderColor||(p.team==='enemy'?'#d39184':'#a9d6c7'),level:standingLevel(p,z),hidden:!!p.hidden};}
 function destination(hit,p){return {column:Math.max(0,Math.round(hit.x-(p.width||1)/2)),row:Math.max(0,Math.round(hit.y-(p.height||1)/2))};}
 const REFUSED={'movement-pending':'Still moving the last token.','not-permitted':'You cannot move that token.','ability-selection-pending':'Finish the ability first.'};
 function movementKind(e){return dragMovementKind(e||{});}
 const pickAtClient=(x,y,options)=>view?.pick({clientX:x,clientY:y},options)??null;
 // A flying or hovering token is dragged on a flat sheet at its own height, keeping the gap between where it was
 // grabbed and its middle: it moves under the hand, square by square over the ground below it, and never jumps to
 // the ground point behind the pointer (Brandon, October 2026). Anything else follows the surface under the pointer.
 const airborne=p=>!!p&&['fly','hover'].includes(p.movementMode);
 // Reachability is cached for explicit stack inspection, forced movement
 // and narrow eave contacts. It never substitutes a lower walk target.
 let reachMemo=new Map(),reachKey='';
 // Z tapped while a token is held aims it at the next surface up under the pointer, and from the top round to the
 // lowest (surface-choice.mjs; Brandon, December 8, 2026). The aim is a height, kept until the token is put down:
 // over a square with a surface near that height the token is aimed there, anywhere else the board picks as usual.
 let aim=null;
 function reachesFor(p,kind){
  const key=[context.sceneId,p.id,p.column,p.row,p.levelId,p.width,p.height,p._supportSurfaceId,p._floorTraversal?.stairId,p._floorTraversal?.entry,window.terrainPrototype?.revision,window.wallPrototype?.revision].join('|');
  if(key!==reachKey){reachKey=key;reachMemo=new Map();}
  const read=hit=>{
   const to=destination(hit,p),target={...to,surfaceElevation:hit.z,levelId:hit.levelId??null,surfaceId:hit.surfaceId??null,rampId:hit.rampId??null};
   const k=[to.column,to.row,hit.z.toFixed(2),target.levelId,target.surfaceId,target.rampId].join('|');
   if(!reachMemo.has(k)){
    if(reachMemo.size>256)reachMemo.clear();
    const tp=window.terrainPrototype;
    reachMemo.set(k,tp?.design&&tp.walkPick?tp.walkPick(p,target):{reached:tp?.walkReaches?.(p.id,target)??null});
   }
   return reachMemo.get(k);
  };
  const reaches=hit=>read(hit).reached;
  reaches.connected=hit=>read(hit).connected;
  reaches.landingOf=hit=>read(hit).landingStairId;
  return reaches;
 }
 function explicitStack(x,y,p){
  return aimStack(view.stackAt(x,y),x,y,p,window.terrainPrototype?.supports,context.levels);
 }
 function behindOpening(e,hit,feet){
  if(!floorView?.guardOpenings)return false;
  const z=window.gmVision?.pinned?viewHeight():feet;
  return throughOpening(floorView,liveStructure().roofs,hit,z,h=>view.pointOnPlane(e.clientX,e.clientY,h));
 }
 function walkerHit(e,p){
  openingHit=null;
  const kind=movementKind(e);
  if(!p||airborne(p)||!view?.pickAll)return pickAtClient(e.clientX,e.clientY,{tokens:false});
  if(aim?.id===p.id){
   // Cycle a vertical stack at the chosen board column, even at a shallow
   // camera angle. Moving the pointer afterwards tracks the selected plane.
   const q=view.pointOnPlane(e.clientX,e.clientY,aim.z);
   if(!q)return null;
   const x=q.x+aim.dx,y=q.y+aim.dy;
   const anchor=Math.abs(x-aim.x)<.001&&Math.abs(y-aim.y)<.001;
   const meant=exactAim(explicitStack(x,y,p),aim,anchor);
   return meant?{...meant,aimed:true}:null;
  }
  const hits=view.pickAll({clientX:e.clientX,clientY:e.clientY});
  if(!walking(kind)&&kind!=='teleport'){
   const reaches=reachesFor(p,kind);
   return chooseSurface(hits,{reaches,connected:reaches.connected,level:bridge.heightFor?.(p.id)});
  }
  const level=bridge.heightFor?.(p.id);
  const tracking=held?.id===p.id&&!heldDecision?(held.stairId||held.landingStairId):null;
  let hit=followFooting(hits,{actor:p,tracking});
  // A thin continuous eave can occupy only part of the square. Don't
  // extend its snapping through a cutaway, a hole, or a visible deck.
  if(walking(kind)&&hit&&!hit.surfaceId&&!hit.rampId&&!tracking&&!window.gmVision?.pinned&&!p._floorTraversal&&Number.isFinite(level)&&hit.z<level-1.500001){
   const q=view.pointOnPlane(e.clientX,e.clientY,level);
   hit=slopeContinuation(q,p,level,window.terrainPrototype?.supports,context.levels,reachesFor(p,kind))??hit;
  }
  if(hit&&behindOpening(e,hit,level)){openingHit=hit;return null;}
  return hit;
 }
 function dragHit(e,p,air=drag?.air&&drag.id===p?.id?drag.air:null){
  if(!air)return walkerHit(e,p);
  const q=view?.pointOnPlane(e.clientX,e.clientY,air.z);if(!q)return null;
  const x=q.x+air.dx,y=q.y+air.dy;return {x,y,z:helpers.groundAt(x,y),levelId:null,surfaceId:null,rampId:null,air:air.z};}
 function clearGuides(){if(!view)return;(reachSignature='',view.setReachable([]));view.setPath([]);view.setMovementRoute(null);sayHeld(null);}
 // A short line by the pointer while a token is held over a square it cannot be put down on (or over no ground).
 let heldRoute=null,cycleRoute=null,routeLocked=false,waitingRoute=null;
 function pendingRoute(route,words){
  const last=waitingRoute;
  waitingRoute=route;
  if(!words){
   if(last)view?.collapseMovementRoute?.(last);
   sayHeld(null);return;
  }
  const rect=overlayHost.getBoundingClientRect();
  sayHeld(words,{clientX:rect.left+12,clientY:rect.top+28});
 }
 let heldNote=null,heldPick=null,heldDecision=false,hoverCheck=0,hoverTimer=0;
 function stopHoverCheck(){
  planner.cancelPreview();
  clearTimeout(hoverTimer);hoverCheck++;heldDecision=false;
  heldRoute=null;cycleRoute=null;routeLocked=false;
  document.getElementById('vtt-distance-ruler')?.removeAttribute('data-route-choice');
 }
 function sayHeld(words,e=null){
  if(!words){heldNote?.remove();heldNote=null;return;}
  if(!heldNote){heldNote=document.createElement('div');heldNote.className='vtt3d-held-note';heldNote.setAttribute('role','status');overlayHost.append(heldNote);}
  if(heldNote.textContent!==words)heldNote.textContent=words;
  if(e&&Number.isFinite(e.clientX)){
   const h=overlayHost.getBoundingClientRect(),x=e.clientX-h.left,y=e.clientY-h.top;
   heldNote.style.left=Math.max(4,x+18+heldNote.offsetWidth>h.width?x-18-heldNote.offsetWidth:x+18)+'px';
   heldNote.style.top=Math.max(4,Math.min(h.height-heldNote.offsetHeight-6,y+18))+'px';
  }
 }
 // The held token's box goes with the pointer; while it is held it lets the pointer through to the square under it
 // (integration.css .vtt3d-held), so the click that puts it down lands on the board, not on the token itself.
 function markHeld(id){for(const node of tokenLayer.querySelectorAll('.vtt3d-held'))if(node.dataset.placementId!==id)node.classList.remove('vtt3d-held');
  if(id)bridge.getTokenElement?.(id)?.classList.add('vtt3d-held');}
 // The tap itself: the next surface up from the one the held token is over, shown at once with its ruler.
 function aimHigher(){
  const id=drag?.id??clickMoveTokenId,p=find(id),e=hoverPointer;
  if(!p||!e||!view?.pickAll||context.busy||context.targetMode||(drag&&!drag.moved&&clickMoveTokenId!==id))return false;
  if(airborne(p)){sayHeld('A flier keeps its own height. Hold Z and drag to raise or lower it.',e);return false;}
  const current=dragHit(e,p)??aim;
  if(!current&&openingHit){
   const q=view.pointOnPlane(e.clientX,e.clientY,openingHit.z);
   if(!q)return false;
   aim={...openingHit,id,dx:openingHit.x-q.x,dy:openingHit.y-q.y};hoverSignature='';showHover(e,p);return true;
  }
  if(!current)return false;
  const next=(zDescending?nextSurfaceDown:nextSurfaceUp)(explicitStack(current.x,current.y,p),{reaches:reachesFor(p,movementKind(e)),current,level:bridge.heightFor?.(p.id)});
  if(!next){sayHeld('Nothing else above or below here.',e);return false;}
  const q=view.pointOnPlane(e.clientX,e.clientY,next.z);if(!q)return false;
  aim={...next,id,dx:next.x-q.x,dy:next.y-q.y};hoverSignature='';showHover(e,p);return true;}
 function cancelDrag(){openingHit=null;aim=null;heldPick=null;stopHoverCheck();sayHeld(null);markHeld(null);clickMoveTokenId=null;
  if(zTap){clearTimeout(zTap);zTap=null;}
  hoverPointer=null;held=null;const previous=drag;drag=null;if(previous&&tokenLayer.hasPointerCapture(previous.pointerId))tokenLayer.releasePointerCapture(previous.pointerId);bridge.endMovementPreview?.();clearGuides();hoverSignature='';}
 // A creature that is not the player's own is not moved, but it may be pushed (Ctrl held: a forced move).
 const mayMove=(p,e)=>p.canMove!==false||(movementKind(e)==='forced'&&p.canPush!==false);
 async function commit(hit,p,e,intent=null){if(!p||!mayMove(p,e)||context.busy){cancelDrag();return;}const to=destination(hit,p);intent=intent||bridge.captureMovementPreview?.();
  const matches=intent&&intent.placementId===p.id&&intent.column===to.column&&intent.row===to.row
   &&(intent.rampId??null)===(hit.rampId??null)&&(intent.levelId??null)===(hit.levelId??null)&&(intent.surfaceId??null)===(hit.surfaceId??null)
   &&(hit.rampId||Number.isFinite(intent.surfaceElevation)&&Math.abs(intent.surfaceElevation-hit.z)<.55);
  if(!matches){bridge.previewMovement?.({placementId:p.id,...to,surfaceElevation:hit.z,levelId:hit.levelId??null,surfaceId:hit.surfaceId??null,rampId:hit.rampId??null,movementKind:movementKind(e),straight:!!e.altKey});intent=bridge.captureMovementPreview?.();}
  // End the drag separately from playback. A door or other decision can
  // still cancel it. Playback starts at submission of each validated leg.
  const trail=heldRoute||getCurrentMeasurementPresentation();
  const priced=trail&&walking(movementKind(e))?{...trail,walkPlan:true}:trail;
  cancelDrag();view?.collapseMovementRoute?.(!intent?.needsChoice&&priced?JSON.parse(JSON.stringify(priced)):null);
  // A drop that is refused says why where it can be seen (the board's own status line is read out, not shown).
  const status=document.querySelector('#active-scene-status'),said=status?.textContent;
  try{const result=await bridge.move({...intent,placementId:p.id,...to,surfaceElevation:hit.z,levelId:hit.levelId??null,surfaceId:hit.surfaceId??null,rampId:hit.rampId??null,movementKind:movementKind(e),aimed:hit.aimed===true,manual:!!(intent?.manual||e.altKey)});
   if(result?.accepted===false)view?.collapseMovementRoute?.(null);
   if(result?.accepted===false&&!['unchanged','said'].includes(result.reason)){const words=REFUSED[result.reason]||(typeof result.reason==='string'&&/\s/.test(result.reason)?result.reason:status&&status.textContent!==said?status.textContent:'The token was not moved there.');window.UIKit?.toast?.(words,'warning');}}
  catch(error){console.error('[VTT 3D] move',error);window.UIKit?.toast?.(error?.message||'The token was not moved there.','warning');view?.collapseMovementRoute?.(null);}
  context=bridge.getContext();}
 // Mouse-up freezes the visible contact and the currently drawn path.
 // Pending searches are cancellable and cannot change the contact.
 function settleRoute(e,p){
  if(!p)return;
  const current=heldPick?.id===p.id&&heldPick.kind===movementKind(e)&&
    Math.hypot(e.clientX-heldPick.clientX,e.clientY-heldPick.clientY)<1;
  if(!current)showHover(e,p);
 }
 function showHover(e,p=selected()){
  if(!view||lift)return;
  if(Number.isFinite(e.clientX)&&Number.isFinite(e.clientY))hoverPointer={clientX:e.clientX,clientY:e.clientY,shiftKey:!!e.shiftKey,ctrlKey:!!e.ctrlKey,altKey:!!e.altKey,metaKey:!!e.metaKey};
  if(context.targetMode==='area'||context.targetMode==='move'){const hit=pickAtClient(e.clientX,e.clientY,{tokens:false});if(hit){const cell={column:Math.floor(hit.x),row:Math.floor(hit.y)},key=`ability:${context.targetMode}:${cell.column}:${cell.row}`;if(key!==hoverSignature){hoverSignature=key;bridge.previewAbility?.(cell);context=bridge.getContext();paintAbilityGuide();}}return;}
  if(!p||(!drag?.moved&&clickMoveTokenId!==p.id)||context.busy||context.targetMode){if(hoverSignature){(reachSignature='',view.setReachable([]));view.setPath([]);hoverSignature='';}return;}
  showMovementHover(e,p,dragHit(e,p));
 }
 function showMovementHover(e,p,hit){
  const previousPick=heldPick;
  heldPick=hit?{id:p.id,hit,clientX:e.clientX,clientY:e.clientY,kind:movementKind(e)}:null;
  const follow=!!drag?.moved&&walking(movementKind(e))&&!airborne(p)&&!Number.isFinite(hit?.air);
  if(!hit){
   const z=held?.id===p.id?held.z:world(p).z;
   const cursor=follow?view.pointOnPlane(e.clientX,e.clientY,z):null;
   stopHoverCheck();bridge.endMovementPreview?.();clearGuides();hoverSignature='';
   held=cursor?{id:p.id,x:cursor.x,y:cursor.y,z,inspect:null}:null;
   sayHeld(openingHit?'Opening · Tap Z to aim below. Release to cancel.':aim?'Selected floor ends here. Tap Z to change floors or release to cancel.':'No ground here. Release to cancel.',e);return;
  }
  const dest=destination(hit,p),key=[p.id,dest.column,dest.row,hit.rampId?'ramp':hit.z.toFixed(2),hit.levelId,hit.surfaceId,hit.rampId,movementKind(e),!!hit.aimed,!!e.altKey,Boolean(drag?.moved)].join(':');
  if(key===hoverSignature){
   // Only the cursor moved. Keep the same snapped command and avoid
   // running the pathfinder on every pixel within that square.
   if(follow&&held?.id===p.id)held={...held,...heldPosition(hit,held,true)};
   // Keep the height of the displayed route even on a shallow slope. A
   // change of square, surface, level, ramp or elevation band gets a new key.
   if(previousPick?.id===p.id&&walking(heldPick.kind)&&!hit.rampId)
    heldPick.hit={...hit,z:previousPick.hit.z};
   return;
  }
  hoverSignature=key;stopHoverCheck();
  const preview=bridge.previewMovement?.({placementId:p.id,...dest,surfaceElevation:hit.z,levelId:hit.levelId??null,surfaceId:hit.surfaceId??null,rampId:hit.rampId??null,movementKind:movementKind(e),straight:!!e.altKey});
  // An aimed token says where it is aimed (how far above or below where it stands), unless there is a reason it cannot go.
  const aimedNote=heightCue({kind:movementKind(e),hit,from:bridge.heightFor?.(p.id),preview,
    inspection:window.gmVision?.pinned?viewHeight():null});
  {const why=preview?.blocked||preview?.fallWarning||(preview?.passThrough?'Pass through solid matter.':null)||(!mayMove(p,e)&&p.canPush!==false?'Not yours to move. Hold Ctrl to push it.':null);sayHeld(why&&aimedNote?aimedNote+'\n'+why:why||aimedNote,e);}
  const source=world(p),airZ=Number.isFinite(hit.air)?hit.air:null;
  const footing=dragFooting({kind:movementKind(e),airborne:airborne(p),airZ,preview,hit,source,aimed:!!hit.aimed});
  heldDecision=footing.rejected;
  if(heldDecision)document.getElementById('vtt-distance-ruler')?.setAttribute('data-route-choice','');
  if(preview?.proposal){
   const proposal=preview.proposal,request=hoverCheck;
   const paint=picture=>{
    if(hoverCheck!==request)return;
    heldRoute=picture?.route??null;
    cycleRoute=picture?.canCycle?()=>{
     const next=proposal.change();
     if(next){routeLocked=true;paint(next);}
    }:null;
    const note=picture?.note||proposal.note;
    sayHeld(hit.aimed&&aimedNote?aimedNote+'\n'+note:note,e);
    view.setPath([]);view.setMovementRoute(heldRoute);
   };
   paint(proposal.initial);
   if(proposal.pending)hoverTimer=setTimeout(async()=>{
    try{
     if(hoverCheck!==request||routeLocked)return;
     const ready=await proposal.pending();
     if(hoverCheck!==request||routeLocked)return;
     if(ready)paint(ready);
     else if(!heldRoute)sayHeld(proposal.unavailable,e);
    }catch(err){console.warn('[VTT 3D] Route search unavailable',err);}
   },90);
  }
  const mark=preview?.previewStop||dest;
  const displayHeight=preview?.previewStop?.surfaceElevation??footing.targetZ;
  const cells=[];
  for(let x=0;x<(p.width||1);x++)for(let y=0;y<(p.height||1);y++)
   cells.push({x:mark.column+x+.5,y:mark.row+y+.5,z:displayHeight,level:preview?.previewStop?-1:hit.level});
  reachSignature='';view.setReachable(cells);
  const to={x:dest.column+(p.width||1)/2,y:dest.row+(p.height||1)/2,z:footing.z};
  // The miniature follows the cursor across barriers, while the route,
  // square, permissions and camera keep their own independent checks.
  view.setMovementRoute(heldRoute||(heldDecision?null:preview?.route??null));
  view.setPath(heldDecision||heldRoute||preview?.route?[]:[source,to]);
  held={id:p.id,...heldPosition(hit,to,follow),
   inspect:footing.inspect,stairId:heldDecision?null:preview?.predictedLanding?.placement?._floorTraversal?.stairId,
   landingStairId:heldDecision?null:preview?.predictedLanding?.landingStairId};
 }

 // Board pointer routing. Hover and click-to-move run before the VTT's own
 // surface handlers only while a token or an ability is waiting for a square.
 const claims=()=>!!clickMoveTokenId||context.targetMode==='area'||context.targetMode==='move';
 let surfaceDown=null;
 mapSurface.addEventListener('pointermove',e=>{if(!e.buttons)showHover(e);});
 // Aiming an ability: going over a mini (its box stands over the squares behind it) is not leaving the board, so
 // the offered squares stay drawn and the aim follows the ground under the pointer.
 const aiming=()=>context.targetMode==='area'||context.targetMode==='move';
 tokenLayer.addEventListener('pointermove',e=>{if(!e.buttons&&aiming())showHover(e);});
 mapSurface.addEventListener('pointerleave',()=>{if(!drag&&!clickMoveTokenId&&!aiming()){bridge.endMovementPreview?.();clearGuides();hoverSignature='';}});
 mapSurface.addEventListener('pointerdown',e=>{if(e.button!==0||e.altKey||!view||!claims())return;e.preventDefault();e.stopImmediatePropagation();surfaceDown={x:e.clientX,y:e.clientY};},true);
 mapSurface.addEventListener('pointerup',e=>{if(e.button!==0||!surfaceDown)return;const start=surfaceDown;surfaceDown=null;e.preventDefault();e.stopImmediatePropagation();
  // A held token is put down by this click whatever happens: a little movement of the hand, or a click off the map
  // (no square under it: it stays where it was), never leaves it held. An ability's pick still wants a clean click.
  if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>5&&!clickMoveTokenId)return;
  const hit=pickAtClient(e.clientX,e.clientY,{tokens:false});if(!hit){if(clickMoveTokenId)cancelDrag();return;}
  if(context.targetMode==='area'||context.targetMode==='move'){bridge.pickAbility?.({column:Math.floor(hit.x),row:Math.floor(hit.y)});return;}
  if(!clickMoveTokenId)return;const mover=find(clickMoveTokenId);showHover(e,mover);settleRoute(e,mover);const intent=bridge.captureMovementPreview?.();const picked=heldPick?.id===mover.id?heldPick.hit:null;if(!picked){cancelDrag();return;}commit(picked,mover,e,intent);},true);

 // Tokens: select, drag or click-to-move, through the VTT bridge.
 tokenLayer.addEventListener('pointerdown',e=>{const node=e.target.closest('[data-placement-id]');if(!node||e.target.closest('[data-token-trigger-ready],[data-token-judgment-mark],[data-token-hidden-effect],button'))return;
  // Alt + click is a ping, on a token as on the ground (Brandon, November 25, 2026: "allow pings on top of tokens"):
  // the token's own square is pinged, and the token is not picked up. Alt + right click is the Director's "look here".
  if(e.altKey&&(e.button===0||e.button===2)){if(bridge.pingToken?.(node.dataset.placementId,e)){e.preventDefault();e.stopImmediatePropagation();}return;}
  if(e.button!==0)return;e.preventDefault();e.stopImmediatePropagation();if(lift)return;const id=node.dataset.placementId;
  // A move or an area is aimed at the ground under the pointer, also through a mini standing in front of it; only a
  // click on the creature's own squares picks the creature (a push aimed into it).
  if(aiming()){const p=find(id),hit=pickAtClient(e.clientX,e.clientY,{tokens:false});
   if(hit&&!(p&&hit.x>=p.column&&hit.x<p.column+(p.width||1)&&hit.y>=p.row&&hit.y<p.row+(p.height||1))){bridge.pickAbility?.({column:Math.floor(hit.x),row:Math.floor(hit.y)});return;}}
  if(context.targetMode){const p=find(id);if(p)bridge.pickAbility?.({column:p.column,row:p.row,placementId:id});return;}
  if(bridge.target(id,{clientX:e.clientX,clientY:e.clientY}))return;
  if(floorView?.guardOpenings&&!e.ctrlKey&&id!==context.selectedIds?.[0]&&behindOpening(e,{z:bridge.heightFor(id)},viewHeight())){
   sayHeld('Opening · Lower Height to select the token below.',e);return;
  }
  const p=find(id);
  if(zHeld&&p&&p.canMove!==false&&!context.busy){cancelDrag();if(!context.selectedIds?.includes(id))bridge.select(id);board.focus({preventScroll:true});startLift(p,e);return;}
  // A held token is put down by the next click. On itself it stays where it stands (it is not picked up again);
  // on another token it goes to the square under the pointer.
  // Shift-click adds to (or takes from) the selection; it never puts a carried token down on the clicked one
  // (it used to put the carried token on that token's square). Brandon, October 16, 2026.
  if(clickMoveTokenId&&e.shiftKey){cancelDrag();bridge.select(id,{additive:true});board.focus({preventScroll:true});return;}
  if(clickMoveTokenId){const mover=find(clickMoveTokenId);if(id===clickMoveTokenId||!mover){cancelDrag();return;}
   showHover(e,mover);settleRoute(e,mover);const hit=heldPick?.id===mover.id?heldPick.hit:null;if(!hit){cancelDrag();return;}commit(hit,mover,e,bridge.captureMovementPreview?.());return;}
  // Shift is also the Draw Steel shift (a drag with it held shifts). So with Shift the choice waits for the release: a
  // click adds the token to (or takes it from) the selection; a drag moves this token alone, never the others selected
  // with it (Brandon, November 17, 2026: grabbing one minion made another one vanish, carried along with it).
  if(!e.shiftKey&&!context.selectedIds?.includes(id))bridge.select(id);planner.warm(find(id));clickMoveTokenId=null;board.focus({preventScroll:true});
  drag={id,x:e.clientX,y:e.clientY,pointerId:e.pointerId,moved:false,shift:!!e.shiftKey,addOnClick:!!e.shiftKey};tokenLayer.setPointerCapture(e.pointerId);
  if(airborne(p)&&view){const w=world(p),q=view.pointOnPlane(e.clientX,e.clientY,w.z);if(q)drag.air={z:w.z,dx:w.x-q.x,dy:w.y-q.y};}},true);
 // Hold Z and drag a token up or down to raise or lower it, a square at a time; a label says how high it stands
 // above what is under it. Letting go saves the height, and a token that walked starts flying (Brandon, October
 // 2026). Players may lift their own tokens.
 let zHeld=false,lift=null,liftLabel=null;
 const typing=t=>!!t?.closest?.('input,textarea,select,[contenteditable]');
 // Z pressed while a token is already held switches it to up and down, as Shift and Space switch how it moves;
 // Z let go turns it back to sideways, from its new height (Brandon, October 2026).
 // A tap of Z (down and up again within Z_TAP, the hand not yet lifting) is not a lift: it aims the held token at the
 // next surface up (aimHigher; Brandon, December 8, 2026). So the lift begins only once Z has been held that long, or
 // the wheel is turned.
 const Z_TAP=220;let zTap=null;let zDescending=false;
 const beginHeldLift=()=>{if(zTap){clearTimeout(zTap);zTap=null;}if(zHeld&&!lift&&(drag||clickMoveTokenId))liftHeld();};
 document.addEventListener('keydown',e=>{if((e.key==='z'||e.key==='Z')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!typing(e.target)){if(e.repeat&&zHeld)return;zDescending=e.shiftKey;zHeld=true;if(!lift&&!zTap&&(drag||clickMoveTokenId))zTap=setTimeout(beginHeldLift,Z_TAP);}},true);
 document.addEventListener('keyup',e=>{if(e.key==='z'||e.key==='Z'){zHeld=false;if(zTap){clearTimeout(zTap);zTap=null;aimHigher();}else if(lift?.from)endLift(true,true);}},true);
 window.addEventListener('blur',()=>{if(zTap){clearTimeout(zTap);zTap=null;}zHeld=false;const from=lift?.from;endLift(false);if(from)cancelDrag();});
 // What a token would stand on below the height it is at: a floor, a ramp or the ground (the tether's own rule).
 function supportUnder(w){const below=tethers([{...w,level:-1}])[0];return Number.isFinite(below?.bottom)?below.bottom:w.z;}
 function startLift(p,e){const w=world(p);lift={id:p.id,pointerId:e.pointerId,from:null,y:e.clientY,start:w.z,z:w.z,floor:supportUnder(w),x:w.x,yy:w.y};tokenLayer.setPointerCapture(e.pointerId);
  held={id:p.id,x:w.x,y:w.y,z:w.z};showLift();}
 // A token already held (being dragged) goes up and down from where the pointer is now; the
 // sideways preview is put away while it does.
 function liftHeld(){const id=drag?.id??clickMoveTokenId,p=find(id),pointer=drag?.pointer??(drag?{clientX:drag.x,clientY:drag.y}:hoverPointer);
  if(!p||p.canMove===false||context.busy||!pointer||!view)return;
  bridge.endMovementPreview?.();clearGuides();hoverSignature='';const w=world(p);
  lift={id,pointerId:drag?drag.pointerId:null,from:drag?'drag':'hold',y:pointer.clientY,start:w.z,z:w.z,floor:supportUnder(w),x:w.x,yy:w.y};held={id,x:w.x,y:w.y,z:w.z};showLift();}
 function moveLift(e){if(!lift||!view)return;const at={x:lift.x,y:lift.yy},a=view.project({...at,z:lift.start}),b=view.project({...at,z:lift.start+1});
  if(e&&Number.isFinite(e.clientY))lift.lastY=e.clientY;
  const perSquare=Math.max(8,Math.abs(a.y-b.y)),steps=Math.round((lift.y-(lift.lastY??lift.y))/perSquare)+(lift.wheel||0);
  lift.z=steps?Math.max(Math.ceil(lift.floor-.01),Math.round(lift.start)+steps):lift.start;held={id:lift.id,x:lift.x,y:lift.yy,z:lift.z};showLift();}
 // Z held and the wheel turned (Brandon, November 25, 2026: "press z and scroll to make a waypoint and adjust height").
 // A held token goes up or down a square a notch, and that height is its waypoint: letting go of Z carries on sideways
 // from it (a height set by moving the hand still wants a right click to be kept). With the Measure tool (hold M)
 // pressing Z has dropped a corner and put the line on the Z axis (drag-ruler.js, December 1, 2026: it stays there
 // after Z is let go, until a right click), and each notch raises the line's end a square.
 function wheelHeight(e){
  if(zHeld&&zTap)beginHeldLift();
  if(!zHeld||!(lift||isMeasureToolMeasuring()))return false;
  // Then the wheel is not a zoom: a turn too small to be a step yet (a touchpad) is taken and waited on.
  const notches=wheelNotches(e);if(!notches)return true;
  if(lift){lift.wheel=(lift.wheel||0)+notches;moveLift(null);if(lift.from)lift.locked=lift.z;showLift();return true;}
  return nudgeMeasureHeight(notches);
 }
 function showLift(){if(!lift||!view)return;if(!liftLabel){liftLabel=document.createElement('div');liftLabel.className='vtt3d-lift-label';liftLabel.setAttribute('role','status');overlayHost.append(liftLabel);}
  const up=Math.max(0,Math.round(lift.z-lift.floor)),q=view.project({x:lift.x,y:lift.yy,z:lift.z}),canvasRect=canvas.getBoundingClientRect(),hostRect=overlayHost.getBoundingClientRect();
  liftLabel.textContent=(up?`${up} ${up===1?'square':'squares'} up`:'On the ground')+(lift.locked===lift.z?' (waypoint)':'');liftLabel.style.left=`${canvasRect.left-hostRect.left+q.x}px`;liftLabel.style.top=`${canvasRect.top-hostRect.top+q.y}px`;}
 // Right-click while a held token goes up and down: a waypoint at that height. The height is kept (saved now), and
 // letting go of Z goes on sideways from there (Brandon, October 2026). Another right-click moves the waypoint.
 async function lockLift(){const done=lift;if(!done?.from)return false;done.locked=done.z;showLift();
  if(done.z!==(done.saved??done.start)){done.saved=done.z;try{await bridge.setHeight?.(done.id,done.z,{landed:done.z<=done.floor+.01});}finally{context=bridge.getContext();}}return true;}
 // keepHolding: Z let go while the token is still held. It goes on sideways from its last waypoint's height, or from
 // where it started when no waypoint was made. Letting go of the mouse instead keeps the height it is at.
 async function endLift(save,keepHolding=false){const done=lift;lift=null;liftLabel?.remove();liftLabel=null;if(!done)return;
  if(!done.from&&tokenLayer.hasPointerCapture(done.pointerId))tokenLayer.releasePointerCapture(done.pointerId);
  const z=keepHolding?(done.locked??done.start):done.z;
  if(save&&z!==(done.saved??done.start)){try{await bridge.setHeight?.(done.id,z,{landed:z<=done.floor+.01});}finally{context=bridge.getContext();}}
  held=null;
  if(keepHolding&&(drag?.id===done.id||clickMoveTokenId===done.id)){
   // Raised (or lowered) and then carried on sideways: it is carried at that height under the hand, as a flying token
   // is, not to the ground point behind the pointer. Without this it was put down at a square that was not under it,
   // or not at all when the pointer was over no ground (Brandon, October 16, 2026: Z and right-click glitching).
   if(drag&&z>done.floor+.01&&view){const pointer=drag.pointer??{clientX:drag.x,clientY:drag.y},q=view.pointOnPlane(pointer.clientX,pointer.clientY,z);if(q)drag.air={z,dx:done.x-q.x,dy:done.yy-q.y};}
   else if(drag&&!(z>done.floor+.01))drag.air=null;
   if(drag?.air)drag.air.z=z;hoverSignature='';const pointer=drag?.pointer??hoverPointer;if(pointer)showHover(pointer,find(done.id));}}
 const liftPointer=e=>!!lift&&(lift.pointerId===null||e.pointerId===lift.pointerId);
 window.addEventListener('pointermove',e=>{if(liftPointer(e)&&!(lift.from==='hold'&&(e.buttons&6))){e.stopPropagation();moveLift(e);}},true);
 // Letting go of the mouse (or the click that puts a click-held token down) keeps the height, and ends the hold.
 window.addEventListener('pointerup',e=>{if(liftPointer(e)&&e.button===0){e.preventDefault();e.stopPropagation();const from=lift.from;endLift(true);if(from)cancelDrag();}},true);
 window.addEventListener('pointercancel',e=>{if(liftPointer(e)){const from=lift.from;endLift(false);if(from)cancelDrag();}},true);
 // The held token is followed at the window, not by pointer capture: pressing
 // another mouse button to turn or pan the view can drop the capture, and the
 // left button's release must still drop the token where it is held.
 window.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.pointerId||lift)return;e.stopPropagation();drag.pointer={clientX:e.clientX,clientY:e.clientY,shiftKey:e.shiftKey,ctrlKey:e.ctrlKey,altKey:e.altKey,metaKey:e.metaKey};if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>5){drag.moved=true;if(drag.addOnClick){drag.addOnClick=false;bridge.select(drag.id);}markHeld(drag.id);}if(drag.moved)showHover(e,find(drag.id));if(!(e.buttons&1))finishDrag(e);},true);
 window.addEventListener('pointerup',e=>{if(!drag||e.pointerId!==drag.pointerId||(e.buttons&1))return;e.preventDefault();e.stopPropagation();finishDrag(e);},true);
 function finishDrag(e){const released=drag;if(!released)return;
  // Mouse-up can beat key-up by one frame. A pending short press still
  // selects a floor before the final route is captured. A lift has its own handler.
  if(released.moved&&zHeld&&zTap){clearTimeout(zTap);zTap=null;aimHigher();}
  if(released.moved)settleRoute(e,find(released.id));
  const intent=bridge.captureMovementPreview?.(),p=find(released.id);
  // A temporary art cut or a late frame cannot replace the floor that
  // was highlighted under a stationary pointer on the last preview.
  const frozen=heldPick?.id===p?.id&&heldPick&&heldPick.kind===movementKind(e)&&
   Math.hypot(e.clientX-heldPick.clientX,e.clientY-heldPick.clientY)<1;
  const hit=released.moved&&p?(frozen?heldPick.hit:dragHit(e,p,released.air||null)):null;
  // A click (no drag) only selects the token, which the press already did; only a drag moves it, and letting go puts
  // it down. It used to pick the token up, and the next click on the map moved it (Brandon, October 16, 2026: "clicking
  // should select it. But you have to begin to drag it to move it").
  // The aim outlives the drag by this one look, so the drop lands on the surface that was aimed at.
  if(hit)commit(hit,p,e,intent);
  else {cancelDrag();if(!released.moved&&released.addOnClick)bridge.select(released.id,{additive:true});}}
 window.addEventListener('pointercancel',e=>{if(drag&&e.pointerId===drag.pointerId)cancelDrag();},true);
 tokenLayer.addEventListener('contextmenu',e=>{const node=e.target.closest('[data-placement-id]');if(!node)return;e.preventDefault();e.stopImmediatePropagation();bridge.openSettings(node.dataset.placementId,{clientX:e.clientX,clientY:e.clientY});},true);
 window.addEventListener('blur',cancelDrag);document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelDrag();});
 const refreshDragKeys=e=>{if(lift&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();const from=lift.from;endLift(false);if(from)cancelDrag();return;}if(lift)return;if((!drag&&!clickMoveTokenId)||e.target?.closest?.('input,textarea,select,[contenteditable],button,dialog'))return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancelDrag();return;}
  if(e.type==='keydown'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&(drag?.moved||clickMoveTokenId)){
   // Keep keyboard focus on a held piece. Only a second validated route
   // can cycle, even while the planner is finishing its search.
   if(e.key==='Tab'&&(drag?.moved||cycleRoute)){
    e.preventDefault();e.stopImmediatePropagation();
    if(!e.repeat)cycleRoute?.();
    return;
   }
  }
  if((drag?.moved||clickMoveTokenId)&&['Shift','Control',' ','Alt'].includes(e.key)){const pointer=drag?.pointer??hoverPointer;if(pointer){hoverSignature='';showHover({...pointer,ctrlKey:e.ctrlKey,shiftKey:e.shiftKey,altKey:e.altKey},find(drag?.id??clickMoveTokenId));}}};
 document.addEventListener('keydown',refreshDragKeys,true);document.addEventListener('keyup',refreshDragKeys,true);
 document.addEventListener('vtt3d:movement-preview-cancelled',cancelDrag);

 // Camera: middle turns, right drags the ground, wheel zooms; all at once if wanted,
 // and while a token is held (its preview follows the moving view).
 const inBoard=e=>!!(e.target?.closest?.('#vtt-map-surface,#vtt-board3d-token-host,#vtt-board3d')||(drag&&e.target===tokenLayer));
 bindCameraInput({controls:{orbit:(dx,dy)=>view?.orbit(dx,dy)},zoomAt:(x,y,d)=>view?.zoomAt(x,y,d),grabStart:(x,y)=>view?.grabStart(x,y),grabMove:(x,y)=>view?.grabMove(x,y),inBoard,onChange:()=>refreshHeld(),
  // A quick right click while a token is held drops a corner of its path there, as on the 2D board.
  // A right click: a waypoint. For a held token going up and down, at that height; for one carried sideways, a corner
  // of its route; for the Measure tool (hold M) while its line follows the pointer, a corner of the line.
  onRightClick:()=>{if(lift?.from){lockLift();return true;}if(!drag?.moved&&!clickMoveTokenId)return addMeasureToolNode();if(addExternalMeasurementNode()){hoverSignature='';refreshHeld();}return true;},
  onWheel:e=>wheelHeight(e)});

 let guideSignature='',areaPreview=null;
 // An ability's area while it is being placed: the same see-through volume as templates
 // (area-volume.mjs), dashed, on the squares it would cover, as tall as it is wide.
 function paintAreaPreview(guide,levelHeight){
  areaPreview?.dispose?.();if(areaPreview?.group)view.guideScene.remove(areaPreview.group);areaPreview=null;
  const cell=guide?.previewCell;if(!cell||guide.kind!=='area'||!view)return;
  const width=guide.width||1,depth=guide.height||width,squares=[];for(let x=0;x<width;x++)for(let y=0;y<depth;y++)squares.push({column:cell.column+x,row:cell.row+y});
  const onFloor=guide.levelId&&guide.levelId!=='level-0';
  areaPreview=buildAreaVolume({squares,baseAt:(column,row)=>onFloor?levelHeight:helpers.groundAt(column+.5,row+.5),height:Math.max(1,Math.min(width,depth)),color:'#38bdf8',dashed:true});
  view.guideScene.add(areaPreview.group);
 }
 // An ability's range: the square around its user, at the user's height (the 2D range box).
 function paintAbilityRange(guide){
  const source=guide?.source,raw=guide?.distance,range=typeof raw==='number'?raw:Number(raw?.within??raw?.range??raw?.value??0);
  if(!source||!Number.isFinite(source.column)||!(range>0)){setOverlay('ability-range',[]);return;}
  const z=Number.isFinite(bridge.heightFor(source.id))?bridge.heightFor(source.id):0,left=source.column-range,top=source.row-range,right=source.column+(source.width||1)+range,bottom=source.row+(source.height||1)+range;
  setOverlay('ability-range',[{kind:'line',points:[{x:left,y:top,z},{x:right,y:top,z},{x:right,y:bottom,z},{x:left,y:bottom,z},{x:left,y:top,z}],color:'#ffffff',opacity:.9}]);
 }
 // A forced move being aimed (Brandon, November 4, 2026): the squares it may end on, on the ground; the creature
 // standing where it would land (guideHeld, as a dragged token is shown); a thick route to it with what it moves. The
 // ability's range box is not drawn for a move: it is the pusher's reach, not where the creature can go.
 function paintAbilityGuide(){if(!view)return;const guide=context.abilityGuide,signature=JSON.stringify(guide);if(signature===guideSignature)return;guideSignature=signature;
  paintAbilityRange(guide?.kind==='move'?null:guide);if(guide?.kind!=='area')paintAreaPreview(null);guideHeld=null;guideRoute=null;
  if(!guide||guide.committing){(reachSignature='',view.setReachable([]),view.setReachablePaid?.([],[]));view.setPath([]);return;}
  const level=context.levels?.find(l=>l.id===guide.levelId),height=Number(level?.elevationSquares)||0,onFloor=guide.levelId&&guide.levelId!=='level-0';
  const ground=(x,y)=>onFloor?height:(Number.isFinite(helpers.groundAt?.(x,y))?helpers.groundAt(x,y):height);
  const at=cell=>({x:cell.column+.5,y:cell.row+.5,z:Number.isFinite(cell.rawHeight)?cell.rawHeight:ground(cell.column+.5,cell.row+.5),level:-1});
  // The offered squares are drawn again only when they change, not on every move of the pointer.
  if(guide.kind==='move'){const reach=JSON.stringify([guide.legalCells||[],guide.freeDistance??null,guide.price||null,guide.wallCells||[]]);if(reach!==reachSignature){reachSignature=reach;
    // A teleport that goes farther for a price: the free squares as always, each price a band of its own.
    const priced=guide.price&&Number.isFinite(guide.freeDistance)?teleportCostBands(guide.legalCells||[],guide.origins||guide.target,guide.freeDistance,guide.price):null;
    view.setReachable((priced?priced.free:(guide.legalCells||[])).map(at));
    // A push's squares past a wall on its own line are offered too, in the second colour: picking one is the full
    // push into that wall (Brandon, November 28, 2026: "show the options for where to drop them all the way through walls").
    const past=!priced&&guide.movementKind!=='teleport'?(guide.wallCells||[]):[];
    view.setReachablePaid?.(priced?priced.bands.filter(b=>b.spend%2===1).flatMap(b=>b.cells).map(at):past.map(at),(priced?priced.bands:[]).filter(b=>b.spend%2===0).flatMap(b=>b.cells).map(at));}view.setPath([]);
   const target=guide.target,land=guide.landing;
   if(target&&land){const w=target.width||1,h=target.height||1,from=world(target),x=land.column+w/2,y=land.row+h/2,z=ground(x,y);
    if(land.column!==target.column||land.row!==target.row)guideHeld={id:target.id,x,y,z};
    // A teleport is drawn with the slide's squares, but it is named for what it is.
    const verb=String(guide.movementKind==='teleport'?'teleport':(guide.verb||'move'));
    const hit=land.wall?'a wall':land.collidedIds?.length?'a creature':'';
    const price=guide.price&&Number.isFinite(guide.freeDistance)?teleportCost(land.moved,guide.freeDistance,guide.price):null;
    const priceText=price?.spend?` · ${teleportCostLabel(price.spend,guide.price)}${price.short?` (${price.short} short)`:''}`:'';
    // Tags, not a sentence (Brandon, November 28, 2026: "push x wall y damage z"): the square asked for (over the
    // push's own distance as "7/6"), what stops it and after how many squares, and the damage. "Push 6 · wall 2 · damage 6".
    const asked=Number.isFinite(land.asked)?Math.max(land.asked,land.moved):land.moved,over=Number.isFinite(guide.distance)&&guide.movementKind!=='teleport'&&asked>guide.distance;
    const text=`${verb[0].toUpperCase()}${verb.slice(1)} ${asked}${over?`/${guide.distance}`:''}${hit?` · ${land.wall?'wall':'creature'} ${land.moved}${land.damage>0?` · damage ${land.damage}`:''}`:''}${priceText}`;
    // A push that moves nothing still says what it does: a creature against a wall pushed 1 is "Push 0 · hits a wall
    // for 3" (it was shown nothing at all; Brandon, November 25, 2026).
    guideRoute=land.moved||hit?{pieces:land.moved?[{points:[{x:from.x,y:from.y,z:from.z},{x,y,z}],color:'#f59e0b'}]:[],total:{text,at:{x,y,z:z+1.6}}}:null;}
  }
  else if(guide.kind==='area'){(reachSignature='',view.setReachable([]),view.setReachablePaid?.([],[]));view.setPath([]);paintAreaPreview(guide,height);return;}
  else{(reachSignature='',view.setReachable([]));view.setPath([]);}
 }
 let gridVisible=null,warmSignature='';
 bridge.subscribe(next=>{const selectedNow=next.placements?.find(p=>p.id===next.selectedIds?.[0]);const warmKey=selectedNow&&selectedNow.canMove?[selectedNow.id,selectedNow.column,selectedNow.row,selectedNow.levelId].join(':'):'';if(warmKey&&warmKey!==warmSignature&&!next.busy){warmSignature=warmKey;planner.warm(selectedNow);}
  if(clickMoveTokenId&&(next.sceneId!==context.sceneId||next.targetMode||!next.selectedIds?.includes(clickMoveTokenId)))cancelDrag();
  const switched=(view||building)&&next.sceneId!==(builtSceneId??(building?context.sceneId:null));
  context=next;if(switched)clearBoard();syncTurnStart();scheduleBuild();paintAbilityGuide();const value=context.grid?.visible!==false;if(view&&value!==gridVisible){gridVisible=value;view.setGrid(value);}});
 document.querySelector('#vtt-map-image')?.addEventListener('load',()=>setTimeout(()=>{context=bridge.getContext();buildScene();},0));
 // Ability pickers' Skip buttons and range words are screen controls; on the 3D board they
 // are shown above the view, and pressing Skip runs the VTT's own skip.
 overlayHost.addEventListener('click', event => {
  if (!event.target.closest?.('[data-skip-automation-area],[data-skip-automation-move],[data-rotate-automation-area]')) return;
  event.stopPropagation();
  bridge.skipAbility?.(event);
 });
 const resizeObserver=new ResizeObserver(()=>view?.resize());resizeObserver.observe(host);

 // Keyboard camera (Brandon, October 2026): W A S D move the view, Q and E take it straight up and down (whatever the
 // angle), the up and down arrows zoom in and out, the left and right arrows turn it. A held key keeps going, smoothly;
 // two keys mix (W with D goes forward and right). Nothing happens while typing, or with Ctrl, Alt or Cmd held (Ctrl+Z
 // and the like stay as they were).
 const CAMERA_KEYS={w:'forward',a:'left',s:'back',d:'right',q:'up',e:'down',arrowup:'zoomIn',arrowdown:'zoomOut',arrowleft:'turnLeft',arrowright:'turnRight'};
 const cameraKeys=new Set();
 document.addEventListener('keydown',e=>{const k=CAMERA_KEYS[String(e.key||'').toLowerCase()];
  if(!k||!view||e.ctrlKey||e.metaKey||e.altKey||typing(e.target)||e.target?.closest?.('dialog,[role="dialog"],select,button'))return;
  e.preventDefault();e.stopImmediatePropagation();cameraKeys.add(k);},true);
 document.addEventListener('keyup',e=>{const k=CAMERA_KEYS[String(e.key||'').toLowerCase()];if(k)cameraKeys.delete(k);},true);
 window.addEventListener('blur',()=>cameraKeys.clear());document.addEventListener('visibilitychange',()=>{if(document.hidden)cameraKeys.clear();});
 function keyCamera(dt){
  if(!cameraKeys.size||!dt||!view)return;const step=Math.min(dt,.05),has=k=>cameraKeys.has(k)?1:0;
  const camera=view.camera,target=view.controls.target,forward=target.clone().sub(camera.position).setY(0);if(forward.lengthSq()<1e-6)return;forward.normalize();
  const ahead=has('forward')-has('back'),side=has('right')-has('left'),turn=has('turnRight')-has('turnLeft'),zoom=has('zoomOut')-has('zoomIn'),rise=has('up')-has('down');
  if(ahead||side){const right={x:-forward.z,z:forward.x},speed=Math.max(4,camera.position.distanceTo(target))*.6*step;
   const shift={x:(forward.x*ahead+right.x*side)*speed,y:0,z:(forward.z*ahead+right.z*side)*speed};camera.position.add(shift);target.add(shift);view.controls.update();}
  // Straight up or down: the view and the point it looks at move together, so the angle stays.
  if(rise){const lift=rise*Math.max(6,camera.position.distanceTo(target)*.5)*step,y=Math.max(-60,Math.min(200,target.y+lift))-target.y;camera.position.y+=y;target.y+=y;view.controls.update();}
  if(turn)view.orbit(turn*step*220,0);
  if(zoom){const r=canvas.getBoundingClientRect();view.zoomAt(r.left+r.width/2,r.top+r.height/2,zoom*step*900);}
  hoverSignature='';refreshHeld();}
 function edgePan(dt){
  const pointer=drag?.moved?drag.pointer:null;if(!pointer||!dt||!view)return;
  const r=board.getBoundingClientRect(),m=Math.min(56,r.width*.08,r.height*.08),push=(v,lo,hi)=>v<lo+m?-(1-Math.max(0,v-lo)/m):v>hi-m?1-Math.max(0,hi-v)/m:0;
  const vx=push(pointer.clientX,r.left,r.right),vy=push(pointer.clientY,r.top,r.bottom);if(!vx&&!vy)return;
  const camera=view.camera,target=view.controls.target,forward=target.clone().sub(camera.position).setY(0);if(forward.lengthSq()<1e-6)return;forward.normalize();
  const right={x:-forward.z,z:forward.x},speed=Math.max(4,camera.position.distanceTo(target))*.9*Math.min(dt,.05);
  const shift={x:(right.x*vx-forward.x*vy)*speed,y:0,z:(right.z*vx-forward.z*vy)*speed};camera.position.add(shift);target.add(shift);view.controls.update();
  hoverSignature='';showHover(pointer,find(drag.id));
 }
 // The Height control (gm-vision.js) cuts the 3D board as it does the 2D one:
 // floors above the height drawn are hidden, with the tokens on them.
 function viewHeight(){const vision=window.gmVision;if(!vision)return null;if(context.isGM)return vision.height;const own=vision.playerStanding;return own?(vision.raised??own.height):null;}
 // Under open sky, following a token must preserve the ground even when the
 // outdoor path sits below the building. A manual height still cuts the view.
 let openSkyKey='',openSky=false;
 function viewerUnderOpenSky(){const vision=window.gmVision;if(!vision||!view?.coveredAbove||!(data?.levels?.length>1))return false;
  let id=null;if(context.isGM){if(vision.manual)return false;id=context.selectedIds?.[0];}else{const own=vision.playerStanding;if(!own||vision.raised!=null)return false;id=own.id;}
  const p=id&&find(id);if(!p)return false;const w=world(p),key=[p.id,Math.round(w.x*2),Math.round(w.y*2),Math.round(w.z*4),sceneArtParts.length,context.sceneId,window.wallPrototype?.revision].join('|');
  if(key!==openSkyKey){openSkyKey=key;openSky=!view.coveredAbove(w.x,w.y,w.z);}
  return openSky;}
 let flightView=null;
 function syncLevels(){if(!view)return;const height=viewHeight();let level=-1;if(Number.isFinite(height)&&data?.levels?.length>1&&!viewerUnderOpenSky()){level=0;data.levels.forEach((l,i)=>{if(l.height<=height+.5)level=i;});if(level===data.levels.length-1)level=-1;}
  // Temporarily cut the artwork to the chosen floor. Do not change the
  // player's vision, the GM inspection setting or the visibility of other tokens.
  level=exteriorCut(floorView,data?.levels,height,level);
  let artLevel=level;
  const vision=window.gmVision;
  if((!vision?.pinned||aim)&&data?.levels?.length>1){
   const actor=context.isGM?selected():find(vision?.playerStanding?.id);
   let aimHeight=Number.isFinite(choiceHeight)?choiceHeight:(aim||held?.stairId||held?.landingStairId?held?.inspect:null);
   const fp=window.vtt3dFirstPerson?.active;
   const walk=fp?.walking&&!fp.flying&&Number.isFinite(fp.feet);
   const stairId=walk?fp.stairId:(held?.stairId??actor?._floorTraversal?.stairId);
   if(walk)aimHeight=fp.feet;
   const ramp=stairId&&window.terrainPrototype?.design?.ramps?.find(r=>r.id===stairId);
   flightView=onFlight(ramp,Number.isFinite(aimHeight)?aimHeight:height,flightView);
   if(flightView&&!aim&&!Number.isFinite(choiceHeight))aimHeight=flightView.height;
   if(Number.isFinite(aimHeight)&&(walk||flightView||aim||Number.isFinite(choiceHeight)||
       Math.abs(aimHeight-(bridge.heightFor(held?.id)??aimHeight))>.55)){
    const outside=walk&&!stairId&&fp.position&&!view.coveredAbove?.(fp.position[0],fp.position[2],fp.feet);
    artLevel=outside?-1:exteriorCut(floorView,data.levels,aimHeight,inspectedLevel(data.levels,aimHeight));
   }
  }else flightView=null;
  if(floorView&&!context.isGM&&artLevel>=0){
   const min=helpers.minimumInspection(vision?.playerStanding);
   if(min!=null)artLevel=exteriorCut(floorView,data.levels,min,artLevel);
  }
  if(artLevel!==shownLevel){shownLevel=artLevel;view.setLevel(artLevel);lastTokenSignature='';}
  // Tokens: while the Director's height only follows the token selected (he has not set it himself), no token is hidden
  // (Brandon, November 17, 2026: "for some reason they dissapear. when i click off they come back ... height is set at 4").
  const tokens=context.isGM&&window.gmVision&&!window.gmVision.manual?-1:level;
  if(tokens!==tokenLevel){tokenLevel=tokens;view.setTokenLevel?.(tokens);lastTokenSignature='';}}
 // A raised token's line straight down, by the 2D board's own rule (height-tethers.js).
 let tetherModel=null,tetherSurfaces=[];
 function tethers(records){
  const tp=window.terrainPrototype,model=window.wallPrototype?.model,v=context.view||{},g=v.gridSize||64,ox=v.gridOffsets?.left||0,oy=v.gridOffsets?.top||0;if(!tp?.heightAt||!model)return [];
  if(model!==tetherModel){tetherModel=model;tetherSurfaces=roofSurfaces(model);}
  const list=[];
  for(const p of records){if(!Number.isFinite(p.z)||(tokenLevel!==null&&tokenLevel>=0&&p.level>tokenLevel))continue;
   const ramps=(model.ramps||[]).map(r=>rampHeight(r,p.x,p.y)).filter(h=>h!==null&&h<=p.z+1e-6);
   const below=tetherSupport({x:p.x,y:p.y},p.z,tp.heightAt(ox+p.x*g,oy+p.y*g),tetherSurfaces,ramps.length?Math.max(...ramps):null);
   if(below!==null)list.push({id:p.id,x:p.x,y:p.y,top:p.z,bottom:below});}
  return list;
 }
 // The ground follows the live height field (Height tool, shared edits), at most ~8 times a second.
 let fieldShown=-1,fieldAt=0;
 function syncField(now){const tp=window.terrainPrototype,version=tp?.fieldVersion;if(!Number.isFinite(version)||version===fieldShown||now-fieldAt<120||!tp.field)return;fieldShown=version;fieldAt=now;view.setField(tp.field);}
 // The Table (October 2026) pauses a board it has tucked away, covered or minimised: no drawing, a light check
 // four times a second until it is woken.
 function frame(now){if(window.vttPaused){lastTime=performance.now();setTimeout(()=>requestAnimationFrame(frame),250);return;}const dt=(now-lastTime)/1000;lastTime=now;
  // Layout is read once, before this frame writes any styles.
  const canvasRect=view&&!document.hidden?canvas.getBoundingClientRect():null,hostRect=canvasRect?overlayHost.getBoundingClientRect():null;
  if(view&&!document.hidden){
   edgePan(dt);keyCamera(dt);syncLevels();syncField(now);
   // A broken object or wall shows its rubble in place of its piece of the map's art, on every screen at once.
   // Read from the map's own walls design: the walls the page moves by (wallPrototype.model) leave broken ones out.
   if(sceneArtPieces){const design=context.environment?.walls,piecesKey=`${design?.revision}|${window.wallPrototype?.revision}|${context.sceneId}`;if(piecesKey!==piecesAt){piecesAt=piecesKey;sceneArtPieces.sync(design?.value);}}
   // Token heights are worked out again only when the board, the ground or the walls change.
   const recordKey=[context.placements,window.terrainPrototype?.fieldVersion,window.wallPrototype?.revision,context.isGM,data];
   if(!recordsCache||recordKey.some((v,i)=>v!==recordsCache.key[i]))recordsCache={key:recordKey,records:(context.placements||[]).filter(p=>context.isGM||!p.hidden).map(world)};
   // A token that has moved is drawn on its way there (token-motion.mjs). Looked for only when the board's tokens
   // change; while none is moving this costs nothing.
   // A page that was asleep (its tab hidden, the game paused) shows where things are now, not a replay of what it missed.
   if(dt>2){motion.forget();motionFor=null;}
   let begun=null;if(motionFor!==recordsCache){motionFor=recordsCache;begun=motion.see(recordsCache.records,moveOf,now);}
   // A push waits for the page to be drawing smoothly again (the work of the move itself is done), then goes: its
   // pull back, its fling and its sound start together on the same frame (Brandon, December 8, 2026).
   if(motion.busy)motion.settle(now,dt<.08&&!begun?.length);
   const moving=motion.busy;if(moving||begun?.length)sayMoments(now,begun);moveFx?.update(dt);
   // The ring, model and token controls must all use one display position.
   // Keep the untouched records above for acknowledgement and collision.
   const records=moving||held?recordsCache.records.map(r=>{
    const m=moving?motion.at(r.id,now):null;
    if(held?.id===r.id)return {...r,...held};
    if(!m)return r;
    const walk=motion.walking(r.id)&&!airborne(find(r.id));
    const size=motion.body(r.id)??(walk?drawnFootprint(find(r.id),true):null);
    return {...r,x:m.x,y:m.y,z:m.z,...size,...(walk?{walk:true}:null),
     ...(m.shake?{shake:m.shake}:null),...(m.gone?{gone:true}:null),...(Number.isFinite(m.grow)?{grow:m.grow}:null)};
   }):recordsCache.records;
   const signature=JSON.stringify([records,context.selectedIds]);if(signature!==lastTokenSignature){lastTokenSignature=signature;view.setTokens(moving?records.filter(r=>!r.gone):records,context.selectedIds?.[0]);}
   // The ruler on the board, whether it measures a held token or the Measure tool.
   // The line, dots and leg lengths are drawn in the 3D picture; the total is put on the page (placeRouteLabel).
   const route=choiceRoute||waitingRoute||heldRoute||(!heldDecision&&getCurrentMeasurementPresentation())||guideRoute,routeTotal=route?.total?.text?route.total:null;
   const path=route&&heldPick&&walking(heldPick.kind)?{...route,walkPlan:true}:route;
   view.setMovementRoute(routeTotal?{...path,total:null}:path);
   effects?.update(context);for(const [name,layer] of layers){try{layer?.update?.(context,dt);}catch(error){console.error('[VTT 3D] layer',name,error);layers.delete(name);}}
   const recordById=new Map(records.map(p=>[p.id,p]));if(!held&&guideHeld&&context.abilityGuide?.kind==='move'&&recordById.has(guideHeld.id))recordById.set(guideHeld.id,{...recordById.get(guideHeld.id),...guideHeld});
   view.setTethers(tethers([...recordById.values()]));
   placeTurnGhost(recordById,canvasRect,hostRect);
   // Hero minis on their tokens' bases (minis.mjs); a token with a mini hides its portrait (class vtt3d-mini).
   if(minis){if(profilesFor!==context.placements){profilesFor=context.placements;profiles=new Map((context.placements||[]).map(p=>[p.id,{hero:p.characterProfileId,monster:p.monsterId,mini:p.mini,name:p.name}]));}
    // A token the board is playing the fall on (token-fall-animation.js, class vtt-token--falling): its model shakes
    // for the length of that animation, and its flat picture does not show (integration.css).
    const now=performance.now();for(const node of tokenLayer.querySelectorAll('.vtt-token--falling[data-placement-id]'))if(!fallShakes.has(node.dataset.placementId))fallShakes.set(node.dataset.placementId,now);
    for(const [id,since] of fallShakes)if(now-since>1100)fallShakes.delete(id);
    // A token the board draws faded (class vtt-token--hidden: hidden from the players, an invisible or banished
    // creature, a hidden monster, an off player's token): its model is see-through as its flat picture would be
    // (mini-fade.mjs; Brandon, December 1, 2026: "can hiden tokens have a lower opacity so i can tell they are
    // hidden?"). Players are given no record of a token hidden from them, so there is no model of it to fade.
    const fadedIds=new Set();for(const node of tokenLayer.querySelectorAll('.vtt-token--hidden[data-placement-id]'))fadedIds.add(node.dataset.placementId);
    const result=minis.update([...recordById.values()].map(r=>{const shaking=fallShakes.has(r.id),faded=fadedIds.has(r.id);return shaking||faded?{...r,faded,...(shaking?{shake:Math.max(Number(r.shake)||0,1-(now-fallShakes.get(r.id))/1100)}:null)}:r;}),profiles,p=>tokenLevel===null||tokenLevel<0||p.level<=tokenLevel,view.camera,dt);if(result.redraw)view.renderer.shadowMap.needsUpdate=true;view.setTokensWithoutBase?.(result.noBase);
    miniStanding=result.ids;miniTops=result.tops||new Map();
    const key=[...result.ids].sort().join(',')+'|'+tokenLayer.childElementCount;if(key!==miniIds){miniIds=key;for(const node of tokenLayer.querySelectorAll('[data-placement-id]'))node.classList.toggle('vtt3d-mini',result.ids.has(node.dataset.placementId));}}
   // Retire hidden, released and removed endpoints before drawing this frame.
   view.render(dt);
   const {width,height}=view.viewport();
   // Nothing to place again while the camera, the tokens and the floor cut stay as they were.
   const camera=view.camera,cameraKey=camera.matrixWorld.elements.join(',')+'|'+camera.projectionMatrix.elements[0]+'|'+width+'x'+height;
   // Share one depth picture across doors and token controls, even on a
   // board with no doors. A camera sample is never taken for each actor.
   const editingWalls=context.isGM&&document.querySelector('#wall-panel')?.hidden===false;
   const portalButtons=editingWalls?[]:overlayHost.querySelectorAll('[data-portal-id][data-vtt3d-anchor]');
   if(portalButtons.length||recordById.size){
    if(coverView!==view){cover?.dispose();cover=createCameraCover(view);coverView=view;coverKey='';coverCut='';}
    const now=performance.now();
    const cut=[context.sceneId,!!context.isGM,shownLevel,editingWalls,window.wallPrototype?.revision,piecesAt,sceneArtParts.length].join('|');
    const key=[cut,cameraKey,portalButtons.length,Math.floor(now/COVER_AGAIN_MS)].join('|');
    let fresh=false;
    for(const el of portalButtons)if(!portalSeen.has(el)){fresh=true;break;}
    if(fresh||cut!==coverCut||(key!==coverKey&&now-coverAt>=COVER_EVERY_MS)){
     coverKey=key;coverCut=cut;coverAt=now;
     const sampled=cover.take();coverVersion++;
     testCover=sampled?createTokenCoverTest(cover.seen):null;
     let changed=!coverOn;coverOn=true;
     const floorOf=base=>{let n=0;(data?.levels||[]).forEach((l,i)=>{if(l.height<=base+.5)n=i;});return n;};
     for(const el of portalButtons){
      const [x,y,z]=el.dataset.vtt3dAnchor.split(',').map(Number),span=parsePortalSpan(el.dataset.portalSpan);
      const sees=portalFloorDrawn(floorOf(span?span.base:z),shownLevel)&&
       (sampled?directorSeesPortal(span,{x,y,z},cover.seen,context.isGM):!!context.isGM);
      if(portalSeen.get(el)!==sees){portalSeen.set(el,sees);changed=true;}
     }
     if(changed)lastAnchorKey='';
    }
   }else if(coverOn){coverOn=false;testCover=null;coverKey='';coverCut='';lastAnchorKey='';}
   const placeKey=cameraKey+'|'+tokenLevel+'|'+tokenLayer.childElementCount+'|'+miniIds+'|'+coverVersion+'|'+JSON.stringify([...recordById.values()]);
   const tokenNodes=tokenLayer.querySelectorAll('[data-placement-id]');let freshNode=false;for(const node of tokenNodes)if(!placedElements.has(node)){freshNode=true;break;}
   if(placeKey!==lastPlaceKey||freshNode){lastPlaceKey=placeKey;
   // The DOM and the fallback ray must agree, including after a floor cut
   // or a broken panel. Moving a token only reuses the cached depth picture.
   coveredTokens.clear();
   if(testCover)for(const p of recordById.values()){
    if(testCover(p,miniTops.get(p.id)))coveredTokens.add(p.id);
   }
   // Tokens sharing a square stand side by side, in their stack order, so each
   // can be seen and picked; the one in front is the one 'Bring to front' chose.
   const stacks=new Map();for(const p of recordById.values()){const key=[Math.round(p.x*2),Math.round(p.y*2),Math.round(p.z)].join(',');if(!stacks.has(key))stacks.set(key,[]);stacks.get(key).push(p);}
   const spread=new Map();for(const list of stacks.values()){if(list.length<2)continue;list.sort((a,b)=>(stackOrderOf(a.id)-stackOrderOf(b.id))||String(a.id).localeCompare(String(b.id)));list.forEach((p,i)=>spread.set(p.id,{offset:i-(list.length-1)/2,order:i}));}
   for(const node of tokenNodes){placedElements.add(node);const p=recordById.get(node.dataset.placementId);if(!p||p.gone){node.style.setProperty('--vtt3d-visible','hidden');continue;}
    const foot=view.project(p),top=view.project({...p,z:p.z+Math.max(p.width,p.height)*1.1}),across=view.project({...p,x:p.x+Math.max(p.width,p.height)*.5});
    // Box and --tok-unit per square on screen (token-looks.mjs), so a huge creature's bars and conditions read like a
    // size-1 creature's and grow with the zoom (Brandon, November 10, 2026: the Thorn Briar's were "shrunken down so
    // small I couldn't even see them when I zoomed in"; the box was held under 110 px and the unit divided by its size).
    const screenSize=tokenScreenMetrics(Math.hypot(across.x-foot.x,across.y-foot.y)*2,Math.max(p.width,p.height),tokenLookSettings().tokenScreen),size=screenSize.size;
    const shared=spread.get(p.id);if(shared)foot.x+=shared.offset*size*.55;
    // Tokens on one square: each says so, so a model hidden inside another is not missed (Brandon, October 16, 2026:
    // "a big indicator that the other model is hidden under the first"); since November 10, 2026 a small badge under
    // its foot and a faint outline, off the health bar (integration.css).
    {const count=shared?(stacks.get([Math.round(p.x*2),Math.round(p.y*2),Math.round(p.z)].join(','))||[]).length:0;const want=count>1?String(count):'';
     if((node.dataset.vtt3dStacked||'')!==want){if(want){node.dataset.vtt3dStacked=want;node.title=`${count} tokens share this square`;}else{delete node.dataset.vtt3dStacked;if(/share this square$/.test(node.title||''))node.removeAttribute('title');}}}
    // Badges, HP bars and labels are sized in token units (board.css --tok-unit), so they scale with the token;
    // a quarter bigger than on the flat board, so they read on the 3D one (Brandon, October 2026).
    node.style.setProperty('--tok-unit',`${screenSize.tokUnit.toFixed(3)}px`);
    // A flat token stands as its portrait over its square. A token with a mini is the mini: its box covers the
    // model from its base to its head, so the model is what is grabbed and its popups sit just above its head
    // (integration.css .vtt3d-mini), with nothing invisible floating over it.
    const head=miniStanding.has(p.id)&&Number.isFinite(miniTops.get(p.id))?view.project({...p,z:miniTops.get(p.id)}):null;
    const boxTop=head?Math.min(head.y,foot.y-size*.5):Math.min(foot.y-size*.12,top.y+size*.1)-size;
    node.style.setProperty('--vtt3d-x',`${foot.x-size/2}px`);node.style.setProperty('--vtt3d-y',`${boxTop}px`);node.style.setProperty('--vtt3d-size',`${size}px`);
    if(head)node.style.setProperty('--vtt3d-height',`${foot.y+size*.12-boxTop}px`);else node.style.removeProperty('--vtt3d-height');
    // Seen from the side the head is not straight over the base: the bar and conditions shift over the head (integration.css).
    if(head)node.style.setProperty('--vtt3d-head-dx',`${(head.x-(foot.x-(shared?shared.offset*size*.55:0))).toFixed(1)}px`);else node.style.removeProperty('--vtt3d-head-dx');
    const covered=coveredTokens.has(p.id);node.classList.toggle('vtt3d-covered',covered);
    node.style.setProperty('--vtt3d-visible',(tokenLevel===null||tokenLevel<0||p.level<=tokenLevel)&&!covered&&foot.visible&&foot.x>-size&&foot.y>-size&&foot.x<width+size&&foot.y<height+size?'visible':'hidden');node.style.setProperty('--vtt3d-order',String(tokenCameraOrder(p,camera.matrixWorldInverse.elements,shared?.order)));node.dataset.terrainHeight=String(p.z);
   }
   }
   placeRouteLabel(routeTotal,recordById,canvasRect,hostRect);
   // Page controls pinned to the board (door and window buttons, zone buttons):
   // data-vtt3d-anchor="x,y,height" in squares; data-vtt3d-level hides them with their floor.
   // Players: a button in the parts vision leaves black is not shown (Brandon, October 27, 2026), so the key follows vision too.
   const sightHides=!context.isGM&&typeof window.vttSightSees==='function';
   const anchored=overlayHost.querySelectorAll('[data-vtt3d-anchor]');let anchorKey=lastPlaceKey+'|'+anchored.length+'|'+(sightHides?(window.vttSightVersion||0)+':'+JSON.stringify(window.vttSightTest||null):'');for(const el of anchored)anchorKey+='|'+el.dataset.vtt3dAnchor+(el.dataset.vtt3dLevel||'');
   let freshAnchor=false;for(const el of anchored)if(!placedElements.has(el)){freshAnchor=true;break;}
   if(anchorKey!==lastAnchorKey||freshAnchor){lastAnchorKey=anchorKey;
   const rect=canvasRect;
   for(const el of anchored){placedElements.add(el);const [x,y,z]=el.dataset.vtt3dAnchor.split(',').map(Number);if(![x,y,z].every(Number.isFinite)){el.style.visibility='hidden';continue;}
    const q=view.project({x,y,z}),level=el.dataset.vtt3dLevel?levelIndex(el.dataset.vtt3dLevel):0,shown=q.visible&&(tokenLevel===null||tokenLevel<0||level<=tokenLevel)&&(el.hasAttribute('data-portal-id') ? portalAnchorVisible(context.isGM,window.vttSightSees,window.vttSightTest?.on,x,y,editingWalls||(coverOn&&portalSeen.get(el)===true)) : el.classList.contains('vtt-board__ping')||!(sightHides&&window.vttSightSees(x,y)===false));   // a ping's ring shows in the dark too, with its beam
    el.style.left=`${rect.left-hostRect.left+q.x}px`;el.style.top=`${rect.top-hostRect.top+q.y}px`;el.style.visibility=shown?'':'hidden';}
   }
   const portalKey=[window.wallPrototype?.revision,document.querySelector('#wall-panel')?.hidden,context.isGM,window.terrainPrototype?.revision,context.sceneId].join('|');if(portalKey!==portalsAt){portalsAt=portalKey;window.wallPrototype?.refreshPortals?.();}
  }
  requestAnimationFrame(frame);}
 // One cover update invalidates all placement controls, even with a stationary camera.
 const coveredTokens=new Set();let coverVersion=0,testCover=null;
 const COVER_EVERY_MS=200,COVER_AGAIN_MS=3000;let cover=null,coverView=null,coverKey='',coverCut='',coverAt=0,coverOn=false;const portalSeen=new WeakMap();
 let portalsAt='',recordsCache=null,lastPlaceKey='',lastAnchorKey='',miniStanding=new Set(),miniTops=new Map();const fallShakes=new Map();const placedElements=new WeakSet();
 function focus(point){if(!view)return;const goal=point&&typeof point==='object'?point:find(point)&&world(find(point));if(!goal)return;view.focus(goal);view.camera.position.copy(view.controls.target).add({x:13,y:17,z:16});view.controls.update();}
 const api={get ready(){return !!view;},get shownLevel(){return shownLevel;},previewChoice,pendingRoute,playSubmittedWalk,get routePreview(){return heldRoute||waitingRoute||(!heldDecision&&getCurrentMeasurementPresentation())||null;},
  // The held token as drawn on its landing square ({id,x,y,z}), or null.
  get held(){return held?{...held}:null;},get brokenArt(){return sceneArtPieces?[...sceneArtPieces.broken]:null;},get openArt(){return sceneArtPieces?[...sceneArtPieces.open]:null;},get view(){return view;},get cameraCover(){return coverView===view?cover:null;},get moveFx(){return moveFx;},get motion(){return motion;},get scene(){return view?.scene;},get camera(){return view?.camera;},get canvas(){return canvas;},bridge,pickAtClient,clientToMap,pick:event=>view?.pick(event),project:point=>view?.project(point),getContext:()=>bridge.getContext(),
  getTokenPoint:id=>{const p=find(id);return p&&view?view.project(world(p)):null;},focus,
  // The camera as {position, target} in board units (the Director's, sent with his focus ping), and putting it there.
  cameraState:()=>view?{position:view.camera.position.toArray().map(n=>Math.round(n*1000)/1000),target:view.controls.target.toArray().map(n=>Math.round(n*1000)/1000)}:null,
  setCameraState:state=>{if(!view||!Array.isArray(state?.position)||!Array.isArray(state?.target))return false;view.controls.target.fromArray(state.target);view.camera.position.fromArray(state.position);view.controls.update();lastPlaceKey='';return true;},metrics:()=>view?{...view.metrics(),fog:false,effects:effects?.summary()}:null,requestRender:()=>{lastTokenSignature='';}};
 window.vtt3dRenderer=window.vtt3dView=api;
 addLayer('walls',createWallOverlayLayer);addLayer('terrain-brush',createTerrainBrushLayer);
 try{(await import('./layers/index.mjs')).register?.(window.vtt3d);}catch(error){console.error('[VTT 3D] layers',error);}
 await buildScene();
 document.dispatchEvent(new CustomEvent('vtt3d:ready'));requestAnimationFrame(frame);
}
function reportBoardError(error) {
 console.error('[VTT 3D]', error);
 const message = document.querySelector('#vtt-board-canvas .vtt-board__empty');
 if (message) {
  message.hidden = false;
  message.textContent = 'The 3D board could not open. Reload the map to try again.';
 }
 document.dispatchEvent(new CustomEvent('vtt3d:error', { detail: { message: String(error) } }));
}
mount().catch(reportBoardError);
