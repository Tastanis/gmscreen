import {heightViewTitle,sceneLevelTitles} from '../state/normalize/map-levels.js';
import {floorElevations} from '../state/normalize/floor-elevation.js';
import {floorSupported,intersectsFloor,resolveSupportSurfaces,terrainFloorContact} from './floor-support.js';
import {wallCubeModel} from './wall-cubes.js';
export function teleportDistance(from,to,startHeight,endHeight){return Math.max(Math.abs(to.column-from.column),Math.abs(to.row-from.row),Math.abs(endHeight-startHeight));}
export function teleportSurfaces({from,to,context,ground}){
 const sceneId=context.state.boardState.activeSceneId,config=context.state.boardState.sceneState?.[sceneId]||{},model=wallCubeModel(config.environment?.walls?.value,context.state.boardState.templates?.[sceneId]||[],config,ground,from),surfaces=resolveSupportSurfaces(model),heights=floorElevations(config.mapLevels);
 const x=to.column+(from.width||1)/2,y=to.row+(from.height||1)/2,p={...from,...to};
 const contact=terrainFloorContact(p,surfaces,config.mapLevels,ground(x,y));
 const choices=contact?[]:[{height:ground(x,y),label:'Ground',levelId:'level-0'}];
 for(const l of config.mapLevels?.levels||[]){
  if(l.hidden&&!context.isGM)continue;
  const support=floorSupported({...p,levelId:l.id},surfaces,l.cutouts||[]);
  const centerInHole=(l.cutouts||[]).some(c=>p.column>=c.column&&p.row>=c.row&&p.column+(p.width||1)<=c.column+c.width&&p.row+(p.height||1)<=c.row+c.height);
  if(support===null&&!centerInHole)choices.push({height:heights.get(l.id),label:l.name||'Floor',levelId:l.id});
 }
 for(const s of surfaces){if((config.mapLevels?.levels||[]).some(l=>l.id===s.levelId&&l.hidden&&!context.isGM))continue;if(intersectsFloor(p,s,(config.mapLevels?.levels||[]).find(l=>l.id===s.levelId)?.cutouts||[]))choices.push({height:s.height,label:s.templateCube?'Wall':s.kind==='floor'?'Floor':'Roof',levelId:s.levelId||'level-0',surfaceId:s.id});}
 // Match WallCubes::assertDestination. Buried lids and terrain inside a stack
 // are not landing choices; empty space beneath a floating cube remains usable.
 const bodyHeight=Math.max(p.width||1,p.height||1),cubes=surfaces.filter(s=>s.templateCube);
 const legalChoices=choices.filter(c=>!cubes.some(s=>c.height<s.height-1e-7&&c.height+bodyHeight>s.base+1e-7&&intersectsFloor(p,s)));
 legalChoices.sort((a,b)=>Number(!!b.surfaceId)-Number(!!a.surfaceId));
 const unique=legalChoices.filter((c,i)=>Number.isFinite(c.height)&&legalChoices.findIndex(v=>v.height===c.height)===i).sort((a,b)=>a.height-b.height);
 return unique;
}
export function chooseTeleportHeight({from,to,range=null,context,ground,startHeight,rangeOrigin=from,rangeHeight=startHeight,combatActive=false,preferredSurface=null}){
 const unique=teleportSurfaces({from,to,context,ground}),x=to.column+(from.width||1)/2,y=to.row+(from.height||1)/2;
 const picked=preferredSurface&&unique.find(c=>Math.abs(c.height-preferredSurface.surfaceElevation)<.55&&(!preferredSurface.levelId||c.levelId===preferredSurface.levelId)&&(!preferredSurface.surfaceId||c.surfaceId===preferredSurface.surfaceId));
 // A picked surface that is not a landing here is not refused (Brandon, November 8, 2026): the choices are shown instead.
 if(preferredSurface&&Number.isFinite(preferredSurface.surfaceElevation)&&!picked)preferredSurface=null;
 // A surface aimed at with Z has been chosen already, so it is not asked again (Brandon, December 9, 2026: "im aiming
 // at the balcony but it just walks me inside ... isnt bringing me up at all"). Only when it is a landing here.
 if(picked&&preferredSurface?.direct)return Promise.resolve({height:picked.height,range,...(range===null?{}:{allowOutOfRange:true})});
 // In 3D the ruler and Height control describe the support at the feet.
 // Keep 2D's one-based input and preserve the exact height of each surface.
 const spatial=!!(globalThis.window?.vtt3dActive||globalThis.window?.vtt3d?.active);
 const display=z=>spatial?Math.round(z*10)/10:Math.round(z)+1;
 const air=['fly','hover'].includes(from.movementMode);
 // One place to land, at the height it starts at, within range: nothing to ask (Brandon, November 6, 2026). Past its
 // range it still asks, as a warning that can be gone past (out-of-range choices stay clickable).
 if(!air&&unique.length===1&&Math.abs(unique[0].height-startHeight)<1e-6&&(range===null||teleportDistance(rangeOrigin,to,rangeHeight,unique[0].height)<=range+1e-6))return Promise.resolve({height:unique[0].height,range,...(range===null?{}:{allowOutOfRange:true})});
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.dataset.teleportChoice='';dialog.className='vtt-teleport-choice';dialog.setAttribute('aria-label','Teleport landing');
  const header=document.createElement('div');header.className='vtt-teleport-choice__header';
  const title=document.createElement('strong');title.textContent='Teleport';
  const cancel=document.createElement('button');cancel.type='button';cancel.className='vtt-teleport-choice__cancel';cancel.textContent='Cancel';header.append(title,cancel);
  const info=document.createElement('div');info.className='vtt-teleport-choice__info';
  const start=document.createElement('span');start.textContent=`Current height ${display(startHeight)}`;info.append(start);
  if(range!==null){const limit=document.createElement('span');limit.textContent=`Teleport range ${Math.round(range)}`;info.append(limit);
   // Past the range is a warning, never a block: any landing below still goes (Brandon, November 6, 2026).
   const across=Math.max(Math.abs(to.column-rangeOrigin.column),Math.abs(to.row-rangeOrigin.row));
   if(across>range+1e-6){const past=document.createElement('span');past.textContent=`${across} squares: past range, go anyway`;past.style.color='#f2c14e';info.append(past);}}
  const list=document.createElement('div');list.className='vtt-teleport-choice__locations';
  const controls=[];let armed=false,closed=false;
  const allowed=z=>range===null||teleportDistance(rangeOrigin,to,rangeHeight,z)<=range+1e-6;
  const finish=value=>{if(!armed||closed)return;closed=true;clearTimeout(timer);window.removeEventListener('resize',position);dialog.close();dialog.remove();resolve(value);};
  const scene=context.state.boardState;
  const names=spatial?sceneLevelTitles(scene.sceneState?.[scene.activeSceneId]):null;
  for(const choice of unique){
   const title=names&&choice.label!=='Wall'&&heightViewTitle(names,choice.height,choice.surfaceId)||choice.label;
   const button=document.createElement('button');button.type='button';button.className='vtt-teleport-choice__location';
   const label=document.createElement('span');label.textContent=title;const height=document.createElement('strong');height.textContent=display(choice.height);button.append(label,height);
   const legal=allowed(choice.height);button.classList.toggle('is-out-of-range',!legal);button.title=legal?`${title}, height ${display(choice.height)}`:'Out of range';
   if(choice===picked){button.dataset.pickedSurface='true';button.style.outline='2px solid currentColor';button.setAttribute('aria-label',`${title}, height ${display(choice.height)}, picked surface`);}
   button.onclick=()=>finish({height:choice.height,range,allowOutOfRange:!legal});list.append(button);controls.push({button,legal});
  }
  const custom=document.createElement('div');custom.className='vtt-teleport-choice__custom';
  const label=document.createElement('label');label.textContent='Custom height';
  const input=document.createElement('input');input.type='number';input.step=spatial?'any':'1';input.setAttribute('aria-label','Teleport destination height');
  const preferred=picked||unique.find(c=>c.levelId===(from.levelId||'level-0'))||unique[0];input.value=display(preferred?.height??startHeight);label.append(input);
  const go=document.createElement('button');go.type='button';go.textContent='Go';custom.append(label,go);
  const warning=document.createElement('div');warning.className='vtt-teleport-choice__warning';warning.setAttribute('aria-live','polite');
  function customHeight(){
   const value=input.valueAsNumber;
   // A highlighted sloping surface can share a rounded label with another.
   // Keep that selection precise. Free heights still use whole squares.
   if(spatial&&preferred&&value===display(preferred.height))return preferred.height;
   const match=unique.find(c=>display(c.height)===value);
   if(match)return match.height;
   return Number.isInteger(value)?(spatial?value:value-1):NaN;
  }
  function update(){
   const z=customHeight(),landing=[...unique].reverse().find(c=>c.height<=z+1e-6),valid=Number.isFinite(z)&&!!landing;
   go.disabled=!armed||!valid;go.classList.toggle('is-out-of-range',Number.isFinite(z)&&!allowed(z));
   warning.textContent=!Number.isFinite(z)?'Use a whole square.':!landing?'Below ground.':!allowed(z)?'Out of range.':z>landing.height+.001?(air?'Arrive airborne.':`Fall ${Math.round(z-landing.height)} squares.`):'';
   warning.hidden=!warning.textContent;
  }
  go.onclick=()=>{if(!go.disabled)finish({height:customHeight(),range,allowOutOfRange:!allowed(customHeight())});};cancel.onclick=()=>finish(null);input.oninput=update;
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(!go.disabled)go.click();}};
  dialog.addEventListener('cancel',e=>{e.preventDefault();finish(null);});
  dialog.append(header,info,list,custom,warning);document.body.append(dialog);
  function position(){
   // 3D board: beside the destination square as the 3D view draws it.
   const board3d=window.vtt3d?.active?window.vtt3dRenderer:null;
   if(board3d){const canvasRect=board3d.canvas?.getBoundingClientRect(),q=board3d.project({x,y,z:window.vtt3d.helpers.groundAt(x,y)});
    if(canvasRect&&q){const cx=canvasRect.left+q.x,cy=canvasRect.top+q.y,gap=40,box=dialog.getBoundingClientRect();let left=cx+gap;if(left+box.width>innerWidth-12)left=cx-gap-box.width;
     dialog.style.left=`${Math.max(12,Math.min(innerWidth-box.width-12,left))}px`;dialog.style.top=`${Math.max(12,Math.min(innerHeight-box.height-12,cy-box.height/2))}px`;return;}}
   const transform=document.getElementById('vtt-map-transform'),rect=transform?.getBoundingClientRect(),view=context.view;
   const sx=rect&&transform.offsetWidth?rect.width/transform.offsetWidth:1,sy=rect&&transform.offsetHeight?rect.height/transform.offsetHeight:1;
   const cx=rect?rect.left+((view.gridOffsets?.left||0)+x*view.gridSize)*sx:innerWidth/2;
   const cy=rect?rect.top+((view.gridOffsets?.top||0)+y*view.gridSize)*sy:innerHeight/2;
   const gap=rect?Math.max(18,view.gridSize*sx*(from.width||1)/2+12):18;
   const box=dialog.getBoundingClientRect();let left=cx+gap;if(left+box.width>innerWidth-12)left=cx-gap-box.width;
   dialog.style.left=`${Math.max(12,Math.min(innerWidth-box.width-12,left))}px`;dialog.style.top=`${Math.max(12,Math.min(innerHeight-box.height-12,cy-box.height/2))}px`;
  }
  controls.forEach(c=>c.button.disabled=true);cancel.disabled=true;input.disabled=true;update();dialog.showModal();position();window.addEventListener('resize',position);
  const timer=setTimeout(()=>{armed=true;dialog.dataset.ready='true';controls.forEach(c=>c.button.disabled=false);cancel.disabled=false;input.disabled=false;update();position();},500);
 });
}
