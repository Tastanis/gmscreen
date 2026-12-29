import {collisionRequest} from '../services/collision-effects.js';
import {playTokenFallAnimation} from './token-fall-animation.js';
// Brandon's ruling (October 2026): a fall counts only when it is 3 squares or more after Agility is taken off.
// Shorter, it is no fall: no damage, not prone, and (with nothing else to settle) no pop-up.
export const FALL_MIN_SQUARES=3;
// `shorter`: squares a feature takes off every fall, forced down or not (Inertial Sink: 5, "in addition to any other
// reductions").
export function fallDamage(squares,agility=0,forcedDown=false,shorter=0){
 const effective=Math.max(0,squares-(forcedDown?0:Math.max(0,agility))-Math.max(0,Number(shorter)||0));return effective<FALL_MIN_SQUARES?0:Math.min(50,2*effective);
}
export function fallerLandsProne(details,agility=0,shorter=0){return !!details.collidedIds?.length||fallDamage(details.squares,agility,details.forcedDown,shorter)>0;}
export function landingTargetProne(fallerSize,targetMight){return (Number.parseFloat(fallerSize)||1)>Number(targetMight||0);}
export function ownsFall(record,user,scene){return record.kind==='fall'&&record.status==='pending'&&record.actorId.toLowerCase()===String(user).toLowerCase()&&record.sceneId===scene;}
export function nextReviewableFall(records,user,scene,placement){
 // Missing creatures require manual recovery. Keep their durable receipts, but
 // do not let one unavailable fall block every later review in this scene.
 return records.find(record=>ownsFall(record,user,scene)&&
  [record.targetId,...(record.details?.collidedIds||[])].every(id=>!!placement(id)));
}
/** The Climbing choice is offered only when the creature walked or shifted off the edge itself. */
// A checked ledge already offered every legal route. A climb speed only
// changes its price, and cannot undo a confirmed fall or create a rope.
export function fallAllowsClimbing(details){return !details?.unreduced&&!details?.edgeResolved&&['walk','shift'].includes(details?.movementKind);}
/**
 * What a fall breaks by landing on it, in words for the review: "stone", "wood and glass", or ''.
 * The walls themselves are broken by the server when the fall is confirmed (FallOutcome::landing).
 */
export function fallBreaks(details){
 const materials=[...new Set((details?.breaks||[]).map(wall=>wall?.material).filter(material=>typeof material==='string'&&material))];
 if(!details?.breaks?.length)return '';
 return materials.length?materials.join(' and '):'an object';
}
/**
 * What a fall broke through on its way down (FallOutcome::breakThrough, Brandon, November 10, 2026): the book's damage
 * for each break (Stamina + 2), added to the fall's own, and the words for the panel ("wood", "glass and wood").
 */
export function fallBreakThrough(details){
 const pieces=Array.isArray(details?.breakThrough)?details.breakThrough:[];
 const damage=pieces.reduce((sum,piece)=>sum+Math.max(0,Math.trunc(Number(piece?.damage)||0)),0);
 const words=pieces.map(piece=>typeof piece?.material==='string'&&piece.material?piece.material:'an object').join(' and ');
 return {damage,words};
}
// `climbing` is optional: {extra(record,faller)} gives the movement a climb down costs,
// {charge(record,extra)} adds it to the turn, and {free(record,faller)} says the creature climbs
// at full speed, so a walk off an edge is no fall for it. Without `climbing` the review is as before.
// A movement receipt may have several effects, even for the same token.
// Wait only for this mover's fall, never a different scene, turn or actor.
// There is no effect to apply here. The existing review remains its owner.
export function landingState(records,sceneId,targetId,operationId){
 if(!Array.isArray(records)||!operationId)return 'uncertain';
 const receipt=records.find(r=>r.kind==='fall'&&r.targetId===targetId&&r.sceneId===sceneId&&
   (r.operationId===operationId+':fall:'+targetId||r.operationId===operationId));
 if(!receipt)return 'clear';
 if(receipt.status==='completed'||receipt.status==='dismissed')
   return receipt.details?.needsPlacementReview?'placement':'clear';
 return ['pending','executing'].includes(receipt.status)?'waiting':'uncertain';
}
export function mountFallReview({context,placement,traits,damage,prone,climbing=null,api:request=collisionRequest,fallReaction=null}){
 const listeners=new Set(),outcomes=new Map(),manual=new Set();
 const remember=(id,result)=>{
   outcomes.set(id,result);
   if(outcomes.size>64)outcomes.delete(outcomes.keys().next().value);
   for(const wake of listeners)wake();
 };
 // Publish after persistence, never at the instant a button was clicked.
 const api=async(change,op)=>{
   const result=await request(change,op);
   if(change?.action==='finish'){
     const id=change.operationId;
     if(change.status==='dismissed')remember(id,manual.has(id)?'placement':'clear');
     if(change.status==='needs_review')remember(id,'uncertain');
     manual.delete(id);
   }
   return result;
 };
 let busy=false,popup=null,disposed=false,timer=null,wakePending=false;
 let undock=null;
 const animated=new Set(),uncertainDismissals=new Set();
 const schedule=delay=>{clearTimeout(timer);if(!disposed)timer=setTimeout(tick,delay);};
 // Wakeups are hints to read the actor-owned ledger, never permission to apply effects.
 const wake=()=>{if(disposed)return;wakePending=true;if(!busy&&!popup)schedule(0);};
 const tick=async()=>{
  if(disposed||busy)return;
  if(popup||document.hidden||globalThis.navigator?.onLine===false){schedule(4000);return;}
  busy=true;wakePending=false;
  try{
   const c=context();if(!c?.userId)return;
   const records=await api(),record=nextReviewableFall(records,c.userId,c.sceneId,placement);if(!record)return;
   const faller=placement(record.targetId);if(!faller)return;
   const details=record.details||{};
   if(details.needsPlacementReview)manual.add(record.operationId);
   remember(record.operationId,'waiting');
   // A creature with a climb speed that walked itself off the edge climbed down. No pop-up, no damage.
   const breaks=fallBreaks(details);
   // Asked before the walk and answered "Climb down" all the way (board-interactions.js, the ledge question): taken as a climb, no pop-up.
   if(climbing?.chosen&&fallAllowsClimbing(details)&&!details.collidedIds?.length&&!details.needsPlacementReview&&!breaks&&climbing.chosen(record)){
    try{await api({operationId:record.operationId,targetId:record.targetId,action:'finish',status:'dismissed'});wakePending=true;try{climbing.charge(record,climbing.perSquare?climbing.perSquare(record):Math.max(0,Math.trunc(Number(climbing.extra(record,faller))||0)));}catch{}return;}catch{}
   }
   if(climbing?.free&&fallAllowsClimbing(details)&&!details.collidedIds?.length&&!details.needsPlacementReview&&!breaks&&climbing.free(record,faller)){
    try{await api({operationId:record.operationId,targetId:record.targetId,action:'finish',status:'dismissed'});wakePending=true;try{climbing.charge(record,0);}catch{}return;}catch{}
   }
   const actual=await traits(faller);
   const stats=details.unreduced?{...actual,agility:0,fallReduction:0}:actual;
   const through=fallBreakThrough(details),shorter=Math.max(0,Number(stats.fallReduction)||0),computedDamage=fallDamage(details.squares,Number(stats.agility)||0,details.forcedDown,shorter)+through.damage,targets=[{id:record.targetId,name:faller.name||'Token',prone:fallerLandsProne(details,Number(stats.agility)||0,shorter)}];
   for(const id of details.collidedIds||[]){const p=placement(id);if(!p)throw Error('Fall target is unavailable; GM review is required.');const t=await traits(p);targets.push({id,name:p.name||'Creature',prone:landingTargetProne(stats.size,t.might)});}
   if(disposed||document.hidden||context()?.sceneId!==record.sceneId||String(context()?.userId).toLowerCase()!==String(c.userId).toLowerCase())return;
   const token=[...document.querySelectorAll('#vtt-token-layer [data-placement-id]')].find(e=>e.dataset.placementId===record.targetId);
   const animationKey=JSON.stringify([record.sceneId,record.operationId,record.targetId]);
   if(!animated.has(animationKey)){animated.add(animationKey);void playTokenFallAnimation(token);}
   let dismissalUnconfirmed=uncertainDismissals.has(animationKey);
   // A ground landing without damage, conditions or placement work needs no
   // approval. Finalize its actor-owned receipt before advancing the queue.
   // Nor does a fall that breaks what it lands on: that is confirmed like any other outcome.
   if(!dismissalUnconfirmed&&computedDamage===0&&!details.collidedIds?.length&&!details.needsPlacementReview&&!breaks&&targets.every(t=>!t.prone)){
    try{await api({operationId:record.operationId,targetId:record.targetId,action:'finish',status:'dismissed'});wakePending=true;return;}
    catch{uncertainDismissals.add(animationKey);dismissalUnconfirmed=true;}
   }
   if(disposed||document.hidden||context()?.sceneId!==record.sceneId||String(context()?.userId).toLowerCase()!==String(c.userId).toLowerCase())return;
   const panel=document.createElement('div');popup=panel;panel.dataset.fallReview='';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Review fall');
   panel.className='vtt-fall-review';
   const title=document.createElement('strong');title.className='vtt-fall-review__title';title.textContent='Fall';
   const summary=document.createElement('div');summary.className='vtt-fall-review__summary';
   for(const [name,value] of [['Fell',`${Math.round(details.squares)} squares`],details.unreduced?['Full height','No reductions']:['Agility',`${details.forcedDown?0:Math.max(0,Number(stats.agility)||0)}`],...(shorter?[[stats.fallReductionLabel||'Shorter fall',`−${shorter}`]]:[]),...(through.words?[['Breaks through',through.words],['Breaking it',`+${through.damage} damage`]]:breaks?[['Lands on and breaks',breaks]]:[])]){
    const row=document.createElement('div'),key=document.createElement('span'),amount=document.createElement('strong');key.textContent=name;amount.textContent=value;row.append(key,amount);summary.append(row);
   }
   const affected=document.createElement('div');affected.className='vtt-fall-review__targets';
   for(const target of targets){const row=document.createElement('div'),name=document.createElement('span');name.textContent=target.name;row.append(name);if(target.prone){const condition=document.createElement('span');condition.className='vtt-fall-review__condition';condition.textContent='Will be prone';row.append(condition);}affected.append(row);}
   const label=document.createElement('label');label.className='vtt-fall-review__damage';label.textContent='Damage';const input=document.createElement('input');input.type='number';input.min='0';input.max='1000000';input.step='1';input.value=computedDamage;label.append(input);
   const status=document.createElement('p');status.className='vtt-fall-review__status';status.setAttribute('aria-live','polite');if(details.needsPlacementReview)status.textContent='GM: choose a free landing space.';
   const actions=document.createElement('div');actions.className='vtt-fall-review__actions';const apply=document.createElement('button'),dismiss=document.createElement('button');apply.textContent='Apply';dismiss.textContent='Dismiss';apply.type=dismiss.type='button';dismiss.className='vtt-fall-review__dismiss';
   // Walked off the edge: it may have been a climb down. No damage, no prone, extra movement.
   let climb=null,climbNote=null;const climbExtra=climbing&&fallAllowsClimbing(details)&&!through.words?Math.max(0,Math.trunc(Number(climbing.extra(record,faller))||0)):null;
   if(climbExtra!==null){climb=document.createElement('button');climb.type='button';climb.className='vtt-fall-review__climb';climb.dataset.fallClimb='';climb.textContent='Climbing';
    climbNote=document.createElement('p');climbNote.className='vtt-fall-review__climb-note';climbNote.textContent=climbExtra?`Climbing: no damage, ${climbExtra} more movement.`:'Climbing: no damage.';}
   // The offer does not block review. If the actor applies immediately the
   // same receipt is delivered to the catcher just before applying damage.
   const reaction = !dismissalUnconfirmed && fallReaction?.(record);
   let offered = false;
   const offer = () => {
    if (!reaction || offered || context().sceneId !== record.sceneId) return;
    offered=true;
    reaction.offer();
   };
   let catchButton=null;
   if(reaction){
    catchButton=document.createElement('button');
    catchButton.type='button';catchButton.textContent='Offer catch';
    catchButton.onclick=()=>{
     if(apply.disabled || offered) return;
     offer();
     catchButton.disabled=true;
     status.textContent='Catch offered. Check prone and terrain with the GM. Apply still processes other creatures.';
    };
   }
   actions.append(...[dismiss,climb,catchButton,apply].filter(Boolean));
   const close=()=>{undock?.();panel.remove();popup=null;wake();};const key={operationId:record.operationId,targetId:record.targetId};
   dismiss.onclick=async()=>{if(dismiss.disabled)return;apply.disabled=dismiss.disabled=true;if(climb)climb.disabled=true;try{await api({...key,action:'finish',status:'dismissed'});close();}catch(e){status.textContent='Dismissal unconfirmed. Reload to check the outcome.';}};
   if(climb)climb.onclick=async()=>{if(climb.disabled)return;apply.disabled=dismiss.disabled=climb.disabled=input.disabled=true;
    try{await api({...key,action:'finish',status:'dismissed'});}catch(e){status.textContent='Dismissal unconfirmed. Reload to check the outcome.';return;}
    try{climbing.charge(record,climbExtra);}catch(e){console.error('Climb charge failed',e);}
    close();};
   apply.onclick=async()=>{
    if(apply.disabled)return;
    const amount=Number(input.value);if(!Number.isInteger(amount)||amount<0||amount>1000000)return;
    if(context().sceneId!==record.sceneId){status.textContent='Return to the original scene before applying.';return;}
    apply.disabled=dismiss.disabled=input.disabled=true;if(climb)climb.disabled=true;
    try{const claim=await api({...key,action:'start'});if(!claim.granted)throw Error('This fall already needs review.');
     if(amount)offer();
     for(const target of targets){
      if(amount)await damage(target.id,amount,'',reaction?.track(target.id)?{strike:reaction.receipt}:undefined);
      if(target.prone)await prone(target.id);
     }
     await api({...key,action:'finish',status:'completed'});
     remember(record.operationId,details.needsPlacementReview?'placement':targets[0].prone?'prone':'clear');
     close();
    }catch(e){try{await api({...key,action:'finish',status:'needs_review'});}catch{}status.textContent='Outcome uncertain. Check stamina and conditions in GM recovery; do not apply again.';}
   };
   if(dismissalUnconfirmed){apply.disabled=dismiss.disabled=input.disabled=true;if(climb)climb.disabled=true;status.textContent='Dismissal unconfirmed. Reload to check the outcome.';}
   panel.append(...[title,summary,affected,label,climbNote,status,actions].filter(Boolean));document.body.append(panel);
   // Middle-right of the screen, where it is seen and settled (Brandon, October 19, 2026): its middle at about
   // 62% across and halfway down, below the top bar. Not beside the fallen token, where it covered the squares
   // being clicked (October 16), and not docked at the far right. The fallen token is named in the panel.
   // "Across" and "the screen" are the uncovered board (popup-spot.js): with the chat or a Table drawer out on the
   // right, 62% of the whole window put the review underneath it (November 26, 2026).
   const dock=()=>{if(disposed||!panel.isConnected)return;const box=panel.getBoundingClientRect(),bar=document.querySelector('.vtt-board__toolbar, .vtt-toolbar, .vtt-board__header')?.getBoundingClientRect?.();
    const board=globalThis.vttPopupSpot?.area?.()||{left:0,right:innerWidth,top:0,bottom:innerHeight};
    const below=Math.max(bar&&bar.bottom>0&&bar.bottom<innerHeight/2?bar.bottom:0,board.top)+12;
    const top=Math.max(below,Math.min(innerHeight-box.height-12,(innerHeight-box.height)/2));
    panel.style.left=Math.max(board.left+12,Math.min(board.right-box.width-12,board.left+(board.right-board.left)*.62-box.width/2))+'px';panel.style.top=top+'px';};
   dock();globalThis.addEventListener?.('resize',dock);document.addEventListener('vtt:free-area',dock);
   undock=()=>{globalThis.removeEventListener?.('resize',dock);document.removeEventListener('vtt:free-area',dock);undock=null;};
  }catch(error){console.error('Fall review unavailable',error);}finally{busy=false;schedule(wakePending&&!popup?0:4000);}
 };
 const visible=()=>{if(!document.hidden)wake();};
 document.addEventListener('visibilitychange',visible);
 globalThis.addEventListener?.('online',visible);
 schedule(0);
 const dispose=()=>{disposed=true;clearTimeout(timer);document.removeEventListener('visibilitychange',visible);globalThis.removeEventListener?.('online',visible);undock?.();popup?.remove();};
 dispose.wake=wake;
 dispose.waitForLanding=async({sceneId,operationId,targetId,cancelled=()=>false})=>{
   if(!operationId)return 'uncertain';
   const receipt=operationId+':fall:'+targetId;
   const owner=context()?.userId;
   let nextCheck=Date.now()+550,inFlight=false,observed='waiting';
   wake();
   while(!disposed&&!cancelled()&&context()?.sceneId===sceneId&&owner&&context()?.userId===owner){
     const local=outcomes.get(receipt);
     if(local&&local!=='waiting')return local;
     if(observed!=='waiting')return observed;
     if(document.hidden||globalThis.navigator?.onLine===false)return 'uncertain';
     // Normally this tab's review completes the receipt. Only look up the
     // operation separately if no review arrived, or a different tab owns it.
     if(!inFlight&&Date.now()>=nextCheck&&(!local||!popup&&!busy)){
       inFlight=true;
       api(null,operationId).then(records=>{
         observed=landingState(records,sceneId,targetId,operationId);
       }).catch(()=>{observed='uncertain';}).finally(()=>{
         nextCheck=Date.now()+3000;inFlight=false;
         for(const notify of listeners)notify();
       });
     }
     await new Promise(resolve=>{
       const done=()=>{clearTimeout(timer);listeners.delete(done);resolve();};
       const timer=setTimeout(done,180);listeners.add(done);
     });
   }
   return 'cancelled';
 };
 return dispose;
}
